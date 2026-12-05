"""Copy of the fights from the HQ export into the archive layout (HqCopy.py), on frozen responses: no network."""
import json
import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import FightArchive
import HqCopy

KASSBI, KASSBINETTE = 98285, 17875


def journal(farmer, text):
    """logs.json of the archive for one farmer: {farmer: {action index: [[entity, type, text]]}}."""
    return {str(farmer): {"1": [[0, 1, text]]}}


def hq_fight(fight_id, farmers, accounts, logs, status="ok", fetched_at="2026-12-04T17:51:37.465Z"):
    """One entry of `?fights=`: logs[farmer] is the whole logs.json of the archive (one level more)."""
    return {
        "id": fight_id,
        "fight": {"id": fight_id, "date": 1796404845, "status": 2, "winner": 1, "views": 2,
                  "data": {"leeks": [], "actions": [[0]]}},
        "logs": logs,
        "meta": {"fight_id": fight_id, "date": 1796404845, "farmer_ids": farmers, "accounts": accounts,
                 "fetched_at": fetched_at, "logs_status": status},
        "version": {"number": 8, "commit": "a428f29", "title": "wrong since version 9"},
    }


FIGHTS = {
    10: hq_fight(10, [KASSBI], ["Kassbi"], {str(KASSBI): journal(KASSBI, "Version : 9 (38834d2)")}),
    # Two of our accounts in one fight: HQ lists Kassbinette first, the archive files the primary account under <id>.
    11: hq_fight(11, [KASSBINETTE, KASSBI], ["Kassbinette", "Kassbi"],
                 {str(KASSBINETTE): journal(KASSBINETTE, "bulb"), str(KASSBI): journal(KASSBI, "book")}),
    # Fetched without a journal (recent fight): skipped and counted, nothing written.
    12: hq_fight(12, [], [], {}, status="absent"),
}
LISTING = {"truncated": False, "fights": [
    {"id": 10, "date": 1796404845, "type": 0, "context": 2, "logsFarmers": [KASSBI], "version": None},
    {"id": 11, "date": 1796404900, "type": 0, "context": 2, "logsFarmers": [KASSBINETTE, KASSBI], "version": None},
    {"id": 12, "date": 1796405000, "type": 0, "context": 2, "logsFarmers": [KASSBI], "version": None},
    {"id": 13, "date": 1796405100, "type": 1, "context": 2, "logsFarmers": [], "version": None},
]}


class FakeExport:
    """GET of the export: `?list=1`, then `?fights=a,b` (5 at most). `failures` network errors come first."""

    def __init__(self, failures=0):
        self.calls = []
        self.failures = failures

    def __call__(self, params):
        self.calls.append(dict(params))
        if self.failures > 0:
            self.failures -= 1
            raise OSError("connection reset")
        if params.get("list") == "1":
            return LISTING
        ids = [int(value) for value in params["fights"].split(",")]
        assert len(ids) <= HqCopy.BATCH
        return {"fights": [FIGHTS[i] for i in ids if i in FIGHTS]}


def read(folder, name):
    with open(os.path.join(folder, name), encoding="utf-8") as infile:
        return json.load(infile)


class ConversionTests(unittest.TestCase):
    def test_logs_and_meta_take_the_archive_format(self):
        copies = HqCopy.archive_copies(FIGHTS[10])
        self.assertEqual(len(copies), 1)
        farmer, account, fight, logs, meta = copies[0]
        self.assertEqual((farmer, account), (KASSBI, "Kassbi"))
        self.assertEqual(logs, journal(KASSBI, "Version : 9 (38834d2)"), "logs[farmer] is the whole logs.json")
        self.assertEqual(meta, {"fight_id": 10, "date": 1796404845, "account": "Kassbi", "farmer_id": KASSBI,
                                "fetched_at": 1796406697, "logs_status": "ok"})
        self.assertIs(fight, FIGHTS[10]["fight"])

    def test_a_test_fight_is_marked_in_meta(self):
        marked = dict(FIGHTS[10], test=True)
        self.assertIs(HqCopy.archive_copies(marked)[0][4].get("test"), True, "mark of the HQ export")
        by_context = dict(FIGHTS[10], fight=dict(FIGHTS[10]["fight"], context=0))
        self.assertIs(HqCopy.archive_copies(by_context)[0][4].get("test"), True, "context 0: test fight of Leek Wars")
        self.assertNotIn("test", HqCopy.archive_copies(FIGHTS[10])[0][4])

    def test_second_account_comes_after_the_primary_one(self):
        copies = HqCopy.archive_copies(FIGHTS[11], primary=KASSBI)
        self.assertEqual([(c[0], c[1]) for c in copies], [(KASSBI, "Kassbi"), (KASSBINETTE, "Kassbinette")])
        self.assertEqual(copies[1][3], journal(KASSBINETTE, "bulb"))
        self.assertEqual(copies[1][4]["farmer_id"], KASSBINETTE)

    def test_a_fight_without_journal_gives_no_copy(self):
        self.assertEqual(HqCopy.archive_copies(FIGHTS[12]), [])
        missing = hq_fight(14, [KASSBI], ["Kassbi"], {})
        self.assertEqual(HqCopy.archive_copies(missing), [], "an account listed without its logs is not copied")

    def test_since_reads_a_date_or_seconds(self):
        self.assertEqual(HqCopy.parse_since("2026-12-04"), 1796342400)
        self.assertEqual(HqCopy.parse_since("1796342400"), 1796342400)


class PullTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.folder = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def pull(self, export, **options):
        return HqCopy.pull(export, self.folder, sleep=lambda seconds: None, **options)

    def test_copy_has_the_archive_layout_and_skips_fights_without_journal(self):
        export = FakeExport()
        stats = self.pull(export)
        self.assertEqual(sorted(os.listdir(self.folder)), ["10", "11", "11--17875"])
        self.assertEqual(read(os.path.join(self.folder, "11"), "meta.json")["account"], "Kassbi")
        self.assertEqual(read(os.path.join(self.folder, "11--17875"), "logs.json"), journal(KASSBINETTE, "bulb"))
        self.assertEqual(read(os.path.join(self.folder, "10"), "fight.json"), FIGHTS[10]["fight"])
        self.assertEqual((stats["copied"], stats["without_logs"], stats["present"]), (3, 2, 0))
        # 13 has no journal in the listing: never fetched.
        self.assertEqual(export.calls[1:], [{"fights": "10,11,12"}])
        self.assertEqual([m["fight_id"] for m in FightArchive.list_archived_fights_in(self.folder)], [10, 11, 11])

    def test_second_run_writes_only_what_is_missing(self):
        self.pull(FakeExport())
        export = FakeExport()
        stats = self.pull(export)
        self.assertEqual(export.calls[1:], [{"fights": "12"}], "only the fight still without journal is asked again")
        self.assertEqual((stats["copied"], stats["present"]), (0, 3))

    def test_filters_by_ids_and_date(self):
        export = FakeExport()
        stats = self.pull(export, ids=[11, 99])
        self.assertEqual(export.calls[1:], [{"fights": "11"}])
        self.assertEqual(stats["absent"], [99], "an id HQ does not list is reported")
        export = FakeExport()
        self.pull(export, since=1796404900)
        self.assertEqual(export.calls[1:], [{"fights": "12"}], "11 is copied already, 10 is older")

    def test_network_error_is_retried(self):
        export = FakeExport(failures=2)
        stats = self.pull(export, ids=[10])
        self.assertEqual(stats["copied"], 1)
        self.assertFalse(stats["interrupted"])

    def test_persistent_network_error_stops_and_keeps_what_was_written(self):
        export = FakeExport(failures=1 + HqCopy.RETRIES)
        stats = self.pull(export)
        self.assertTrue(stats["interrupted"])
        self.assertEqual(os.listdir(self.folder), [])

    def test_batches_of_five(self):
        listing = {"truncated": False, "fights": [
            {"id": i, "date": 1, "logsFarmers": [KASSBI]} for i in range(20, 32)]}
        calls = []

        def export(params):
            calls.append(params)
            if params.get("list") == "1":
                return listing
            return {"fights": [hq_fight(int(i), [KASSBI], ["Kassbi"], {str(KASSBI): journal(KASSBI, "x")})
                               for i in params["fights"].split(",")]}
        stats = self.pull(export)
        self.assertEqual([len(c["fights"].split(",")) for c in calls[1:]], [5, 5, 2])
        self.assertEqual(stats["copied"], 12)

    def test_listing_follows_next_pages(self):
        pages = {None: {"truncated": False, "next": "21", "fights": [{"id": 20, "date": 1, "logsFarmers": [KASSBI]},
                                                                   {"id": 21, "date": 1, "logsFarmers": [KASSBI]}]},
                 "21": {"truncated": False, "fights": [{"id": 22, "date": 1, "logsFarmers": [KASSBI]}]}}
        calls = []

        def export(params):
            calls.append(dict(params))
            if params.get("list") == "1":
                return pages[params.get("after")]
            return {"fights": [hq_fight(int(i), [KASSBI], ["Kassbi"], {str(KASSBI): journal(KASSBI, "x")})
                               for i in params["fights"].split(",")]}
        stats = self.pull(export)
        self.assertEqual(calls[:2], [{"list": "1"}, {"list": "1", "after": "21"}], "`next` is passed back as `after`")
        self.assertEqual((stats["listed"], stats["copied"]), (3, 3))


class FolderTests(unittest.TestCase):
    def test_kassbi_fights_replaces_the_default_copy_folder(self):
        self.assertEqual(FightArchive.fights_folder("data", {}), os.path.join("data", "hq-fights"))
        self.assertEqual(FightArchive.fights_folder("data", {"KASSBI_FIGHTS": "copy"}), os.path.abspath("copy"))
        self.assertEqual(HqCopy.target_folder({"KASSBI_FIGHTS": "copy"}), os.path.abspath("copy"))
        self.assertEqual(os.path.basename(HqCopy.target_folder({})), "hq-fights")


if __name__ == "__main__":
    unittest.main()
