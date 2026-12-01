import os
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import FightArchive
import Garden
from LWApi import LWApi
from test_garden_deploy import FakeApi as DeployFakeApi


def write(folder, name, content):
    with open(os.path.join(folder, name), "w", encoding="utf-8") as handle:
        handle.write(content)


def git_state(commit="a" * 40, message="feat: x\n\nStratégie: seuil 30 %", dirty=False):
    return {"commit": commit, "committed_at": 1, "subject": message.splitlines()[0],
            "message": message, "dirty": dirty, "dirty_files": []}


class DeploySummaryTests(unittest.TestCase):
    def test_summary_counts_and_source_hash_follow_the_deployed_content(self):
        with tempfile.TemporaryDirectory() as root:
            write(root, "a.ts", "one")
            write(root, "b.leek", "two")
            first = Garden.deploy_local_ais(DeployFakeApi(), root)
            self.assertEqual((first["created"], first["updated"]), (2, 0))
            self.assertEqual((first["deleted_files"], first["deleted_folders"]), (0, 0))

            again = Garden.deploy_local_ais(DeployFakeApi(), root)
            self.assertEqual(again["source_hash"], first["source_hash"])

            write(root, "a.ts", "changed")
            changed = Garden.deploy_local_ais(DeployFakeApi(), root)
            self.assertNotEqual(changed["source_hash"], first["source_hash"])

    def test_summary_reports_updates_and_remote_deletions(self):
        with tempfile.TemporaryDirectory() as root:
            write(root, "main.ts", "new")
            api = DeployFakeApi(
                folders=["Old"],
                ais=[{"path": "main.ts"}, {"path": "Old/ai"}],
                codes={"main.ts": "old", "Old/ai": "x"},
            )
            summary = Garden.deploy_local_ais(api, root, lambda files, folders: True)
            self.assertEqual(
                (summary["created"], summary["updated"],
                 summary["deleted_files"], summary["deleted_folders"]),
                (0, 1, 1, 1))


class PushAllAisCallbackTests(unittest.TestCase):
    def test_on_published_is_called_per_secondary_and_stays_optional(self):
        class SecondaryApi(DeployFakeApi):
            def __init__(self):
                super().__init__()
                self.login = None

            def connect(self, username, password):
                self.login = username
                return True

            def get_farmer_self(self):
                return {"farmer": {"login": self.login}}

        secondaries = [{"username": "s1", "password": "x"}, {"username": "s2", "password": "x"}]
        with tempfile.TemporaryDirectory() as root:
            write(root, "a.ts", "one")
            Garden.push_all_ais(SecondaryApi(), secondaries, root)  # legacy call signature
            calls = []
            Garden.push_all_ais(SecondaryApi(), secondaries, root,
                                on_published=lambda login, summary: calls.append((login, summary)))
        self.assertEqual([login for login, _ in calls], ["s1", "s2"])
        self.assertTrue(all(summary["source_hash"] for _, summary in calls))


class GardenRecordPublicationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.config = {"AIs_folder": self.tmp.name, "data_folder": os.path.join(self.tmp.name, "data")}
        self.summary = {"created": 0, "updated": 1, "deleted_files": 0,
                        "deleted_folders": 0, "source_hash": "ab" * 20}

    def tearDown(self):
        self.tmp.cleanup()

    def record(self, summary, state=None):
        with patch.object(FightArchive, "read_git_state", return_value=state or git_state()):
            return Garden.record_publication(self.config, "me", summary)

    def test_nothing_changed_or_no_summary_records_nothing(self):
        unchanged = dict(self.summary, updated=0)
        self.assertIsNone(self.record(unchanged))
        self.assertIsNone(self.record(None))
        self.assertEqual(FightArchive.load_publications(self.config["data_folder"]), [])

    def test_changed_push_is_recorded_once_and_honours_retention_setting(self):
        record = self.record(self.summary)
        self.assertEqual(record["id"], "aaaaaaa")
        self.assertTrue(record["has_strategy_section"])
        self.assertIsNone(self.record(self.summary))
        self.assertEqual(Garden.retention_versions(self.config), FightArchive.DEFAULT_RETENTION)
        self.assertEqual(Garden.retention_versions({"retention_versions": 3}), 3)

    def test_dirty_sources_get_a_content_bound_version_id(self):
        record = self.record(self.summary, git_state(dirty=True))
        self.assertEqual(record["id"], "aaaaaaa-dirty-" + ("ab" * 20)[:6])
        self.assertTrue(record["dirty"])

    def test_storage_failure_does_not_break_the_push_flow(self):
        with patch.object(FightArchive, "record_publication", side_effect=OSError("disk full")):
            self.assertIsNone(self.record(self.summary))


class UnattendedApi(DeployFakeApi):
    def connect_with_api_key(self, api_key):
        return api_key == "key"

    def connect(self, login, password):
        return (login, password) == ("me", "secret")

    def get_farmer_self(self):
        return {"farmer": {"login": "me"}}


class UnattendedPushTests(unittest.TestCase):
    def push(self, state, api, key="key"):
        with tempfile.TemporaryDirectory() as root:
            write(root, "main.ts", "code")
            config = {"AIs_folder": root, "accounts": [], "data_folder": os.path.join(root, "data")}
            with patch.object(FightArchive, "read_git_state", return_value=state), \
                    patch("builtins.input", side_effect=AssertionError("prompted")):
                code = Garden.push_unattended(api, {"LEEKWARS_API_KEY": key}, config)
            return code, FightArchive.load_publications(config["data_folder"])

    def test_clean_sources_are_deployed_and_recorded_without_prompt_or_deletion(self):
        api = UnattendedApi(ais=[{"path": "old"}, {"path": "main.ts"}],
                            codes={"old": "x", "main.ts": "previous"})
        code, publications = self.push(git_state(), api)
        self.assertEqual(code, 0)
        self.assertEqual([record["commit"] for record in publications], ["a" * 40])
        self.assertEqual((api.codes["old"], api.codes["main.ts"]), ("x", "code"))

    def test_api_key_push_writes_nothing_when_an_ai_would_have_to_be_created(self):
        with tempfile.TemporaryDirectory() as root:
            write(root, "main.ts", "code")
            write(root, "new.ts", "code")
            config = {"AIs_folder": root, "accounts": [], "data_folder": os.path.join(root, "data")}
            api = UnattendedApi(ais=[{"path": "main.ts"}], codes={"main.ts": "previous"})
            with patch.object(FightArchive, "read_git_state", return_value=git_state()):
                code = Garden.push_unattended(api, {"LEEKWARS_API_KEY": "key"}, config)
        self.assertEqual((code, api.codes, api.created_ais), (1, {"main.ts": "previous"}, []))

    def push_env(self, environ, remote=("main.ts", "old.ts")):
        with tempfile.TemporaryDirectory() as root:
            write(root, "main.ts", "code")
            write(root, "new.ts", "code")
            config = {"AIs_folder": root, "accounts": [], "data_folder": os.path.join(root, "data")}
            api = UnattendedApi(ais=[{"path": path} for path in remote],
                                codes={path: "previous" for path in remote})
            with patch.object(FightArchive, "read_git_state", return_value=git_state()):
                code = Garden.push_unattended(api, environ, config)
        return code, api

    def test_login_push_creates_missing_ais_and_keeps_remote_only_ones_by_default(self):
        code, api = self.push_env({"LEEKWARS_LOGIN": "me", "LEEKWARS_PASSWORD": "secret",
                                   "LEEKWARS_API_KEY": "key"})
        self.assertEqual((code, api.created_ais[0], api.deleted_ais, api.codes["main.ts"]),
                         (0, ("", "new.ts", 4), [], "code"))

    def test_login_push_trashes_remote_only_ais_only_on_request(self):
        code, api = self.push_env({"LEEKWARS_LOGIN": "me", "LEEKWARS_PASSWORD": "secret",
                                   "LEEKWARS_DELETE_REMOTE_ONLY": "true"})
        self.assertEqual((code, api.deleted_ais), (0, ["old.ts"]))

    def test_api_key_push_never_deletes_even_on_request(self):
        code, api = self.push_env({"LEEKWARS_API_KEY": "key", "LEEKWARS_DELETE_REMOTE_ONLY": "true"},
                                  remote=("main.ts", "new.ts", "old.ts"))
        self.assertEqual((code, api.deleted_ais), (0, []))

    def test_refused_login_does_not_fall_back_to_the_api_key(self):
        code, api = self.push_env({"LEEKWARS_LOGIN": "me", "LEEKWARS_PASSWORD": "wrong",
                                   "LEEKWARS_API_KEY": "key"})
        self.assertEqual((code, api.codes["main.ts"]), (2, "previous"))

    def test_refusals_deploy_nothing(self):
        for state, key, expected in ((git_state(dirty=True), "key", 3), (git_state(), "", 2),
                                     (git_state(), "wrong", 2)):
            api = UnattendedApi()
            code, publications = self.push(state, api, key)
            self.assertEqual((code, publications, api.codes), (expected, [], {}))


class ExtraAccountApi(UnattendedApi):
    """Fake session whose login is whatever it connected with; `down` logins are refused."""
    down = ()

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.login = None

    def connect(self, login, password):
        self.login = login
        return password == "pw" and login not in self.down

    def get_farmer_self(self):
        return {"farmer": {"login": self.login, "id": 9}}


class ExtraAccountsTests(unittest.TestCase):
    SECRET = '[{"login": "a", "password": "pw"}, {"login": "b", "password": "pw"}]'

    def test_secret_parsing(self):
        self.assertEqual(Garden.extra_accounts({}), [])
        self.assertEqual(Garden.extra_accounts({"LEEKWARS_ACCOUNTS": "  "}), [])
        self.assertEqual(Garden.extra_accounts({"LEEKWARS_ACCOUNTS": self.SECRET}),
                         [("a", "pw"), ("b", "pw")])
        for bad in ("{oops hunter2", '{"login": "a"}', '[{"login": "a"}]', '[{"login": "", "password": "hunter2"}]'):
            with self.assertRaises(ValueError) as caught:
                Garden.extra_accounts({"LEEKWARS_ACCOUNTS": bad})
            self.assertNotIn("hunter2", str(caught.exception))

    def test_passwords_are_masked_in_github_actions(self):
        with patch("builtins.print") as printed:
            Garden.extra_accounts({"LEEKWARS_ACCOUNTS": self.SECRET, "GITHUB_ACTIONS": "true"})
        self.assertIn("::add-mask::pw", [call.args[0] for call in printed.call_args_list])

    def push(self, accounts, down=(), remote=("main.ts", "old.ts"), primary_login="me"):
        apis = {}

        class Api(ExtraAccountApi):
            pass

        Api.down = down

        def factory():
            api = Api(ais=[{"path": path} for path in remote], codes={path: "previous" for path in remote})
            apis.setdefault("all", []).append(api)
            return api

        with tempfile.TemporaryDirectory() as root:
            write(root, "main.ts", "code")
            config = {"AIs_folder": root, "accounts": [], "data_folder": os.path.join(root, "data")}
            primary = UnattendedApi(ais=[{"path": path} for path in remote],
                                    codes={path: "previous" for path in remote})
            environ = {"LEEKWARS_LOGIN": "me", "LEEKWARS_PASSWORD": "secret",
                       "LEEKWARS_DELETE_REMOTE_ONLY": "true", "LEEKWARS_ACCOUNTS": accounts}
            with patch.object(FightArchive, "read_git_state", return_value=git_state()):
                code = Garden.push_unattended(primary, environ, config, api_factory=factory)
            publications = FightArchive.load_publications(config["data_folder"])
        return code, primary, apis.get("all", []), publications

    def test_every_account_gets_the_same_code_and_only_the_primary_may_delete(self):
        code, primary, extras, publications = self.push(self.SECRET)
        self.assertEqual(code, 0)
        self.assertEqual(primary.deleted_ais, ["old.ts"])
        self.assertEqual([(api.login, api.codes["main.ts"], api.deleted_ais) for api in extras],
                         [("a", "code", []), ("b", "code", [])])
        self.assertEqual({record["account"] for record in publications}, {"me", "a", "b"})

    def test_a_failing_account_does_not_stop_the_others_but_fails_the_run(self):
        code, _, extras, publications = self.push(self.SECRET, down=("a",))
        self.assertEqual(code, 1)
        self.assertEqual([api.login for api in extras if api.codes["main.ts"] == "code"], ["b"])
        self.assertEqual({record["account"] for record in publications}, {"me", "b"})

    def test_a_deployment_error_on_one_account_does_not_stop_the_others(self):
        class Broken(ExtraAccountApi):
            def get_ai_tree(self):
                if self.login == "a":
                    raise RuntimeError("boom")
                return super().get_ai_tree()

        with tempfile.TemporaryDirectory() as root:
            write(root, "main.ts", "code")
            config = {"AIs_folder": root, "accounts": [], "data_folder": os.path.join(root, "data")}
            created = []

            def factory():
                created.append(Broken(ais=[{"path": "main.ts"}], codes={"main.ts": "previous"}))
                return created[-1]

            with patch.object(FightArchive, "read_git_state", return_value=git_state()):
                code = Garden.push_unattended(
                    UnattendedApi(ais=[{"path": "main.ts"}], codes={"main.ts": "previous"}),
                    {"LEEKWARS_API_KEY": "key", "LEEKWARS_ACCOUNTS": self.SECRET}, config, factory)
        self.assertEqual((code, [api.codes["main.ts"] for api in created]), (1, ["previous", "code"]))

    def test_invalid_secret_deploys_nothing_and_exits_2(self):
        code, primary, extras, _ = self.push("not json")
        self.assertEqual((code, primary.codes["main.ts"], extras), (2, "previous", []))

    def test_extra_accounts_still_served_when_the_primary_is_refused(self):
        with tempfile.TemporaryDirectory() as root:
            write(root, "main.ts", "code")
            config = {"AIs_folder": root, "accounts": [], "data_folder": os.path.join(root, "data")}
            created = []

            def factory():
                created.append(ExtraAccountApi(ais=[{"path": "main.ts"}], codes={"main.ts": "previous"}))
                return created[-1]

            with patch.object(FightArchive, "read_git_state", return_value=git_state()):
                code = Garden.push_unattended(
                    UnattendedApi(), {"LEEKWARS_LOGIN": "me", "LEEKWARS_PASSWORD": "wrong",
                                      "LEEKWARS_ACCOUNTS": self.SECRET}, config, factory)
        self.assertEqual((code, [api.codes["main.ts"] for api in created]), (2, ["code", "code"]))

    def test_archive_covers_every_account_and_exports_once(self):
        class Response:
            ok = True

            def __init__(self, payload):
                self.payload = payload

            def json(self):
                return self.payload

        class Api(ExtraAccountApi):
            def get_farmer_history(self, farmer_id):
                if self.login == "a":
                    raise RuntimeError("down")
                return Response({"fights": [{"id": 5 if self.login in (None, "me") else 6}]})

            def get_fight(self, fight_id):
                mine = "7" if fight_id == 5 else "9"
                return Response({"id": fight_id, "date": 200, "status": 2, "winner": 1,
                                 "farmers1": {mine: {}}, "farmers2": {"8": {}}})

            def get_fight_logs(self, fight_id):
                return Response({"logs": {"1": ["Operations: 10/100 (10.0%)"]}})

            def get_farmer_self(self):
                return {"farmer": {"login": self.login or "me", "id": 7 if self.login in (None, "me") else 9}}

        with tempfile.TemporaryDirectory() as root:
            config = {"AIs_folder": root, "accounts": [], "data_folder": os.path.join(root, "data")}
            with patch.object(Garden, "refresh_analysis_files") as refresh:
                code = Garden.archive_unattended(
                    Api(), {"LEEKWARS_API_KEY": "key", "LEEKWARS_ACCOUNTS": self.SECRET}, config, Api)
            fights = sorted(os.listdir(os.path.join(config["data_folder"], "fights")))
        self.assertEqual((code, fights, refresh.call_count), (1, ["5", "6"], 1))


class UnattendedArchiveTests(unittest.TestCase):
    def test_archive_exports_and_summarises_in_one_run_and_needs_credentials(self):
        class Response:
            ok = True

            def __init__(self, payload):
                self.payload = payload

            def json(self):
                return self.payload

        class Api(UnattendedApi):
            def get_farmer_self(self):
                return {"farmer": {"login": "me", "id": 7}}

            def get_farmer_history(self, farmer_id):
                return Response({"fights": [{"id": 5}]})

            def get_fight(self, fight_id):
                return Response({"id": 5, "date": 200, "status": 2, "winner": 1,
                                 "farmers1": {"7": {}}, "farmers2": {"8": {}}})

            def get_fight_logs(self, fight_id):
                return Response({"logs": {"1": ["Operations: 10/100 (10.0%)"]}})

        with tempfile.TemporaryDirectory() as root:
            config = {"AIs_folder": root, "accounts": [], "data_folder": os.path.join(root, "data")}
            with patch("builtins.input", side_effect=AssertionError("prompted")):
                self.assertEqual(Garden.archive_unattended(Api(), {}, config), 2)
                self.assertFalse(os.path.exists(config["data_folder"]))
                self.assertEqual(
                    Garden.archive_unattended(Api(), {"LEEKWARS_API_KEY": "key"}, config), 0)
            data = config["data_folder"]
            self.assertTrue(os.path.exists(os.path.join(data, "fights", "5", "logs.json")))
            self.assertEqual(os.listdir(os.path.join(data, "exports")), ["unknown-version.json"])
            with open(os.path.join(data, "resume.md"), encoding="utf-8") as infile:
                self.assertIn("1 victoires", infile.read())


class RemoteTreeErrorTests(unittest.TestCase):
    def test_error_response_is_reported_and_never_wipes_local_sources(self):
        class ErrorApi:
            def get_ai_tree(self):
                return {"error": "unauthorized"}

        with tempfile.TemporaryDirectory() as root:
            marker = os.path.join(root, "keep.ts")
            with open(marker, "w") as handle:
                handle.write("x")
            for action in (lambda: Garden.get_all_ais(ErrorApi(), root),
                           lambda: Garden.deploy_local_ais(ErrorApi(), root)):
                with self.assertRaisesRegex(RuntimeError, "unauthorized"):
                    action()
            self.assertTrue(os.path.exists(marker))


class RetentionBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.data = self.tmp.name

    def tearDown(self):
        self.tmp.cleanup()

    def publish(self, account, count, start=1000):
        for index in range(count):
            FightArchive.record_publication(
                self.data, account, git_state((account[0] + "%06x" % index).ljust(40, "0")),
                "ab" * 20, {}, now=start + index * 100, retention=10
            )

    def store_fight(self, fight_id, date, account):
        FightArchive._write_json(
            os.path.join(self.data, "fights", str(fight_id), "meta.json"),
            {"fight_id": fight_id, "date": date, "account": account, "logs_status": "ok"})

    def test_nine_publications_keep_everything_ten_start_pruning_at_the_oldest_kept(self):
        self.publish("me", 9)
        self.store_fight(1, 10, "me")
        self.assertEqual(FightArchive.prune(self.data, retention=10), {"publications": 0, "fights": 0})
        self.publish("me", 1, start=1900)
        self.assertEqual(len(FightArchive.load_publications(self.data)), 10)
        self.assertEqual(FightArchive.list_archived_fights(self.data), [])

    def test_fight_exactly_at_the_oldest_kept_publication_is_kept(self):
        self.publish("me", 12)  # kept: published_at 1200 .. 2100
        self.store_fight(1, 1199, "me")
        self.store_fight(2, 1200, "me")
        FightArchive.prune(self.data, retention=10)
        self.assertEqual([m["fight_id"] for m in FightArchive.list_archived_fights(self.data)], [2])

    def test_retention_is_per_account(self):
        self.publish("me", 12)
        self.publish("other", 2, start=500)
        self.store_fight(1, 600, "other")
        FightArchive.prune(self.data, retention=10)
        accounts = [p["account"] for p in FightArchive.load_publications(self.data)]
        self.assertEqual(accounts.count("me"), 10)
        self.assertEqual(accounts.count("other"), 2)
        self.assertEqual(len(FightArchive.list_archived_fights(self.data)), 1)


class FightOutcomeTests(unittest.TestCase):
    def test_outcome_from_the_farmer_point_of_view(self):
        fight = {"farmers1": {"7": {}}, "farmers2": {"8": {}}, "winner": 2}
        self.assertEqual(FightArchive.fight_outcome(fight, 8), "win")
        self.assertEqual(FightArchive.fight_outcome(fight, 7), "loss")
        self.assertEqual(FightArchive.fight_outcome(dict(fight, winner=0), 7), "draw")
        self.assertIsNone(FightArchive.fight_outcome(fight, 99))
        self.assertIsNone(FightArchive.fight_outcome(dict(fight, winner=None), 7))


class ApiEndpointTests(unittest.TestCase):
    def test_archive_endpoints_append_the_numeric_id_to_the_documented_paths(self):
        api = LWApi()
        requested = []

        class Response:
            ok = True

            def json(self):
                return {}

        session = api._LWApi__session
        with patch.object(session, "get", side_effect=lambda url, **kw: requested.append(url) or Response()):
            api.get_farmer_history("7")
            api.get_fight(123)
            api.get_fight_logs(123)
            with self.assertRaises(ValueError):
                api.get_fight("1/../2")
        root = api._LWApi__root_url
        self.assertEqual(requested, [
            root + "history/get-farmer-history/7",
            root + "fight/get/123",
            root + "fight/get-logs/123",
        ])


if __name__ == "__main__":
    unittest.main()
