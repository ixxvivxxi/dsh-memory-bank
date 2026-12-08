# The memory-bank / workflow-plugin landscape — December 2026

Checked through the GitHub API on 2026-12-01. The figures and dates come from the API response, not from memory.

## Upstream

| Project | Stars | Last commit to main | State |
|---|---|---|---|
| [vanzan01/cursor-memory-bank](https://github.com/vanzan01/cursor-memory-bank) | 3 056 | **2026-01-07** | Frozen. 9 open issues with no answer from the maintainer. The `.cursor/rules` format + custom modes |

Our fork moved away from upstream back in 2026: skills instead of isolation_rules, a DSH adapter instead of Cursor modes.
Updates do not arrive from there and are not needed.

## Alternatives of the same class

| Project | Stars | Push | What it is | relevance |
|---|---|---|---|---|
| [bmad-code-org/BMAD-METHOD](https://github.com/bmad-code-org/BMAD-METHOD) | 56 016 | 2026-12-01 (v7.1.0) | Agile AiDD: agent personas, ticket tree, SKILL.md, `_bmad/` | The only mature project that natively solves "one set for several repos" |
| [github/spec-kit](https://github.com/github/spec-kit) | 153 318 | 2026-12-01 | Spec-driven development toolkit | A different class: spec → implementation, not persistent memory |
| [ruvnet/ruflo](https://github.com/ruvnet/ruflo) (formerly claude-flow) | 82 742 | 2026-12-01 | Multi-agent orchestration + vector memory, MCP | A runtime harness, not a documentation flow |
| [eyaltoledano/claude-task-master](https://github.com/eyaltoledano/claude-task-master) | 28 587 | 2026-04-28 | Task management, MCP | Stagnant for 7 months |
| [buildermethods/agent-os](https://github.com/buildermethods/agent-os) | 5 655 | 2026-10-07 | Injection of codebase standards + specs | A supplement, not a replacement; does not solve multi-project |
| Cline Memory Bank | — | — | A concept built into an IDE extension | Not exportable to other environments |

### BMAD v7.1 — what exactly it solves

From the [v7.1.0 release notes](https://github.com/bmad-code-org/BMAD-METHOD/releases/tag/v7.1.0) (2026-11-30):

- The whole config lives in `{project-root}/_bmad/`; the machine-wide `~/.bmad/` is **removed**, so settings do not leak
  between projects.
- **Polyrepo workspaces:** several repositories share one `_bmad/` workspace through a common parent
  directory or `git config bmad.workspace <path>`; up to 7 config layers.
- Git worktrees inherit the main checkout's config through `.git → gitdir → commondir`.
- `core.standalone = true` / `--no-workspace` isolates the repository; standalone skills work without
  `_bmad/` at all.
- Cross-skill rules in `rules.toml` / `rules.user.toml`, customization without forking.

This is exactly our problem. But the price of moving is accepting someone else's methodology (personas, ticket tree, facilitation
engine) instead of battle-tested wording that was honed for months on real tasks.

## Distribution: what is customary now

| Approach | Assessment |
|---|---|
| **Symlinks from one repo into `.agents/skills/`** | Works in every harness that reads this convention. Chosen here |
| [`npx skills add ./local-dir`](https://github.com/vercel-labs/skills) (41 606★, push 2026-12-01) | A ready-made CLI: a local source, symlinks or copies, `skills-lock.json` with a content hash, `skills check` for CI, `-g` for a global install. Compatible with our format |
| Home-install (`~/.agents/skills`) | One install per machine; that is how BMB is wired in. Downside: invisible to another developer and to CI |
| Claude Code plugin marketplace | Works for Claude; private sets are awkward |
| Git submodule | Conflicts on updates, pain in CI |
| npm package + postinstall | Only for JS projects; Laravel is left out |

DSH scans the roots in this order: `<project>/.dsh/skills` → `<project>/.agents/skills` → `customSkillDirs` →
`~/.dsh/skills` → `~/.agents/skills`. Symlinks to directories are resolved (`nodeEntryKind` follows the link),
and the watcher picks up changes without a restart.

## Decision

**Stay on our own flow, consolidate the packaging.** Rationale:

1. The problem was not the methodology, but that one procedure lived in 18 places and the versions drifted
   in time (hotels updated today, desk — 24 November, profmed — 17 November, with different autonomy
   rules).
2. The format already matches the ecosystem one (Agent Skills), so portability comes for free.
3. Moving to BMAD gives an active maintainer, but requires throwing away working wording and relearning.
   The gain does not pay for the risk of regressing on a battle-tested flow.

**What is worth taking from BMAD later, if needed:** the idea of cross-skill rules in a single file
(`rules.toml`) and explicit personal/workspace/project layers. Our `workflow.md` adapter is already a simplified version of
this, only in Markdown and without a runtime.

**If one ever wants to move away from manual symlinks:** `npx skills add ~/projects/dsh-memory-bank` gives a
lock file and verifiable updates without changing the format.