#!/usr/bin/env python3
"""A small local MCP server over a file-based ticket queue (a stand-in for Jira).

Why this exists
---------------
The Module 5 lesson on routing and duplicates uses a live Jira queue through the
Atlassian server from Module 3. The lab runs completely on one machine with no
site and no credentials, so this stand-in speaks MCP over stdio using only the
Python standard library. Claude Code shows the tools as:

    mcp__queue__search_issues     read   (suggested tier: allow)
    mcp__queue__get_issue         read   (suggested tier: allow)
    mcp__queue__update_issue_field  write  (suggested tier: ask)
    mcp__queue__transition_issue    write  (suggested tier: ask)

It is NOT Atlassian. The tool names, arguments and prompts differ, and there is
no real sign-in. Use the real server on a real queue. What carries over is the
shape of the exercise: search, judge, then make one gated write and verify it.

State
-----
The queue is one JSON file (default triage/queue/queue.json). Writes are saved
to it, so the change is visible to the next call and to anyone who opens the
file. `queue.seed.json` is the untouched copy; `stage.sh --reset-queue` restores it.

Usage:
    python3 triage/queue/queue_mcp_server.py [--queue PATH]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
DEFAULT_QUEUE = HERE / "queue.json"

SERVER_INFO = {"name": "queue", "version": "0.1.0-standin"}
FALLBACK_PROTOCOL = "2025-06-18"
COMPONENTS = ["Scheduling", "Notifications", "Billing", "Cross-team review"]
PRIORITIES = ["Highest", "High", "Medium", "Low", "Lowest"]
STATUSES = ["Open", "In Progress", "Done", "Closed"]
MAX_RESULTS = 25
STOP = {"the", "and", "for", "with", "that", "this", "when", "are", "not", "can", "from", "has", "have", "into"}


class ToolError(Exception):
    """A problem the model should see as tool output rather than a crash."""


def load(path: Path) -> dict[str, Any]:
    if not path.exists():
        raise ToolError(f"queue file not found at {path}. Stage the lab with stage.sh.")
    return json.loads(path.read_text(encoding="utf-8"))


def save(path: Path, data: dict[str, Any]) -> None:
    fd, tmp = tempfile.mkstemp(dir=str(path.parent), suffix=".tmp")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
        f.write("\n")
    os.replace(tmp, path)


def find(data: dict[str, Any], key: str) -> dict[str, Any]:
    key = str(key).strip().upper()
    for issue in data["issues"]:
        if issue["key"] == key:
            return issue
    raise ToolError(f"No issue with key {key}.")


def one_line(i: dict[str, Any]) -> str:
    return f"{i['key']} | {i['status']} | component: {i['component'] or '(none)'} | {i['summary']}"


def tokens(text: str) -> set[str]:
    """Lower-case words of three letters or more, with a trailing plural s removed ("exports" matches "export")."""
    words = re.findall(r"[a-z0-9][a-z0-9,\.]*[a-z0-9]|[a-z0-9]", text.lower())
    return {(w[:-1] if len(w) > 3 and w.endswith("s") else w) for w in words if len(w) >= 3 and w not in STOP}


# ------------------------------------------------------------------------ tools


def tool_search_issues(queue: Path, args: dict[str, Any]) -> str:
    query = str(args.get("query", "")).strip()
    if not query:
        raise ToolError("search_issues needs a `query`")
    limit = max(1, min(int(args.get("limit", 10) or 10), MAX_RESULTS))
    wanted = tokens(query)
    if not wanted:
        raise ToolError("the query has no searchable words")
    scored = []
    for issue in load(queue)["issues"]:
        hay = tokens(issue["summary"] + " " + issue.get("description", "") + " " + issue["key"])
        score = len(wanted & hay)
        if score:
            scored.append((score, issue))
    scored.sort(key=lambda s: (-s[0], s[1]["key"]))
    if not scored:
        return "(no matching issues)"
    lines = [one_line(i) for _, i in scored[:limit]]
    return "\n".join(lines) + f"\n({len(lines)} of {len(scored)} matches shown)"


def tool_get_issue(queue: Path, args: dict[str, Any]) -> str:
    i = find(load(queue), args.get("key", ""))
    return "\n".join(
        [
            f"key: {i['key']}",
            f"status: {i['status']}",
            f"component: {i['component'] or '(none)'}",
            f"priority: {i['priority'] or '(none)'}",
            f"created: {i.get('created', '')}",
            f"summary: {i['summary']}",
            f"description: {i.get('description', '')}",
        ]
    )


def tool_update_issue_field(queue: Path, args: dict[str, Any]) -> str:
    data = load(queue)
    issue = find(data, args.get("key", ""))
    field = str(args.get("field", "")).strip().lower()
    value = str(args.get("value", "")).strip()
    if field == "component":
        if value not in COMPONENTS:
            raise ToolError(f"component must be one of: {', '.join(COMPONENTS)}")
    elif field == "priority":
        if value not in PRIORITIES:
            raise ToolError(f"priority must be one of: {', '.join(PRIORITIES)}")
    else:
        raise ToolError("field must be `component` or `priority`")
    before = issue[field]
    issue[field] = value
    save(queue, data)
    return f"{issue['key']}: {field} changed from {before or '(none)'} to {value}."


def tool_transition_issue(queue: Path, args: dict[str, Any]) -> str:
    data = load(queue)
    issue = find(data, args.get("key", ""))
    status = str(args.get("status", "")).strip()
    if status not in STATUSES:
        raise ToolError(f"status must be one of: {', '.join(STATUSES)}")
    before = issue["status"]
    issue["status"] = status
    save(queue, data)
    return f"{issue['key']}: status changed from {before} to {status}."


TOOLS: dict[str, dict[str, Any]] = {
    "search_issues": {
        "description": "Search the ticket queue by words in the summary or description. "
        "Returns one line per match, best match first. Read-only.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Words to look for."},
                "limit": {"type": "integer", "description": f"Most results to return (default 10, at most {MAX_RESULTS})."},
            },
            "required": ["query"],
            "additionalProperties": False,
        },
        "handler": tool_search_issues,
    },
    "get_issue": {
        "description": "Read one issue: status, component, priority, summary and description. Read-only.",
        "inputSchema": {
            "type": "object",
            "properties": {"key": {"type": "string", "description": "Issue key, for example FO-521."}},
            "required": ["key"],
            "additionalProperties": False,
        },
        "handler": tool_get_issue,
    },
    "update_issue_field": {
        "description": "Change one field of one issue. `component` is the approved ownership field "
        f"(one of: {', '.join(COMPONENTS)}). `priority` can also be set. Changes the queue.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "key": {"type": "string"},
                "field": {"type": "string", "description": "component or priority"},
                "value": {"type": "string"},
            },
            "required": ["key", "field", "value"],
            "additionalProperties": False,
        },
        "handler": tool_update_issue_field,
    },
    "transition_issue": {
        "description": f"Move one issue to a new status (one of: {', '.join(STATUSES)}). Changes the queue.",
        "inputSchema": {
            "type": "object",
            "properties": {"key": {"type": "string"}, "status": {"type": "string"}},
            "required": ["key", "status"],
            "additionalProperties": False,
        },
        "handler": tool_transition_issue,
    },
}


# ---------------------------------------------------------------------- plumbing


def handle(message: dict[str, Any], queue: Path) -> dict[str, Any] | None:
    method = message.get("method")
    msg_id = message.get("id")
    is_notification = msg_id is None

    def ok(result: dict[str, Any]) -> dict[str, Any] | None:
        return None if is_notification else {"jsonrpc": "2.0", "id": msg_id, "result": result}

    def err(code: int, msg: str) -> dict[str, Any] | None:
        return None if is_notification else {"jsonrpc": "2.0", "id": msg_id, "error": {"code": code, "message": msg}}

    if method == "initialize":
        requested = (message.get("params") or {}).get("protocolVersion")
        return ok({"protocolVersion": requested or FALLBACK_PROTOCOL, "capabilities": {"tools": {"listChanged": False}}, "serverInfo": SERVER_INFO})
    if method in ("notifications/initialized", "initialized"):
        return None
    if method == "ping":
        return ok({})
    if method == "tools/list":
        return ok({"tools": [{"name": n, "description": s["description"], "inputSchema": s["inputSchema"]} for n, s in TOOLS.items()]})
    if method == "tools/call":
        params = message.get("params") or {}
        spec = TOOLS.get(params.get("name"))
        if spec is None:
            return ok({"content": [{"type": "text", "text": f"No such tool: {params.get('name')}"}], "isError": True})
        try:
            text = spec["handler"](queue, params.get("arguments") or {})
            return ok({"content": [{"type": "text", "text": text}], "isError": False})
        except ToolError as exc:
            return ok({"content": [{"type": "text", "text": str(exc)}], "isError": True})
        except Exception as exc:  # never kill the session
            return ok({"content": [{"type": "text", "text": f"Unexpected tool failure: {exc}"}], "isError": True})
    if isinstance(method, str) and method.startswith("notifications/"):
        return None
    return err(-32601, f"Method not found: {method}")


def serve(queue: Path) -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            message = json.loads(line)
        except json.JSONDecodeError:
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": None, "error": {"code": -32700, "message": "Parse error"}}) + "\n")
            sys.stdout.flush()
            continue
        response = handle(message, queue)
        if response is not None:
            sys.stdout.write(json.dumps(response) + "\n")
            sys.stdout.flush()


def main() -> None:
    parser = argparse.ArgumentParser(description="Local MCP server over the Workshop 5 lab queue.")
    parser.add_argument("--queue", default=str(DEFAULT_QUEUE), help="Path to queue.json")
    args = parser.parse_args()
    queue = Path(args.queue)
    if not queue.is_absolute():
        # Resolve against the caller's cwd first (Claude Code starts the server in the repo root).
        queue = queue.resolve()
    print(f"queue MCP server (stand-in): {queue}", file=sys.stderr)
    serve(queue)


if __name__ == "__main__":
    main()
