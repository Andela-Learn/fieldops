import json
import logging
import shutil
import subprocess
import sys
from pathlib import Path

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("run_batch")

if len(sys.argv) != 4:
    raise SystemExit(
        "Usage: python triage/run_batch.py "
        "<tickets.jsonl> <prompt.md> <output.jsonl>"
    )

tickets_path = Path(sys.argv[1])
prompt_path = Path(sys.argv[2])
output_path = Path(sys.argv[3])
schema_path = Path("triage/classification-schema.json")

claude_exe = shutil.which("claude")
if claude_exe is None:
    raise SystemExit("claude CLI not found on PATH")

template = prompt_path.read_text(encoding="utf-8")
# Compact single-line JSON: multi-line arguments get mangled by claude.CMD on Windows.
schema = json.dumps(json.loads(schema_path.read_text(encoding="utf-8")))
log.debug("Schema: %s", schema)

tickets = [
    json.loads(line)
    for line in tickets_path.read_text(encoding="utf-8").splitlines()
    if line.strip()
]

output_path.parent.mkdir(parents=True, exist_ok=True)

# Write to a temp file and rename on success, so a failed run never clobbers
# the previous output. On failure the partial results stay in the .partial file.
partial_path = output_path.with_name(output_path.name + ".partial")

try:
    with partial_path.open("w", encoding="utf-8") as output:
        for ticket in tickets:
            ticket_id = ticket["ticket_id"]
            supplied_ticket = (
                f'Ticket ID: {ticket_id}\n'
                f'Ticket text: {ticket["ticket_text"]}'
            )
            prompt = template.replace("{{TICKET}}", supplied_ticket)
            log.debug("Prompt for %s:\n%s", ticket_id, prompt)

            # The prompt goes in on stdin: multi-line arguments break claude.CMD on Windows.
            command = [
                claude_exe,
                "--bare",
                "-p",
                "--tools",
                "",
                "--permission-mode",
                "dontAsk",
                "--max-turns",
                "2",
                "--output-format",
                "json",
                "--json-schema",
                schema,
            ]

            run = subprocess.run(
                command,
                input=prompt,
                capture_output=True,
                text=True,
                check=True,
            )
            result = json.loads(run.stdout)

            if (
                result.get("subtype") != "success"
                or result.get("structured_output") is None
            ):
                raise RuntimeError(f"No structured result for {ticket_id}")

            classification = result["structured_output"]
            if classification["ticket_id"] != ticket_id:
                raise RuntimeError(
                    f'Expected {ticket_id}, got {classification["ticket_id"]}'
                )

            output.write(json.dumps(classification) + "\n")
            log.info("%s -> %s", ticket_id, classification["classification"])
            log.debug("Classification for %s: %s", ticket_id, classification)

except subprocess.CalledProcessError as exc:
    log.error(
        "claude exited with status %s\nstdout: %s\nstderr: %s",
        exc.returncode,
        exc.stdout,
        exc.stderr,
    )
    log.error("Partial results kept in %s", partial_path)
    raise SystemExit(1)

partial_path.replace(output_path)
log.info("Wrote %d classifications to %s", len(tickets), output_path)
