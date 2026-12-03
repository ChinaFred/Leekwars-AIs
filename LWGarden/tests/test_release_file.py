import os
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import FightArchive
import Garden
import ReleaseFile
from test_garden_deploy import FakeApi, FakeResponse
from test_garden_publication import UnattendedApi, git_state, write

HEAD = {"commit": "b" * 40, "subject": "feat: x",
        "message": "feat: x\n\nStratégie: seuil 30 %\n*/ alert(1)\n\nCo-Authored-By: A <a@b>\n"
                   "Claude-Session: https://example.invalid/s"}


def git(folder, *args):
    subprocess.run(["git", "-C", folder, "-c", "user.name=t", "-c", "user.email=t@t",
                    "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false"] + list(args),
                   check=True, capture_output=True)


class ContentTests(unittest.TestCase):
    def test_content_is_comment_only_and_keeps_version_origin_and_strategy(self):
        state = git_state(message="feat: x\n\nPourquoi : détail\n- puce\nStratégie: seuil 30 %\n"
                                  "Tests: npm test\n*/ alert(1)\n\nCo-Authored-By: A <a@b>")
        content = ReleaseFile.build_content(HEAD, state, "master", "leek-1", "me", now=0)
        self.assertEqual(content.splitlines(), [
            "// @version:5.8",
            "// Généré par LWGarden à chaque PUSH : ne pas modifier. Seule la constante DEPLOYED_VERSION est lue par l'IA.",
            "//",
            "// Version : aaaaaaa — feat: x",
            "// Déployée le : 1970-01-01 00:00 UTC depuis master, tag leek-1",
            "// Stratégie : seuil 30 %",
            'export const DEPLOYED_VERSION = "aaaaaaa — feat: x"',
        ])

    def test_version_line_replaces_the_commit_subject(self):
        state = git_state(message="feat(livre): journalise x\n\nStratégie: aucun changement\n"
                                  "Version:   Le livre journalise le coût par niveau du faisceau  \nTests: npm test")
        content = ReleaseFile.build_content(HEAD, state, "master", "", "me", now=0)
        self.assertIn("// Version : aaaaaaa — Le livre journalise le coût par niveau du faisceau\n", content)
        self.assertIn('DEPLOYED_VERSION = "aaaaaaa — Le livre journalise le coût par niveau du faisceau"', content)
        self.assertNotIn("feat(livre)", content)

    def test_numbered_version_shows_its_number_then_its_commit(self):
        # Demande de l'éleveur (3 décembre 2026) : « version 1, version 2… » au lieu du seul commit, à partir de maintenant.
        state = git_state(message="feat: x\n\nVersion: Le livre tire plus\nStratégie: s")
        content = ReleaseFile.build_content(HEAD, state, "Master", "", "me", now=0, number=3)
        self.assertIn("// Version : 3 (aaaaaaa) — Le livre tire plus\n", content)
        self.assertIn('export const DEPLOYED_VERSION = "3 (aaaaaaa) — Le livre tire plus"', content)

    def test_content_flags_unknown_git_state_and_local_changes(self):
        content = ReleaseFile.build_content(
            {"commit": None, "subject": "", "message": ""},
            {"commit": None, "dirty": True, "dirty_files": ["Main/a.ts"]}, "", "", "me", now=0)
        self.assertIn("// Version : inconnue (git indisponible)", content)
        self.assertIn("depuis branche inconnue\n", content)
        self.assertIn("// Stratégie : non renseignée", content)
        self.assertIn('export const DEPLOYED_VERSION = "inconnue"', content)
        self.assertIn("// ATTENTION : sources modifiées localement, différentes de ce commit : Main/a.ts",
                      content)

    def test_branch_and_tag_come_from_git_then_from_the_ci_environment(self):
        with tempfile.TemporaryDirectory() as root:
            git(root, "init", "-q", "-b", "work")
            write(root, "a.ts", "x")
            git(root, "add", ".")
            git(root, "commit", "-q", "-m", "feat: first\n\nStratégie: aucune")
            git(root, "tag", "leek-9")
            self.assertEqual(ReleaseFile.read_branch(root, {}), "work")
            self.assertEqual(ReleaseFile.read_tag(root, {}), "leek-9")
            head = ReleaseFile.read_head(root)
            self.assertEqual(head["subject"], "feat: first")
            self.assertIn("Stratégie: aucune", head["message"])
            # CI checks a tag out: HEAD is detached, the remote branches name it.
            git(root, "update-ref", "refs/remotes/origin/feature", "HEAD")
            git(root, "update-ref", "refs/remotes/origin/master", "HEAD")
            git(root, "checkout", "-q", "--detach")
            self.assertEqual(ReleaseFile.read_branch(root, {}), "master, feature")
            self.assertEqual(ReleaseFile.read_branch(
                root, {"GITHUB_REF_TYPE": "branch", "GITHUB_REF_NAME": "dev"}), "dev")
            self.assertEqual(ReleaseFile.read_tag(
                root, {"GITHUB_REF_TYPE": "tag", "GITHUB_REF_NAME": "leek-ci"}), "leek-ci")
        self.assertEqual(ReleaseFile.read_head(root)["commit"], None)


class PublishTests(unittest.TestCase):
    def publish(self, api):
        with patch.object(ReleaseFile, "read_head", return_value=HEAD), \
                patch.object(FightArchive, "read_git_state", return_value=git_state()):
            return ReleaseFile.publish(api, ".", "me", {}, now=0)

    def test_file_is_created_once_then_only_rewritten(self):
        api = FakeApi()
        self.assertTrue(self.publish(api))
        self.assertTrue(self.publish(api))
        self.assertEqual(api.created_ais, [("", "DEPLOYED.ts", 4)])
        self.assertEqual([path for path, _ in api.writes], ["DEPLOYED.ts"] * 2)
        self.assertIn("// Version : aaaaaaa", api.codes["DEPLOYED.ts"])

    def test_hand_made_file_is_reused_whatever_its_case_or_extension(self):
        for existing in ("deployed.ts", "Deployed", "DEPLOYED.ts"):
            api = FakeApi(ais=[{"path": existing}, {"path": "Main/DEPLOYED.ts"}],
                          codes={existing: "", "Main/DEPLOYED.ts": "keep"})
            self.assertTrue(self.publish(api))
            self.assertEqual(api.created_ais, [])
            self.assertIn("// Version : aaaaaaa", api.codes[existing])
            self.assertEqual(api.codes["Main/DEPLOYED.ts"], "keep")
            with tempfile.TemporaryDirectory() as root:
                write(root, "main.ts", "code")
                offered = []
                Garden.deploy_local_ais(
                    api, root, lambda files, folders: offered.append(files) or False)
                self.assertEqual(offered, [["Main/DEPLOYED.ts"]])

    def test_number_comes_from_the_recorded_publication_of_the_commit(self):
        with tempfile.TemporaryDirectory() as data:
            FightArchive.record_publication(data, "me", git_state(), "ab" * 20, {"created": 0, "updated": 1}, now=1)
            api = FakeApi()
            with patch.object(ReleaseFile, "read_head", return_value=HEAD), \
                    patch.object(FightArchive, "read_git_state", return_value=git_state()):
                self.assertTrue(ReleaseFile.publish(api, ".", "me", {}, now=0, data_folder=data))
            self.assertIn("// Version : 1 (aaaaaaa)", api.codes["DEPLOYED.ts"])

    def test_refused_creation_or_write_is_reported_not_raised(self):
        class NoCreate(FakeApi):
            def create_ai(self, folder, name, version=4):
                return FakeResponse(ok=False, content="wrong_token")

        class NoWrite(FakeApi):
            def write_ai(self, path, code):
                return FakeResponse(ok=False, content="boom")

        class NoTree(FakeApi):
            def get_ai_tree(self):
                return {"error": "wrong_token"}

        for api in (NoCreate(), NoWrite(), NoTree()):
            self.assertFalse(self.publish(api))
            self.assertNotIn("DEPLOYED.ts", api.codes)


class GardenIntegrationTests(unittest.TestCase):
    def test_unattended_push_writes_the_release_file_and_keeps_its_exit_code(self):
        for api_class, expected in ((UnattendedApi, True), (None, False)):
            if api_class is None:
                class api_class(UnattendedApi):
                    def create_ai(self, folder, name, version=4):
                        if name == "DEPLOYED.ts":
                            return FakeResponse(ok=False, content="wrong_token")
                        return super().create_ai(folder, name, version)
            api = api_class(ais=[{"path": "main.ts"}], codes={"main.ts": "old"})
            with tempfile.TemporaryDirectory() as root:
                write(root, "main.ts", "code")
                config = {"AIs_folder": root, "accounts": [],
                          "data_folder": os.path.join(root, "data")}
                with patch.object(FightArchive, "read_git_state", return_value=git_state()), \
                        patch.object(ReleaseFile, "read_head", return_value=HEAD):
                    code = Garden.push_unattended(api, {"LEEKWARS_API_KEY": "key"}, config)
            self.assertEqual(code, 0)
            self.assertEqual("DEPLOYED.ts" in api.codes, expected)
            self.assertIn("main.ts", api.codes)

    def test_release_file_is_never_a_deletion_candidate_nor_pulled_as_a_source(self):
        with tempfile.TemporaryDirectory() as root:
            write(root, "main.ts", "code")
            api = FakeApi(ais=[{"path": "DEPLOYED.ts"}, {"path": "old.ts"}],
                          codes={"DEPLOYED.ts": "// x", "old.ts": "y"})
            offered = []
            summary = Garden.deploy_local_ais(
                api, root, lambda files, folders: offered.append(files) or True)
            self.assertEqual(offered, [["old.ts"]])
            self.assertEqual(summary["deleted_files"], 1)
            self.assertIn("DEPLOYED.ts", api.codes)
            Garden.get_all_ais(api, root)
            self.assertEqual(sorted(os.listdir(root)), ["main.ts"])


if __name__ == "__main__":
    unittest.main()
