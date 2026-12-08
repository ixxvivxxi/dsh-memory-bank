# TASK ARCHIVE: TD-013 — a test for the panel's polling

## Metadata
- **Task ID:** TD-013 · **Completed:** 2026-12-07 · **Complexity:** Level 2

## Summary

The panel's refresh effect is covered by a test: `jsdom` + `react-dom/client` instead of substituting the hooks.

## Changes Made
- `dsh-plugin/package.json` — `jsdom` in devDependencies.
- `dsh-plugin/test/client.test.mjs` — a test of the effect: `L,V` on mounting, `V,L` on the interval.

## Testing
- `scripts/test-all.sh`: 47 Python + 144 plugin, 0 fail.
- Mutations: do not reload on change → fails; do not start the interval → fails.

## Lessons
- Substituting hooks in tests checks the imitation, not the behaviour; effects need a real DOM.

## References
- Reflection: [`reflection/reflection-td-013.md`](../reflection/reflection-td-013.md)