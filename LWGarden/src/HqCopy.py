"""Local copy of the fights from the Kass'leek HQ export (HQ archives them every 2 hours), in the layout read by
FightArchive.py, FightSummary.py and the bench.

    python LWGarden/src/HqCopy.py                          every fight HQ has with a journal, missing ones only
    python LWGarden/src/HqCopy.py --since 2026-12-04       fights from that date (UTC) or epoch second
    python LWGarden/src/HqCopy.py --ids 55375825,55375826  these fights
    python LWGarden/src/HqCopy.py --to <folder>            another folder (default: KASSBI_FIGHTS, else Data/hq-fights)

The copy is never committed (Data/hq-fights/ is ignored by Git); the bench, the summary and the export read it there,
or in KASSBI_FIGHTS=<folder> when set. GET only. The token is injected by the session proxy: the header sent is a
placeholder, no token is read, printed or written.

Differences between the export and the copy, measured on fight 55375825: logs[farmer] is the whole logs.json of the
copy (one level more), meta lists farmer_ids and accounts and dates fetched_at in ISO, and fight is read later (talent,
views). A test fight (played by HQ against the bots) is copied too, with `test: true` in meta.json: the summary counts
it apart. The version number of the export is wrong since version 9: the version of a fight is read in its journal
(`Version : N`).
"""

import argparse
import os
import sys
import time
from collections import Counter
from datetime import datetime, timezone

import FightArchive

EXPORT_URL = "https://leekwars-ais-prod.web.app/api/export"
# Fights asked per request (asked by HQ: batches of 5).
BATCH = 5
# Retries of a failed request (network error, HTTP error), 1, 2 then 4 s apart; then the copy stops, what is written stays.
RETRIES = 3
REQUEST_TIMEOUT_SECONDS = 120
DATA_FOLDER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "Data")
DEFAULT_FOLDER = os.path.abspath(os.path.join(DATA_FOLDER, FightArchive.FIGHTS_FOLDER))


def target_folder(environ=None):
    """KASSBI_FIGHTS when set, else Data/hq-fights: the folder the bench, the summary and the export read."""
    return FightArchive.fights_folder(os.path.abspath(DATA_FOLDER), environ)


def parse_since(value):
    """Epoch second of `--since`: an integer, or an ISO date (UTC when it has no offset)."""
    if value.strip().isdigit():
        return int(value)
    moment = datetime.fromisoformat(value.strip().replace("Z", "+00:00"))
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return int(moment.timestamp())


def _epoch(value):
    """fetched_at of the copy (seconds) from the ISO date of the export; a number is kept."""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return int(value)
    try:
        return parse_since(str(value))
    except ValueError:
        return None


def is_test(entry, fight):
    """True for a test fight: marked `test` by the HQ export (entry or its meta), or context 0 in the fight itself."""
    meta = entry.get("meta") if isinstance(entry.get("meta"), dict) else {}
    return bool(entry.get("test") or meta.get("test")
                or (isinstance(fight, dict) and FightArchive._as_int(fight.get("context")) == 0))


def archive_copies(entry, primary=None):
    """[(farmer id, account, fight, logs, meta)] of one export entry, one per account with a journal, `primary` first.

    The first account copied goes under <id> and the next ones under <id>--<farmer>; the primary account comes
    first. A fight without journal gives [].
    """
    meta = entry.get("meta") if isinstance(entry.get("meta"), dict) else {}
    logs = entry.get("logs") if isinstance(entry.get("logs"), dict) else {}
    fight = entry.get("fight")
    if meta.get("logs_status") != "ok" or not isinstance(fight, dict):
        return []
    accounts = list(zip(meta.get("farmer_ids") or [], meta.get("accounts") or []))
    accounts.sort(key=lambda pair: FightArchive._as_int(pair[0]) != primary)
    copies = []
    for farmer, account in accounts:
        farmer = FightArchive._as_int(farmer)
        journal = logs.get(str(farmer))
        if farmer is None or not isinstance(journal, dict):
            continue
        copies.append((farmer, account, fight, journal, {
            "fight_id": FightArchive._as_int(entry.get("id", meta.get("fight_id"))),
            "date": FightArchive._as_int(meta.get("date", fight.get("date"))),
            "account": account,
            "farmer_id": farmer,
            "fetched_at": _epoch(meta.get("fetched_at")),
            "logs_status": "ok",
            # Combat de test (marque de HQ, ou contexte 0 de Leek Wars) : lu par le résumé, qui le compte à part.
            **({"test": True} if is_test(entry, fight) else {}),
        }))
    return copies


def _has_copy(folder, fight_id, farmer_id):
    for name in (str(fight_id), "{0}--{1}".format(fight_id, farmer_id)):
        meta = FightArchive._read_json(os.path.join(folder, name, "meta.json"), None)
        if (isinstance(meta, dict) and FightArchive._as_int(meta.get("farmer_id")) == farmer_id
                and meta.get("logs_status") == "ok"):
            return True
    return False


def _get(export, params, sleep, log):
    """Answer of the export, retried RETRIES times; None when every attempt failed."""
    for attempt in range(RETRIES + 1):
        try:
            return export(params)
        except (OSError, ValueError) as error:
            log("HQ : {0} ({1}), essai {2}/{3}".format(
                type(error).__name__, FightArchive.redact_secrets(str(error))[:FightArchive.MAX_ERROR_EXCERPT],
                attempt + 1, RETRIES + 1))
            if attempt < RETRIES:
                sleep(2 ** attempt)
    return None


def pull(export, folder, since=None, ids=None, sleep=time.sleep, log=lambda text: None):
    """Copy into `folder` the fights of the export that are missing there. `export(params)` is a GET of the export.

    Counts per account copy: `copied` written, `present` already there; per fight: `without_logs` skipped (no
    journal yet), `absent` ids HQ does not have. `interrupted`: a request failed after its retries (run again: only
    what is missing is asked).
    """
    folder = os.path.abspath(folder)
    stats = {"listed": 0, "selected": 0, "copied": 0, "present": 0, "without_logs": 0, "absent": [],
             "truncated": False, "interrupted": False}
    # Liste par pages : HQ rend `next` quand une page est pleine, à repasser en `after` (pagination de l'export, 4 décembre 2026).
    entries = {}
    params = {"list": "1"}
    while True:
        listing = _get(export, params, sleep, log)
        if not isinstance(listing, dict) or not isinstance(listing.get("fights"), list):
            stats["interrupted"] = True
            return stats
        stats["truncated"] = stats["truncated"] or bool(listing.get("truncated"))
        for entry in listing["fights"]:
            if isinstance(entry, dict):
                entries[FightArchive._as_int(entry.get("id"))] = entry
        following = listing.get("next")
        if following in (None, "") or str(following) == params.get("after"):
            break
        params = {"list": "1", "after": str(following)}
    stats["listed"] = len(entries)
    if ids is not None:
        stats["absent"] = [fight_id for fight_id in ids if fight_id not in entries]
        selected = [entries[fight_id] for fight_id in ids if fight_id in entries]
    else:
        selected = [entries[fight_id] for fight_id in sorted(i for i in entries if i is not None)]
    if since is not None:
        selected = [entry for entry in selected if (FightArchive._as_int(entry.get("date")) or 0) >= since]
    stats["selected"] = len(selected)
    farmers = Counter(farmer for entry in entries.values() for farmer in entry.get("logsFarmers") or [])
    primary = farmers.most_common(1)[0][0] if farmers else None

    wanted = []
    for entry in selected:
        fight_id = FightArchive._as_int(entry.get("id"))
        listed = [FightArchive._as_int(farmer) for farmer in entry.get("logsFarmers") or []]
        if not listed:
            stats["without_logs"] += 1
            continue
        present = sum(1 for farmer in listed if _has_copy(folder, fight_id, farmer))
        stats["present"] += present
        if present < len(listed):
            wanted.append(fight_id)

    for start in range(0, len(wanted), BATCH):
        batch = wanted[start:start + BATCH]
        answer = _get(export, {"fights": ",".join(str(fight_id) for fight_id in batch)}, sleep, log)
        if not isinstance(answer, dict) or not isinstance(answer.get("fights"), list):
            stats["interrupted"] = True
            break
        returned = {FightArchive._as_int(entry.get("id")): entry for entry in answer["fights"] if isinstance(entry, dict)}
        for fight_id in batch:
            if fight_id not in returned:
                stats["absent"].append(fight_id)
                continue
            copies = archive_copies(returned[fight_id], primary)
            if not copies:
                stats["without_logs"] += 1
            for farmer, account, fight, logs, meta in copies:
                if _has_copy(folder, fight_id, farmer):
                    continue
                FightArchive.write_fight_files(
                    FightArchive.fight_folder_in(folder, fight_id, farmer, account), fight, logs, meta)
                stats["copied"] += 1
        log("HQ : {0}/{1} combats lus".format(min(start + BATCH, len(wanted)), len(wanted)))
    return stats


def http_export(timeout=REQUEST_TIMEOUT_SECONDS):
    """GET of the export through the session proxy, which injects the token in place of the placeholder."""
    import requests
    session = requests.Session()

    def export(params):
        response = session.get(EXPORT_URL, params=params, timeout=timeout,
                               headers={"Authorization": "Bearer proxy-injected"})
        if response.status_code != 200:
            raise OSError("HTTP {0}: {1}".format(response.status_code, FightArchive._error_excerpt(response)))
        return response.json()
    return export


def main(arguments=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--since", type=parse_since, help="combats depuis cette date (UTC) ou cette seconde")
    parser.add_argument("--ids", type=lambda text: [int(value) for value in text.split(",") if value.strip()],
                        help="seulement ces combats : a,b,c")
    parser.add_argument("--to", help="dossier de la copie (défaut : KASSBI_FIGHTS, sinon LWGarden/Data/hq-fights)")
    options = parser.parse_args(arguments)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    folder = os.path.abspath(options.to) if options.to else target_folder()
    stats = pull(http_export(), folder, options.since, options.ids, log=print)
    print("{listed} combats dans HQ, {selected} retenus : {copied} copies écrites, {present} déjà là, "
          "{without_logs} combats sans journal (sautés).".format(**stats))
    if stats["absent"]:
        print("Absents de HQ : " + ", ".join(str(fight_id) for fight_id in stats["absent"]))
    if stats["truncated"]:
        print("Attention : la liste de HQ est tronquée (truncated) : des combats manquent.")
    if stats["interrupted"]:
        print("Copie interrompue (erreur réseau) : relancer, seul ce qui manque sera demandé.")
    print("Copie : {0}{1}".format(folder, "" if folder == target_folder() else
                                  " (à lire avec KASSBI_FIGHTS={0})".format(folder)))
    return 1 if stats["interrupted"] else 0


if __name__ == "__main__":
    sys.exit(main())
