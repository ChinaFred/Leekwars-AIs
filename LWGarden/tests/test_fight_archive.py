import json
import os
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import FightArchive


def make_fight(fight_id, date, winner=1, status=2):
    return {
        "id": fight_id, "date": date, "status": status, "winner": winner,
        "farmers1": {"7": {"id": 7}}, "farmers2": {"8": {"id": 8}},
        "report": {"duration": 9}, "data": {"actions": [[0]]},
    }


def git_state(commit, message="feat: x\n\nStratégie: y", dirty=False):
    return {"commit": commit, "committed_at": 1, "subject": message.splitlines()[0],
            "message": message, "dirty": dirty, "dirty_files": []}


class PublicationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.data = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def publish(self, commit, when, account="me", **kwargs):
        return FightArchive.record_publication(
            self.data, account, git_state(commit, **kwargs), "ab" * 20,
            {"created": 0, "updated": 1}, now=when
        )

    def test_same_version_is_not_recorded_twice(self):
        self.assertIsNotNone(self.publish("a" * 40, 100))
        self.assertIsNone(self.publish("a" * 40, 200))
        self.assertEqual(len(FightArchive.load_publications(self.data)), 1)

    def test_versions_are_numbered_from_one_and_a_commit_keeps_its_number_on_every_account(self):
        # Une publication d'avant la numérotation (sans « number ») n'est pas renumérotée : la première numérotée est la 1.
        FightArchive._write_json(os.path.join(self.data, FightArchive.PUBLICATIONS_FILE),
                                 [{"id": "0000000", "account": "me", "published_at": 10, "commit": "0" * 40}])
        self.assertEqual(self.publish("a" * 40, 100)["number"], 1)
        self.assertEqual(self.publish("a" * 40, 101, account="other")["number"], 1)
        self.assertEqual(self.publish("b" * 40, 200)["number"], 2)
        self.assertEqual(self.publish("c" * 40, 300, account="other")["number"], 3)
        self.assertEqual(FightArchive.version_number(self.data, "b" * 40), 2)
        self.assertIsNone(FightArchive.version_number(self.data, "0" * 40))
        self.assertIsNone(FightArchive.version_number(self.data, None))

    def test_dirty_version_id_depends_on_sources(self):
        clean = FightArchive.build_version_id(git_state("a" * 40), "11" * 20)
        dirty = FightArchive.build_version_id(git_state("a" * 40, dirty=True), "11" * 20)
        other = FightArchive.build_version_id(git_state("a" * 40, dirty=True), "22" * 20)
        self.assertEqual(clean, "aaaaaaa")
        self.assertNotEqual(dirty, other)
        self.assertTrue(dirty.startswith("aaaaaaa-dirty-"))

    def test_fight_belongs_to_latest_publication_before_it(self):
        self.publish("a" * 40, 100)
        self.publish("b" * 40, 200)
        self.publish("c" * 40, 150, account="other")
        publications = FightArchive.load_publications(self.data)
        self.assertIsNone(FightArchive.version_for_fight(publications, "me", 99))
        self.assertEqual(FightArchive.version_for_fight(publications, "me", 150)["id"], "aaaaaaa")
        self.assertEqual(FightArchive.version_for_fight(publications, "me", 200)["id"], "bbbbbbb")

    def test_strategy_section_detection(self):
        self.assertTrue(FightArchive.message_has_strategy_section("feat: a\n\nStratégie: seuil 30%"))
        self.assertTrue(FightArchive.message_has_strategy_section("fix: a\n\nStrategie: inchangé"))
        self.assertFalse(FightArchive.message_has_strategy_section("feat: a\n\nStratégie:"))
        self.assertFalse(FightArchive.message_has_strategy_section("feat: a"))

    def test_read_git_state_uses_last_commit_of_sources_and_ignores_other_files(self):
        repo = os.path.join(self.data, "repo")
        source = os.path.join(repo, "src")
        os.makedirs(os.path.join(source, "_oldLeekScript"))

        def git(*args):
            subprocess.run(["git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@t"]
                           + list(args), check=True, capture_output=True)

        git("init")
        with open(os.path.join(source, "a.ts"), "w") as handle:
            handle.write("1")
        git("add", ".")
        git("commit", "-m", "feat: code\n\nStratégie: seuil")
        with open(os.path.join(repo, "notes.md"), "w") as handle:
            handle.write("doc")
        git("add", ".")
        git("commit", "-m", "docs: notes")
        for name in ("notes.txt", os.path.join("_oldLeekScript", "old.leek")):
            with open(os.path.join(source, name), "w") as handle:
                handle.write("x")
        state = FightArchive.read_git_state(source)
        self.assertEqual(state["subject"], "feat: code")
        self.assertFalse(state["dirty"])

    def test_read_git_state_detects_message_and_dirty_sources(self):
        repo = os.path.join(self.data, "repo")
        os.makedirs(repo)

        def git(*args):
            subprocess.run(["git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@t"]
                           + list(args), check=True, capture_output=True)

        git("init")
        with open(os.path.join(repo, "a.ts"), "w") as handle:
            handle.write("1")
        git("add", ".")
        git("commit", "-m", "feat: sujet\n\nStratégie: corps")
        state = FightArchive.read_git_state(repo)
        self.assertEqual(state["subject"], "feat: sujet")
        self.assertIn("Stratégie: corps", state["message"])
        self.assertFalse(state["dirty"])
        with open(os.path.join(repo, "a.ts"), "w") as handle:
            handle.write("2")
        self.assertTrue(FightArchive.read_git_state(repo)["dirty"])
        self.assertIsNone(FightArchive.read_git_state(self.data)["commit"])

    def test_new_untracked_source_directory_is_dirty(self):
        repo = os.path.join(self.data, "repo")
        source = os.path.join(repo, "src")
        os.makedirs(source)

        def git(*args):
            subprocess.run(["git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@t"]
                           + list(args), check=True, capture_output=True)

        git("init")
        with open(os.path.join(source, "base.ts"), "w", encoding="utf-8") as handle:
            handle.write("base")
        git("add", ".")
        git("commit", "-m", "feat: base")
        self.assertFalse(FightArchive.read_git_state(source)["dirty"])

        os.makedirs(os.path.join(source, "new", "nested"))
        with open(os.path.join(source, "new", "nested", "ai.ts"), "w", encoding="utf-8") as handle:
            handle.write("new AI")
        state = FightArchive.read_git_state(source)
        self.assertTrue(state["dirty"])
        self.assertTrue(any(path.replace("\\", "/").endswith("new/nested/ai.ts")
                            for path in state["dirty_files"]))
        self.assertIn("-dirty-", FightArchive.build_version_id(state, "ab" * 20))


def store(data, fight, account, farmer_id, logs=None, legacy=False):
    """One account's copy of a fight in the folder that HqCopy.py fills (layout of FightArchive)."""
    meta = {"fight_id": fight["id"], "date": fight["date"], "account": account,
            "farmer_id": farmer_id, "fetched_at": fight["date"] + 100, "logs_status": "ok"}
    if legacy:
        del meta["farmer_id"]
    folder = (os.path.join(FightArchive.fights_folder(data), str(fight["id"])) if legacy
              else FightArchive.fight_folder_in(FightArchive.fights_folder(data), fight["id"], farmer_id, account))
    FightArchive.write_fight_files(folder, fight, logs if logs is not None else {"1": ["log " + account]}, meta)
    return folder


class FightCopyTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.data = self.tmp.name
        environ = patch.dict(os.environ)
        environ.start()
        os.environ.pop("KASSBI_FIGHTS", None)
        self.addCleanup(environ.stop)

    def tearDown(self):
        self.tmp.cleanup()

    def publish(self, account, commit, when, retention=FightArchive.DEFAULT_RETENTION):
        return FightArchive.record_publication(
            self.data, account, git_state(commit), "ab" * 20, {}, now=when, retention=retention)

    def test_default_retention_is_1000_publications(self):
        self.assertEqual(FightArchive.DEFAULT_RETENTION, 1000)

    def test_retention_keeps_last_ten_publications_and_never_removes_a_fight(self):
        store(self.data, make_fight(1, 1150), "me", 7)
        for index in range(12):
            self.publish("me", ("%07x" % (index + 1)).ljust(40, "0"), 1000 + index * 100, retention=10)
        publications = FightArchive.load_publications(self.data)
        self.assertEqual(len(publications), 10)
        self.assertEqual(publications[0]["published_at"], 1200)
        self.assertEqual([meta["fight_id"] for meta in FightArchive.list_archived_fights(self.data)], [1])

    def test_fights_are_read_in_the_hq_copy_folder_or_in_kassbi_fights(self):
        store(self.data, make_fight(10, 500), "me", 7)
        self.assertTrue(os.path.isfile(os.path.join(self.data, "hq-fights", "10", "meta.json")))
        with tempfile.TemporaryDirectory() as other:
            os.environ["KASSBI_FIGHTS"] = other
            self.assertEqual(FightArchive.list_archived_fights(self.data), [])

    def test_export_groups_fights_by_version_with_outcome(self):
        self.publish("me", "a" * 40, 100)
        store(self.data, make_fight(10, 500, winner=1), "me", 7, {"1": ["turn 1 log 10"]})
        store(self.data, make_fight(11, 50, winner=2), "me", 7)
        exported = FightArchive.export_for_analysis(self.data)
        self.assertEqual({key: count for key, (_, count) in exported.items()},
                         {"aaaaaaa": 1, "unknown-version": 1})
        with open(exported["aaaaaaa"][0], encoding="utf-8") as handle:
            content = json.load(handle)
        self.assertEqual(content["version"]["message"], "feat: x\n\nStratégie: y")
        entry = content["fights"][0]
        self.assertEqual(entry["outcome"], "win")
        self.assertEqual(entry["debug_logs"], {"1": ["turn 1 log 10"]})
        self.assertNotIn("data", entry["fight"])
        self.assertEqual(FightArchive.export_for_analysis(self.data, "zzz"), {})

    def test_shared_fight_is_exported_for_each_account(self):
        self.publish("first", "a" * 40, 100)
        self.publish("second", "b" * 40, 100)
        fight = make_fight(10, 500, winner=1)
        first = store(self.data, fight, "first", 7)
        second = store(self.data, fight, "second", 8)
        self.assertEqual([os.path.basename(first), os.path.basename(second)], ["10", "10--8"])
        exported = FightArchive.export_for_analysis(self.data)
        entries = {}
        for path, _ in exported.values():
            with open(path, encoding="utf-8") as handle:
                for entry in json.load(handle)["fights"]:
                    entries[entry["account"]] = entry
        for account, commit, outcome in (("first", "a" * 40, "win"), ("second", "b" * 40, "loss")):
            entry = entries[account]
            self.assertEqual(entry["publication"]["commit"], commit)
            self.assertEqual((entry["fight_id"], entry["outcome"]), (10, outcome))
            self.assertEqual(entry["debug_logs"], {"1": ["log " + account]})

    def test_legacy_copy_without_farmer_id_is_exported_without_outcome(self):
        self.publish("first", "a" * 40, 100)
        store(self.data, make_fight(10, 500), "first", 7, legacy=True)
        with open(FightArchive.export_for_analysis(self.data)["aaaaaaa"][0], encoding="utf-8") as handle:
            entry = json.load(handle)["fights"][0]
        self.assertEqual((entry["account"], entry["publication"]["account"]), ("first", "first"))
        self.assertIsNone(entry["outcome"])

    def test_same_commit_exports_each_account_with_its_own_publication(self):
        commit = "a" * 40
        for account, when in (("first", 100), ("second", 200)):
            self.publish(account, commit, when)
        store(self.data, make_fight(10, 500), "first", 7)
        store(self.data, make_fight(11, 500), "second", 8)
        exported = FightArchive.export_for_analysis(self.data)
        self.assertEqual(set(exported), {"aaaaaaa"})
        path, count = exported["aaaaaaa"]
        self.assertEqual(count, 2)
        with open(path, encoding="utf-8") as handle:
            content = json.load(handle)
        self.assertIsNone(content["version"])
        publications = {publication["account"]: publication for publication in content["publications"]}
        entries = {entry["account"]: entry for entry in content["fights"]}
        for account, when, fight_id in (("first", 100, 10), ("second", 200, 11)):
            self.assertEqual(publications[account]["published_at"], when)
            self.assertEqual(entries[account]["fight_id"], fight_id)
            self.assertEqual(entries[account]["publication"], publications[account])


if __name__ == "__main__":
    unittest.main()
