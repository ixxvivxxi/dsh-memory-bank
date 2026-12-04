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


class Run:
    """One temporary project and the script calls made against it."""

    def __init__(self, mode: str = "task", level: int = 3, title: str = "Test task"):
        self.tmp = tempfile.TemporaryDirectory()
        self.project = Path(self.tmp.name)
        (self.project / "memory-bank").mkdir()
        assert self.ok("start", "--title", title, "--mode", mode, "--level", str(level)).returncode == 0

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

    def test_a_second_run_cannot_start_over_an_active_one(self):
        refusal = self.run.refused("start", "--title", "other")
        self.assertIn("still active", refusal.stderr)

    def test_stages_outside_the_mode_route_are_refused(self):
        refusal = self.run.refused("enter", "--stage", "creative")
        self.assertIn("not part of mode", refusal.stderr)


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