#!/usr/bin/env python3
"""The Memory Bank run state machine: where a task is in the pipeline, mechanically.

The mb-* procedures already describe the pipeline in prose, and prose is skipped:
a task marked BUILD complete with red checks, a reviewer asked to approve its own
diff, a plan gate nobody ever saw. This file owns the parts that can be checked —
which stage comes next, whether a gate is open, whether the attempt limit is spent —
so procedures and the dsh-mb-run plugin read one answer instead of deriving it.

    scripts/mb-run.py start  <project> --title "..." --mode task --level 3 [--id slug]
    scripts/mb-run.py status <project> [--json]
    scripts/mb-run.py enter  <project> --stage build
    scripts/mb-run.py done   <project> --stage plan [--note "..."]
    scripts/mb-run.py check  <project> --command "<check cmd>" [--narrow "..."] [--full "..."]
    scripts/mb-run.py gate   <project> --kind gate1|gate2|question --question "..."
    scripts/mb-run.py answer <project> --choice approve|reject|... [--by user|agent|autopilot]
    scripts/mb-run.py review <project> --file verdict.json [--by reviewer-name]
    scripts/mb-run.py lesson <project> --text "..." [merged...]
    scripts/mb-run.py finish <project> [--cancelled]

The project may be written before or after the subcommand: the procedures, the README and
the panel all write ``start <project> --title …``, and that form used to parse nothing and
exit 0 — a silent success with no run file. ``--title`` is required for the same reason.

State lives in <project>/memory-bank/.run/<id>.json, matching schemas/run.schema.json.
One active run per project: `start` refuses to overwrite an unfinished one — and it
refuses to reuse the file name of a finished run too, because that file is its record.

Exit 0 = ok, 1 = refused (a rule said no, with the reason on stderr), 2 = usage/IO.
State on disk uses the same file the procedures and the plugin read — no second truth.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import sys
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
PLUGIN_ROOT = SCRIPT_DIR.parent
RUN_SCHEMA = PLUGIN_ROOT / "schemas" / "run.schema.json"
REVIEW_SCHEMA = PLUGIN_ROOT / "schemas" / "review.schema.json"

SCHEMA_VERSION = 1

# The pipeline as a list of stages and the routes between them, by mode. Mirrors the
# The stage route per mode, human gates, decisions and attempt limits live in one file:
# schemas/routes.json. Both this runner and dsh-plugin/index.js read it, so a route changed
# there changes both sides at once instead of drifting.
ROUTES = json.loads((PLUGIN_ROOT / "schemas" / "routes.json").read_text(encoding="utf-8"))
MODES: dict[str, list[str]] = ROUTES["modes"]
GATE_KINDS = set(ROUTES["gates"])
DECISIONS = ROUTES["decisions"]
ATTEMPT_LIMIT = ROUTES["attempt_limit"]

# Modes that never stop for a human: small enough that a wrong call is cheap to undo.
NO_GATE_MODES = {"bug", "refactor"}


class Refused(Exception):
    """A rule said no. The message is what the caller prints."""


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def elapsed_ms(started_at: str | None) -> int | None:
    """Milliseconds from an attempt's open to now, or None when the open is unreadable.

    The timeline draws how long each stage took. That cannot be derived from the close
    timestamps: closing a stage and opening the next write the same moment, so a reader
    that measures a stage to its own close gets zero. The runner is the only place that
    knows both ends.
    """
    if not started_at:
        return None
    try:
        started = datetime.fromisoformat(started_at)
    except ValueError:
        return None
    if started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    return max(0, int((datetime.now(timezone.utc) - started).total_seconds() * 1000))


def run_dir(project: Path) -> Path:
    d = project / "memory-bank" / ".run"
    d.mkdir(parents=True, exist_ok=True)
    return d


def runs(project: Path) -> list[Path]:
    """Run files only: a stray JSON beside them is skipped, not fatal."""
    d = project / "memory-bank" / ".run"
    if not d.is_dir():
        return []
    kept = []
    for path in sorted(d.glob("*.json")):
        try:
            if is_run_file(json.loads(path.read_text(encoding="utf-8"))):
                kept.append(path)
        except (OSError, json.JSONDecodeError):
            kept.append(path)  # a broken run must still be reported by load()
    return kept


def next_free(directory: Path, slug: str) -> Path:
    """The first `<slug>.<n>.json` that is not taken: where a reopened run keeps its predecessor."""
    n = 2
    while (directory / f"{slug}.{n}.json").exists():
        n += 1
    return directory / f"{slug}.{n}.json"


def is_run_file(data: Any) -> bool:
    """Whether a JSON file in `.run/` is a run this script wrote.

    The directory is a working area: reviewers leave verdicts, agents leave drafts. Those
    are skipped — not read as a run of an unknown version, which used to take `status`
    and the panel down for as long as the file was there.
    """
    return (
        isinstance(data, dict)
        and isinstance(data.get("id"), str)
        and isinstance(data.get("status"), str)
        and isinstance(data.get("stage"), str)
        and "version" in data
    )


def load(path: Path) -> dict[str, Any]:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise Refused(f"{path}: not valid JSON ({exc})") from exc
    version = data.get("version")
    if version != SCHEMA_VERSION:
        raise Refused(
            f"{path}: run format version {version!r}, this script knows {SCHEMA_VERSION}. "
            "Update the plugin or the run rather than guessing at the fields."
        )
    return data


def save(path: Path, run: dict[str, Any]) -> None:
    run["updatedAt"] = now()
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(run, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tmp.replace(path)


def active(project: Path) -> tuple[Path, dict[str, Any]] | None:
    """The one unfinished run, if any."""
    found = []
    for path in runs(project):
        run = load(path)
        if run["status"] not in ("finished", "cancelled"):
            found.append((path, run))
    if len(found) > 1:
        ids = ", ".join(p.stem for p, _ in found)
        raise Refused(f"more than one active run ({ids}); finish or cancel one before starting another")
    return found[0] if found else None


def require_active(project: Path) -> tuple[Path, dict[str, Any]]:
    current = active(project)
    if current is None:
        raise Refused(
            f"no active run in {project}; start one with `mb-run.py start` "
            "(mb-van does this, or mb-go for a small task)"
        )
    return current


# A gate a person must answer. The run can be told not to stop at them: the Memory Bank adapter
# declares `autonomous: yes` where the person wants the agent to carry the task through and be asked
# only for something it cannot do on its own — access to a screen someone else is using.
PERSON_GATES = {"gate1", "gate2"}


def route(run: dict[str, Any]) -> list[str]:
    mode = run["mode"]
    if mode not in MODES:
        raise Refused(f"unknown mode {mode!r}; expected one of {', '.join(MODES)}")
    stages = MODES[mode]
    if run.get("autonomous"):
        return [stage for stage in stages if stage not in PERSON_GATES]
    return stages


def next_stage(run: dict[str, Any], stage: str) -> str | None:
    order = route(run)
    if stage not in order:
        raise Refused(f"stage {stage!r} is not part of mode {run['mode']!r} ({' → '.join(order)})")
    i = order.index(stage)
    return order[i + 1] if i + 1 < len(order) else None


def validate_with_schema(kind: str, payload: Any, schema_path: Path) -> list[str]:
    """Validate against the repo's schema when jsonschema is installed.

    Without the package the checks below still hold the invariants that matter —
    required keys, enums and types — because a reviewer's verdict is small and the
    points that decide routing are few. The schema file stays the single source.
    """
    try:
        import jsonschema  # type: ignore
    except ImportError:
        return fallback_check(kind, payload)
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    validator = jsonschema.Draft202012Validator(schema)
    return [f"{'.'.join(str(p) for p in e.path) or '<root>'}: {e.message}" for e in sorted(
        validator.iter_errors(payload), key=lambda e: list(e.path))]


def fallback_check(kind: str, payload: Any) -> list[str]:
    errors: list[str] = []
    if not isinstance(payload, dict):
        return [f"<root>: expected an object, got {type(payload).__name__}"]
    if kind == "review":
        for key in ("blocking", "notes", "passed", "plan"):
            if not isinstance(payload.get(key), list):
                errors.append(f"{key}: required array")
        for key in ("blocking", "notes"):
            for i, item in enumerate(payload.get(key) or []):
                if not isinstance(item, dict):
                    errors.append(f"{key}[{i}]: expected an object")
                    continue
                for field in ("file", "line", "message", "origin"):
                    if field not in item:
                        errors.append(f"{key}[{i}].{field}: required")
                if item.get("origin") not in (None, "new", "unfixed", "from_fix"):
                    errors.append(f"{key}[{i}].origin: {item.get('origin')!r} not allowed")
                if not str(item.get("message") or "").strip():
                    errors.append(f"{key}[{i}].message: empty")
        for i, item in enumerate(payload.get("plan") or []):
            if not isinstance(item, dict):
                errors.append(f"plan[{i}]: expected an object")
                continue
            if item.get("status") not in ("done", "partial", "missing"):
                errors.append(f"plan[{i}].status: {item.get('status')!r} not allowed")
            for field in ("task", "note"):
                if field not in item:
                    errors.append(f"plan[{i}].{field}: required")
    elif kind == "run":
        for key in ("version", "id", "project", "mode", "level", "status", "stage", "attempts"):
            if key not in payload:
                errors.append(f"{key}: required")
        # The suggestion is optional, but a present one is held to the same rule as the schema:
        # a mode outside the routes or a level outside 1-4 would route a run nowhere.
        suggestion = payload.get("suggestion")
        if suggestion is not None:
            if not isinstance(suggestion, dict):
                errors.append("suggestion: expected an object or null")
            else:
                if suggestion.get("choice") not in MODES:
                    errors.append(f"suggestion.choice: {suggestion.get('choice')!r} not allowed")
                score = suggestion.get("score")
                if not isinstance(score, int) or not 1 <= score <= 4:
                    errors.append(f"suggestion.score: {score!r} not in 1-4")
    return errors


# --- commands ---------------------------------------------------------------


def slugify(title: str) -> str:
    """A run file name from a title, whatever alphabet the title is in.

    A Latin title was transliterated to `a-z0-9`, so a Cyrillic one — which this project's
    backlog is full of — collapsed to the single name `task`, and two different tasks could
    not be told apart. Cyrillic (and the rest of what `str.isalnum` accepts) survives; a
    title with no usable characters still falls back to a number rather than to `task`.
    """
    text = unicodedata.normalize("NFKC", title).lower()
    slug = re.sub(r"[^\w\-]+", "-", text, flags=re.UNICODE).strip("-")[:60].strip("-")
    if not re.search(r"\w", slug, flags=re.UNICODE):
        # Nothing but separators (or nothing at all): name it after its digest, so two such
        # tasks still get two different runs instead of sharing one.
        slug = f"run-{hashlib.sha1(title.encode('utf-8')).hexdigest()[:8]}"
    return slug or "run"


def load_suggestion(path: str | None) -> dict[str, Any] | None:
    """Read the answer the panel wrote, or refuse in words the caller can act on.

    The suggestion is produced by the model inside DSH — this runner has no route to a provider
    and must not invent one: a second client would need a second copy of the credentials. So a
    missing answer is a refusal that names the way to get one, never a silent default.
    """
    if not path:
        return None
    file = Path(path)
    try:
        payload = json.loads(file.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise Refused(
            f"no suggestion file at {file}. The suggestion is produced in the Memory Bank panel "
            "(it needs the harness model); pass --mode/--level instead, or start the task from the panel."
        ) from None
    except (OSError, json.JSONDecodeError) as error:
        raise Refused(f"the suggestion file {file} is unreadable: {error}") from None
    suggestion = payload.get("suggestion", payload) if isinstance(payload, dict) else None
    if not isinstance(suggestion, dict):
        raise Refused(f"the suggestion file {file} holds no suggestion object")
    choice = suggestion.get("choice")
    score = suggestion.get("score")
    if choice not in MODES:
        raise Refused(f"the suggestion names mode {choice!r}; expected one of {', '.join(MODES)}")
    if not isinstance(score, int) or score < 1 or score > 4:
        raise Refused(f"the suggestion names level {score!r}; expected 1-4")
    confidence = suggestion.get("confidence")
    if confidence is not None and not (isinstance(confidence, (int, float)) and 0 <= confidence <= 1):
        raise Refused(f"the suggestion confidence {confidence!r} is not between 0 and 1")
    return {
        "choice": choice,
        "score": score,
        "confidence": confidence,
        "reason": suggestion.get("reason"),
        "source": "model",
        "route": suggestion.get("route") if isinstance(suggestion.get("route"), dict) else None,
        "at": now(),
    }


def cmd_start(project: Path, args: argparse.Namespace) -> int:
    current = active(project)
    if current is not None:
        path, run = current
        raise Refused(
            f"run {run['id']!r} is still active at stage {run['stage']!r} (status {run['status']}). "
            "Finish it, or cancel it with `mb-run.py finish --cancelled`, before starting another."
        )
    slug = args.id or slugify(args.title or "")
    if not re.fullmatch(r"[\w][\w.-]*", slug, flags=re.UNICODE):
        raise Refused(f"run id {slug!r} must be lowercase letters, digits, dot, dash or underscore")
    # A finished run is still the record of what happened: attempts, the gate decision, checks
    # and the review. `active()` cannot see it, and `save` below writes by file name, so starting
    # the same task again used to replace that record without a word — and `.run/` is not in git.
    # A deliberate re-run is a new run under a new name.
    # `--reopen`: the new run continues the same name, the old one is kept beside it
    # (`<slug>.<n>.json`) — nothing is lost and no path is required of the user.
    existing = run_dir(project) / f"{slug}.json"
    if existing.exists() and not args.reopen:
        previous = load(existing)
        raise Refused(
            f"run {slug!r} already exists ({previous['status']}, stage {previous['stage']!r}) in "
            f"{existing}. A finished run is the record of what happened; to run the task again, "
            "start it with --reopen: the previous record is kept alongside as "
            f"{slug}.<n>.json. (A different title or --id works too.)"
        )
    if existing.exists():
        kept = next_free(run_dir(project), slug)
        existing.rename(kept)
        print(f"kept the previous {slug!r} run as {kept.name}")
    # `--suggest`: the mode and the level come from the panel's model answer, which is written
    # into the run. An explicit `--mode`/`--level` still wins — the suggestion is offered, and a
    # person who says otherwise is not overruled by a guess.
    suggestion = load_suggestion(getattr(args, "from_suggestion", None))
    if getattr(args, "suggest", False) and suggestion is None:
        raise Refused(
            "no suggestion to use: --suggest needs the answer the panel wrote (--from-suggestion <file>). "
            "The model is called only inside DSH; turn the suggestion on in the Memory Bank settings "
            "and ask for it in the panel, or pass --mode/--level."
        )
    mode = suggestion["choice"] if suggestion else args.mode
    level = suggestion["score"] if suggestion else args.level
    if suggestion:
        if getattr(args, "mode", None) is not None:
            mode = args.mode
        if getattr(args, "level", None) is not None:
            level = args.level
    # Neither a flag nor a suggestion: the documented default for an unspecified task.
    mode = mode or "task"
    level = level if level is not None else 2
    path = run_dir(project) / f"{slug}.json"
    order = MODES[mode]
    stage = order[0]
    stamp = now()
    run = {
        "version": SCHEMA_VERSION,
        "id": slug,
        "project": str(project),
        "title": args.title or slug,
        # What was actually asked: a title is shortened for a list, the request is what the
        # agent has to read when the chat it was started from is not the one it runs in.
        "request": getattr(args, "request", None) or args.title or slug,
        "mode": mode,
        "level": level,
        "suggestion": suggestion,
        "autonomous": bool(getattr(args, "autonomous", False)),
        "status": "running",
        "stage": stage,
        "next": order[1] if len(order) > 1 else None,
        "attempts": [{"stage": stage, "status": "started", "at": stamp, "note": None, "ms": None, "agent": None}],
        "gate": None,
        "checks": None,
        "review": None,
        "lessons": [],
        "createdAt": stamp,
        "updatedAt": stamp,
    }
    errors = validate_with_schema("run", run, RUN_SCHEMA)
    if errors:
        raise Refused("run state violates schemas/run.schema.json:\n  " + "\n  ".join(errors))
    save(path, run)
    print(f"started {slug}: {' → '.join(order)}")
    if suggestion:
        print(f"  from a suggestion: {suggestion['choice']}, level {suggestion['score']}")
    print(f"stage: {stage}   status: running   state: {path}")
    return 0


def spend_attempt(path: Path, run: dict[str, Any], stage: str, force: bool) -> bool:
    """Charge one implementation attempt; False means the limit is spent.

    Retrying is how a run burns through its budget, so the limit is charged where an
    attempt is actually opened rather than per stage. Returns False after recording
    the blocked state, and the caller stops without raising, because the state on
    disk has already changed and the caller must not print a success line.
    """
    if stage not in ("build", "checks", "review"):
        return True
    used = sum(1 for a in run["attempts"] if a["stage"] == "build" and a["status"] != "skipped")
    limit = ATTEMPT_LIMIT.get(run["mode"], 3) + (run.get("grants") or 0)
    if not limit or used < limit or force:
        return True
    run["status"] = "blocked"
    run["gate"] = {
        "kind": "limit",
        "question": f"Implementation attempts: {used} of {limit}. Allow one more?",
        "openedAt": now(),
        "decision": None,
    }
    save(path, run)
    print(
        f"refused: {used} implementation attempts spent (limit {limit}); the run is blocked. "
        "A person decides: `answer --choice continue` or `finish --cancelled`.",
        file=sys.stderr,
    )
    return False


def cmd_enter(project: Path, args: argparse.Namespace) -> int:
    path, run = require_active(project)
    stage = args.stage
    # Entering the stage the run already sits in is how a resumed run says "I am
    # starting this stage now": open the attempt without moving anything. Answering
    # "cannot enter X from X" here would force a second command for no reason.
    if stage == run["stage"]:
        if run["gate"] and not run["gate"].get("decision"):
            raise Refused(
                f"gate {run['gate']['kind']!r} is open and undecided; answer it with "
                "`mb-run.py answer` before entering another stage"
            )
        for a in run["attempts"]:
            if a["stage"] == stage and a["status"] == "started":
                print(f"{run['id']}: {stage} attempt already open")
                return 0
        # The attempt limit is spent by retries, which only happen inside a stage
        # the run already reached; asking to open one more is the moment to stop.
        if not spend_attempt(path, run, stage, args.force):
            return 1
        run["attempts"].append({"stage": stage, "status": "started", "at": now(), "note": None, "ms": None, "agent": None})
        run["status"] = "running"
        save(path, run)
        print(f"{run['id']}: {stage} attempt opened (next: {run['next'] or 'done'})")
        return 0
    order = route(run)
    if stage not in order:
        raise Refused(f"stage {stage!r} is not part of mode {run['mode']!r} ({' → '.join(order)})")
    if run["gate"] and not run["gate"].get("decision"):
        raise Refused(
            f"gate {run['gate']['kind']!r} is open and undecided; answer it with "
            "`mb-run.py answer` before entering another stage"
        )
    if run["status"] == "blocked" and stage in ("build", "checks", "review"):
        raise Refused(
            "the implementation attempt limit is spent; a person decides "
            "`answer --choice continue` to allow another attempt, or `finish --cancelled`"
        )
    # Entering a stage that is not the expected next one is allowed only forwards
    # along the route, so a resumed run can skip a stage it already finished.
    expected = next_stage(run, run["stage"]) or "done"
    allowed_ahead = order[order.index(run["stage"]) + 1:]
    if stage != expected and stage not in allowed_ahead[1:]:
        raise Refused(
            f"cannot enter {stage!r} from {run['stage']!r}; expected {expected!r} "
            f"(mode {run['mode']!r} route {' → '.join(order)})"
        )
    if stage in ("build", "checks", "review"):
        if not spend_attempt(path, run, stage, args.force):
            return 1
    run["stage"] = stage
    run["next"] = next_stage(run, stage)
    run["status"] = "running"
    run["attempts"].append({"stage": stage, "status": "started", "at": now(), "note": None, "ms": None, "agent": None})
    save(path, run)
    print(f"{run['id']}: {stage}  (next: {run['next'] or 'done'})")
    return 0


def cmd_done(project: Path, args: argparse.Namespace) -> int:
    path, run = require_active(project)
    stage = args.stage or run["stage"]
    # A stage reached by the previous `done` is where the run stands, so completing
    # it is unambiguous even though its attempt was never opened explicitly. A stage
    # named from elsewhere still needs its attempt, which keeps this from skipping
    # ahead in the route.
    if stage == run["stage"] and not any(
        a["stage"] == stage and a["status"] == "started" for a in run["attempts"]
    ):
        run["attempts"].append({"stage": stage, "status": "started", "at": now(), "note": None, "ms": None, "agent": None})
    open_attempt = None
    for a in reversed(run["attempts"]):
        if a["stage"] == stage and a["status"] == "started":
            open_attempt = a
            break
    if open_attempt is None:
        raise Refused(f"no open attempt for stage {stage!r}; enter it first with `mb-run.py enter`")
    open_attempt["status"] = "failed" if args.failed else "done"
    open_attempt["note"] = args.note
    open_attempt["ms"] = elapsed_ms(open_attempt.get("at"))
    # A failed stage leaves the run where it is: the next stage is not reachable.
    if args.failed:
        run["status"] = "running"
        save(path, run)
        print(f"{run['id']}: {stage} failed — {args.note or 'no note'}")
        return 0
    # A checks stage with no passing check cannot complete: the run would claim
    # green on evidence nobody produced.
    check_record = run.get("checks") if isinstance(run.get("checks"), dict) else None
    if stage == "checks" and not (check_record or {}).get("passed"):
        save(path, run)
        raise Refused(
            "checks recorded as done, but the last check run is missing or failing. "
            "Fix the cause, then record the new run with `mb-run.py check <project> "
            "--command '<check cmd>'` — only a fresh passing check clears this"
        )
    # A reported result proves nothing was run, so it cannot close the stage claim-free.
    # The caller must have declared it unwrappable with --manual; the declaration is
    # recorded and shown in status, which makes an abuse visible instead of silent.
    if stage == "checks" and (check_record or {}).get("source") == "reported" and not (check_record or {}).get("manual"):
        save(path, run)
        raise Refused(
            "the recorded check is 'reported', not 'executed': nothing proves it was run. "
            "Either run it for real — `mb-run.py check <project> --command '<check cmd>'` — "
            "or, if this check genuinely cannot be wrapped (a watched browser, an external "
            "tool), record it again with --manual to declare that, and it will be named as "
            "such in status"
        )
    nxt = next_stage(run, stage)
    if nxt is None or nxt == "done":
        run["status"] = "finished"
        run["stage"] = "done"
        run["next"] = None
        save(path, run)
        print(f"{run['id']}: finished ({stage} was the last stage)")
        return 0
    run["stage"] = nxt
    run["next"] = next_stage(run, nxt)
    if nxt in GATE_KINDS:
        run["status"] = "waiting"
        run["gate"] = {"kind": nxt, "question": args.gate_question or gate_default(nxt), "openedAt": now(), "decision": None}
    else:
        run["status"] = "running"
    save(path, run)
    print(f"{run['id']}: {stage} done → {nxt}" + (" (waiting for a person)" if run["status"] == "waiting" else ""))
    return 0


def gate_default(kind: str) -> str:
    """The question a gate asks when the caller names none.

    It is read by a person, so it is written in the language the procedures and the
    panel speak; an agent that wants a specific question passes --question.
    """
    return {
        "gate1": "Approve the plan before implementation starts?",
        "gate2": "Accept the result?",
        "limit": "Implementation attempts are exhausted — allow one more?",
    }.get(kind, "")


def cmd_check(project: Path, args: argparse.Namespace) -> int:
    """Record what a check run actually did, so `done --stage checks` has evidence.

    The state machine refuses a green checks stage with nothing behind it, and nothing
    wrote the evidence.

    By default `--command` is run here and its own exit code is recorded, marked
    `source: executed`. A check that cannot be wrapped — watched in a browser, run by
    another tool — is reported with `--exit-code`, which is recorded as `source:
    reported`; it must also carry `--manual`, the caller's declaration that this check
    genuinely cannot be wrapped. Without that declaration a reported result is refused
    by `done --stage checks`, because otherwise "nothing proves it was run" silently
    passes the same gate as an executed run. `--passed`/`--failed` are an assertion
    about that result, so they are refused when they contradict the exit code rather
    than silently overriding it.
    """
    path, run = require_active(project)
    if run["stage"] != "checks":
        raise Refused(f"checks belong to stage 'checks'; this run is at {run['stage']!r}")
    name = args.check_command
    if not name:
        raise Refused("say which check ran: --command '<the command>'")
    if args.manual and args.exit_code is None:
        raise Refused(
            "--manual marks a check the runner could not wrap, so it needs --exit-code; "
            "with --command the runner executes it and the result is not a claim"
        )

    source = "executed"
    if args.exit_code is not None:
        exit_code = args.exit_code
        duration_ms = None
        output = ""
        source = "reported"
    else:
        started = datetime.now(timezone.utc)
        completed = subprocess.run(  # noqa: S602 — the caller passes its project's check command
            name,
            shell=True,
            cwd=str(project),
            capture_output=True,
            text=True,
        )
        exit_code = completed.returncode
        duration_ms = max(0, int((datetime.now(timezone.utc) - started).total_seconds() * 1000))
        output = (completed.stdout or "") + (completed.stderr or "")

    passed = exit_code == 0
    if args.passed and not passed:
        raise Refused(f"'{name}' exited {exit_code}: it did not pass, so it cannot be recorded as passing")
    if args.failed and passed:
        raise Refused(f"'{name}' exited 0: it passed, so it cannot be recorded as failing")

    # A tail is for a person reading status, not a log archive: the run file is small.
    output_tail = (output.strip()[-4000:] or None) if output else None
    run["checks"] = {
        "at": now(),
        "command": name,
        "narrow": args.narrow,
        "full": args.full,
        "passed": passed,
        "source": source,
        # Only a reported result can be manual; an executed check carries no marker.
        "manual": bool(args.manual and source == "reported"),
        "exitCode": exit_code,
        "durationMs": duration_ms,
        "outputTail": output_tail,
    }
    save(path, run)
    verdict = "PASS" if passed else "FAIL"
    print(f"{run['id']}: checks {verdict}  exit {exit_code}  ({source})  {name}")
    if source == "reported" and run["checks"]["manual"]:
        print("Recorded as reported by hand: declared unwrappable, so done --stage checks will accept it.")
    elif source == "reported":
        print(
            "Recorded as reported, not executed: nothing proves this check was run, so "
            "done --stage checks will refuse it until --manual declares it unwrappable."
        )
    if not passed:
        print("The run cannot leave the checks stage on red evidence: fix the cause, then record the new run.")
    return 0


def cmd_gate(project: Path, args: argparse.Namespace) -> int:
    path, run = require_active(project)
    if kind_missing := (args.kind not in GATE_KINDS):
        raise Refused(f"unknown gate kind {args.kind!r}; expected one of {', '.join(sorted(GATE_KINDS))}")
    del kind_missing
    run["gate"] = {"kind": args.kind, "question": args.question or gate_default(args.kind), "openedAt": now(), "decision": None}
    run["status"] = "waiting"
    save(path, run)
    print(f"{run['id']}: gate {args.kind} open — {run['gate']['question']}")
    return 0


def cmd_answer(project: Path, args: argparse.Namespace) -> int:
    path, run = require_active(project)
    gate = run.get("gate")
    if not gate:
        raise Refused("no open gate to answer")
    if gate.get("decision"):
        raise Refused(f"gate {gate['kind']!r} was already decided: {gate['decision']['choice']!r}")
    effect = DECISIONS.get(args.choice, "answer")
    # A human gate is the product decision. An agent may record it only when the user
    # said so in the conversation; the `by` field keeps that visible on the timeline.
    gate["decision"] = {"choice": args.choice, "note": args.note, "at": now(), "by": args.by}
    if effect == "stop":
        run["status"] = "cancelled"
    elif gate["kind"] == "limit" and args.choice == "continue":
        # A person granting another attempt raises the budget rather than faking a
        # skipped build: the history stays what actually happened.
        run["grants"] = (run.get("grants") or 0) + 1
        run["status"] = "running"
        run["attempts"].append({"stage": "build", "status": "skipped", "at": now(), "note": f"attempt budget raised by {args.by}", "ms": None, "agent": None})
    elif effect == "back":
        # A rejected gate sends the work back to implementation, not to the stage
        # the gate belonged to: replying at a plan gate means "implement my remarks",
        # so staying on the same stage would answer the same gate again.
        run["stage"] = "build"
        run["next"] = next_stage(run, "build")
        run["status"] = "running"
    elif gate["kind"] == "question":
        # An answered question resumes the stage that asked it; it does not advance.
        run["status"] = "running"
    else:
        # Approving a gate leaves the gate stage for the stage after it in the route,
        # which for gate1 is implementation and for gate2 is reflection.
        nxt = next_stage(run, run["stage"])
        if nxt and run["stage"] in GATE_KINDS:
            run["stage"] = nxt
            run["next"] = next_stage(run, nxt)
        run["status"] = "running"
    save(path, run)
    print(f"{run['id']}: gate {gate['kind']} → {args.choice} ({args.by}); now at {run['stage']} ({run['status']})")
    return 0


def cmd_review(project: Path, args: argparse.Namespace) -> int:
    path, run = require_active(project)
    try:
        verdict = json.loads(Path(args.file).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise Refused(f"cannot read verdict {args.file}: {exc}") from exc
    errors = validate_with_schema("review", verdict, REVIEW_SCHEMA)
    if errors:
        raise Refused("verdict does not match schemas/review.schema.json:\n  " + "\n  ".join(errors))
    previous = (run.get("review") or {}).get("round") or 0
    run["review"] = {
        "at": now(),
        "round": previous + 1,
        "by": args.by,
        "verdict": "approved" if not verdict["blocking"] else "changes",
        "blocking": len(verdict["blocking"]),
        "notes": len(verdict["notes"]),
    }
    run["attempts"].append({
        "stage": "review",
        "status": "done",
        "at": now(),
        "note": f"{len(verdict['blocking'])} blocking, {len(verdict['notes'])} notes",
        "ms": None,
        "agent": args.by,
    })
    save(path, run)
    if verdict["blocking"]:
        print(f"{run['id']}: review refused — {len(verdict['blocking'])} blocking. The implementer fixes them; do not answer the gate.")
        for item in verdict["blocking"]:
            where = f"{item['file']}:{item['line']}" if item.get("file") else "—"
            print(f"  ✗ {where}  {item['message']}")
        return 0
    print(f"{run['id']}: review approved ({len(verdict['notes'])} notes). Next: `mb-run.py done --stage review`")
    return 0


def cmd_lesson(project: Path, args: argparse.Namespace) -> int:
    path, run = require_active(project)
    lessons = [t.strip() for t in args.text if t and t.strip()]
    if not lessons:
        raise Refused("no lesson text given")
    seen = {l.lower() for l in run.get("lessons") or []}
    fresh = [l for l in lessons if l.lower() not in seen]
    run["lessons"] = (run.get("lessons") or []) + fresh
    save(path, run)
    print(f"{run['id']}: {len(fresh)} new lesson(s), {len(run['lessons'])} total")
    for l in fresh:
        print(f"  + {l}")
    return 0


def cmd_finish(project: Path, args: argparse.Namespace) -> int:
    path, run = require_active(project)
    run["status"] = "cancelled" if args.cancelled else "finished"
    run["stage"] = "done"
    run["next"] = None
    save(path, run)
    print(f"{run['id']}: {run['status']}")
    return 0


def cmd_status(project: Path, args: argparse.Namespace) -> int:
    current = active(project)
    if args.json:
        if current is None:
            print(json.dumps({"active": None, "runs": [p.stem for p in runs(project)]}, ensure_ascii=False))
            return 0
        _, run = current
        print(json.dumps({"active": run}, ensure_ascii=False, indent=2))
        return 0
    if current is None:
        print(f"{project}: no active run")
        return 0
    _, run = current
    order = route(run)
    here = run["stage"]
    print(f"{run['id']} — {run.get('title') or ''}   [{run['mode']}, level {run['level']}, {run['status']}]")
    print("  " + " → ".join(("*" + s + "*") if s == here else s for s in order if s != "done"))
    if run.get("gate") and not run["gate"].get("decision"):
        print(f"  GATE OPEN: {run['gate']['kind']} — {run['gate'].get('question')}")
    if run.get("checks"):
        c = run["checks"]
        # A reported result is not a run: say so where a person reads the status, or the
        # distinction the record now makes is only visible by opening the JSON. A manual
        # check is still a report — naming it "by hand" keeps the claim visible without
        # equating it with an executed run.
        if c.get("source") == "reported":
            origin = "  (reported by hand)" if c.get("manual") else "  (reported, not executed)"
        else:
            origin = ""
        print(f"  checks: {'PASS' if c.get('passed') else 'FAIL'}  {c.get('command')}{origin}")
    if run.get("review"):
        r = run["review"]
        print(f"  review (round {r.get('round')}): {r.get('verdict')} — {r.get('blocking')} blocking, {r.get('notes')} notes")
    print(f"  state: {current[0]}")
    return 0


COMMANDS = {
    "start": cmd_start,
    "enter": cmd_enter,
    "done": cmd_done,
    "check": cmd_check,
    "gate": cmd_gate,
    "answer": cmd_answer,
    "review": cmd_review,
    "lesson": cmd_lesson,
    "finish": cmd_finish,
    "status": cmd_status,
}


def project_arg(value: str) -> Path:
    p = Path(value).expanduser().resolve()
    if not p.is_dir():
        raise argparse.ArgumentTypeError(f"{value}: not a directory")
    return p


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("start", help="begin a run for a project")
    p.add_argument("project", type=project_arg)
    p.add_argument("--title", required=True)
    # Unset stays None so a suggestion can supply the answer; the old defaults of task/2 are
    # applied below when neither a flag nor a suggestion names one.
    p.add_argument("--mode", choices=sorted(MODES), default=None)
    p.add_argument("--level", type=int, choices=[1, 2, 3, 4], default=None)
    p.add_argument("--suggest", action="store_true",
                   help="take the mode and level from the suggestion the panel wrote (see --from-suggestion)")
    p.add_argument("--from-suggestion", dest="from_suggestion", default=None,
                   help="path of the JSON answer the Memory Bank panel produced for this task")
    p.add_argument("--id")
    p.add_argument("--request", default=None,
                   help="the task as the person wrote it; defaults to --title")
    p.add_argument("--autonomous", action="store_true",
                   help="do not stop at the plan and acceptance gates: the agent decides and records why")
    p.add_argument("--reopen", action="store_true",
                   help="start again under a name that is already used; the previous record is kept as <id>.<n>.json")

    p = sub.add_parser("status", help="where the active run is")
    p.add_argument("project", type=project_arg)
    p.add_argument("--json", action="store_true")

    p = sub.add_parser("enter", help="start a stage")
    p.add_argument("project", type=project_arg)
    p.add_argument("--stage", required=True, choices=list(MODES["epic"]) + ["done"])
    p.add_argument("--force", action="store_true", help="go past the attempt limit (recorded)")

    p = sub.add_parser("done", help="complete a stage and move to the next")
    p.add_argument("project", type=project_arg)
    p.add_argument("--stage")
    p.add_argument("--note", default=None)
    p.add_argument("--failed", action="store_true")
    p.add_argument("--gate-question", default=None)

    p = sub.add_parser("check", help="record what a check run actually did")
    p.add_argument("project", type=project_arg)
    p.add_argument("--command", dest="check_command", default=None,
                   help="the check command; it is run and its exit code recorded")
    p.add_argument("--exit-code", type=int, default=None, help="exit code of a check run you already did")
    p.add_argument("--manual", action="store_true",
                   help="declare a reported check unwrappable (a watched browser, an external tool); "
                        "required for it to complete the checks stage")
    p.add_argument("--passed", action="store_true", help="assert the run passed (it must have)")
    p.add_argument("--failed", action="store_true", help="assert the run failed")
    p.add_argument("--narrow", default=None, help="the scoped command the plan named")
    p.add_argument("--full", default=None, help="the full suite command")

    p = sub.add_parser("gate", help="open a human gate")
    p.add_argument("project", type=project_arg)
    p.add_argument("--kind", required=True, choices=sorted(GATE_KINDS))
    p.add_argument("--question")

    p = sub.add_parser("answer", help="record a gate decision")
    p.add_argument("project", type=project_arg)
    p.add_argument("--choice", required=True)
    p.add_argument("--note")
    p.add_argument("--by", choices=["user", "agent", "autopilot"], default="user")

    p = sub.add_parser("review", help="record a reviewer verdict file")
    p.add_argument("project", type=project_arg)
    p.add_argument("--file", required=True)
    p.add_argument("--by", default=None)

    p = sub.add_parser("lesson", help="append lessons captured by REFLECT")
    p.add_argument("project", type=project_arg)
    p.add_argument("--text", action="append", required=True)

    p = sub.add_parser("finish", help="close the run")
    p.add_argument("project", type=project_arg)
    p.add_argument("--cancelled", action="store_true")
    return parser


def split_project(argv: list[str]) -> tuple[list[str], list[str]] | None:
    """Where the project directory stands in an argument list written in either order.

    Every procedure and the README write `start <project> --title …`; the panel writes
    `status <project>`; and some callers put the command first. argparse handles only the
    second order — given the first it took `start` for the project, and the subcommand
    parser reported a usage error the caller could not act on. So the split is explicit:
    the token before the command is the project when it is not an option, and the rest
    goes to the command parser unchanged. Returns None for anything this cannot read, and
    the normal parser then reports it.
    """
    command_at = next((i for i, token in enumerate(argv) if not token.startswith("-") and token in COMMANDS), None)
    if command_at is None:
        return None
    before, after = argv[:command_at], argv[command_at + 1:]
    project = None
    if before and not before[-1].startswith("-"):
        project, before = before[-1], before[:-1]
    if before:
        return None
    return [project] if project is not None else [], after


def main(argv: list[str]) -> int:
    parser = build_parser()
    parts = split_project(argv)
    if parts is None:
        # Nothing this file can read: let argparse say what is missing, in its own words.
        parser.parse_args(argv)
        raise AssertionError("unreachable: the parser refuses unreadable arguments")
    project, rest = parts
    command = next(token for token in argv if not token.startswith("-") and token in COMMANDS)
    # `project` is a required positional on every subcommand, so a missing one is the
    # parser's error to report — there is no "no project" case left to guard here.
    args = parser.parse_args([command, *project, *rest])
    handler = COMMANDS[args.command]
    try:
        return handler(args.project, args)
    except Refused as exc:
        print(f"refused: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))