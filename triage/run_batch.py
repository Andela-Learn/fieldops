import json
import shutil
import subprocess
import sys
import traceback
from pathlib import Path

if len(sys.argv) != 4:
    raise SystemExit(
        "Usage: python triage/run_batch.py "
        "<tickets.jsonl> <prompt.md> <output.jsonl>"
    )

tickets_path = Path(sys.argv[1])
prompt_path = Path(sys.argv[2])
output_path = Path(sys.argv[3])
schema_path = Path("triage/classification-schema.json")

template = prompt_path.read_text(encoding="utf-8")
schema = json.dumps(json.loads(schema_path.read_text(encoding="utf-8")))
print(f"Schema:\n{schema}\n")

tickets = [
    json.loads(line)
    for line in tickets_path.read_text(encoding="utf-8").splitlines()
    if line.strip()
]

output_path.parent.mkdir(parents=True, exist_ok=True)

try:
    with output_path.open("w", encoding="utf-8") as output:
        for ticket in tickets:
            supplied_ticket = (
                f'Ticket ID: {ticket["ticket_id"]}\n'
                f'Ticket text: {ticket["ticket_text"]}'
            )
            prompt = template.replace("{{TICKET}}", supplied_ticket).replace("\n", "\\n")
            print(f"Prompt for ticket {ticket['ticket_id']}:\n{prompt}\n")

            claude_exe = shutil.which("claude")
            if claude_exe is None:
                raise SystemExit("claude CLI not found on PATH")

            command = [
                claude_exe,
                "--bare",
                "-p",
                prompt,
                "--tools",
                "",
                "--permission-mode",
                "dontAsk",
                "--max-turns",
                "2",
                "--output-format",
                "json",
                "--json-schema",
                f"""{schema}""",
            ]

            run = subprocess.run(
                command,
                capture_output=True,
                text=True,
                check=True,
            )
            result = json.loads(run.stdout)

            if (
                result.get("subtype") != "success"
                or result.get("structured_output") is None
            ):
                raise RuntimeError(
                    f'No structured result for {ticket["ticket_id"]}'
                )

            classification = result["structured_output"]
            if classification["ticket_id"] != ticket["ticket_id"]:
                raise RuntimeError(
                    f'Expected {ticket["ticket_id"]}, '
                    f'got {classification["ticket_id"]}'
                )

            output.write(json.dumps(classification) + "\n")
            print(f"Classification for ticket {ticket['ticket_id']}:\n{json.dumps(classification)}\n")
            print(f"Finished processing ticket {ticket['ticket_id']}\n")
            print("-" * 80)
            
except FileNotFoundError as exc:
    # Raised by output_path.open() or by subprocess.run() if `claude` is not on PATH.
    traceback.print_exc()
    print(
        f"FileNotFoundError: {exc}\n"
        f"  missing file : {exc.filename!r}\n"
        f"  cwd          : {Path.cwd()}\n"
        f"  output_path  : {output_path.resolve()}\n"
        f"  claude on PATH: {shutil.which('claude')}",
        file=sys.stderr,
    )
    raise SystemExit(1)

except subprocess.CalledProcessError as e:
    print(e.stdout, e.stderr, file=sys.stderr)
    raise SystemExit(1)

print(f"Wrote {len(tickets)} classifications to {output_path}")
