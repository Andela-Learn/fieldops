#!/usr/bin/env bash
# Hand-off gate: runs when the test-writer sub-agent tries to finish (SubagentStop).
#
#   tests pass            -> exit 0, the hand-off is allowed
#   tests fail, attempt 1 -> exit 2, the agent may not finish and sees the failure
#   tests fail, last try  -> JSON {"continue": false}, the agent's turn ends and a
#                            marker file records that the gate failed
#
# How many failed hand-offs are tolerated: PIPELINE_GATE_MAX_ATTEMPTS (default 2).
# Which command is "the required tests": PIPELINE_TEST_CMD, else the first line of
# .claude/pipeline-test-command, else a guess from the files in the repository.
set -u

PROJECT="${CLAUDE_PROJECT_DIR:-$PWD}"
MAX="${PIPELINE_GATE_MAX_ATTEMPTS:-2}"
STATE_DIR="$PROJECT/.claude"
MARKER="$STATE_DIR/pipeline-gate.failed"
LOG="$STATE_DIR/pipeline-gate.log"
mkdir -p "$STATE_DIR" 2>/dev/null || true

input="$(cat 2>/dev/null || true)"
agent_id="$(printf '%s' "$input" | sed -n 's/.*"agent_id"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -n1)"
agent_id="${agent_id:-unknown}"
safe_id="$(printf '%s' "$agent_id" | tr -c 'A-Za-z0-9_-' '_')"
count_file="${TMPDIR:-/tmp}/pipeline-gate-$safe_id.count"

now() { date -u +%Y-%m-%dT%H:%M:%SZ; }
log() { printf '%s %s\n' "$(now)" "$*" >> "$LOG" 2>/dev/null || true; }

pick_command() {
  if [ -n "${PIPELINE_TEST_CMD:-}" ]; then printf '%s' "$PIPELINE_TEST_CMD"; return; fi
  if [ -f "$STATE_DIR/pipeline-test-command" ]; then head -n1 "$STATE_DIR/pipeline-test-command"; return; fi
  if [ -f "$PROJECT/pnpm-workspace.yaml" ] || [ -f "$PROJECT/pnpm-lock.yaml" ]; then printf '%s' 'pnpm -r --if-present test'; return; fi
  if [ -f "$PROJECT/package.json" ]; then printf '%s' 'npm test --silent'; return; fi
  if [ -f "$PROJECT/pyproject.toml" ] || [ -f "$PROJECT/pytest.ini" ] || [ -d "$PROJECT/tests" ]; then printf '%s' 'python3 -m pytest -q'; return; fi
  if [ -f "$PROJECT/go.mod" ]; then printf '%s' 'go test ./...'; return; fi
  if [ -f "$PROJECT/Cargo.toml" ]; then printf '%s' 'cargo test'; return; fi
  printf ''
}

cmd="$(pick_command)"
if [ -z "$cmd" ]; then
  log "agent=$agent_id result=no-test-command"
  echo "Hand-off gate: no required test command is set. Set PIPELINE_TEST_CMD or write it to .claude/pipeline-test-command." >&2
  exit 2
fi

out="$(cd "$PROJECT" && bash -c "$cmd" 2>&1)"
status=$?

if [ "$status" -eq 0 ]; then
  rm -f "$count_file" "$MARKER" 2>/dev/null || true
  log "agent=$agent_id result=pass cmd=\"$cmd\""
  exit 0
fi

attempts=1
if [ -f "$count_file" ]; then attempts=$(( $(cat "$count_file" 2>/dev/null || echo 0) + 1 )); fi
printf '%s' "$attempts" > "$count_file" 2>/dev/null || true
tail_out="$(printf '%s\n' "$out" | tail -n 25)"
log "agent=$agent_id result=fail attempt=$attempts max=$MAX exit=$status cmd=\"$cmd\""

if [ "$attempts" -lt "$MAX" ]; then
  {
    echo "Hand-off blocked: the required test command failed (exit $status, attempt $attempts of $MAX)."
    echo "Command: $cmd"
    echo "Do not weaken or remove a test to get past this gate. Report the failure."
    echo "---"
    printf '%s\n' "$tail_out"
  } >&2
  exit 2
fi

printf 'failed %s\n' "$(now)" > "$MARKER" 2>/dev/null || true
rm -f "$count_file" 2>/dev/null || true
{
  echo "Hand-off gate: the required test command still fails after $attempts attempt(s). Review is blocked."
  echo "Command: $cmd"
  echo "---"
  printf '%s\n' "$tail_out"
} >&2
printf '{"continue": false, "stopReason": "Required tests failed after %s hand-off attempt(s). The review stage must not start. See .claude/pipeline-gate.log."}\n' "$attempts"
exit 0
