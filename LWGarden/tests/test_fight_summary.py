import os
import sys
import tempfile
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "src"))

import FightArchive
import FightSummary


def setUpModule():
    """Fights are written under <data>/hq-fights: a KASSBI_FIGHTS of the shell must not redirect them."""
    os.environ.pop("KASSBI_FIGHTS", None)


class SummaryTests(unittest.TestCase):
    def test_summary_counts_outcomes_and_operation_peaks_per_version(self):
        with tempfile.TemporaryDirectory() as data:
            FightArchive.record_publication(
                data, "me",
                {"commit": "a" * 40, "committed_at": 1, "subject": "feat: x",
                 "message": "feat: x\n\nStratégie: repli à 30 %", "dirty": False, "dirty_files": []},
                "ab" * 20, {"updated": 1}, now=100)
            logs = {1: ["Operations: 100/1000 (10.0%)", "Scan - # Operations: 999"],
                    2: [[0, "Operations: 850/1000 (85.0%)"]]}
            for fight_id, winner in ((1, 1), (2, 2)):
                folder = os.path.join(data, FightArchive.FIGHTS_FOLDER, str(fight_id))
                FightArchive._write_json(os.path.join(folder, "fight.json"), {
                    "id": fight_id, "date": 200, "winner": winner, "report": {"duration": 9},
                    "farmers1": {"7": {}}, "farmers2": {"8": {}},
                    "leeks1": [{"name": "Kassbi"}], "leeks2": [{"name": "Rival"}]})
                FightArchive._write_json(os.path.join(folder, "logs.json"), logs[fight_id])
                FightArchive._write_json(os.path.join(folder, "meta.json"), {
                    "fight_id": fight_id, "date": 200, "account": "me", "farmer_id": 7,
                    "logs_status": "ok"})

            with open(FightSummary.write_summary(data), encoding="utf-8") as infile:
                text = infile.read()

        self.assertIn("Stratégie : repli à 30 %", text)
        self.assertIn("2 — 1 victoires, 1 défaites, 0 nuls (50 % de victoires)", text)
        self.assertIn("pic maximal 85 % (combat 2), médiane des pics 48 %", text)
        self.assertIn("- 2 : 9 tours · vs Rival · pic ops 85 %", text)

    def _archive_fight(self, data, fight_id, winner, mine, farmer=7, logs=None, leeks_side=1):
        """Archive one fight of `farmer` (side 1) with the names of its leeks in `mine`."""
        folder = os.path.join(data, FightArchive.FIGHTS_FOLDER, str(fight_id))
        FightArchive._write_json(os.path.join(folder, "fight.json"), {
            "id": fight_id, "date": 200, "winner": winner, "report": {"duration": 9},
            "farmers1": {str(farmer): {}}, "farmers2": {"8": {}},
            "leeks1": [{"name": name} for name in mine], "leeks2": [{"name": "Rival"}]})
        FightArchive._write_json(os.path.join(folder, "logs.json"), logs if logs is not None else [])
        FightArchive._write_json(os.path.join(folder, "meta.json"), {
            "fight_id": fight_id, "date": 200, "account": "me", "farmer_id": farmer,
            "logs_status": "ok"})

    def test_test_fights_are_counted_apart(self):
        with tempfile.TemporaryDirectory() as data:
            self._publish(data)
            self._archive_fight(data, 1, 1, ["Kassbi"])
            self._archive_fight(data, 2, 2, ["Kassbi"])
            meta = os.path.join(data, FightArchive.FIGHTS_FOLDER, "2", "meta.json")
            FightArchive._write_json(meta, dict(FightArchive._read_json(meta, {}), test=True))
            text = self._summary(data)
        self.assertIn("Combats : 1 — 1 victoires, 0 défaites, 0 nuls (100 % de victoires)", text)
        self.assertIn("Combats de test (hors des chiffres de cette version) : 1 combats — 0 victoires, 1 défaites", text)
        self.assertNotIn("Défaites :", text, "a lost test fight is not listed among the losses of the version")

    def _publish(self, data):
        FightArchive.record_publication(
            data, "me",
            {"commit": "a" * 40, "committed_at": 1, "subject": "feat: x",
             "message": "feat: x", "dirty": False, "dirty_files": []},
            "ab" * 20, {"updated": 1}, now=100)

    def _summary(self, data):
        with open(FightSummary.write_summary(data), encoding="utf-8") as infile:
            return infile.read()

    def test_summary_gives_a_record_for_each_leek_of_the_version(self):
        with tempfile.TemporaryDirectory() as data:
            self._publish(data)
            self._archive_fight(data, 1, 2, ["Kassbi"])
            self._archive_fight(data, 2, 1, ["Poireautecteur"])
            text = self._summary(data)

        self.assertIn("Combats : 2 — 1 victoires, 1 défaites, 0 nuls (50 % de victoires)", text)
        self.assertIn("- Kassbi : 1 combats — 0 victoires, 1 défaites, 0 nuls (0 % de victoires)", text)
        self.assertIn("- Poireautecteur : 1 combats — 1 victoires, 0 défaites, 0 nuls (100 % de victoires)",
                      text)

    def test_a_fight_with_two_of_our_leeks_is_filed_under_both_names(self):
        with tempfile.TemporaryDirectory() as data:
            self._publish(data)
            self._archive_fight(data, 1, 1, ["Kassbi", "Poireautecteur"])
            self._archive_fight(data, 2, 2, ["Poireautecteur", "Kassbi"])
            self._archive_fight(data, 3, 1, ["Kassbi"])
            text = self._summary(data)

        self.assertIn("Combats : 3 — 2 victoires, 1 défaites", text)
        self.assertIn("- Kassbi + Poireautecteur : 2 combats — 1 victoires, 1 défaites", text)
        self.assertIn("- Kassbi : 1 combats — 1 victoires, 0 défaites", text)

    def test_peak_counts_the_end_of_a_bulb_turn_that_the_engine_limits(self):
        with tempfile.TemporaryDirectory() as data:
            self._publish(data)
            self._archive_fight(data, 1, 1, ["Kassbi"], logs=[
                "Operations: 600000/3000000 (20.0%)",
                "[Bulb] #4 ops: entry 1400000, end 2700000/3000000 (90.0 %), leader ended at 1500000"])
            text = self._summary(data)

        self.assertIn("pic maximal 90 % (combat 1)", text)


class TimelineTests(unittest.TestCase):
    def test_turns_report_distance_unused_resources_and_questionable_retreat(self):
        fight = {"data": {
            "leeks": [{"id": 0, "farmer": 7, "team": 1, "name": "Kassbi", "cellPos": 35},
                      {"id": 1, "farmer": 8, "team": 2, "name": "Rival", "cellPos": 125}],
            "actions": [
                [0],
                [7, 0], [10, 0, 71, [53, 71]], [16, 125, 1], [101, 1, 40, 0], [8, 0, 10, 5],
                [7, 1], [10, 1, 143, [143]], [8, 1, 10, 4],
                [6, 2],
                [7, 0], [10, 0, 53, [53]], [8, 0, 10, 5],
            ]}}
        logs = {"7": {"1": [[0, 1, "Enemy: Rival, HP: 1/1, Distance: 5"], [0, 4, [35], "ff", 1]],
                      "5": [[0, 1, "[History] T1 TP 6/10 MP 2/5 dealt 40 taken 0 passive 0 | gun:1:40"],
                            [0, 1, "=== KASSBI TURN END ==="], [0, 1, "Operations: 50/100 (50.0%)"]]}}

        first, second = FightSummary.timeline(fight, logs, 7)

        self.assertEqual((first["distance_start"], first["distance_end"]), (5, 3))
        self.assertEqual((first["mp_used"], first["mp_total"], first["shots"], first["dealt"]),
                         (2, 5, 1, 40))
        self.assertEqual((first["flags"], first["operations"]),
                         (["PT inutilisés : 4", "PM inutilisés"], 50.0))
        self.assertEqual((first["tp_used"], first["tp_available"], second["tp_used"]), (6, 10, None))
        self.assertEqual(first["logs"][0], "Enemy: Rival, HP: 1/1, Distance: 5")
        self.assertEqual(second["enemy_shift"], 1)
        self.assertEqual(second["flags"], ["aucune action payante : PT tous perdus", "PM inutilisés",
                                           "recule alors que l'ennemi s'éloignait"])

    def test_summons_count_only_while_alive_and_poison_is_taken(self):
        # Like fight 55080661 / 55080653: a bulb listed from the start, summoned later, killed by me
        # ([5, victim, killer]); poison ticks ([110, target, life, erosion]) at the start of my turn.
        fight = {"data": {
            "leeks": [{"id": 0, "farmer": 7, "team": 1, "name": "Kassbi", "cellPos": 35},
                      {"id": 1, "farmer": 8, "team": 2, "name": "Rival", "cellPos": 215},
                      {"id": 2, "farmer": 8, "team": 2, "name": "puny_bulb", "cellPos": 89,
                       "summon": True, "owner": 1}],
            "actions": [
                [0],
                [7, 0], [8, 0, 10, 5],
                [7, 1], [9, 1, 2, 89, 1], [8, 1, 10, 5],
                [6, 2],
                [7, 0], [110, 0, 48, 5], [12, 7, 89, 1], [101, 2, 91, 2], [5, 2, 0], [8, 0, 10, 5],
            ]}}

        first, second = FightSummary.timeline(fight, {}, 7)

        far, near = FightSummary.cell_distance(35, 215), FightSummary.cell_distance(35, 89)
        self.assertLess(near, far)
        self.assertEqual(first["distance_start"], far, "bulb not summoned yet")
        self.assertEqual(second["distance_start"], near, "bulb summoned")
        self.assertEqual(second["distance_end"], far, "dead bulb")
        self.assertEqual((second["taken"], second["dealt"]), (48, 91))


    # Fight of a leader (id 0) who summons a bulb (id 2) ; the bulb plays right after its summoner.
    # Log lines are filed under the index of the last action pushed when they were written.
    BULB_LEEKS = [{"id": 0, "farmer": 7, "team": 1, "name": "Kassbi", "cellPos": 35},
                  {"id": 1, "farmer": 8, "team": 2, "name": "Rival", "cellPos": 125},
                  {"id": 2, "farmer": 7, "team": 1, "name": "puny_bulb", "cellPos": 40,
                   "summon": True, "owner": 0}]
    BULB_ACTIONS = [[0],
                    [7, 0], [9, 0, 2, 40, 1], [8, 0, 10, 5],  # leader: start 1, end 3
                    [7, 2], [10, 2, 41, [41]], [8, 2, 10, 3],  # bulb: start 4, end 6
                    [7, 1], [8, 1, 10, 4]]
    BULB_LINE = "[Bulb] #2 ops: entry 1400000, end 2082103/3000000 (69.4 %), leader ended at 2160000"

    def _bulb_fight(self, bulb_lines, leader_extra=(), actions=None):
        fight = {"data": {"leeks": self.BULB_LEEKS, "actions": actions or self.BULB_ACTIONS}}
        logs = {"7": {"2": [[0, 1, "=== KASSBI TURN END ==="], [0, 1, "Operations: 2160000/3000000 (72.0%)"]],
                      "4": [[0, 1, text] for text in list(leader_extra) + list(bulb_lines)]}}
        return fight, logs

    def test_a_bulb_turn_reads_its_own_operations_and_keeps_the_leader_turn_apart(self):
        fight, logs = self._bulb_fight(["[Team] bulb #2: leader #0, leader plan", self.BULB_LINE])

        leader, bulb = FightSummary.timeline(fight, logs, 7)

        self.assertAlmostEqual(leader["operations"], 72.0, places=1)
        self.assertAlmostEqual(bulb["operations"], 69.4, delta=0.1)
        self.assertFalse(any("bulb" in line or "Bulb" in line for line in leader["logs"]))
        self.assertEqual(len(bulb["logs"]), 2)
        self.assertNotIn("tour interrompu ou erreur d'IA", bulb["flags"])
        self.assertNotIn("tour interrompu ou erreur d'IA", leader["flags"])

    def test_a_line_written_right_after_the_leader_end_is_not_the_leader_operations(self):
        fight, logs = self._bulb_fight([self.BULB_LINE], leader_extra=["Operations: 111111/3000000 (3.7%)"])

        leader, bulb = FightSummary.timeline(fight, logs, 7)

        self.assertAlmostEqual(leader["operations"], 72.0, places=1)
        self.assertAlmostEqual(bulb["operations"], 69.4, delta=0.1)

    def test_a_bulb_turn_archived_before_the_bulb_line_has_no_operations_and_no_flag(self):
        fight, logs = self._bulb_fight(["[Team] bulb #2: leader #0, leader plan"])

        _, bulb = FightSummary.timeline(fight, logs, 7)

        self.assertIsNone(bulb["operations"])
        self.assertNotIn("tour interrompu ou erreur d'IA", bulb["flags"])

    def test_a_bulb_turn_with_an_ai_error_keeps_the_interrupted_flag(self):
        actions = [list(action) for action in self.BULB_ACTIONS]
        actions.insert(5, [1002, 2])
        fight, logs = self._bulb_fight(["[Team] bulb #2: leader #0, leader plan"], actions=actions)

        _, bulb = FightSummary.timeline(fight, logs, 7)

        self.assertIn("tour interrompu ou erreur d'IA", bulb["flags"])

    def test_a_leek_turn_without_turn_end_keeps_the_interrupted_flag(self):
        fight, logs = self._bulb_fight([self.BULB_LINE])
        logs["7"]["2"] = [[0, 1, "[Team] role: leader"]]

        leader, _ = FightSummary.timeline(fight, logs, 7)

        self.assertIn("tour interrompu ou erreur d'IA", leader["flags"])

    def test_waste_does_not_count_a_bulb_turn_without_error_as_broken(self):
        fight, logs = self._bulb_fight(["[Team] bulb #2: leader #0, leader plan", self.BULB_LINE])

        totals = FightSummary.waste(FightSummary.timeline(fight, logs, 7))

        self.assertEqual((totals["turns"], totals["broken"]), (2, 0))


if __name__ == "__main__":
    unittest.main()
