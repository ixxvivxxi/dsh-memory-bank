---
name: mb-feature
description: "Full-stack feature orchestrator: assess requirement vs existing code, implement backend then frontend, write checks, verify on screen, update docs and release history."
---

# FEATURE — Full-Stack Feature Orchestrator

Orchestrates end-to-end feature implementation: reads the requirement and the existing code, decides what to change, implements backend and frontend, writes checks, verifies on screen, and updates documentation plus the release/changelog entry — in one command.

**Read `memory-bank/workflow.md` first.** This procedure is deliberately stack-agnostic; the adapter supplies everything concrete:

- **§ Layout** — where screens, components, shared primitives, backend modules, migrations and generated artifacts live
- **§ Checks** — the real test/build/contract commands
- **§ Policies** — the design source of truth (a design tool, a spec document, or the code itself), whether design sync happens and when, the changelog/release mechanism, and any component/test sub-procedures to load
- **§ Living documentation** — which documents own which subject

Every path and command below is an example. The runtime contract lives in [mb-van](../mb-van/SKILL.md) § Runtime contract.

**Use this when:** implementing a new user-visible feature or a significant change to one; rewriting a module to comply with current conventions; work that may touch both backend and frontend; you want the complete cycle assess → implement → verify → document.

**Not for:** bug fixes (use `/mb-build`) · small tweaks with a clear plan (`/mb-build`) · design exploration with real trade-offs (`/mb-creative`) · backend-only work (`/mb-build`).

## Usage

```
/mb-feature <module> [<screen>]
<requirements: what to add, change, or fix>
```

## Step 0: Parse Input

Extract:
1. **Module** — maps to the screen/component/backend locations in the adapter's layout
2. **Screen** (optional) — a specific page or sub-feature
3. **Requirements** — everything after the command: fields, behaviour, UX changes, backend hints

If the module is unclear, list the actual directories from the adapter's layout and ask.

## Step 1: Read All Sources In Parallel

**Requirements side:**
- The user's requirement text, verbatim
- The project's plan/roadmap document covering this module, if the adapter names one
- The subsystem document that governs this area, from **§ Living documentation**
- The design source named in **§ Policies** — only through an actually available integration; otherwise use local specs or exports and mark what is unverified

**Code side — frontend:** existing screens for the module; the shared primitives to reuse; the routing that mounts the screen; the typed API client and generated types; relevant hooks/helpers.

**Code side — backend:** the module's controller/service/response shapes; explicit response schemas; tables and migrations touching the area.

## Step 2: Compare & Decide

Before writing any file, produce a comparison summary:

```
ASSESSMENT: <module> / <screen>

Requirement:
  [what the user is asking for — verbatim from the input]

Current code:
  Backend: [what exists / what is missing: endpoints, response shapes, migrations]
  Frontend: [what exists / what is missing: screens, components, routes, types]
  Documentation: [which document describes the area and what in it will go stale]

Gaps → what to implement:
  ☐ Backend: [list of changes, or "not required"]
  ☐ Frontend: [list of changes]
  ☐ Contract: [regenerate, or "no changes"]
  ☐ Documentation and history: [what to update]
```

**Ask when the user is present; auto mode only for unattended runs** (see [mb-van](../mb-van/SKILL.md) Step 2.6). Proceed without asking when a recommended default exists — an established convention, an obvious reading of conflicting sources, an explicit rule in `AGENTS.md`. When a decision is genuinely ambiguous with no such default and the user is steering interactively, ask ONE targeted question; otherwise back out via the Skip Procedure and flag it in `backlog.md` with the concrete question rather than guessing.

## Step 3: Backend (if needed)

Implement backend changes **before** writing frontend code, so the API exists when the frontend fetches.

**Touch the backend when the feature needs:** a new endpoint; a new query param or filter; an aggregation or computed field not currently returned; a response-shape change; a permission or tenant-isolation rule for new data.

Follow the existing module pattern in this repository — read a sibling module rather than importing a pattern from another stack.

**Rules that hold everywhere:**
- Tenant/user isolation belongs on the server; never filter only in the UI
- New endpoints and response shapes must be reflected wherever this project declares its contract
- Ensure new handlers are actually registered/wired and that auth guards match the module pattern
- If the database changed, ship the migration exactly as the adapter's schema policy requires, with its probe/spec

After backend changes, run the adapter's backend checks, regenerate the contract if the project generates one, and run its contract check. When a migration was added, run the matching isolated database suite.

## Step 4: Frontend

> **BLOCKING:** Before writing components, read the shared primitives you will reuse. Do not re-implement an existing button, dialog, select, input, badge or typography API inline. If the adapter names a component sub-procedure, load it now.

Determine the component tree from the requirement and existing patterns, then implement:

```
Module: <module>/<screen>
Route: <route path>
Components to create/update:
  - <path>   ← [purpose: page, list, form]
  - <path>   ← [purpose]
Backend API available:
  - <method> <path>   ← [response shape, from the project's types]
Requirements:
  [paste user requirements verbatim]
```

The hard rules for this step come from the project's `AGENTS.md` and the adapter — layout/spacing system, type scale, typography components, how server data is fetched, error and empty states. Read them; do not substitute another project's conventions.

## Step 5: Checks

> **BLOCKING:** Tests are written in the same step as the component. A feature without a failing-then-passing test is not implemented. If the adapter names a test sub-procedure, load it.

Write tests beside the source following the project's existing convention, covering: primary render, user interaction, empty state, error state. Run the adapter's scoped check command.

When a critical user journey changed, also add or extend an end-to-end scenario in the project's e2e layer and run it against its isolated environment.

All listed checks must pass before Step 6.

## Step 6: Visual Verification

**Not optional. Never claim "tested" without seeing the screen** — by browser driver, or on the desktop when
the browser cannot see it. Which one applies is BUILD Step 5.0; this procedure does not restate it.

Check whether the dev server is running per the adapter's **§ Environment**. If not, tell the user the exact start command from it.

Walk the golden path on the instrument BUILD Step 5.0 chose — a real browser, or the desktop when the browser cannot see the screen — and record what you saw:

| Check | Pass |
|-------|------|
| Page renders without blank screen or console error | |
| Data loads (or the empty state shows cleanly) | |
| No layout overflow at the project's target width | |
| Primary interactions work (click, save, filter) | |
| Backend data is real (not 404, not 500) | |
| Nearby features not broken (navigation, tabs, dialogs) | |

Fix all issues before Step 7. Take a screenshot to confirm.

If no browser is available, this is **not** automatically a skipped check — run the triage below first;
"Browser unavailable — UI check skipped" is the outcome only when the triage itself lands on nothing
that can see the screen.

**Choose the instrument deliberately** — the triage is [mb-build](../mb-build/SKILL.md) Step 5.0, and it
also says what a green Playwright run does **not** cover when the change touches interaction. Read it there;
do not re-derive it here.

When the instrument is the desktop, the rules are [mb-build](../mb-build/SKILL.md) Step 5 § "Desktop
control" — including that it must be asked for. A refusal or no answer means the UI check is **skipped with
its reason**, and that reason is recorded as what it is: the person declined, not that no instrument
existed.

## Step 7: Docs + Release History

> **BLOCKING:** Both parts are mandatory even if browser verification was skipped. Do not end the feature until they are written.

### 7A: Living documentation

Update the documents whose subject this task moved — see [mb-archive](../mb-archive/SKILL.md) Step 3.5 for the procedure and the adapter for the owner table. Write facts the code proves; correct stale sentences in place instead of appending a changelog.

### 7B: Release history / changelog

Use the mechanism the adapter's **§ Policies** names. Where the project keeps a versioned user-facing history: bump the version in its single source, prepend an entry whose version matches and whose date is the real release date, write the change in the user's language for an ordinary user (what appeared or was fixed and where to find it, no internal details), respect any audience/visibility split the project uses, and keep previous entries untouched.

Where a commit hook already bumps the version, let it — do not double-bump.

### 7C: Design sync (only if the adapter enables it)

If **§ Policies** says design sync is active and an authorized integration is actually available, perform it **after** the implementation exists — it is the last step and never a gate on shipping. If sync is paused or no integration is exposed, record the outstanding work in the backlog's held section and say so plainly. Never mark sync complete without a real remote write.

## Final Report

> **Before writing the report, verify all mandatory steps are done:** components implemented per the project's conventions; tests written and the required checks passed; owning documents updated; release/changelog entry written. If any are missing, complete them now.

```
FEATURE — <Module> / <Screen>

Assessment (Step 2):
  Code: [was] · Requirement: [what was asked for] → Implemented: [list]

Backend:
  ✅ <paths>  ← <endpoints>
  ✅ contract regenerated / checked
  (or: not required)

Frontend:
  ✅ <paths>

Checks:
  ✅ <test paths> (N tests) · Run: <command>
  ✅ e2e (if one was added)

Screen:
  ✅ <instrument: playwright | desktop> — [what was checked + screenshot]
  (or: no instrument can see the screen — the visual check was replaced by the acceptance run from § Checks, reason: <...>)
  (or: an on-screen check was offered, but the user declined)

Docs:
  ✅ <document> — updated

History:
  ✅ version X.Y.Z · entry added

Design:
  ✅ synced / ⏸ deferred by the project's policy / — not applicable
```

---

**Usage:** `/mb-feature <module> [<screen>]`

## Related procedures

- `mb-archive` — [mb-archive](../mb-archive/SKILL.md)
- `mb-autopilot` — [mb-autopilot](../mb-autopilot/SKILL.md)
- `mb-build` — [mb-build](../mb-build/SKILL.md)
- `mb-van` — [mb-van](../mb-van/SKILL.md)