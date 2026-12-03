import os, json, hashlib, sys
import FightArchive
import FightSummary
import ReleaseFile
from LWApi import LWApi
from shutil import rmtree


SUPPORTED_AI_SOURCE_EXTENSIONS = {".leek", ".ts"}
ARCHIVED_SOURCE_FOLDER = "_oldLeekScript"


def connect_primary(api, principal, api_key):
    if api_key:
        return api.connect_with_api_key(api_key)
    return api.connect(principal["username"], principal["password"])


DEFAULT_AIS_FOLDER = "../../src"


def load_config(required=True):
    """Read config.json. With required=False (unattended PUSH), a missing file
    falls back to the repository layout and no configured account."""
    garden_directory = os.path.dirname(os.path.abspath(__file__))
    config_path = os.path.join(garden_directory, "config.json")
    if not required and not os.path.exists(config_path):
        config = {"AIs_folder": DEFAULT_AIS_FOLDER, "accounts": []}
    else:
        with open(config_path, "r") as configfile:
            config = json.load(configfile)
    config["AIs_folder"] = os.path.abspath(
        os.path.join(garden_directory, config["AIs_folder"])
    )
    config["data_folder"] = os.path.abspath(
        os.path.join(garden_directory, config.get("data_folder", "../Data"))
    )
    return config


def retention_versions(config):
    return config.get("retention_versions", FightArchive.DEFAULT_RETENTION)


def record_publication(config, account, summary):
    """Remember which commit was published, and when, for fight analysis."""
    if not summary or not (summary["created"] or summary["updated"]
                           or summary["deleted_files"] or summary["deleted_folders"]):
        print("Publication not recorded: nothing changed on {0}.".format(account))
        return None
    git_state = FightArchive.read_git_state(config["AIs_folder"])
    if git_state["dirty"]:
        print("Warning: sources differ from the last commit (or git is unavailable); "
              "the recorded commit message may not describe this version.")
    elif not FightArchive.message_has_strategy_section(git_state["message"]):
        print("Warning: the commit message has no 'Stratégie:' line; "
              "fight analysis will lack the intent of this version.")
    try:
        record = FightArchive.record_publication(
            config["data_folder"], account, git_state, summary["source_hash"],
            {key: summary[key] for key in
             ("created", "updated", "deleted_files", "deleted_folders")},
            retention=retention_versions(config)
        )
    except (OSError, ValueError, KeyError) as error:
        print("Warning: publication could not be recorded: {0}".format(error))
        return None
    if record:
        print("Publication recorded: version {0} ({1}, {2})".format(
            record.get("number"), record["id"], record["subject"]))
    else:
        print("Publication already recorded for this version.")
    return record


def login_credentials(environ):
    """(login, password) from LEEKWARS_LOGIN and LEEKWARS_PASSWORD, or None unless both are set."""
    login = environ.get("LEEKWARS_LOGIN", "").strip()
    password = environ.get("LEEKWARS_PASSWORD", "")
    return (login, password) if login and password else None


def connect_unattended(api, environ, config):
    """Connect to the primary account without prompting. Returns (api, farmer or None).

    LEEKWARS_LOGIN with LEEKWARS_PASSWORD wins over LEEKWARS_API_KEY, which wins over
    config.json: only a login session can create or delete AIs.
    """
    environ = os.environ if environ is None else environ
    credentials = login_credentials(environ)
    api_key = environ.get("LEEKWARS_API_KEY", "").strip()
    principal = next((a for a in config.get("accounts", []) if a.get("primary") == 'true'), None)
    if not credentials and not api_key and principal is None:
        print("Unattended mode needs LEEKWARS_LOGIN and LEEKWARS_PASSWORD, or LEEKWARS_API_KEY "
              "(or a primary account in config.json).")
        return api, None
    api = LWApi() if api is None else api
    connected = api.connect(*credentials) if credentials else connect_primary(api, principal, api_key)
    if not connected:
        print("Cannot authenticate to the primary Leek Wars account.")
        return api, None
    return api, api.get_farmer_self()["farmer"]


def confirm_unattended_delete(files, folders):
    for path in list(files) + list(folders):
        print("Remote-only, moved to trash (LEEKWARS_DELETE_REMOTE_ONLY): " + path)
    return True


def refresh_analysis_files(config):
    """Options 7 and 8 always go together: exports per version, then the summary."""
    exported = export_archived_fights(config)
    write_fight_summary(config)
    return exported


def extra_accounts(environ):
    """Additional (login, password) pairs from LEEKWARS_ACCOUNTS, a JSON list of
    {"login": ..., "password": ...}. Absent or empty: no extra account.

    Raises ValueError without ever quoting the content of the secret."""
    raw = environ.get("LEEKWARS_ACCOUNTS", "").strip()
    if not raw:
        return []
    shape = 'expected [{"login": "...", "password": "..."}, ...]'
    try:
        entries = json.loads(raw)
    except ValueError:
        raise ValueError("LEEKWARS_ACCOUNTS is not valid JSON ({0}); content not shown".format(shape)) from None
    if not isinstance(entries, list):
        raise ValueError("LEEKWARS_ACCOUNTS must be a JSON list ({0})".format(shape))
    accounts = []
    for index, entry in enumerate(entries):
        login = entry.get("login") if isinstance(entry, dict) else None
        password = entry.get("password") if isinstance(entry, dict) else None
        if not (isinstance(login, str) and login.strip() and isinstance(password, str) and password):
            raise ValueError("LEEKWARS_ACCOUNTS entry {0} needs a non-empty login and password "
                             "({1})".format(index, shape))
        accounts.append((login.strip(), password))
    if environ.get("GITHUB_ACTIONS") == "true":
        for _, password in accounts:
            print("::add-mask::" + password)
    return accounts


def run_on_extra_accounts(accounts, api_factory, action):
    """Run action(api, farmer) on each extra account with its own API session.

    One account failing never stops the others. Prints a per-account recap (login only)
    and returns the number of failed accounts."""
    results = []
    for login, password in accounts:
        print("\nExtra account {0}".format(login))
        try:
            api = api_factory()
            if not api.connect(login, password):
                print("{0}: login refused".format(login))
                results.append((login, False))
                continue
            ok = action(api, api.get_farmer_self()["farmer"])
        except Exception as error:  # keep going: the other accounts must still be served
            print("{0}: failed ({1})".format(login, type(error).__name__))
            ok = False
        results.append((login, bool(ok)))
    if results:
        print("\nExtra accounts recap:")
        for login, ok in results:
            print("  {0}: {1}".format(login, "OK" if ok else "FAILED"))
    return sum(1 for _, ok in results if not ok)


def archive_unattended(api=None, environ=None, config=None, api_factory=None):
    """Archive recent fights of the primary then of each LEEKWARS_ACCOUNTS account, export
    them per version and refresh the summary once (CI).

    Returns a process exit code: 0 done, 1 an archive failed, 2 no credentials, login
    refused or LEEKWARS_ACCOUNTS invalid. Fights without debug logs are reported, not an error.
    """
    config = load_config(required=False) if config is None else config
    environ = os.environ if environ is None else environ
    try:
        extras = extra_accounts(environ)
    except ValueError as error:
        print("Archive refused: {0}".format(error))
        return 2
    api, farmer = connect_unattended(api, environ, config)
    code = 0
    if farmer is None:
        code = 2
        if not extras:
            return code
    else:
        if archive_recent_fights(api, config, farmer) is None:
            code = 1
    failed = run_on_extra_accounts(
        extras, api_factory or LWApi,
        lambda extra_api, extra_farmer: archive_recent_fights(extra_api, config, extra_farmer) is not None)
    refresh_analysis_files(config)
    return code or (1 if failed else 0)


def push_primary(api, farmer, config, environ):
    """PUSH to the already connected primary account. Returns 0 or 1."""
    login = farmer["login"]
    try:
        by_login = login_credentials(environ) is not None or not environ.get("LEEKWARS_API_KEY", "").strip()
        delete = by_login and environ.get("LEEKWARS_DELETE_REMOTE_ONLY", "").strip().lower() == "true"
        summary = deploy_local_ais(api, config["AIs_folder"], allow_create=by_login,
                                   confirm_delete=confirm_unattended_delete if delete else None)
    except (RuntimeError, ValueError) as error:
        print("PUSH failed: {0}".format(error))
        return 1
    record_publication(config, login, summary)
    ReleaseFile.publish(api, config["AIs_folder"], login, environ, data_folder=config["data_folder"])
    return 0


def push_extra(api, farmer, config, environ):
    """PUSH to an extra account: login session, creates missing AIs, never deletes."""
    try:
        summary = deploy_local_ais(api, config["AIs_folder"], allow_create=True, confirm_delete=None)
    except (RuntimeError, ValueError) as error:
        print("PUSH failed: {0}".format(error))
        return False
    record_publication(config, farmer["login"], summary)
    ReleaseFile.publish(api, config["AIs_folder"], farmer["login"], environ, data_folder=config["data_folder"])
    return True


def push_unattended(api=None, environ=None, config=None, api_factory=None):
    """PUSH the sources to the primary account, then to each LEEKWARS_ACCOUNTS account,
    without any prompt (CI, tags).

    The primary creates missing AIs only with a login session (an API key cannot) and moves
    remote-only items to the trash only with a login session and LEEKWARS_DELETE_REMOTE_ONLY=true;
    extra accounts never delete anything. Sources that differ from HEAD are refused, so
    that the recorded commit message describes exactly what fights. A failing account does
    not stop the others. Returns a process exit code: 0 deployed or already up to date
    everywhere, 1 a deployment failed, 2 no credentials, login refused or LEEKWARS_ACCOUNTS
    invalid, 3 sources differ from the last commit.
    """
    config = load_config(required=False) if config is None else config
    environ = os.environ if environ is None else environ
    git_state = FightArchive.read_git_state(config["AIs_folder"])
    if git_state["dirty"]:
        print("Unattended PUSH refused: sources differ from the last commit "
              "(or git is unavailable): {0}".format(", ".join(git_state["dirty_files"]) or "?"))
        return 3
    try:
        extras = extra_accounts(environ)
    except ValueError as error:
        print("Unattended PUSH refused: {0}".format(error))
        return 2
    api, farmer = connect_unattended(api, environ, config)
    code = 0
    if farmer is None:
        code = 2
        if not extras:
            return code
    else:
        print("Unattended PUSH of {0} ({1}) to {2}".format(
            git_state["commit"][:12], git_state["subject"], farmer["login"]))
        code = push_primary(api, farmer, config, environ)
    failed = run_on_extra_accounts(
        extras, api_factory or LWApi,
        lambda extra_api, extra_farmer: push_extra(extra_api, extra_farmer, config, environ))
    return code or (1 if failed else 0)


def run(arguments):
    """`Garden.py` opens the menu; `push`, `archive` and `export` never prompt."""
    if not arguments:
        main()
        return 0
    if arguments == ["push"]:
        return push_unattended()
    if arguments == ["archive"]:
        return archive_unattended()
    if arguments == ["export"]:
        refresh_analysis_files(load_config(required=False))
        return 0
    print("Usage: Garden.py [push|archive|export]")
    return 64


MAX_PRINTED_LOG_FAILURES = 10


def describe_log_failure(failure):
    """One console line about a failed debug-logs download (no secret involved)."""
    age = failure.get("age_seconds")
    return ("Logs of fight {fight_id}: HTTP {status}, fight age {age}, auth {mode}, "
            "re-authentication {reauth}{note}; server said: {error}").format(
        fight_id=failure.get("fight_id"), status=failure.get("status"),
        age="unknown" if age is None else "{0} s".format(age),
        mode=failure.get("mode", "unknown"),
        reauth=failure.get("reauthentication", "unknown"),
        note=(" [logs not available yet]" if failure.get("not_ready")
              else " [fight date is in the future: clock skew? not treated as recent]"
              if failure.get("future_date")
              else " [login refused: session lost]" if failure.get("relogin_refused")
              else ""),
        error=FightArchive.redact_secrets(failure.get("error") or "") or "(empty)")


def archive_recent_fights(api, config, farmer):
    """Store recent fights and their debug logs locally."""
    print("\narchive_recent_fights()\n")
    try:
        stats = FightArchive.archive_fights(
            api, config["data_folder"], farmer["id"], farmer["login"],
            retention=retention_versions(config)
        )
    except (RuntimeError, OSError, ValueError) as error:
        print("Archive failed: {0}".format(error))
        return None
    print("{listed} fights listed: {archived} archived, {skipped} already archived, "
          "{pending} not finished, {expired} outside the retention window, "
          "{errors} errors, {logs_missing} without debug logs."
          .format(**stats))
    for failure in stats.get("log_failures", [])[:MAX_PRINTED_LOG_FAILURES]:
        print(describe_log_failure(failure))
    hidden = len(stats.get("log_failures", [])) - MAX_PRINTED_LOG_FAILURES
    if hidden > 0:
        print("... and {0} more (see logs_error in each meta.json).".format(hidden))
    if stats.get("interrupted"):
        print("Warning: archive interrupted after repeated HTTP 401 on debug logs "
              "(session or credentials rejected). The remaining fights were not "
              "processed; reconnect (restart Garden) and archive again.")
    not_ready = stats.get("logs_not_ready", 0)
    if not_ready:
        print("Warning: {0} recent fight(s) (under {1} s old) have no debug logs yet "
              "(HTTP 401/403/404; the server may publish them late: unconfirmed). "
              "They will be retried: run the archive again in a few minutes."
              .format(not_ready, FightArchive.LOGS_NOT_READY_SECONDS))
    if stats["logs_missing"] - not_ready > 0:
        print("Warning: {0} fight(s) archived without debug logs (see logs_status and "
              "logs_error in meta.json); they will be retried on the next archive."
              .format(stats["logs_missing"] - not_ready))
    pruned = stats["pruned"]
    if pruned["publications"] or pruned["fights"]:
        print("Retention: {0} old publications and {1} old fights removed."
              .format(pruned["publications"], pruned["fights"]))
    print("Stored under " + config["data_folder"])
    return stats


def write_fight_summary(config):
    """Refresh the git-tracked summary of the archive (Data/resume.md)."""
    try:
        print("Summary: " + FightSummary.write_summary(config["data_folder"]))
    except (OSError, ValueError, KeyError) as error:
        print("Summary failed: {0}".format(error))


def export_archived_fights(config, version_id=None):
    """Write one analysis file per version."""
    try:
        exported = FightArchive.export_for_analysis(config["data_folder"], version_id)
    except (OSError, ValueError, KeyError) as error:
        print("Export failed: {0}".format(error))
        return {}
    if not exported:
        print("No archived fight to export.")
    for version, (path, count) in sorted(exported.items()):
        print("{0}: {1} fights -> {2}".format(version, count, path))
    return exported


def confirm_remote_deletions(remote_files, remote_folders):
    if not remote_files and not remote_folders:
        return False

    print("\nRemote-only items to move to the Leek Wars trash:")
    for path in remote_files:
        print("\tAI: " + path)
    for path in remote_folders:
        print("\tFolder: " + path)
    return input("Type DELETE to remove these remote-only items: ").strip() == "DELETE"


def is_yes_confirmation(value):
    return value.strip().lower() in ("y", "yes")


def main():
    """Main function, it constites of a Menu where you can select
    an action to perform:
    """
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██████▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁████▓▓▓▓▓▓████▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁████▁▁██▓▓▓▓▓▓▓▓▓▓██▁▁████▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁██▓▓▓▓████▓▓▓▓▓▓▓▓▓▓████▓▓▓▓██▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁██▓▓▓▓▓▓▓▓██▓▓▓▓▓▓▓▓▓▓██▓▓▓▓▓▓▓▓██▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁██▓▓▓▓▓▓▓▓▓▓██▓▓▓▓▓▓▓▓▓▓██▓▓▓▓▓▓▓▓▓▓██▁▁▁▁")
    print("▁▁▁▁▁▁▁▁██▓▓▓▓▓▓▓▓▓▓▓▓██▓▓▓▓▓▓██▓▓▓▓▓▓▓▓▓▓▓▓██▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁██▓▓▓▓▓▓▓▓▓▓██▓▓▓▓▓▓██▓▓▓▓▓▓▓▓▓▓██▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁██▓▓▓▓▓▓▓▓▓▓██▓▓██▓▓▓▓▓▓▓▓▓▓██▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▓▓▓▓▓▓▓▓██▓▓██▓▓▓▓▓▓▓▓██▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▓▓▓▓▓▓▓▓██▓▓▓▓▓▓▓▓██▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▁▁▁▁▁▁██▁▁▁▁▁▁██▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▁▁▁▁▁▁▁▁▁▁██▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▁▁▁▁▁▁▁▁▁▁██▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▁▁██▁▁██▁▁██▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▁▁██▁▁██▁▁██▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▒▒▒▒▁▁▒▒▒▒██▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▁▁▁▁▁▁▁▁▁▁██▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▁▁██▁▁▁▁▁▁██▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██▁▁▁▁▁▁██▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁██████▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")
    print("▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁▁")

    print("\nWelcome to the Leek Garden, a tool to empower your leeks on LeekWars!")
    print(
        "\nTry to login on the LeekWars Api, please ensure that LWGarden/src/config.json is present, with your username and password")
    config = load_config()
    api = LWApi()
    accounts = config["accounts"]
    principal = next(p for p in accounts if p["primary"] == 'true')
    secondaries = list(p for p in accounts if p["primary"] == 'false')
    api_key = os.environ.get("LEEKWARS_API_KEY", "").strip()
    if api_key:
        print("\nConnecting to the primary account with LEEKWARS_API_KEY")
    else:
        print(principal["username"])
    if connect_primary(api, principal, api_key):
        farmer = api.get_farmer_self()["farmer"]
        print("\nYou are connected as {farmer_name}".format(farmer_name=farmer["login"]))
    else:
        print("\nCannot authenticate to the configured primary Leek Wars account.\n")
        exit()

    menu = {
        '1': "PULL (Leek Wars -> local): download AIs and replace the local source folder.",
        '2': "Launch fight",
        '3': "Get Register",
        '4': "Get Farmer's Throphies",
        '5': "PUSH local .leek/.ts sources to primary account; optionally delete remote-only items.",
        '6': "PUSH local .leek/.ts sources to secondary accounts; optionally delete remote-only items.",
        '7': "ARCHIVE recent fights and their debug logs, then EXPORT all versions.",
        '8': "EXPORT archived fights of one version only (for AI analysis).",
        '9': "Exit"
    }
    while True:
        options = sorted(menu.keys())

        print("\n")

        for entry in options:
            print(entry, menu[entry])

        selection = input("Please Select:")
        if selection == '1':
            confirmation = input(
                "PULL will replace the configured local AI folder. Type OVERWRITE to continue: ")
            if confirmation.strip() == "OVERWRITE":
                try:
                    get_all_ais(api, config["AIs_folder"])
                except RuntimeError as error:
                    print("PULL failed: {0}".format(error))
            else:
                print("PULL cancelled.")
        elif selection == '2':
            print("delete")
        elif selection == '3':
            get_register(api, config)
        elif selection == '4':
            get_farmer_trophies(api, config["AIs_folder"])
        elif selection == '5':
            confirmation = input(
                "PUSH local .leek/.ts source files to primary account {0}? [y/N]: ".format(farmer["login"]))
            if is_yes_confirmation(confirmation):
                try:
                    summary = deploy_local_ais(api, config["AIs_folder"], confirm_remote_deletions)
                except RuntimeError as error:
                    print("PUSH failed: {0}".format(error))
                else:
                    record_publication(config, farmer["login"], summary)
                    ReleaseFile.publish(api, config["AIs_folder"], farmer["login"], data_folder=config["data_folder"])
            else:
                print("PUSH cancelled.")
        elif selection == '6':
            confirmation = input(
                "PUSH local .leek/.ts source files to secondary accounts? [y/N]: ")
            if is_yes_confirmation(confirmation):
                push_secondaries_then_reconnect(
                    api, principal, api_key, secondaries, config["AIs_folder"],
                    confirm_remote_deletions,
                    on_published=lambda login, summary: (
                        record_publication(config, login, summary),
                        ReleaseFile.publish(api, config["AIs_folder"], login, data_folder=config["data_folder"]))
                )
            else:
                print("PUSH cancelled.")
        elif selection == '7':
            archive_recent_fights(api, config, farmer)
            refresh_analysis_files(config)
        elif selection == '8':
            version_id = input("Version id (empty = all retained versions): ").strip()
            export_archived_fights(config, version_id or None)
            write_fight_summary(config)
        elif selection == '9':
            break
        else:
            print("Unknown Option Selected!")


def normalize_ai_path(path):
    """Validate and normalize a path relative to the AI filesystem root."""
    normalized = path.replace("\\", "/").strip("/")
    parts = normalized.split("/")
    if not normalized or any(part in ("", ".", "..") for part in parts):
        raise ValueError("Invalid AI path: " + path)
    return "/".join(parts)


def local_path_for_ai(root_folder, ai_path):
    return os.path.join(root_folder, *normalize_ai_path(ai_path).split("/"))


def read_remote_tree(api):
    """Return the remote AI tree, or raise with the server error instead of a KeyError."""
    tree = api.get_ai_tree()
    if (not isinstance(tree, dict) or not isinstance(tree.get("folders"), list)
            or not isinstance(tree.get("files"), list)):
        error = tree.get("error") if isinstance(tree, dict) else None
        raise RuntimeError(
            "Could not read the remote AI tree (server error: {0}). "
            "The session may have expired: restart Garden.".format(error or "unexpected response")
        )
    return tree


def get_all_ais(api, root_folder: str):
    """Download all AI files, preserving their paths in the local source folder."""
    print("\nget_all_ais()\n")
    ai_tree = read_remote_tree(api)

    root_folder = os.path.abspath(root_folder)
    print("Delete previous files & folder under " + root_folder)
    if os.path.exists(root_folder):
        rmtree(root_folder)
    os.makedirs(root_folder)

    for folder in sorted(ai_tree["folders"], key=lambda path: path.count("/")):
        os.makedirs(local_path_for_ai(root_folder, folder), exist_ok=True)

    for ai in ai_tree["files"]:
        path = normalize_ai_path(ai["path"])
        if ReleaseFile.is_release_file(path):
            continue  # generated at each PUSH, never a source
        extension = os.path.splitext(path)[1].lower()
        local_path = path if extension in SUPPORTED_AI_SOURCE_EXTENSIONS else path + ".leek"
        destination = local_path_for_ai(root_folder, local_path)
        os.makedirs(os.path.dirname(destination), exist_ok=True)
        code = api.read_ai(path)["code"]
        with open(destination, "w", encoding="utf-8") as outfile:
            outfile.write(code)


def push_secondaries_then_reconnect(api, principal, api_key, secondaries, root_folder,
                                    confirm_delete=None, on_published=None):
    """PUSH to the secondary accounts, then always log back in as the primary.

    If that reconnection fails too, its error names and chains the original failure.
    """
    failure = None
    try:
        push_all_ais(api, secondaries, root_folder, confirm_delete, on_published)
    except RuntimeError as error:
        failure = error
        print("PUSH to secondary accounts failed: {0}".format(error))
    finally:
        if not connect_primary(api, principal, api_key):
            cause = failure or sys.exc_info()[1]
            message = "Could not reconnect to the primary account."
            if cause is not None:
                message += " Earlier failure: {0!r}".format(cause)
            raise RuntimeError(message) from cause


def push_all_ais(api, secondaries, root_folder, confirm_delete=None, on_published=None):
    """Deploy local AI files to each secondary account."""
    print("\npush_all_ais()\n")
    for secondary in secondaries:
        if not api.connect(secondary["username"], secondary["password"]):
            raise RuntimeError("Could not connect to a secondary account.")
        farmer2 = api.get_farmer_self()["farmer"]
        print("\nDeploy to the account {farmer_name}\n".format(farmer_name=farmer2["login"]))
        summary = deploy_local_ais(api, root_folder, confirm_delete)
        if on_published:
            on_published(farmer2["login"], summary)


def deploy_local_ais(api, root_folder, confirm_delete=None, allow_create=True):
    """Create or update local LeekScript and TypeScript files on the account.

    With allow_create=False, nothing is written if an AI or folder would have to be
    created: a partial deployment leaves imports pointing at missing files.

    Returns the counts of changes and a hash of the deployed sources.
    """
    local_entries = get_local_ais(root_folder)
    local_folders = [entry for entry in local_entries if entry.type == "folder"]
    local_files = [entry for entry in local_entries if entry.type == "file"]
    if not local_files:
        raise ValueError("No .leek or .ts files found under " + root_folder)

    local_file_paths = []
    for local_file in local_files:
        remote_name = local_file.name
        if local_file.extension == ".ts":
            remote_name += ".ts"
        local_path = "/".join(
            part for part in (local_file.relative_path, remote_name) if part
        )
        local_file_paths.append((normalize_ai_path(local_path), local_file))
    if len({path for path, _ in local_file_paths}) != len(local_file_paths):
        raise ValueError("Multiple local source files map to the same remote AI path.")
    local_file_path_set = {path for path, _ in local_file_paths}
    local_folder_paths = {
        normalize_ai_path(entry.relative_path) for entry in local_folders
    }

    remote_tree = read_remote_tree(api)
    existing_folders = {normalize_ai_path(path) for path in remote_tree["folders"]}
    existing_files = {normalize_ai_path(ai["path"]) for ai in remote_tree["files"]}
    remote_only_files = sorted(
        path for path in existing_files - local_file_path_set
        if not ReleaseFile.is_release_file(path))
    remote_only_folders = sorted(
        existing_folders - local_folder_paths,
        key=lambda path: (path.count("/"), path),
        reverse=True
    )
    if not allow_create:
        missing = sorted((local_file_path_set - existing_files)
                         | (local_folder_paths - existing_folders - {""}))
        if missing:
            raise RuntimeError(
                "nothing was deployed: these AIs or folders do not exist on the account and an "
                "API key cannot create them. Create them by hand on Leek Wars (empty), or keep "
                "the code in an existing file: " + ", ".join(missing))
    delete_remote_only = False
    if remote_only_files or remote_only_folders:
        if confirm_delete is None:
            print("Remote-only items were kept; no deletion confirmation was provided.")
        else:
            delete_remote_only = confirm_delete(remote_only_files, remote_only_folders)

    for local_folder in sorted(local_folders, key=lambda entry: entry.relative_path.count("/")):
        path = normalize_ai_path(local_folder.relative_path)
        if path not in existing_folders:
            print("\tCreate folder: " + path, end="")
            result = api.new_folder(path)
            if not result.ok:
                raise RuntimeError("Could not create folder {0}: {1}".format(path, result.content))
            existing_folders.add(path)
            print(" -> Done!")

    created = 0
    updated = 0
    unchanged = 0
    for local_path, local_file in local_file_paths:
        if local_path in existing_files:
            remote_code = api.read_ai(local_path)["code"]
            remote_hash = hashlib.sha512(remote_code.encode("utf-8")).hexdigest()
            if remote_hash == local_file.hash:
                unchanged += 1
                continue
            action = "Update"
        else:
            action = "Create"
            folder_path, _, name = local_path.rpartition("/")
            result = api.create_ai(folder_path, name, version=4)
            if not result.ok:
                raise RuntimeError("Could not create AI {0}: {1}".format(local_path, result.content))
            created_path = result.json().get("path")
            if not created_path:
                raise RuntimeError("The API did not return a path for the new AI " + local_path)
            local_path = normalize_ai_path(created_path)

        print("\t{0} AI: {1}".format(action, local_path), end="")
        result = api.write_ai(local_path, local_file.content)
        if not result.ok:
            raise RuntimeError("Could not write AI {0}: {1}".format(local_path, result.content))
        if action == "Create":
            created += 1
            existing_files.add(local_path)
        else:
            updated += 1
        print(" -> Done!")

    deleted_files = 0
    deleted_folders = 0
    if delete_remote_only:
        for path in remote_only_files:
            print("\tMove remote-only AI to trash: " + path)
            result = api.delete_ai(path)
            if not result.ok:
                raise RuntimeError("Could not delete remote AI {0}: {1}".format(path, result.content))
            deleted_files += 1
            print("\t -> Done!")

        for path in remote_only_folders:
            print("\tMove remote-only folder to trash: " + path)
            result = api.delete_folder(path)
            if not result.ok:
                raise RuntimeError("Could not delete remote folder {0}: {1}".format(path, result.content))
            deleted_folders += 1
            print("\t -> Done!")

    print("\nDeployment complete: {0} created, {1} updated, {2} unchanged, "
          "{3} remote AIs and {4} folders moved to trash."
          .format(created, updated, unchanged, deleted_files, deleted_folders))
    return {
        "created": created,
        "updated": updated,
        "deleted_files": deleted_files,
        "deleted_folders": deleted_folders,
        "source_hash": FightArchive.hash_sources(
            (path, local_file.hash) for path, local_file in local_file_paths
        ),
    }


def Fight(api, config):
    print("\nFight()\n")


def get_register(api, config):
    print("\nRegister()\n")
    registers = api.get_registers("82210")
    menu = {}
    i = 0
    for register in registers["registers"]:
        menu[str(i)] = register["key"]
        i += 1

    while True:
        options = sorted(menu.keys())
        for entry in options:
            print(entry, menu[entry])
        selection = input("Please Select: (input any other key to exit)")
        if options.__contains__(selection):
            selected_register = next(filter(lambda x: x["key"] == menu[selection], registers["registers"]))
            last = sorted(json.loads(selected_register["value"]).values(), reverse=True)
            print(last)
            somme = sum(last)
            total = len(last)
            print(somme / total)
            print(last[0])
        else:
            break
        print("\n")


def get_farmer_trophies(api, config):
    selection = input("Please enter farmer id: ")
    trophies = api.get_farmer_trophies(selection)
    pyro = next(filter(lambda x: x["code"] == "explorator", trophies["trophies"]))
    print(pyro)


def get_local_ais(root_folder, local_ais=None):
    """recursive function to get all AIs"""
    if local_ais is None:
        local_ais = []
    root_folder = os.path.abspath(root_folder)
    if not os.path.isdir(root_folder):
        raise ValueError("AI source folder does not exist: " + root_folder)

    # walk() is working recursively
    for (dirpath, dirnames, filenames) in os.walk(root_folder):
        relative_dir = os.path.relpath(dirpath, root_folder)
        relative_dir = "" if relative_dir == "." else relative_dir.replace(os.sep, "/")
        if not relative_dir:
            dirnames[:] = [
                dirname for dirname in dirnames
                if dirname != ARCHIVED_SOURCE_FOLDER
            ]
        for filename in filenames:
            extension = os.path.splitext(filename)[1].lower()
            if extension not in SUPPORTED_AI_SOURCE_EXTENSIONS:
                continue
            with open(os.path.join(dirpath, filename), 'rb') as file:
                filecontent = file.read()
            try:
                filecontent = filecontent.decode("utf-8")
            except UnicodeDecodeError:
                print("Info: {0} uses Windows-1252; decoding for API upload."
                      .format("/".join(part for part in (relative_dir, filename) if part)))
                filecontent = filecontent.decode("cp1252")
            filecontent = filecontent.replace("\r\n", "\n").replace("\r", "\n")
            local_ais.append(type('', (object,), {
                "name": os.path.splitext(filename)[0],
                "extension": extension,
                "content": filecontent,
                "hash": hashlib.sha512(filecontent.encode('utf-8')).hexdigest(),
                "folder": os.path.basename(dirpath.replace(root_folder, '')),
                "relative_path": relative_dir,
                "type": "file"
            })())
        for dirname in dirnames:
            relative_path = "/".join(part for part in (relative_dir, dirname) if part)
            local_ais.append(type('', (object,), {
                "name": dirname,
                "content": "",
                "hash": "",
                "folder": os.path.basename(dirpath.replace(root_folder, '')),
                "relative_path": relative_path,
                "type": "folder"
            })())
    return local_ais


# Here goes all the magic
if __name__ == "__main__":
    sys.exit(run(sys.argv[1:]))
