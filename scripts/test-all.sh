#!/usr/bin/env bash
# Every test in this repository: the run state machine and the DSH plugin.
#
#   scripts/test-all.sh
#
# Exit 0 = all pass. Both suites drive real code — the script through its command line,
# the plugin through the same registrations the Host and the page make.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
failed=0

echo "== run state machine (scripts/mb-run.py)"
if ! python3 "$ROOT/scripts/test-mb-run.py"; then failed=1; fi

echo
echo "== dsh plugin (dsh-plugin/test)"
if ! (cd "$ROOT/dsh-plugin" && node --test test/*.test.mjs); then failed=1; fi

echo
if [ "$failed" -ne 0 ]; then
  echo "FAILED"
  exit 1
fi
echo "all suites passed"
