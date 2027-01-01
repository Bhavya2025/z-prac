import base64
import json
import sys
import struct
import subprocess
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "mac"))
import host


def score(i=1):
    return dict(id=f"353bc7fa-334c-4e13-8f01-{i:012d}", day="2026-02-01",
                score=42, seconds=120, ops="+−×÷")


def repo(**extras):
    return {"viewer": {"login": "Bhavya2025"}, "node": {
        "nameWithOwner": host.REPO, "visibility": "PUBLIC", "isArchived": False,
        "defaultBranchRef": {"id": "id", "name": "main", "target": {"oid": "head"}},
        "m0": None, "m1": None, **extras}}


class Backup(unittest.TestCase):
    def test_one_commit_across_months(self):
        second = dict(score(2), score=20, day="2026-03-02", seconds=30, ops="+")
        with patch.object(host, "api", side_effect=[repo(), {"createCommitOnBranch": {"commit": {"oid": "new"}}}]) as api:
            self.assertEqual(host.backup([score(), second, score()]), 2)
            self.assertEqual(api.call_count, 2)
            query, variables = api.call_args_list[0].args
            self.assertEqual(variables, {"id": host.REPO_ID})
            self.assertIn("main:scores/2026-02.csv", query)
            mutation = api.call_args.args[1]["input"]
            self.assertEqual(mutation["expectedHeadOid"], "head")
            self.assertEqual(mutation["branch"], {"id": "id"})
            self.assertEqual(mutation["message"]["headline"], "Log 2 Zetamac scores")
            files = {item["path"]: base64.b64decode(item["contents"]).decode()
                     for item in mutation["fileChanges"]["additions"]}
            self.assertEqual(set(files), {"scores/2026-02.csv", "scores/2026-03.csv"})
            self.assertEqual(files["scores/2026-03.csv"], host.HEADER+"\n2026-03-02,20,30,Add,"+second["id"]+"\n")

    def test_old_extension_cannot_publish_scores_below_20(self):
        low = [dict(score(1), score=0), dict(score(2), score=19)]
        with patch.object(host, "api", return_value=repo()) as api, patch.object(host, "commit") as commit:
            self.assertEqual(host.backup(low), 0)
            api.assert_not_called()
            self.assertEqual(host.backup(low + [dict(score(3), score=20)]), 1)
            commit.assert_called_once()
            content = commit.call_args.args[1]["scores/2026-02.csv"]
            self.assertEqual(len(content.splitlines()), 2)
            self.assertIn(score(3)["id"], content)

    def test_retry_after_lost_reply_does_not_duplicate(self):
        with patch.object(host, "api", return_value=repo()) as api, patch.object(host, "commit") as commit:
            host.backup([score()])
            content = commit.call_args.args[1]["scores/2026-02.csv"]
            api.return_value = repo(m0={"text": content, "isTruncated": False})
            self.assertEqual(host.backup([score()]), 0)
            commit.assert_called_once()
            self.assertEqual(host.backup([score(), score(2)]), 1)
            updated = commit.call_args.args[1]["scores/2026-02.csv"]
            self.assertTrue(updated.startswith(content))
            self.assertEqual(updated.count(score()["id"]), 1)
            self.assertEqual(len(updated.splitlines()), 3)
            with self.assertRaises(RuntimeError):
                host.backup([dict(score(), score=21)])

    def test_remove_only_the_matching_score_and_retry(self):
        first, other = score(), score(2)
        with patch.object(host, "api", return_value=repo()) as api, patch.object(host, "commit") as commit:
            host.backup([first, other])
            path = "scores/2026-02.csv"
            old = commit.call_args.args[1][path]
            api.return_value = repo(m0={"text": old, "isTruncated": False})
            with self.assertRaises(RuntimeError):
                host.backup([], [dict(first, score=21)])
            commit.reset_mock()
            result = host.handle(host.ORIGIN, {"action":"backup", "scores":[], "remove":[first]})
            self.assertTrue(result["ok"])
            reduced = commit.call_args.args[1][path]
            self.assertNotIn(first["id"], reduced)
            self.assertIn(other["id"], reduced)
            api.return_value = repo(m0={"text": reduced, "isTruncated": False})
            host.backup([], [first])
            commit.assert_called_once()
            self.assertEqual(host.backup([first]), 1)
            self.assertEqual(commit.call_args.args[1][path].count(first["id"]), 1)

    def test_remove_last_row_and_add_new_month_atomically(self):
        with patch.object(host, "api", return_value=repo()) as api, patch.object(host, "commit") as commit:
            old = score()
            host.backup([old])
            path = "scores/2026-02.csv"
            api.return_value = repo(m0={"text":commit.call_args.args[1][path], "isTruncated":False})
            commit.reset_mock()
            host.backup([dict(score(2),day="2026-03-01")], [old])
            commit.assert_called_once()
            files = commit.call_args.args[1]
            self.assertEqual(files[path], host.HEADER+"\n")
            self.assertIn(score(2)["id"], files["scores/2026-03.csv"])

    def test_removal_validation(self):
        with patch.object(host, "api") as api:
            for bad in [[dict(score(), guesses=[])], [dict(score(), id="fake")], "all", [{}]]:
                with self.assertRaises(ValueError):
                    host.handle(host.ORIGIN, {"action":"backup", "scores":[], "remove":bad})
            with self.assertRaises(ValueError):
                host.backup([score()], [score()])
            api.assert_not_called()

    def test_public_repo_owner_and_main_branch_required(self):
        other = repo()
        other["viewer"]["login"] = "someone_else"
        for data in [other, repo(visibility="PRIVATE"), repo(visibility="INTERNAL"), repo(isArchived=True),
                     repo(nameWithOwner="other/z-prac"),
                     repo(defaultBranchRef={"name":"dev"}), repo(m0={"text":"partial","isTruncated":True}),
                     repo(m0={"text":"custom header","isTruncated":False})]:
            with patch.object(host,"api",return_value=data), patch.object(host,"commit") as commit:
                with self.assertRaises(RuntimeError):
                    host.backup([score()])
                commit.assert_not_called()

    def test_no_extra_fields_or_untrusted_values(self):
        with patch.object(host, "api") as api:
            for extra in [dict(guesses=["22"]), dict(splits=[]), dict(started=1111), dict(redo={}),
                          dict(id="../../files"), dict(day="2026-02-30"), dict(score=True), dict(score=-1),
                          dict(seconds=99), dict(ops="=SUM()"), dict(ops="++")]:
                with self.assertRaises(ValueError):
                    host.backup([dict(score(), **extra)])
            with self.assertRaises(ValueError):
                host.handle(host.ORIGIN, {"action":"backup","scores":[score()],"path":"README.md"})
            with self.assertRaises(ValueError):
                host.handle("chrome-extension://other/", {"action":"check"})
            api.assert_not_called()

    def test_native_protocol_rejects_wrong_origin(self):
        msg = json.dumps({"action":"check"}).encode()
        result = subprocess.run([sys.executable,host.__file__,"https://example.org"],
                                input=struct.pack("=I",len(msg))+msg,capture_output=True,check=True)
        length, = struct.unpack("=I",result.stdout[:4])
        self.assertEqual(length,len(result.stdout)-4)
        self.assertEqual(json.loads(result.stdout[4:])["ok"],False)


if __name__ == "__main__":
    unittest.main()
