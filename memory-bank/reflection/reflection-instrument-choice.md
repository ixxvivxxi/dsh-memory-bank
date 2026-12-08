# Reflection: a deliberate choice of the verification instrument

**Task:** `task` · **Date:** 2026-12-06 · **Complexity:** Level 2 · **Mode:** `task`

## What was done

Checking the screen stopped being "the browser, and if that did not work — somehow". A triage appeared in
`mb-build` § Step 5.0: **Playwright** always, when the browser can see the screen; **the computer** — only when the browser
cannot see the screen at all (no URL, a native window, a panel inside the host, input outside the page);
the acceptance filter — when neither can. A broken driver is a defect of the harness, not a reason to change
the instrument. The choice is recorded in the task file together with the reason.

Separately — Playwright's blind spot: a green run proves the flow, not the interaction. This is
**a coverage gap, not a ground to move** to the computer; the uncovered interactions are named explicitly.
Changing the instrument on a web screen requires a **fresh** "yes" — a previous permission does not carry over.

Live data is an axis independent of the instrument: a local copy by default, a shared stand with a separate
permission and without the right to write.

## Six review rounds — and one real lesson

Every round found a leak in the **judgement layer**, not in the enumeration of cases. The root error was
one, and mine: I let the user's reason ("Playwright misses interactive bugs") work as a
permission to change the instrument. These are two different facts, and I glued them together.

Separately — three times in a row I fixed a leak **by restating** the rule in a second file, and the restatement each time
diverged from the original. What helped was not formulating it more precisely but **removing the restatement**.

And a methodological one, the most useful: I ran searches over "rule phrases" and over the edited files.
The leaks lived in a **step heading**, a **report template**, a **skill catalog line** and in the **un-edited** `mb-van`.
The search filter was a blind spot, not the pattern. You have to look over *the authority carriers*, not over
familiar words.

## What is left (recorded as a risk, not as debt in the text)

1. **The gate is self-confirming.** The whole choice turns on the agent's single judgement about its own screen.
   `mb-build` only requires recording the reason. The real lever — not prose, but `mb-review`: a checklist line
   "The verification itself" was added — read *how* it was checked, not only what.
2. **The quiet path is a good one.** Naming the uncovered interactions is cheap, so an agent under pressure may
   name nothing, and "silence is the only failure" will not fire. The same reviewer catches it.
3. **The categories are about the screen, the failure — about the task.** A task that touches a web form and its Tauri shell does not
   have a given scope. Not fixed yet: if it comes up, the rule will have to be refined per task.

## Outcome

The choice of instrument and the choice of data are now separate and deliberate. Do not add more prose to `mb-build`:
six rounds showed that every new phrase leaves a quotable fragment.