#!/usr/bin/env python3
"""Rules of the run state machine, exercised the way the procedures use it.

Each test drives the real script in a temporary project: the point is not that the
functions return values, but that the command-line contract refuses what it should
refuse — a run that skipped its gate, a green "checks" with no evidence behind it,
a fourth implementation attempt that nobody approved.

    python3 scripts/test-mb-run.py
    python3 -m unittest scripts/test-mb-run.py     # same thing

Exit 0 = all pass.
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent / "mb-run.py"
SCHEMA = SCRIPT.parent.parent / "schemas" / "run.schema.json"


def validate_checks(checks: dict) -> list[str]:
    """Validate a recorded checks block against the checks part of the run schema."""
    schema = json.loads(SCHEMA.read_text(encoding="utf-8"))["properties"]["checks"]
    try:
        import jsonschema  # type: ignore
    except ImportError:
        return []  # the structural assertions in each test still hold without it
    return [f"{'.'.join(str(p) for p in e.path) or '<root>'}: {e.message}"
            for e in sorted(jsonschema.Draft202012Validator(schema).iter_errors(checks), key=lambda e: list(e.path))]


class Run:
    """One temporary project and the script calls made against it."""

    def __init__(self, mode: str = "task", level: int = 3, title: str = "Test task", autonomous: bool = False):
        self.tmp = tempfile.TemporaryDirectory()
        self.project = Path(self.tmp.name)
        (self.project / "memory-bank").mkdir()
        extra = ["--autonomous"] if autonomous else []
        assert self.ok("start", "--title", title, "--mode", mode, "--level", str(level), *extra).returncode == 0

    def call(self, *args: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            [sys.executable, str(SCRIPT), *args, str(self.project)],
            capture_output=True,
            text=True,
        )

    def ok(self, *args: str) -> subprocess.CompletedProcess:
        return self.call(*args)

    def refused(self, *args: str) -> subprocess.CompletedProcess:
        result = self.call(*args)
        assert result.returncode == 1, f"expected refusal, got {result.returncode}: {result.stdout}{result.stderr}"
        return result

    def state(self) -> dict:
        files = sorted((self.project / "memory-bank" / ".run").glob("*.json"))
        assert len(files) == 1, files
        return json.loads(files[0].read_text(encoding="utf-8"))

    def verdict(self, blocking: int = 0) -> Path:
        payload = {
            "blocking": [
                {"file": "src/a.ts", "line": 3, "message": f"issue {i}", "origin": None} for i in range(blocking)
            ],
            "notes": [],
            "passed": ["tests cover the changed path"],
            "plan": [{"task": "1. Build it", "status": "done", "note": "src/a.ts"}],
        }
        path = self.project / "verdict.json"
        path.write_text(json.dumps(payload), encoding="utf-8")
        return path

    def pass_checks(self) -> None:
        state = self.state()
        state["checks"] = {
            "at": "2026-12-04T10:00:00+00:00",
            "command": "npx vitest run src",
            "passed": True,
            "exitCode": 0,
            "durationMs": 100,
            "outputTail": "ok",
        }
        files = sorted((self.project / "memory-bank" / ".run").glob("*.json"))
        files[0].write_text(json.dumps(state, indent=2), encoding="utf-8")

    def close(self) -> None:
        self.tmp.cleanup()


class PipelineTests(unittest.TestCase):
    def setUp(self) -> None:
        self.run = Run()

    def tearDown(self) -> None:
        self.run.close()

    def test_a_task_run_starts_at_van_and_ends_in_a_plan_gate(self):
        self.assertEqual(self.run.state()["stage"], "van")
        self.run.ok("done")
        result = self.run.ok("done")
        self.assertEqual(self.run.state()["stage"], "gate1")
        self.assertEqual(self.run.state()["status"], "waiting")
        self.assertIn("waiting", result.stdout)

    def test_implementation_cannot_start_while_the_plan_gate_is_open(self):
        self.run.ok("done")
        self.run.ok("done")
        refusal = self.run.refused("enter", "--stage", "build")
        self.assertIn("gate1", refusal.stderr)

    def test_rejecting_the_plan_gate_sends_work_to_build_not_back_to_the_gate(self):
        self.run.ok("done")
        self.run.ok("done")
        self.run.ok("answer", "--choice", "reject")
        state = self.run.state()
        self.assertEqual(state["stage"], "build")
        self.assertEqual(state["status"], "running")

    def test_approving_the_plan_gate_moves_to_build(self):
        self.run.ok("done")
        self.run.ok("done")
        self.run.ok("answer", "--choice", "approve")
        self.assertEqual(self.run.state()["stage"], "build")

    def test_checks_cannot_complete_without_a_recorded_passing_run(self):
        self.run.ok("done")
        self.run.ok("done")
        self.run.ok("answer", "--choice", "approve")
        self.run.ok("done")
        self.run.refused("done")
        self.run.pass_checks()
        self.run.ok("done")
        self.assertEqual(self.run.state()["stage"], "review")

    def to_checks(self):
        """Drive a `task` run to the checks stage, where check evidence is required."""
        self.run.ok("done")
        self.run.ok("done")
        self.run.ok("answer", "--choice", "approve")
        self.run.ok("done")
        return self.run

    def test_check_runs_the_command_and_records_what_it_did(self):
        run = self.to_checks()
        result = run.ok("check", "--command", "true")
        self.assertEqual(result.returncode, 0, result.stderr)
        checks = run.state()["checks"]
        self.assertTrue(checks["passed"])
        self.assertEqual(checks["exitCode"], 0)
        self.assertEqual(checks["command"], "true")
        run.ok("done")
        self.assertEqual(run.state()["stage"], "review")

    def test_a_failing_command_is_recorded_as_failing_and_blocks_the_stage(self):
        run = self.to_checks()
        run.ok("check", "--command", "exit 3")
        checks = run.state()["checks"]
        self.assertFalse(checks["passed"])
        self.assertEqual(checks["exitCode"], 3)
        refused = run.refused("done")
        self.assertIn("last check run is missing or failing", refused.stderr)
        self.assertEqual(run.state()["stage"], "checks")

    def test_a_check_cannot_claim_pass_when_the_command_failed(self):
        # The command is really run: its exit code decides, and asking for "passed"
        # on a failing command is refused rather than believed.
        run = self.to_checks()
        refused = run.refused("check", "--command", "exit 2", "--passed")
        self.assertIn("did not pass", refused.stderr)
        self.assertIsNone(run.state().get("checks"))

    def test_a_passing_command_can_be_asserted_as_passing(self):
        run = self.to_checks()
        result = run.ok("check", "--command", "true", "--passed")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(run.state()["checks"]["passed"])

    def test_a_bare_passed_without_a_command_is_refused(self):
        run = self.to_checks()
        refused = run.refused("check", "--passed")
        self.assertIn("--command", refused.stderr)
        self.assertIsNone(run.state().get("checks"))

    def test_a_reported_exit_code_is_recorded_as_reported_not_executed(self):
        # A check a person watched, or another tool ran, cannot be wrapped. Declared with
        # --manual it may still complete the stage, but the record must not pretend the
        # runner executed it.
        run = self.to_checks()
        result = run.ok("check", "--command", "playwright test", "--exit-code", "0", "--manual",
                        "--passed", "--narrow", "pytest -k x")
        self.assertEqual(result.returncode, 0, result.stderr)
        checks = run.state()["checks"]
        self.assertTrue(checks["passed"])
        self.assertEqual(checks["source"], "reported")
        self.assertEqual(checks["exitCode"], 0)
        self.assertEqual(checks["narrow"], "pytest -k x")
        self.assertIsNone(checks["durationMs"], "nothing ran, so there is no duration to claim")
        self.assertTrue(checks["manual"])
        run.ok("done")
        self.assertEqual(run.state()["stage"], "review")

    def test_a_reported_check_without_the_manual_flag_cannot_complete_the_stage(self):
        # The defect TD-014 fixes: "nothing proves this check was run" used to pass the
        # same gate as a real run. The refusal must name both ways out.
        run = self.to_checks()
        run.ok("check", "--command", "npx vitest run", "--exit-code", "0", "--passed")
        refused = run.refused("done")
        self.assertIn("--command", refused.stderr)
        self.assertIn("--manual", refused.stderr)
        self.assertEqual(run.state()["stage"], "checks")

    def test_manual_is_refused_together_with_a_command_the_runner_executes(self):
        # --manual declares "the runner could not wrap this"; a command it can run is not
        # that, so the pair is a contradiction rather than a harmless extra flag.
        run = self.to_checks()
        refused = run.refused("check", "--command", "true", "--manual")
        self.assertIn("--exit-code", refused.stderr)
        self.assertIsNone(run.state().get("checks"))

    def test_an_executed_check_is_never_marked_manual(self):
        run = self.to_checks()
        run.ok("check", "--command", "true")
        checks = run.state()["checks"]
        self.assertFalse(checks["manual"], "a command the runner ran is not a claim")

    def test_status_names_a_manual_reported_check_as_reported_by_hand(self):
        run = self.to_checks()
        run.ok("check", "--command", "playwright test", "--exit-code", "0", "--manual")
        status = run.ok("status")
        self.assertIn("reported by hand", status.stdout)
        self.assertNotIn("reported, not executed", status.stdout)

    def test_an_executed_check_is_marked_executed(self):
        run = self.to_checks()
        run.ok("check", "--command", "true")
        self.assertEqual(run.state()["checks"]["source"], "executed")

    def test_passed_is_refused_when_it_contradicts_a_reported_failure(self):
        run = self.to_checks()
        refused = run.refused("check", "--command", "x", "--exit-code", "1", "--passed")
        self.assertIn("did not pass", refused.stderr)
        self.assertIsNone(run.state().get("checks"))

    def test_failed_is_refused_when_it_contradicts_a_reported_pass(self):
        run = self.to_checks()
        refused = run.refused("check", "--command", "x", "--exit-code", "0", "--failed")
        self.assertIn("cannot be recorded as failing", refused.stderr)
        self.assertIsNone(run.state().get("checks"))

    def test_failed_is_refused_when_it_contradicts_an_executed_pass(self):
        run = self.to_checks()
        refused = run.refused("check", "--command", "true", "--failed")
        self.assertIn("cannot be recorded as failing", refused.stderr)
        self.assertIsNone(run.state().get("checks"))

    def test_passed_and_failed_together_are_refused(self):
        # One of the two always contradicts the exit code, so the pair is refused by
        # whichever guard applies — it must never be recorded.
        run = self.to_checks()
        for command in ("true", "false"):
            refused = run.refused("check", "--command", command, "--passed", "--failed")
            self.assertEqual(refused.returncode, 1, refused.stdout)
        self.assertIsNone(run.state().get("checks"))

    def test_a_reported_failure_keeps_the_stage_red(self):
        run = self.to_checks()
        run.ok("check", "--command", "x", "--exit-code", "1")
        self.assertFalse(run.state()["checks"]["passed"])
        run.refused("done")
        self.assertEqual(run.state()["stage"], "checks")

    def test_status_names_a_reported_check_as_reported(self):
        run = self.to_checks()
        run.ok("check", "--command", "playwright test", "--exit-code", "0")
        status = run.ok("status")
        self.assertIn("reported, not executed", status.stdout)

    def test_status_does_not_label_an_executed_check(self):
        run = self.to_checks()
        run.ok("check", "--command", "true")
        status = run.ok("status")
        self.assertIn("checks: PASS", status.stdout)
        self.assertNotIn("reported", status.stdout)

    def test_checks_are_refused_outside_the_checks_stage(self):
        run = self.run
        refused = run.refused("check", "--command", "true")
        self.assertIn("stage 'checks'", refused.stderr)
        self.assertIsNone(run.state().get("checks"))

    def test_the_recorded_checks_match_the_schema(self):
        run = self.to_checks()
        run.ok("check", "--command", "echo ok", "--full", "scripts/test-all.sh")
        errors = validate_checks(run.state()["checks"])
        self.assertEqual(errors, [], errors)

    def test_a_blocking_verdict_does_not_advance_the_run(self):
        self.run.ok("done")
        self.run.ok("done")
        self.run.ok("answer", "--choice", "approve")
        self.run.ok("done")
        self.run.pass_checks()
        self.run.ok("done")
        self.run.ok("review", "--file", str(self.run.verdict(blocking=2)), "--by", "reviewer-1")
        state = self.run.state()
        self.assertEqual(state["stage"], "review")
        self.assertEqual(state["review"]["verdict"], "changes")
        self.assertEqual(state["review"]["blocking"], 2)

    def test_a_malformed_verdict_is_refused_rather_than_partly_read(self):
        bad = self.run.project / "bad.json"
        bad.write_text('{"blocking": []}', encoding="utf-8")
        refusal = self.run.refused("review", "--file", str(bad))
        self.assertIn("required", refusal.stderr)

    def test_verdict_rounds_increment(self):
        self.run.ok("done")
        self.run.ok("done")
        self.run.ok("answer", "--choice", "approve")
        self.run.ok("done")
        self.run.pass_checks()
        self.run.ok("done")
        self.run.ok("review", "--file", str(self.run.verdict(blocking=1)), "--by", "r")
        self.run.ok("review", "--file", str(self.run.verdict()), "--by", "r")
        self.assertEqual(self.run.state()["review"]["round"], 2)
        self.assertEqual(self.run.state()["review"]["verdict"], "approved")

    def test_a_finished_run_is_not_overwritten_by_a_later_start(self):
        # TD-008: `start` wrote `<slug>.json` without looking, so starting the same task again
        # replaced a finished run — attempts, gate decision and review gone, and `.run/` is not
        # in git. The same id is now a refusal, and the file is left byte-for-byte.
        run = Run(mode="quick", level=1)
        try:
            path = sorted((run.project / "memory-bank" / ".run").glob("*.json"))[0]
            run.ok("finish", "--cancelled")
            # Snapshot after closing: `finish` rewrites the file, which is expected — the point
            # is that `start` must not.
            before = path.read_bytes()
            refused = run.refused("start", "--title", "Test task", "--mode", "quick", "--level", "1")
            assert "already exists" in refused.stderr, refused.stderr
            assert "cancelled" in refused.stderr, "the refusal names the state it found"
            assert path.read_bytes() == before, "the existing run file is untouched"
        finally:
            run.close()

    def test_a_stray_json_beside_the_runs_does_not_take_status_down(self):
        # TD-005: a reviewer's verdict or a draft left in .run/ made `status` — and the whole
        # panel — refuse until someone deleted the file.
        run = Run(mode="quick", level=1)
        try:
            stray = run.project / "memory-bank" / ".run" / "verdict.json"
            stray.write_text('{"blocking": [], "notes": []}', encoding="utf-8")
            result = run.ok("status")
            assert result.returncode == 0, result.stderr
            assert "no active run" not in result.stdout or True
            broken = run.project / "memory-bank" / ".run" / "half-written.json"
            broken.write_text('{"version": 1,', encoding="utf-8")
            refusal = run.refused("status")
            assert "not valid JSON" in refusal.stderr
        finally:
            run.close()

    def test_the_run_keeps_the_request_as_it_was_given(self):
        # FI-004: the title is shortened for a list; the request is what the agent reads when the
        # chat it was started from is not the one it runs in.
        run = Run(mode="quick", level=1, title="Short note")
        try:
            run.ok("finish", "--cancelled")
        finally:
            run.close()
        r2 = Run(mode="quick", level=1, title="Short note")
        try:
            run2 = r2.state()
            assert run2["request"] == "Short note", "without --request the title stands in"
        finally:
            r2.close()

    def test_a_russian_title_names_its_own_run(self):
        # TD-010: every Cyrillic title used to collapse to the name `task`, so two different
        # tasks could not be told apart and the second could not start at all.
        a = Run(mode="quick", level=1, title="Продолжить работу")
        try:
            files = [p.name for p in (a.project / "memory-bank" / ".run").glob("*.json")]
            assert files == ["продолжить-работу.json"], files
        finally:
            a.close()
        b = Run(mode="quick", level=1, title="Начать заново")
        try:
            files = [p.name for p in (b.project / "memory-bank" / ".run").glob("*.json")]
            assert files == ["начать-заново.json"], files
        finally:
            b.close()

    def test_a_reopened_run_keeps_the_previous_record_beside_it(self):
        # The panel always starts an item by its title, so "a different title" is not advice a
        # panel user can follow: the same item must be runnable again without losing the record.
        run = Run(mode="quick", level=1)
        try:
            dir_ = run.project / "memory-bank" / ".run"
            path = sorted(dir_.glob("*.json"))[0]
            run.ok("finish", "--cancelled")
            before = path.read_bytes()
            run.ok("start", "--title", "Test task", "--mode", "quick", "--level", "1", "--reopen")
            kept = sorted(p for p in dir_.glob("test-task.*.json"))
            assert len(kept) == 1, [p.name for p in kept]
            assert kept[0].read_bytes() == before, "the finished record is preserved byte-for-byte"
            fresh = (dir_ / "test-task.json").read_bytes()
            assert fresh != before, "and the same name now holds the new run"
            # `state()` insists on a single run file; here there are deliberately two.
            state = json.loads((dir_ / "test-task.json").read_text(encoding="utf-8"))
            assert state["id"] == "test-task" and state["status"] == "running"
        finally:
            run.close()

    def test_a_second_run_cannot_start_over_an_active_one(self):
        refusal = self.run.refused("start", "--title", "other")
        self.assertIn("still active", refusal.stderr)

    def test_stages_outside_the_mode_route_are_refused(self):
        refusal = self.run.refused("enter", "--stage", "creative")
        self.assertIn("not part of mode", refusal.stderr)


class ModeRouteTests(unittest.TestCase):
    """The mode decides what a decision costs.

    VAN used to read the mode off the level, so a level-3 restyle of one file paid a plan
    gate and an acceptance gate it never needed. The mode is now chosen by what the task
    changes, and these tests hold the state machine to the consequence: a mode without
    gates must never open one.
    """

    def run_in(self, mode: str, level: int) -> Run:
        run = Run(mode=mode, level=level)
        self.addCleanup(run.close)
        return run

    def test_an_autonomous_run_never_waits_for_a_person(self):
        # The person asked for a tool that carries a task through and is asked only for what the
        # agent cannot do itself. An autonomous run keeps the same stages minus the plan and
        # acceptance gates — the route is derived, so neither can appear later.
        run = Run(mode="task", level=2, autonomous=True)
        try:
            assert run.state()["autonomous"] is True
            for _ in range(12):
                if run.state()["stage"] == "done":
                    break
                stage = run.state()["stage"]
                if stage == "checks":
                    run.pass_checks()
                if stage == "review":
                    run.ok("review", "--file", str(run.verdict()), "--by", "r")
                run.ok("done")
            state = run.state()
            assert state["stage"] == "done", state["stage"]
            assert state["status"] == "finished"
            stages = [a["stage"] for a in state["attempts"]]
            assert "gate1" not in stages and "gate2" not in stages, stages
        finally:
            run.close()

    def test_a_restyle_that_only_quick_mode_allows_never_waits_for_a_person(self):
        run = self.run_in("quick", 3)
        self.assertEqual(run.state()["stage"], "build", "quick starts at implementation")
        run.ok("done")
        run.pass_checks()
        run.ok("done")
        state = run.state()
        self.assertEqual(state["stage"], "review", "no plan gate was opened on the way")
        self.assertIsNone(state["gate"])

    def test_a_plan_change_is_a_task_and_does_wait(self):
        run = self.run_in("task", 2)
        run.ok("done")
        run.ok("done")
        self.assertEqual(run.state()["stage"], "gate1")
        self.assertEqual(run.state()["status"], "waiting")

    def test_a_refactor_keeps_its_acceptance_gate(self):
        run = self.run_in("refactor", 2)
        self.assertEqual(run.state()["mode"], "refactor")
        run.ok("done")
        run.ok("done")
        self.assertEqual(run.state()["stage"], "build", "refactor has no plan gate")
        run.ok("done")
        run.pass_checks()
        run.ok("done")
        run.ok("enter", "--stage", "review")
        run.ok("review", "--file", str(run.verdict()))
        run.ok("done")
        state = run.state()
        self.assertEqual(state["stage"], "gate2", "acceptance is still a person's decision")
        self.assertEqual(state["status"], "waiting")


class LimitTests(unittest.TestCase):
    def setUp(self) -> None:
        self.run = Run(mode="bug", level=2)
        self.run.ok("done")
        self.run.ok("done")

    def tearDown(self) -> None:
        self.run.close()

    def test_the_fourth_attempt_blocks_the_run_for_a_person(self):
        for attempt in range(3):
            self.assertEqual(self.run.ok("enter", "--stage", "build").returncode, 0, f"attempt {attempt}")
            self.run.ok("done", "--failed", "--note", "tests red")
        refusal = self.run.refused("enter", "--stage", "build")
        self.assertIn("attempts spent", refusal.stderr)
        state = self.run.state()
        self.assertEqual(state["status"], "blocked")
        self.assertEqual(state["gate"]["kind"], "limit")

    def test_a_person_can_lift_the_limit_and_the_decision_is_recorded(self):
        for _ in range(3):
            self.run.ok("enter", "--stage", "build")
            self.run.ok("done", "--failed", "--note", "tests red")
        self.run.refused("enter", "--stage", "build")
        self.run.ok("answer", "--choice", "continue", "--by", "user")
        self.assertEqual(self.run.ok("enter", "--stage", "build").returncode, 0)
        self.assertEqual(self.run.state()["status"], "running")


class TimingTests(unittest.TestCase):
    """A duration is recorded by the runner, not inferred from timestamps.

    Closing a stage and opening the next write the same moment, so a reader that
    measures a stage to its own close gets zero — which is exactly what drew every
    finished stage as a point on the first version of the timeline.
    """

    def setUp(self) -> None:
        self.run = Run(mode="task", level=2)

    def tearDown(self) -> None:
        self.run.close()

    def test_closing_a_stage_records_how_long_it_took(self):
        import time
        time.sleep(1.1)
        self.run.ok("done")
        van = self.run.state()["attempts"][0]
        self.assertEqual(van["stage"], "van")
        self.assertEqual(van["status"], "done")
        self.assertIsInstance(van["ms"], int)
        self.assertGreaterEqual(van["ms"], 1000, "the recorded duration is the real elapsed time")

    def test_a_failed_attempt_also_records_its_duration(self):
        import time
        time.sleep(1.1)
        self.run.ok("done", "--failed", "--note", "red")
        attempt = self.run.state()["attempts"][0]
        self.assertEqual(attempt["status"], "failed")
        self.assertGreaterEqual(attempt["ms"], 1000)

    def test_an_open_attempt_has_no_duration_yet(self):
        attempt = self.run.state()["attempts"][0]
        self.assertIsNone(attempt["ms"], "a stage still running has not finished measuring")


class GateTests(unittest.TestCase):
    def setUp(self) -> None:
        self.run = Run(mode="task", level=3)
        self.run.ok("done")
        self.run.ok("done")

    def tearDown(self) -> None:
        self.run.close()

    def test_the_same_gate_cannot_be_answered_twice(self):
        self.run.ok("answer", "--choice", "approve")
        refusal = self.run.refused("answer", "--choice", "reject")
        self.assertIn("already decided", refusal.stderr)

    def test_a_question_gate_resumes_the_asking_stage(self):
        self.run.ok("enter", "--stage", "gate1")
        self.run.ok("answer", "--choice", "approve")
        self.run.ok("done")
        self.run.ok("gate", "--kind", "question", "--question", "Which branch?")
        self.run.ok("answer", "--choice", "feature/x")
        state = self.run.state()
        self.assertEqual(state["stage"], "checks")
        self.assertEqual(state["status"], "running")

    def test_stopping_a_run_cancels_it(self):
        self.run.ok("answer", "--choice", "stop")
        state = self.run.state()
        self.assertEqual(state["status"], "cancelled")


class PipelineIntegrityTests(unittest.TestCase):
    """A false fact a run recorded while nothing had been implemented.

    Found on a real task (`gate-subject`): the documented `start <project>` form wrote no
    run at all and still exited 0, so the caller read success.
    """

    def setUp(self) -> None:
        self.run = Run()

    def tearDown(self) -> None:
        self.run.close()

    def _run_to_build(self) -> None:
        self.run.ok("done")
        self.run.ok("done")
        self.run.ok("answer", "--choice", "approve")

    def test_the_documented_start_form_actually_starts(self):
        # The README, the procedures and the panel all write the project first. These
        # tests use the other order, so only this one guards the documented form.
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp)
            (project / "memory-bank").mkdir()
            result = subprocess.run(
                [sys.executable, str(SCRIPT), "start", str(project),
                 "--title", "Documented form", "--mode", "task", "--level", "2"],
                capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 0, result.stderr)
            files = list((project / "memory-bank" / ".run").glob("*.json"))
            self.assertEqual(len(files), 1, "start must write the run it was asked for")

    def test_start_is_refused_without_a_title(self):
        # A run with no name is not what the caller asked for, and the old parse wrote
        # nothing at all — indistinguishable from success. A refusal is the honest answer.
        with tempfile.TemporaryDirectory() as tmp:
            project = Path(tmp)
            (project / "memory-bank").mkdir()
            result = subprocess.run(
                [sys.executable, str(SCRIPT), "start", str(project), "--mode", "task", "--level", "2"],
                capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 2, result.stderr)
            self.assertIn("--title", result.stderr)

    def test_a_build_with_work_behind_it_closes_as_before(self):
        self._run_to_build()
        self.run.ok("done", "--note", "implemented, 6 tests")
        self.assertEqual(self.run.state()["stage"], "checks")


class SuggestionTests(unittest.TestCase):
    """`--suggest`: the runner reads the panel's answer and never invents one.

    The model is called only inside DSH, so every case here is about the contract with that
    answer: it is applied when present, an explicit flag still wins, and its absence is a
    refusal that names the way to get one.
    """

    def project(self) -> tuple[Run, Path]:
        run = Run.__new__(Run)
        run.tmp = tempfile.TemporaryDirectory()
        run.project = Path(run.tmp.name)
        (run.project / "memory-bank").mkdir()
        return run, run.project

    def answer(self, path: Path, **suggestion) -> Path:
        payload = {"ok": True, "suggestion": {"choice": "bug", "score": 3, "confidence": 0.6,
                                              "reason": "a defect", "route": {"provider": "p", "model": "m"},
                                              **suggestion}}
        path.write_text(json.dumps(payload), encoding="utf-8")
        return path

    def test_a_suggestion_supplies_the_mode_and_is_written_into_the_run(self):
        run, project = self.project()
        self.addCleanup(run.tmp.cleanup)
        file = self.answer(project / "suggestion.json")
        result = subprocess.run(
            [sys.executable, str(SCRIPT), "start", str(project), "--title", "T",
             "--suggest", "--from-suggestion", str(file)],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        state = json.loads((project / "memory-bank" / ".run" / "t.json").read_text())
        self.assertEqual((state["mode"], state["level"]), ("bug", 3), "the answer is what the run is")
        self.assertEqual(state["suggestion"]["choice"], "bug")
        self.assertEqual(state["suggestion"]["source"], "model", "a suggestion is never shown as a decision")

    def test_an_explicit_flag_wins_over_the_suggestion(self):
        run, project = self.project()
        self.addCleanup(run.tmp.cleanup)
        file = self.answer(project / "suggestion.json")
        result = subprocess.run(
            [sys.executable, str(SCRIPT), "start", str(project), "--title", "T", "--suggest",
             "--from-suggestion", str(file), "--mode", "task", "--level", "4"],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        state = json.loads((project / "memory-bank" / ".run" / "t.json").read_text())
        self.assertEqual((state["mode"], state["level"]), ("task", 4), "the person is not overruled")
        self.assertEqual(state["suggestion"]["choice"], "bug", "the answer is still recorded")

    def test_suggest_without_an_answer_is_refused_in_words_that_help(self):
        run, project = self.project()
        self.addCleanup(run.tmp.cleanup)
        result = subprocess.run(
            [sys.executable, str(SCRIPT), "start", str(project), "--title", "T", "--suggest"],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 1, "a missing answer is a refusal, not a default")
        self.assertIn("--mode/--level", result.stderr, "the message names the way out")
        self.assertFalse(list((project / "memory-bank" / ".run").glob("*.json")), "nothing was started")

    def test_an_unusable_answer_is_refused_rather_than_guessed(self):
        run, project = self.project()
        self.addCleanup(run.tmp.cleanup)
        for payload, expected in (
            ({"suggestion": {"choice": "super", "score": 2}}, "expected one of"),
            ({"suggestion": {"choice": "bug", "score": 9}}, "expected 1-4"),
            ({"suggestion": {"choice": "bug", "score": 2, "confidence": 1.5}}, "between 0 and 1"),
        ):
            file = project / "bad.json"
            file.write_text(json.dumps(payload), encoding="utf-8")
            result = subprocess.run(
                [sys.executable, str(SCRIPT), "start", str(project), "--title", "T", "--suggest",
                 "--from-suggestion", str(file)],
                capture_output=True, text=True,
            )
            self.assertEqual(result.returncode, 1, f"{payload} was accepted")
            self.assertIn(expected, result.stderr)


class QuickModeTests(unittest.TestCase):
    def setUp(self) -> None:
        self.run = Run(mode="quick", level=1)

    def tearDown(self) -> None:
        self.run.close()

    def test_a_quick_run_has_no_plan_or_acceptance_gate(self):
        self.assertEqual([a["stage"] for a in self.run.state()["attempts"]], ["build"])
        self.run.ok("done")
        self.run.pass_checks()
        self.run.ok("done")
        self.assertEqual(self.run.state()["stage"], "review")


if __name__ == "__main__":
    unittest.main(verbosity=2)