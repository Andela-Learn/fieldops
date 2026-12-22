import json
import sys

if len(sys.argv) != 3:
    raise SystemExit(
        "Usage: python triage/eval/score.py "
        "<labels.jsonl> <predictions.jsonl>"
    )

labels_path = sys.argv[1]
predictions_path = sys.argv[2]


def read_jsonl(path):
    with open(path, encoding="utf-8") as file:
        return [json.loads(line) for line in file if line.strip()]


labels = {row["ticket_id"]: row["human_label"] for row in read_jsonl(labels_path)}
predictions = {row["ticket_id"]: row for row in read_jsonl(predictions_path)}

missing = sorted(set(labels) - set(predictions))
extra = sorted(set(predictions) - set(labels))
if missing or extra:
    raise SystemExit(
        f"Ticket IDs do not match. Missing predictions: {missing}. "
        f"Predictions with no label: {extra}."
    )

errors = []
for ticket_id in sorted(labels):
    predicted = predictions[ticket_id]["classification"]
    if predicted != labels[ticket_id]:
        errors.append((ticket_id, labels[ticket_id], predicted))

total = len(labels)
correct = total - len(errors)
print(f"Correct: {correct}/{total}")
print(f"Accuracy: {correct / total * 100:.1f}%")

flagged = sorted(t for t, p in predictions.items() if p.get("review_required"))
print(f"review_required: {len(flagged)} ticket(s)" + (f" ({', '.join(flagged)})" if flagged else ""))

if errors:
    print()
    print("Errors:")
    for ticket_id, human, claude in errors:
        row = predictions[ticket_id]
        print(f"  {ticket_id}  human={human}  claude={claude}  evidence={row.get('evidence', '')!r}")
