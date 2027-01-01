#!/usr/bin/python3
"""Sync batches of timed scores to the owner's public Z-Prac log."""
import base64
import json
import struct
import subprocess
import sys
from datetime import date
from uuid import UUID

GH = "/opt/homebrew/bin/gh"
REPO = "Bhavya2025/z-prac"
REPO_ID = "R_kgDOWlhIEg"
ORIGIN = "chrome-extension://afbmeahndofmehgafgfhlhihcbnmjpan/"
OPS = {"+": "Add", "−": "Subtract", "×": "Multiply", "÷": "Divide"}
HEADER = "Date,Score,Seconds,Operations,Round ID"
QUERY = """query($id:ID!) {
  viewer { login }
  node(id:$id) { ... on Repository {
    nameWithOwner visibility isArchived defaultBranchRef { id name target { oid } }
    MONTHS
  } }
}"""
COMMIT = """mutation($input:CreateCommitOnBranchInput!) {
  createCommitOnBranch(input:$input) { commit { oid } }
}"""


def api(query, variables):
    proc = subprocess.run([GH, "api", "--hostname", "github.com", "graphql", "--input", "-"],
                          input=json.dumps({"query": query, "variables": variables}).encode(),
                          capture_output=True, timeout=20)
    if proc.returncode:
        raise RuntimeError("Check GitHub login or connection.")
    response = json.loads(proc.stdout)
    if response.get("errors"):
        raise RuntimeError("GitHub declined the update.")
    return response["data"]


def snapshot(months):
    # Only validated year-month strings from score dates can enter this query.
    fields = [f'm{i}: object(expression:"main:scores/{month}.csv") {{ ... on Blob {{ text isTruncated }} }}'
              for i, month in enumerate(months)]
    data = api(QUERY.replace("MONTHS", "\n".join(fields)), {"id": REPO_ID})
    repo = data["node"]
    if (not repo or repo["visibility"] != "PUBLIC" or repo["isArchived"]
            or repo["nameWithOwner"] != REPO or data["viewer"]["login"] != REPO.split("/")[0]):
        raise RuntimeError("Check the public Z-Prac repo and GitHub account.")
    ref = repo["defaultBranchRef"]
    if not ref or ref["name"] != "main":
        raise RuntimeError("Check the main branch.")
    existing = {}
    for i, month in enumerate(months):
        blob = repo[f"m{i}"]
        if blob is not None and (blob.get("isTruncated", True) or not blob.get("text")):
            raise RuntimeError("Check the monthly score file.")
        existing[month] = blob["text"] if blob else HEADER + "\n"
    return ref, existing


def commit(ref, files, title):
    additions = [{"path": path, "contents": base64.b64encode(text.encode()).decode()}
                 for path, text in files.items()]
    change = {"branch": {"id": ref["id"]}, "expectedHeadOid": ref["target"]["oid"],
              "message": {"headline": title}, "fileChanges": {"additions": additions}}
    return api(COMMIT, {"input": change})["createCommitOnBranch"]["commit"]["oid"]


def validate(row):
    if set(row) != {"id", "day", "score", "seconds", "ops"}:
        raise ValueError()
    if str(UUID(row["id"])) != row["id"] or date.fromisoformat(row["day"]).isoformat() != row["day"]:
        raise ValueError()
    if type(row["score"]) is not int or not 0 <= row["score"] <= 10000:
        raise ValueError()
    if type(row["seconds"]) is not int or row["seconds"] not in (30, 60, 120, 300, 600):
        raise ValueError()
    if not row["ops"] or row["ops"] != "".join(op for op in OPS if op in row["ops"]):
        raise ValueError()


def backup(scores, remove=None):
    if remove is None:
        remove = []
    if not isinstance(scores, list) or not isinstance(remove, list) or not (scores or remove):
        raise ValueError()
    groups = {}
    for row in scores + remove:
        validate(row)
        # Older Chrome sessions may still send scores below the minimum.
        if row["score"] < 20:
            continue
        groups.setdefault(row["day"][:7], []).append(row)
    if not groups:
        return 0
    withdrawn = {r["id"] for r in remove}
    if withdrawn.intersection(r["id"] for r in scores):
        raise ValueError()
    ref, existing = snapshot(sorted(groups))
    files = {}
    count = removed = 0
    for month, rows in groups.items():
        lines = existing[month].splitlines()
        if not lines or lines[0] != HEADER or any(line.count(",") != 4 for line in lines[1:]):
            raise RuntimeError("Check the monthly score file.")
        seen = {line.rsplit(",", 1)[1]: line for line in lines[1:]}
        if len(seen) != len(lines)-1:
            raise RuntimeError("Duplicate round IDs in the score log.")
        for row in rows:
            operations = " / ".join(OPS[op] for op in row["ops"])
            key = row["id"]
            line = f'{row["day"]},{row["score"]},{row["seconds"]},{operations},{key}'
            if key in seen and seen[key] != line:
                raise RuntimeError("A saved score has a conflicting round ID.")
            if key in withdrawn:
                if seen.pop(key, None) is not None:
                    removed += 1
            elif key not in seen:
                seen[key] = line
                count += 1
        if list(seen.values()) != lines[1:]:
            files[f"scores/{month}.csv"] = "\n".join([HEADER, *seen.values()]) + "\n"
    if files:
        title = f"Log {count} Zetamac score" + ("s" if count != 1 else "")
        commit(ref, files, "Update Zetamac score log" if removed else title)
    return count


def handle(origin, message):
    if origin != ORIGIN:
        raise ValueError()
    if message == {"action": "check"}:
        snapshot([])
        return {"ok": True}
    if set(message) not in ({"action", "scores"}, {"action", "scores", "remove"}) or message["action"] != "backup":
        raise ValueError()
    if "remove" in message and not isinstance(message["remove"], list):
        raise ValueError()
    return {"ok": True, "added": backup(message["scores"], message.get("remove"))}


def main():
    try:
        size, = struct.unpack("=I", sys.stdin.buffer.read(4))
        if not 0 < size <= 32 * 1024 * 1024:
            raise ValueError()
        result = handle(sys.argv[1], json.loads(sys.stdin.buffer.read(size)))
    except RuntimeError as error:
        result = {"ok": False, "error": str(error)}
    except (OSError, subprocess.TimeoutExpired):
        result = {"ok": False, "error": "Check GitHub CLI on this Mac."}
    except Exception:
        result = {"ok": False, "error": "Could not verify the scores or public log."}
    raw = json.dumps(result).encode()
    sys.stdout.buffer.write(struct.pack("=I", len(raw)) + raw)


if __name__ == "__main__":
    main()
