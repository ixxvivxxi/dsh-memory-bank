# Reflection: TD-013 — a test for the panel's polling

**Date:** 2026-12-07 · **Complexity:** Level 2

## Summary

The panel's polling (the `useRun` effect) got a real test. Five attempts through substituting the React hooks
failed; the cause — the substituted `useEffect` created a timer unrelated to the one the test
captured. The solution: `jsdom` as a dev dependency and `react-dom/client` — a real reconciler.

## Evidence

On mounting: `L,V` (load + fingerprint). On the interval: `V,L` (fingerprint, then reload).
Both mutations, "do not reload on change" and "do not start the interval", fail.

## What I understood

- **Substituting hooks tests the harness, not the code.** If an effect cannot be run — a real DOM is needed,
  not a more precise imitation.
- **Five attempts without a new fact is a signal to stop and change the instrument.** I lost more than an hour
  on this; `npm i jsdom` solved it in a minute.