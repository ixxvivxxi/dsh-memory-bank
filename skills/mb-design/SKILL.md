---
name: mb-design
description: "Work with OpenPencil design and prototype files (.fig/.pen): inspect, export to code, compare implementation against the design, check tokens and lint — usable on its own, without a Memory Bank task."
---

# DESIGN — OpenPencil files, with or without a task

Read, check and hand off an OpenPencil design file. This procedure works **standalone**: pass it a
file and a question and it answers. It also plugs into the pipeline — PLAN reads a design file to
plan a screen, and REVIEW uses it to check that the implementation matches.

**Read `memory-bank/workflow.md` if it exists** — the adapter's **§ Design / OpenPencil** says
whether this project uses designs at all, where the files live, and whether they are the source of
truth or a result to be produced afterwards. This procedure does not require the adapter: used on
its own, ask for the file and figure the rest out from the repository.

## What OpenPencil is, and why the distinction matters

OpenPencil is an open-source design editor reading and writing **`.fig`** (designs), **`.jam`**
(boards) and **`.deck`** (slide decks); **`.pen`** is read as an interchange document. The format is
not tied to the app: the `openpencil` CLI reads, lints, exports and edits files **with no editor
running**.

That property is the whole reason this procedure exists — a design becomes a file in the
repository that CI, a reviewer and an agent can all read, instead of a document behind an account.

Two surfaces, and this procedure uses **only the first**:

| Surface | Use it for | Not used here |
|---|---|---|
| **CLI** (`openpencil`) | Files on disk: inspect, lint, export, tokens. Works headless, in CI, in a worktree | — |
| MCP server (live app) | Editing an open document on the canvas | Out of scope until the adapter names it |

## Step 0: Confirm the tool exists

```bash
openpencil --help >/dev/null 2>&1 && openpencil --version || echo "MISSING"
```

If it is missing, **say so and stop** — do not simulate a design result from the source file's
appearance, and do not claim any check ran. Installation is a project decision
(`npm i -D @open-pencil/cli`, or global); the adapter's **§ Design / OpenPencil** may name the
project's own script. Record the missing tool as the reason the step did not happen.

Verify before relying on a flag: `openpencil <cmd> --help`. The CLI is versioned and flags move.

## Step 1: Look at the file before acting on it

```bash
openpencil info  design/checkout.fig        # pages, node counts, fonts
openpencil pages design/checkout.fig        # page names and IDs
openpencil tree  design/checkout.fig        # node tree: names, types, IDs
openpencil find  design/checkout.fig --type TEXT      # or --name <pattern>
openpencil node  design/checkout.fig --id <node-id>   # one node's properties
openpencil query design/checkout.fig '<xpath>'        # XPath over the tree
```

Read `tree` output as the design's structure: frames are screens or blocks, text nodes carry the
copy, and **node IDs** (`1889801320:12`) are how every other command addresses a layer. Keep the IDs
you used: a design comment that says "the header frame" is not reproducible, `1889801320:11` is.

Two things to check before trusting a document:

- **Fonts.** `openpencil fonts design/checkout.fig` — a design set in a font nobody has will export
  with substitutions, so what you compare against is not what the designer saw.
- **Variables.** `openpencil variables design/checkout.fig` — empty means the design has no tokens
  and hard-coded values are all there is. Do not invent tokens for it.

## Step 2: The four jobs

Pick the one the user asked for. They compose, but each has its own proof.

### Job A — implement a screen from the design

```bash
openpencil export design/checkout.fig -f tailwind-jsx                    # your component stack
openpencil export design/checkout.fig -f html --html standalone --css tailwind   # browser-openable reference
openpencil export design/checkout.fig -f svg --node 1889801320:11        # one layer, vector
openpencil export design/checkout.fig -f png -s 2                        # raster for comparison
openpencil tokens design/checkout.fig > tokens.css                       # variables → CSS custom properties
```

How to use the output matters more than the command:

1. **The exported HTML/JSX is a reference, not the deliverable.** It is generated code with
   `data-name` attributes, absolute sizes and inline values; committing it as the component is how a
   design becomes unmaintainable code. Read the structure, spacing and tokens from it, then write the
   component the way this project writes components (the adapter's conventions and sub-procedures).
2. **Tokens are the exception** — `tokens.css` (or `--format tailwind`) is meant to be used where the
   project keeps its design tokens. When the project already has a token file, the job is to **compare
   the two**, not to replace one with the other.
3. **`storybook` export** (`-f storybook`) is for projects that own a component library from designs.
   It writes one CSF3 file per component set with variants as controls.

### Job B — check that the code matches the design

This is the job that catches drift, and it needs two artifacts:

```bash
openpencil export design/checkout.fig -f png -s 2 -o /tmp/design-checkout@2x.png
# screenshot the implementing page at the same width, in the project's browser
# compare: the two images side by side, same viewport width
```

Compare and report **differences, not impressions**:

| What | How |
|---|---|
| Layout | Same widths, same gaps? Name the layer and the measured value on each side |
| Typography | Family, size, weight, line height per text node, from `openpencil node <file> --id <id>` |
| Colour | Fill values against the implementation's CSS; hex, and the token name when bound |
| States | Only what the design draws. A missing empty/error state is a finding only if the design has one |
| Copy | Exact strings, per text node |

A component test proves the component works; it says nothing about whether it looks like the design.
The comparison is an **artifact check** — two images at a known width — or it did not happen. If the
browser cannot be driven, say the visual comparison was skipped and why; do not describe the code as
matching.

**This job runs standalone and does not go through mb-build**, so **apply
[mb-build](../mb-build/SKILL.md) Step 5.0 yourself** — read the triage there; this file does not restate it.
The one thing particular to this job: a design file has no URL either way, so the `openpencil` export is
always the comparison artifact, and the implementation side is the one whose instrument you are choosing.

When the desktop is that instrument, the rule is [mb-build](../mb-build/SKILL.md) § Step 5 "Desktop
control" — **ask first, always**, because this procedure grants no exception of its own. Without a yes,
record the comparison as skipped with the reason.

### Job C — check the design itself

```bash
openpencil lint design/checkout.fig                      # default preset; exits 1 on warnings or errors
openpencil lint design/checkout.fig --preset accessibility
openpencil lint design/checkout.fig --json               # machine-readable, for a report
openpencil lint design/checkout.fig --fix -o design/checkout.fixed.fig   # safe fixes: bind colours, round pixels
openpencil analyze colors     design/checkout.fig        # palette by usage
openpencil analyze typography design/checkout.fig        # font/size/weight distribution
openpencil analyze spacing    design/checkout.fig        # gap and padding values
openpencil analyze clusters   design/checkout.fig        # repeated patterns = candidate components
```

`lint` exits **1 on warnings and errors**, 0 on `info`-only findings — verified on a document with
three `info` items (exit 0) and one with an `error` (exit 1). So it is usable as a CI gate without
failing on stylistic notes, but check the severities anyway: a failing exit does not by itself mean
the design is broken.

`lint --fix` writes a **new file** (`-o`), never the input — propose the fix, show the findings it
would change, and let a person accept the rewritten design.

A clean design is not a requirement for every project. The adapter says whether lint is a gate; if it
is not, report findings as information, not as a blocked task.

### Job D — compare two versions of a design

`diff` is a group of subcommands, not one command:

```bash
# two documents — the "what did the designer change" case
openpencil diff files design/old.fig design/new.fig          # structural, page by page
openpencil diff files design/old.fig design/new.fig --json   # same, machine-readable

# two nodes of ONE document — e.g. two variants drawn side by side
openpencil diff create design/a.fig --from <id> --to <id>               # property patch
openpencil diff visual design/a.fig --from <id> --to <id> -o diff.png   # pixel diff
```

`create` and `visual` compare nodes inside a single file (`--from`/`--to`); comparing two *files*
node by node is not what they do — use `diff files` for that.

Use it when a design file changed and the question is "what did the designer change?" — that answer
is what turns a design update into a concrete code change list.

**Read the output for what it is.** `diff files` shows structure, and a regenerated document — the
same HTML re-imported, or a file saved by a different tool — diffs as *everything removed and
everything added* because layer IDs are new. That is not a design change. A real change reads as a
small patch on the same IDs. If the whole page shows up as added, say the documents are not
comparable rather than reporting a rewrite.

## Step 3: In the pipeline

When a Memory Bank task involves a design, the design is an **input to the plan** and an **item in
the review**, not a separate stage:

- **VAN / PLAN** — `mb-design <file>` Job A step 1: the plan names the design file, the node IDs of
  the screens it covers, and the tokens it consumes. A plan that says "build the screen" without a
  node ID cannot be checked afterwards.
- **BUILD** — implement from the plan; the exported HTML is a reference (Job A rule 1).
- **REVIEW** — Job B is a review item: `mb-review`'s checklist gains a line "implementation matches
  design file X, node Y", and the evidence is the two artifacts and the named differences.
- **code-first projects** — the design file is produced or updated *after* the implementation. Then
  this procedure runs at the end, and the deliverable is a design file that matches the code; a
  difference is fixed on whichever side the adapter says is truth.

## Honest limits

- **`.pen` is read-only here** (`openpencil formats` lists it as `read` only): convert it first —
  `openpencil convert in.pen -o out.fig` — before exporting or editing.
- **Fonts substitute.** A compare is only meaningful when the same fonts are loaded on both sides;
  `--font-policy strict` makes the export refuse rather than silently substitute.
- **Live-app editing is out of scope** until a project asks for it — the MCP server needs the
  desktop app open, and this procedure must work in CI.
- **Generated code is not the deliverable.** Restate it in the project's conventions, or the design
  becomes a second source of layout that nobody maintains.

---

**Usage:** `mb-design <file.fig> [job: inspect | code | compare | lint | diff]` — a standalone tool,
no Memory Bank task required.

## Related procedures

- `mb-plan` — [mb-plan](../mb-plan/SKILL.md) — the plan names design file and node IDs
- `mb-review` — [mb-review](../mb-review/SKILL.md) — Job B becomes a review item
- `mb-van` — [mb-van](../mb-van/SKILL.md) — the runtime contract