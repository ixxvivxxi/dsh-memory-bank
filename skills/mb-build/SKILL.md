---
name: mb-build
description: "Implement the planned Memory Bank task phase by phase, with real checks gating each phase before the next starts."
---

# BUILD — Code Implementation

You are entering BUILD mode. Implement the planned changes following the implementation plan and, if applicable, the creative decisions.

**Read `memory-bank/workflow.md` first.** The adapter is the only source for: the real check commands (**§ Checks**), where code lives (**§ Layout**), which sub-procedures must be loaded before writing components or tests (**§ Policies**), and the changelog target. Every command and path below is an example — substitute the adapter's. The runtime contract lives in [mb-van](../mb-van/SKILL.md) § Runtime contract.

## CRITICAL: Continuous execution rule

**BUILD runs all steps to completion in a single response chain.** After any sub-procedure returns, immediately continue to the next step — do not wait for user input, do not stop. Stopping early is a failure. The only valid stopping point is after Step 7.

## Step 1: Verify Prerequisites

Read the task file. Confirm:
- An active task exists
- Planning is complete (Level 2–4)
- For Level 3–4 with flagged design decisions: the creative documents exist

If prerequisites are missing, direct the user to `/mb-plan` (or `/mb-creative`) first.

## Step 2: Read All Context

- The task file — implementation plan and checklists
- The current-context file — focus and live constraints
- The active task's own creative documents (Level 3–4)
- Relevant source files as needed

Do not glob-read unrelated history.

## Step 2.2: Before writing a new file — check the plan's answer still holds

While implementing it is easy to drift from the plan and start a local helper, a small component, an inline
formatter "just here". Before creating any file that the plan did not already justify (VAN's `Existing`
block, PLAN's `New files and why`):

1. Search the adapter's shared directories for the same concern — the UI kit, `support/`, `lib/`, `utils/`.
2. **If something close exists, extend it** rather than writing beside it. A parameter, a slot, a callback
   and the existing call sites updated in this task beats a second implementation.
3. If the plan justified a new file, continue — but an entry that no longer matches what you are writing means
   the plan was wrong, and the task record gets a `Deviations` line saying so.

The signal that this step was skipped is a diff where the new file duplicates 80–90 % of a sibling: same
markup or same algorithm, with one differing behaviour. When you see that shape in your own work, stop and
parameterize the original instead.

## Step 2.5: For a bug — root cause before any fix

When the task fixes a defect (any Level), the fix addresses a **cause you have located**, not a symptom you
have guessed. Produce this before editing code:

```
Symptom:      <what is observed, verbatim from the message/log>
Reproduced:   <command or steps + the actual result; or "not reproducible">
Cause:        <file:line — why the code produces this result>
Check:        <what exactly will change in the observed behaviour after the fix>
```

Where the cause sits behind several layers (UI → API → DB, CI → build → deploy), instrument the boundaries
**once** and read the output to find which layer breaks, then investigate that layer. Do not patch a layer
you have not shown to be at fault.

**Three failed attempts without a new hypothesis means stop and instrument**, not try a fourth variant.
Raising a timeout, re-running the same command, or widening a selector is not a hypothesis.

If the defect does not reproduce, say so and record what was tried. Closing it as "not reproducible" with
that evidence is a valid outcome; inventing a cause to have something to fix is not.

A feature task with no defect skips this step.

## Step 3: Implement

Scale the approach to complexity.

> **BLOCKING — sub-procedures.** If the adapter's **§ Policies** names a component procedure and/or a test procedure for this stack, you MUST actually load or read it before writing that kind of file, execute it with the task's context, then continue. "Load" means a real skill load or a `read` of its `SKILL.md` — not following the rules from memory. Loading does not create a worker.
>
> **Gate:** all checks for a phase must pass before the next phase starts.

### Run the narrow check, not the whole suite

While implementing, run **only the tests your change touches**: the test files for the changed
modules and any specific test that failed. The narrow command the plan named is exactly this
(`npx vitest run src/audio`, `pytest tests/audio`, `ember t -f="invoices"`).

The full suite is not the implementer's job, and running it is actively harmful here: it turns a
five-second feedback loop into a five-minute one, it buries a real failure among unrelated flakes,
and it tempts the next step into treating "the suite ran" as the verification. The full run
belongs to the stage after you — it runs once, on the finished change, and it is the thing that
decides whether the work is done.

Exceptions, both stated in the response so the record shows them:

- the change touches shared code that many modules depend on — then run those modules' tests, not everything;
- the adapter's **§ Checks** requires a full run for this kind of task.

Do not re-run a test repeatedly to "check it is stable". Flake handling is not BUILD's job.

### Level 1 — Small, one targeted change
1. Complete Step 2.5 (root cause) and read the relevant code
2. Implement the targeted fix at the cause Step 2.5 named
3. Run the checks covering the changed area
4. Verify the original symptom is gone — re-run its reproduction, not just the suite
5. → Continue to Step 4

### Level 2 — Contained change, one area
1. Review the build plan from the task file
2. **Print a checklist** of all plan steps before starting — verify each is ticked off before moving to Step 4
3. For each backend step: implement the change following the project's existing module pattern
4. For each frontend step: load the component sub-procedure if the adapter names one, execute it with the full spec (all changed files, all new strings, all test selectors), then continue immediately
5. Immediately after: load the test sub-procedure if named, execute it with the test plan, then continue immediately
6. Run the adapter's scoped check command for the touched area — all must pass
7. Update the task file with progress
8. → Continue to Step 4

### Level 3–4 — Multi-phase change

Work phase by phase as defined in the plan. For **each phase**:

**Backend sub-phase (if the phase has backend changes):**
1. Implement the endpoint / service / response-shape changes
2. If the schema changed: ship the migration and its probe exactly as the adapter's schema policy requires
3. Verify the endpoint returns the expected data via the project's API checks

**Frontend sub-phase:**
1. Load the component sub-procedure if named, execute it with the component tree, requirements and strings, then continue
2. Immediately after: load the test sub-procedure if named, execute it with the components created, selectors and fixtures, then continue
3. Run the adapter's scoped checks
4. **Gate: do NOT proceed to the next phase until they pass**
5. Document results in the task file and mark the phase complete

After all phases: run the full required gates from **§ Checks** **once**, on the finished change,
verify every success criterion from the plan, document deviations → continue to Step 4.

Record that run in the run state so the next stages read real evidence rather than a claim:

```
scripts/mb-run.py enter <project> --stage checks
# Narrow check first; then the full suite from § Checks, once:
scripts/mb-run.py check <project> --command "<the full suite command>" --narrow "<scoped command>"
#   it runs the command and records its own exit code, duration and output tail (source: executed)
# a check that cannot be wrapped (watched in a browser, run by another tool):
scripts/mb-run.py check <project> --command "<that check>" --exit-code 0 --manual   (source: reported)
#   passed  → scripts/mb-run.py done --stage checks
#   failed  → fix the cause first; the stage refuses to complete on red evidence
```

`done --stage checks` is refused while the recorded check run is missing or failing — a run cannot
report green on evidence nobody produced. It is also refused for a `reported` result that does not
carry `--manual`: a claim nobody wrapped is not a run, and `--manual` is the caller declaring that
this check genuinely cannot be wrapped. That declaration is recorded and named in `status` and in the
panel, so it is a visible fact rather than a silent pass. The recorded block says how the result was
obtained: `source: executed` means the runner ran the command, `source: reported` means the exit code
was stated by the caller. `--passed`/`--failed` are refused when they
contradict the exit code — the code decides, the flag only confirms it. A red check sends the work
back into the phase that broke it; it does not proceed to acceptance. The checking commands come
from the adapter (**§ Checks**), never invented here.

## Step 4: Changelog (Level 2–4)

Write to the target the adapter's **§ Policies** names. It may be a `CHANGELOG.md`, a docs page, or a structured release-history file with a version bump — follow whatever mechanism exists, including any commit hook that bumps the version automatically. Do not invent a second version mechanism or double-bump.

```markdown
### Added / Changed / Fixed
- **<module>:** <what changed — one sentence>
  - Backend: <or "—">
  - Frontend: <components>
  - Checks: <N tests>
```

## Step 5: Visual Verification (Level 2–4 with frontend changes)

**This step is mandatory, and "the dev server was not running" is not a reason to skip it — it is a reason
to start it.** The adapter's § Environment names the start procedure; use it. Reporting "UI not verified,
app was not running" leaves a defect that no test in this workflow catches.

### Step 5.0: Choose the instrument — deliberately, and say which

Verification is only worth what the instrument can see. Pick one **on purpose**, in this order, and write
the choice and its reason into the task file before acting. An instrument chosen by drifting into it (the
server was down, the selector broke, the page looked fine in a screenshot) is not a choice.

**1 — Playwright (or the project's browser driver), whenever a browser can reach the screen.** It is
repeatable, it leaves a runnable artifact, and it can assert rather than glance. A web screen with a URL is
always this case. "Playwright is awkward here" is not "impossible" — see the rule below.

**2 — Desktop (`computer_*`) when the browser cannot *see* this screen at all.** The test is about
**reach**, not about difficulty, and not about quality:

- there is no URL: a native window, a desktop app, a panel that lives inside a host process;
- the screen exists only behind a real login, a native dialog, or a compositor surface the driver cannot
  attach to (a portal consent prompt, an OS-level permission, a file picker owned by the desktop);
- the input has to cross **out of the page** — a drag between two windows, a global hotkey, a system tray
  interaction, an OS-level permission prompt.

None of these is "Playwright is awkward": a browser driver does synthesize ordinary mouse, wheel, hover,
drag and keyboard events, and it does resize and scroll. If it could in principle reach the screen and does
not, the harness is broken — the server is down, the tool is not installed, the selector is wrong, the run
is flaky. **Fix the harness; that is a defect to record, not a licence to switch instruments.** The only
failure that moves the answer is the screen not being reachable in the first place.

**3 — The adapter's acceptance filter**, only when neither instrument can see the screen at all.

### Playwright has a blind spot: say so, and close it — without changing instruments

A browser driver proves the *flow*. It does not feel the screen. Interactive defects slip through green
Playwright runs constantly — hover and focus states that never fire, a click that lands on an overlay, a
list that captures the wheel and leaves dead space, a panel clipped by its own container, a control that
only works with a real double-click, a drag that drops the wrong row. This is why "Playwright is green" is
not "the interaction works".

**This blind spot is a coverage gap, not a reach exception.** It never by itself moves you to instrument 2:
instrument 2 is decided solely by whether the browser can *see* the screen (§ above). What it obliges is
different, and depends on which instrument you are on:

- **On Playwright.** Before writing the test, try to make the interaction assertable — hover, focus and
  drag are drivable, and a clip or a scroll-capture bug usually becomes an assertion on geometry
  (`scrollHeight > clientHeight`, a bounding box, a wheel event the list swallows). Close what you can with
  a test. Then state in the task file, by name, the interactive behaviours that remain **unverified** —
  "hover state not asserted", "wheel over the list not checked" — and either ask for a desktop pass over
  them, or carry them to § Checks as known gaps. Silence is the only real failure here.
- **On the desktop** (because the screen was unreachable anyway): the interaction is checked as part of
  that pass — it costs nothing extra.

A standing yes ("check it on the screen", given earlier, possibly about another task) is a yes to *driving the
desktop*; it is **not** a yes to leaving Playwright for a screen Playwright can see. For a web screen with a
URL, moving instruments needs a **fresh** yes about that screen and those behaviours, asked here. An agent
must never cite the blind spot — nor an old permission — as the reason.

**A component test is not a flow test.** A component-level test renders the component directly and says
nothing about whether the user can reach it: the route may not be registered, the menu entry may be
missing, the screen may not be wired to the API at all. Three consecutive tasks in one project shipped
"done" with green component tests while the screen was unreachable — the route was absent from the built
bundle. Steps 3 and 5 together are what catch this; neither alone does.

What "walk the golden path" means:

1. **Open the screen by URL**, not by rendering a component. If the adapter names a route path, type it.
2. **Reach it the way the user does** — through the menu or the link that is supposed to lead there. A
   screen that only opens by typing its URL is a defect.
3. **Do the thing the task is about**: create the record, save the form, trigger the action. Then confirm
   the result is visible on screen, not only in the API response.
4. **Check the console and the network tab** for errors while doing it. A 500 or a red console line is a
   finding even when the screen looks right.
5. **Take a screenshot** of the working state as evidence.

If the browser tooling does not reach the screen, that is the § 5.0 question, and it has only two answers
there: the screen is unreachable (instrument 2, below, with permission), or the harness is broken and gets
fixed. "Navigation is broken in the automation" is the second case, never the first — a broken selector does
not make a screen unreachable.

When neither instrument can see the screen at all, fall back to the adapter's § Checks acceptance filter for
that route and record in the task file that the visual check was replaced by an acceptance run. That — or an
authorised desktop check — is the only acceptable substitute. "Not verified" alone is not an outcome this
step accepts.

### Live data: what you point the instrument at

This is independent of the instrument: **either** Playwright **or** the desktop can be pointed at live data,
and a fixture-only run on a non-trivial screen is weak whichever way it was driven. Choose the instrument by
reach (§ 5.0); choose the data by what the task's claim needs.

A green test on an empty database and a screenshot of three rows prove the layout, not the product. The
defects that matter — a column that overflows with a real name, a list that breaks at the 400th record, a
timezone that only differs on real timestamps, a permission that only denies for a real role — are
invisible on seed data. When the task's own claim is about behaviour on data the person will actually
have, verifying on fixtures alone is not verification.

Use live-shaped data in this order, and say which you used:

1. **A local copy of real data — the default.** Restore a recent dump or a working copy into the local
   stack (the adapter's § Environment says how). It is real enough to reproduce the defect, and it is
   yours: a broken query or a stray `DELETE` costs nothing. Check the dump's age before trusting it, and
   say how old it was — a stale copy reproduces stale bugs.
2. **The shared dev/staging environment — only with a separate yes.** It answers what a copy cannot: the
   defect that exists only there. But the data is not yours, so this is a distinct permission from the
   desktop one, asked in the same breath and answered separately.

On a shared environment these hold absolutely, approved or not:

- **Read before you write.** Inspect and screenshot; do not create, edit, delete, send, publish or trigger
  side effects on records that belong to someone else.
- **Never type secrets**: no passwords, tokens or personal data belonging to other people.
- **No destructive dialog, no bulk action, no "try it and see".** If reproducing needs a write, stop and
  say what the write would be — the person decides, or the write happens on the local copy instead.
- If you cannot tell whether an action is a read, treat it as a write.

### Desktop control (`computer_*` tools): ask before you reach for it

This is **instrument 2 of Step 5.0** — the chosen, expected path when a browser driver cannot see the
screen, not a last resort after everything else failed. Reaching for it is a decision to record, and a
decision to ask permission for.

Two ways to arrive here: the screen is unreachable for the browser (5.0, the only automatic case), or the
person accepted a desktop pass over interaction Playwright could not assert (the blind spot above, which
needs their yes **for that check** — the agent cannot decide it alone). Both end in the same question.

When the Host exposes desktop-control tools — anything that reads the screen or drives input:
`screenshot`, `click`, `move_mouse`, `drag`, `scroll`, `type`, `key`, `cursor`, `screen_info` (usually
prefixed `computer_`) — they can do something a browser driver cannot: drive the **real** screen,
including windows the automation did not start — the editor, a terminal, a running app. Treat the
whole family as one permission; a tool added tomorrow is covered by this rule, not an exception to it.

**Those tools are never used without asking in this conversation.** Before the first action of a run,
say what you want to do and why in one line, and wait for a yes:

> The reason this needs the screen: <the browser cannot reach this screen — *what exactly* | Playwright does not
> cover these interactions — *which ones*>. I can check it on the real screen: a screenshot, then clicks —
> I really do drive the mouse and keyboard. Data: <local copy | shared dev stand>.
> Do you allow it?

The asks are **separate**, and both must be answered: driving the desktop, and touching live data that is
not yours. Say which data you will point at *before* the yes, never after — a person cannot consent to an
unknown target.

Only two things remove the question:

- The user already said so in this conversation — "check it on the screen", "you may move the mouse". A standing
  instruction given earlier in the same conversation still counts; one from an older conversation does
  not, so ask again.
- The adapter **explicitly** names these tools as this project's standard verification step **and says
  the question is not needed** ("no need to ask", "without confirmation"). Read the adapter's § Checks
  (in this repo, under "Verification on screen") and quote the sentence. Finding only that the tools are
  *mentioned* is not the clause — a paragraph that lists the tools and still says to ask satisfies
  nothing. When in doubt, ask.

Two things that look like permission and are not:

- **"Do it all the way to the archive" / no gates.** That authorises the *work*, not the desktop. The question stays.
- **An unattended run** (`mb-autopilot`): it has no one to ask, so it does not use these tools at all —
  the visual check is skipped with that reason.


Once granted, the answer covers the rest of that run — the question is about driving the desktop, not
about each individual click.

What the yes buys, and what it does not:

- A screenshot of the result is the substitute for a manual glance; it belongs in the evidence exactly
  like a browser screenshot.
- **Coordinates are native screen pixels, not image pixels.** A screenshot is downscaled and may be a
  capture of a region; both are reported. The conversion is
  `screen_xy = region_xy + image_xy * scale_xy`, and it is mandatory in that full form: dropping
  `region_xy` is silently correct only for a full-screen capture, and wrong for the zoomed region a
  small panel needs. Clicking image pixels lands somewhere else entirely.
- Take a screenshot after the action, not only before: a click that returns success and moved the wrong
  thing is the failure this step exists to catch.
- **Never type secrets, and never confirm a destructive dialog** with these tools. A password field, a
  "delete permanently?" prompt, a terminal running as root: stop and hand control back to the person.
  This holds even inside an approved run.
- **A permission dialog belongs to the person, not to the agent.** The desktop portal asks for consent
  before input can be driven, and the request stays pending until a human answers. If the tool reports
  that it is waiting for consent, or a dialog appears on screen during your actions, stop clicking and
  say so — do not click "allow", and do not work around it by another route.

If the tools are absent, the plugin is not installed, or the user says no, do not improvise a fallback
with another automation: record the visual check as skipped with the reason, and let § Checks carry what
it can.

## Step 5a: Acceptance test for every user-reachable flow (mandatory)

**Component/integration tests are not optional but they are not enough.** They assert a component's
behaviour in isolation; they cannot fail when the component is unreachable in the running app. Every task
that adds or changes something a user can reach — a route, a screen, a flow — ships an **acceptance test
that goes through the router**: `visit()` the URL, assert `currentURL()`, interact by `data-test-*`
selectors, assert the visible result.

See the adapter's § Policies for the project's acceptance helper and how to seed data (factories, not
hand-written route responses). The shape is:

```
test('I can <do the thing> | <flow>#001', async function (assert) {
  // seed through factories
  await visit('/the/route');
  assert.strictEqual(currentURL(), '/the/route');
  await click('[data-test-create-btn]');   // the user path, not a direct component render
  ...
  assert.dom('[data-test-row]').exists({ count: 1 });
});
```

What must be covered by the acceptance test, not by the component test:

| Behaviour | Belongs in |
|---|---|
| The route exists, resolves and renders | acceptance |
| The menu / link leads to the screen | acceptance |
| The screen loads real data through its own loader | acceptance (Mirage-backed) |
| Save creates the record and the list shows it | acceptance |
| A component's internal states, formatting, disabled inputs | component test |

**Check that the acceptance test fails when the route is removed.** A test that visits a URL and passes
because the app silently redirects somewhere harmless proves nothing — assert the final `currentURL()`.

## Step 6: Update Memory Bank

In the task file:

```markdown
**Status:** BUILD complete

### Build Results
- [What was implemented]
- Checks: [X/Y pass — command, date, environment]
- Deviations: [any changes from plan, or "none"]
```

Record evidence the way the adapter's revalidation rules require: command, date, environment, a fingerprint of the tested source **including relevant uncommitted files**, result and log location. A commit SHA alone is not sufficient when the working tree is dirty.

Update the current-context file.

## Step 6.5: Hand over to REVIEW

BUILD ends here. It does not accept its own work.

After the checks are recorded and memory is updated, the change goes to a **separate reviewer**
([mb-review](../mb-review/SKILL.md)). If the run state is in use (`scripts/mb-run.py status`),
this is already the route: BUILD completing moves the run to `review`:

```
scripts/mb-run.py done          # completes build, moves to checks
# … checks recorded as above …
scripts/mb-run.py done --stage checks   # moves to review
```

Do not mark the task `BUILD complete` while the review stage has not run for modes that include
it (`task`, `epic`, `refactor`, `bug`, `review`). `quick` skips REVIEW only when the adapter's
mode definition says so **and** the diff is under the adapter's size limit — otherwise it is a
normal task and gets a normal review.

If the user asked for BUILD only, state that the change is unreviewed and that `/mb-review` is
the next step. Do not describe unreviewed work as finished.

## Step 7: State Next Step

> **BLOCKING:** Every BUILD response MUST end with the block below — no exceptions, no matter how simple the task or how many sub-procedures ran. If checks pass and memory is updated but this block is missing, the BUILD is incomplete.

Output exactly:

> **BUILD complete.** Checks: <n>/<n> pass.
>
> Next: `/mb-review` — an independent reviewer reads the diff before anything is accepted.

---

**Usage:** `/mb-build`

## Related procedures

- `mb-creative` — [mb-creative](../mb-creative/SKILL.md)
- `mb-plan` — [mb-plan](../mb-plan/SKILL.md)
- `mb-reflect` — [mb-reflect](../mb-reflect/SKILL.md)
- `mb-review` — [mb-review](../mb-review/SKILL.md) — the stage that decides whether this work is accepted