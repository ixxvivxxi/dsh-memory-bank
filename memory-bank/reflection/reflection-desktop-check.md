# Reflection: the on-screen verification step

**Task:** `task` · **Date:** 2026-12-04 · **Complexity:** Level 1 · **Mode:** `task`

## What was done

`dsh-computer-use` appeared in the harness — a screen capture, a mouse and a keyboard for real. A
rule was added: a visual on-screen check is allowed, but **ask before the first action** in every
conversation; the exception — only a direct "yes" in this same conversation or a literal phrase in the project's adapter.

The rule landed in `mb-build` § Step 5 (the only place where it is defined), with pointers — in `mb-go`
(Step 4a, before the review), `mb-feature`, `mb-design` and in the adapter `memory-bank/workflow.md`.

## Four review rounds, and each one found something

1. **A reference to the wrong place and an open list.** I referenced § Policies, while the paragraph lay in § Checks, and
   I listed the instruments with "…" over a prohibition that does not tolerate an open list.
2. **The coordinate formula.** In all the copies it was `image_xy * scale`, while the plugin's contract is
   `region_xy + image_xy * scale_xy`. For a narrow panel you have to capture by region, where the shortened formula
   misses.
3. **An invented reference.** I referenced a rule from `~/.dsh/AGENTS.md` that is not there. The reviewer read it;
   I — did not.
4. **A trap in my own text.** The note "one day 'no need to ask' will appear here" stood in the
   adapter in the present tense — that is, it was ready as a quote for the exception it itself described.

## The main lesson

A rule with an exception must be **defined in one file**, and all the others must only reference it.
Three rounds in a row I rewrote the restatement of the exception in `mb-go`, and three times it diverged from the original.
What helped was not formulating it more precisely but **removing the restatement**.

A second lesson: a link is a statement of fact. Quoting a document without having read it is the same mistake as
claiming the result of a check that was not performed.

## Outcome

The rule exists, it is single and consistent; `mb-design`, which works bypassing `mb-build`, got
its own reference to it.