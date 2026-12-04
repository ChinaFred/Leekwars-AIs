"""Local archive of fights, debug logs and publications, for later AI analysis.

Layout under the data folder (tracked by Git, except exports/ which duplicates fights/):
    resume.md                    compact summary per version (FightSummary.py)
    publications.json            one record per Garden PUSH (version = commit)
    fights/<id>/fight.json       full fight as returned by fight/get
    fights/<id>/logs.json        debug logs as returned by fight/get-logs
    fights/<id>/meta.json        fight date, account, log retrieval status
    fights/<id>--<farmer>/      additional accounts' copies of the same fight
    exports/<version>.json       fights of one version, ready to give to an AI

KASSBI_FIGHTS, when set, replaces fights/ by another folder of the same layout (a copy from HQ, HqCopy.py).

A fight belongs to the latest publication of its account that is not later
than the fight date. The publication holds the commit message of that version.
"""

import hashlib
import json
import os
import re
import shutil
import subprocess
import time
from datetime import datetime, timezone

# Publications (versions) gardées par compte, et les combats depuis la plus ancienne : 1000 ≈ tout l'historique, pour analyser
# des dizaines de combats (≈ 65 Ko par combat). Réglable par `retention_versions` de la configuration.
DEFAULT_RETENTION = 1000
DEFAULT_MAX_NEW_FIGHTS = 100
PUBLICATIONS_FILE = "publications.json"
FIGHTS_FOLDER = "fights"
EXPORTS_FOLDER = "exports"
MAX_DIRTY_FILES = 50
MAX_CONSECUTIVE_LOGS_401 = 3
# HYPOTHESIS, not established: the server may refuse the logs of a very recent fight.
# Observed: 401 at ~138-160 s of age, 200 at 225 s and more. Hence a generous margin.
LOGS_NOT_READY_SECONDS = 600
# Fight dates slightly ahead of the local clock are tolerated (clock skew); further ahead
# the age is not credible and the fight is not treated as "recent".
LOGS_CLOCK_SKEW_SECONDS = 300
LOGS_NOT_READY_STATUSES = (401, 403, 404)
MAX_ERROR_EXCERPT = 200
FINISHED_FIGHT_STATUS = 2
UNKNOWN_VERSION = "unknown-version"
SUMMARY_KEYS = (
    "id", "date", "type", "context", "status", "winner", "leeks1", "leeks2",
    "farmers1", "farmers2", "report", "tournament", "starter", "seed",
    "team1_name", "team2_name",
)


def _read_json(path, default):
    try:
        with open(path, "r", encoding="utf-8") as infile:
            return json.load(infile)
    except FileNotFoundError:
        return default


def _write_json(path, payload):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temporary = path + ".tmp"
    with open(temporary, "w", encoding="utf-8") as outfile:
        json.dump(payload, outfile, ensure_ascii=False, indent=1)
    os.replace(temporary, path)


def _as_int(value):
    if isinstance(value, bool):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _iso(epoch):
    return datetime.fromtimestamp(epoch, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fights_folder(data_dir, environ=None):
    """Folder of the fights: KASSBI_FIGHTS (for instance a copy from HQ) when set, else <data>/fights (Git archive)."""
    chosen = (os.environ if environ is None else environ).get("KASSBI_FIGHTS", "").strip()
    return os.path.abspath(chosen) if chosen else os.path.join(data_dir, FIGHTS_FOLDER)


def _fight_folder(data_dir, fight_id, farmer_id, account):
    return fight_folder_in(fights_folder(data_dir), fight_id, farmer_id, account)


def fight_folder_in(fights_root, fight_id, farmer_id, account):
    """Folder of one account's copy of a fight: <id>, or <id>--<farmer> when <id> holds another account's."""
    root = os.path.join(fights_root, str(int(fight_id)))
    if farmer_id is None:
        meta = _read_json(os.path.join(root, "meta.json"), None)
        if isinstance(meta, dict) and meta.get("account") == account:
            return root
        raise ValueError("Fight archive has no farmer id: {0}".format(root))
    alternate = root + "--" + str(int(farmer_id))
    for folder in (root, alternate):
        meta = _read_json(os.path.join(folder, "meta.json"), None)
        if (isinstance(meta, dict) and meta.get("account") == account
                and _as_int(meta.get("farmer_id")) in (None, int(farmer_id))):
            return folder
    if not os.path.exists(root):
        return root
    if not os.path.exists(os.path.join(root, "meta.json")):
        return root
    if os.path.exists(os.path.join(alternate, "meta.json")):
        raise ValueError("Fight archive belongs to a different account: {0}".format(alternate))
    return alternate


def _git(folder, *args):
    result = subprocess.run(
        ["git", "-C", folder] + list(args),
        capture_output=True, text=True, encoding="utf-8"
    )
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip())
    return result.stdout


def read_git_state(source_folder):
    """Describe HEAD and whether the AI sources differ from it."""
    state = {
        "commit": None, "committed_at": None, "subject": "", "message": "",
        "dirty": True, "dirty_files": [],
    }
    try:
        head = _git(source_folder, "log", "-1", "--format=%H%x00%ct%x00%s%x00%B", "--", ".")
        commit, committed_at, subject, message = head.split("\x00", 3)
        porcelain = _git(source_folder, "status", "--porcelain=v1", "-z",
                         "--untracked-files=all", "--", ".")
    except (OSError, RuntimeError, ValueError):
        return state
    entries = iter(porcelain.split("\0"))
    paths = []
    for entry in entries:
        if not entry:
            continue
        paths.append(entry[3:])
        if "R" in entry[:2] or "C" in entry[:2]:
            paths.append(next(entries))
    dirty_files = [
        path for path in paths
        if os.path.splitext(path)[1].lower() in (".ts", ".leek")
        and "_oldLeekScript" not in path.replace("\\", "/").split("/")
    ]
    state.update({
        "commit": commit.strip(),
        "committed_at": _as_int(committed_at),
        "subject": subject.strip(),
        "message": message.strip(),
        "dirty": bool(dirty_files),
        "dirty_files": dirty_files[:MAX_DIRTY_FILES],
    })
    return state


def message_has_strategy_section(message):
    """True when the commit message has a non-empty "Stratégie:" line."""
    for line in message.splitlines():
        label, separator, content = line.partition(":")
        if (separator and label.strip().lower() in ("stratégie", "strategie")
                and len(content.strip()) >= 3):
            return True
    return False


def hash_sources(file_hashes):
    """Stable hash of (remote path, content hash) pairs of a deployment."""
    digest = hashlib.sha256()
    for path, content_hash in sorted(file_hashes):
        digest.update("{0}:{1}\n".format(path, content_hash).encode("utf-8"))
    return digest.hexdigest()


def build_version_id(git_state, source_hash):
    """Commit short hash; uncommitted sources get a suffix tied to their content."""
    commit = git_state.get("commit")
    if not commit:
        return "nogit-" + source_hash[:6]
    short = commit[:7]
    if git_state.get("dirty"):
        return "{0}-dirty-{1}".format(short, source_hash[:6])
    return short


def load_publications(data_dir):
    publications = _read_json(os.path.join(data_dir, PUBLICATIONS_FILE), [])
    return sorted(publications, key=lambda record: record["published_at"])


def next_version_number(publications, commit):
    """Human version number (1, 2, 3...) of a published commit, asked by the breeder on 2026-12-03 instead of the
    commit hash: the number already given to this commit on any account, else one more than the highest number
    given so far (1 for the first numbered publication; older records have none and are not renumbered).
    None without a commit."""
    if not commit:
        return None
    for record in publications:
        if record.get("commit") == commit and isinstance(record.get("number"), int):
            return record["number"]
    numbers = [record["number"] for record in publications if isinstance(record.get("number"), int)]
    return (max(numbers) if numbers else 0) + 1


def version_number(data_dir, commit):
    """Number already recorded for this commit (`next_version_number`), or None if it was never published with one."""
    if not commit:
        return None
    for record in load_publications(data_dir):
        if record.get("commit") == commit and isinstance(record.get("number"), int):
            return record["number"]
    return None


def record_publication(data_dir, account, git_state, source_hash, changes,
                       now=None, retention=DEFAULT_RETENTION):
    """Store a PUSH. Returns the record, or None if the version is unchanged."""
    published_at = int(time.time() if now is None else now)
    version_id = build_version_id(git_state, source_hash)
    publications = load_publications(data_dir)
    previous = [r for r in publications if r["account"] == account]
    if previous and previous[-1]["id"] == version_id:
        return None
    record = {
        "id": version_id,
        "number": next_version_number(publications, git_state.get("commit")),
        "account": account,
        "published_at": published_at,
        "published_at_iso": _iso(published_at),
        "commit": git_state.get("commit"),
        "committed_at": git_state.get("committed_at"),
        "subject": git_state.get("subject", ""),
        "message": git_state.get("message", ""),
        "has_strategy_section": message_has_strategy_section(git_state.get("message", "")),
        "dirty": bool(git_state.get("dirty")),
        "dirty_files": git_state.get("dirty_files", []),
        "changes": changes,
    }
    publications.append(record)
    _write_json(os.path.join(data_dir, PUBLICATIONS_FILE), publications)
    prune(data_dir, retention)
    return record


def version_for_fight(publications, account, fight_date):
    """Latest publication of the account that is not later than the fight."""
    selected = None
    for record in sorted(publications, key=lambda r: r["published_at"]):
        if record["account"] == account and record["published_at"] <= fight_date:
            selected = record
    return selected


def _retention_cutoffs(publications, retention):
    """Per account, the date of the oldest retained publication.

    Fights older than that date belong to versions outside the retention window.
    """
    cutoffs = {}
    for account in {record["account"] for record in publications}:
        mine = [r for r in publications if r["account"] == account]
        if len(mine) >= retention:
            cutoffs[account] = mine[-retention]["published_at"]
    return cutoffs


def prune(data_dir, retention=DEFAULT_RETENTION):
    """Keep the last `retention` publications per account and the fights since."""
    retention = max(1, int(retention))
    publications = load_publications(data_dir)
    cutoffs = _retention_cutoffs(publications, retention)
    dropped = []
    for account in cutoffs:
        mine = [r for r in publications if r["account"] == account]
        dropped.extend(id(record) for record in mine[:-retention])

    removed_fights = 0
    for meta in list_archived_fights(data_dir):
        cutoff = cutoffs.get(meta.get("account"))
        date = _as_int(meta.get("date"))
        if cutoff is not None and date is not None and date < cutoff:
            shutil.rmtree(_fight_folder(data_dir, meta["fight_id"],
                                        meta.get("farmer_id"), meta["account"]))
            removed_fights += 1
    if dropped:
        kept = [record for record in publications if id(record) not in dropped]
        _write_json(os.path.join(data_dir, PUBLICATIONS_FILE), kept)
    return {"publications": len(dropped), "fights": removed_fights}


def list_archived_fights(data_dir):
    return list_archived_fights_in(fights_folder(data_dir))


def list_archived_fights_in(root):
    """meta.json of every copy of a fight under a folder of fights, in folder name order."""
    if not os.path.isdir(root):
        return []
    archived = []
    for name in sorted(os.listdir(root)):
        meta = _read_json(os.path.join(root, name, "meta.json"), None)
        if isinstance(meta, dict) and "fight_id" in meta:
            archived.append(meta)
    return archived


def extract_history_entries(history_payload):
    """Map fight id -> date (None when absent) from a history response."""
    fights = history_payload.get("fights") if isinstance(history_payload, dict) else history_payload
    entries = {}
    for entry in fights or []:
        is_dict = isinstance(entry, dict)
        fight_id = _as_int(entry.get("id") if is_dict else entry)
        if fight_id is not None:
            entries[fight_id] = _as_int(entry.get("date")) if is_dict else None
    return entries


def _unwrap(payload, key):
    if isinstance(payload, dict) and isinstance(payload.get(key), (dict, list)):
        return payload[key]
    return payload


def _is_complete(data_dir, fight_id, farmer_id, account):
    meta = _read_json(os.path.join(
        _fight_folder(data_dir, fight_id, farmer_id, account), "meta.json"), None)
    return isinstance(meta, dict) and meta.get("logs_status") == "ok"


_SECRET_PATTERNS = (
    (re.compile(r"(?i)\bBearer\s+[A-Za-z0-9._~+/=-]+"), "Bearer [redacted]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*"), "[redacted-jwt]"),
    # key: value / key=value for credential-like keys (JSON or form style)
    (re.compile(r"""(?ix)(["']?(?:password|passwd|pwd|token|api[_-]?key|secret|authorization)["']?\s*[:=]\s*)
                    ("[^"]*"|'[^']*'|(?:(?:Bearer|Basic|Token)\s+)?[^\s,;&}\]]+)"""), r'\1"[redacted]"'),
)


def redact_secrets(text):
    """Mask Bearer tokens, JWT and credential-like key/value pairs in a text."""
    for pattern, replacement in _SECRET_PATTERNS:
        text = pattern.sub(replacement, text)
    return text


def _error_excerpt(response):
    """Short server error text of a failed response (body only, never headers).

    Credentials are masked before truncation, so a cut cannot leave a token half visible.
    """
    try:
        payload = response.json()
    except (ValueError, AttributeError):
        payload = getattr(response, "text", "")
    if payload is None or payload == "":
        return ""
    text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
    return redact_secrets(text)[:MAX_ERROR_EXCERPT]


def archive_fights(api, data_dir, farmer_id, account,
                   max_new=DEFAULT_MAX_NEW_FIGHTS, retention=DEFAULT_RETENTION, now=None):
    """Download recent fights and their debug logs that are not archived yet.

    Fights whose logs could not be read are fetched again on the next run. The run
    stops after MAX_CONSECUTIVE_LOGS_401 consecutive HTTP 401 on the logs: the
    session is probably invalid, and the remaining fights stay for the next run.
    A 401/403/404 on a fight younger than LOGS_NOT_READY_SECONDS is reported as
    "logs not ready yet" instead and does not count towards that stop. `now` is
    the current epoch time (injectable for tests).
    """
    history = api.get_farmer_history(farmer_id)
    if not history.ok:
        raise RuntimeError("Could not read the fight history (HTTP {0})."
                           .format(getattr(history, "status_code", "?")))
    stats = {"listed": 0, "archived": 0, "skipped": 0, "pending": 0,
             "expired": 0, "logs_missing": 0, "logs_not_ready": 0, "errors": 0,
             "interrupted": False, "log_failures": []}
    unauthorized_logs = 0
    entries = extract_history_entries(history.json())
    cutoffs = _retention_cutoffs(load_publications(data_dir), max(1, int(retention)))
    cutoff = cutoffs.get(account)
    stats["listed"] = len(entries)
    processed = 0
    for fight_id in sorted(entries, reverse=True):
        if _is_complete(data_dir, fight_id, farmer_id, account):
            stats["skipped"] += 1
            continue
        if cutoff is not None and entries[fight_id] is not None and entries[fight_id] < cutoff:
            stats["expired"] += 1
            continue
        if processed >= max_new:
            break
        processed += 1
        fight_response = api.get_fight(fight_id)
        if not fight_response.ok:
            stats["errors"] += 1
            continue
        fight = _unwrap(fight_response.json(), "fight")
        if not isinstance(fight, dict) or fight.get("status") != FINISHED_FIGHT_STATUS:
            stats["pending"] += 1
            continue
        fight_date = _as_int(fight.get("date"))
        if cutoff is not None and fight_date is not None and fight_date < cutoff:
            stats["expired"] += 1
            continue
        logs_response = api.get_fight_logs(fight_id)
        fetched_at = int(time.time() if now is None else now)
        meta = {
            "fight_id": fight_id,
            "date": fight_date,
            "account": account,
            "farmer_id": _as_int(farmer_id),
            "fetched_at": fetched_at,
        }
        if logs_response.ok:
            meta["logs_status"] = "ok"
            logs = _unwrap(logs_response.json(), "logs")
            unauthorized_logs = 0
        else:
            status = getattr(logs_response, "status_code", None)
            age = fetched_at - fight_date if fight_date is not None else None
            future_date = age is not None and age < -LOGS_CLOCK_SKEW_SECONDS
            # A login refused after a 401 means the session is lost: never "not ready yet".
            relogin_refused = bool(getattr(api, "relogin_refused", lambda: False)())
            not_ready = (status in LOGS_NOT_READY_STATUSES and age is not None
                         and not future_date and age < LOGS_NOT_READY_SECONDS
                         and not relogin_refused)
            error = _error_excerpt(logs_response)
            meta["logs_status"] = "http_{0}".format(status if status is not None else "error")
            meta["logs_error"] = error
            meta["logs_age_seconds"] = age
            if not_ready:
                meta["logs_not_ready"] = True
                stats["logs_not_ready"] += 1
            elif status == 401:
                unauthorized_logs += 1
            else:
                unauthorized_logs = 0
            logs = None
            stats["logs_missing"] += 1
            diagnostics = getattr(api, "auth_diagnostics", None)
            stats["log_failures"].append(dict(
                diagnostics() if diagnostics else {},
                fight_id=fight_id, status=status, age_seconds=age,
                not_ready=not_ready, future_date=future_date,
                relogin_refused=relogin_refused, error=error))
        write_fight_files(_fight_folder(data_dir, fight_id, farmer_id, account), fight, logs, meta)
        stats["archived"] += 1
        if unauthorized_logs >= MAX_CONSECUTIVE_LOGS_401:
            stats["interrupted"] = True
            break
    stats["pruned"] = prune(data_dir, retention)
    return stats


def write_fight_files(folder, fight, logs, meta):
    """The three files of one account's copy of a fight; meta.json last, so that a cut leaves the copy incomplete."""
    _write_json(os.path.join(folder, "fight.json"), fight)
    _write_json(os.path.join(folder, "logs.json"), logs)
    _write_json(os.path.join(folder, "meta.json"), meta)


def fight_outcome(fight, farmer_id):
    """win, loss or draw for the farmer, None when it cannot be determined."""
    farmer_id = _as_int(farmer_id)
    if farmer_id is None:
        return None
    sides = {1: set(), 2: set()}
    for side in sides:
        farmers = fight.get("farmers{0}".format(side))
        if isinstance(farmers, dict):
            sides[side].update(_as_int(key) for key in farmers)
        sides[side].add(_as_int(fight.get("farmer{0}".format(side))))
    mine = next((side for side, ids in sides.items() if farmer_id in ids), None)
    winner = _as_int(fight.get("winner"))
    if mine is None or winner is None:
        return None
    if winner == 0:
        return "draw"
    return "win" if winner == mine else "loss"


def export_for_analysis(data_dir, version_id=None):
    """Write one JSON file per version with its fights and debug logs.

    Returns {version id: (path, fight count)}.
    """
    publications = load_publications(data_dir)
    groups = {}
    for meta in list_archived_fights(data_dir):
        date = _as_int(meta.get("date"))
        record = (version_for_fight(publications, meta.get("account"), date)
                  if date is not None else None)
        key = record["id"] if record else UNKNOWN_VERSION
        if version_id and key != version_id:
            continue
        folder = _fight_folder(data_dir, meta["fight_id"],
                               meta.get("farmer_id"), meta["account"])
        fight = _read_json(os.path.join(folder, "fight.json"), {})
        entry = {
            "fight_id": meta["fight_id"],
            "account": meta["account"],
            "publication": record,
            "date": date,
            "date_iso": _iso(date) if date is not None else None,
            "outcome": fight_outcome(fight, meta.get("farmer_id")),
            "logs_status": meta.get("logs_status"),
            "fight": {name: fight[name] for name in SUMMARY_KEYS if name in fight},
            "debug_logs": _read_json(os.path.join(folder, "logs.json"), None),
        }
        group = groups.setdefault(key, {"version": record, "publications": [], "fights": []})
        if record is not None and record not in group["publications"]:
            group["publications"].append(record)
            if len(group["publications"]) > 1:
                group["version"] = None
        group["fights"].append(entry)

    exported = {}
    for key, group in groups.items():
        group["fights"].sort(key=lambda entry: entry["fight_id"])
        path = os.path.join(data_dir, EXPORTS_FOLDER, key + ".json")
        _write_json(path, group)
        exported[key] = (path, len(group["fights"]))
    return exported
