# WasteWise development instructions

Start with the [handoff](docs/HANDOFF.md). It holds the current state, verification commands, invariants, and next work. Then read the [milestone tracker](docs/PROGRESS.md) and [master plan](MASTER_PLAN.md). Review the [shared contracts](docs/CONTRACTS.md) before changing public interfaces.

Release 1.0.0 is complete (M00–M18). The only open milestone is M19, the Toronto pilot district map. Its contract changes need the user's agreement before coding.

## Ownership

Integration owns root configuration, domain, shell, state, docs, and browser tests. Engine owns `src/engine/` and its tests. Maps owns `src/features/city2d/` and `src/features/city3d/`. Analytics owns the other feature folders and coordinated UI files. A single agent may work across areas, but coordinate changes to shared contracts and record them in CONTRACTS.md and PROGRESS.md.

## Git and worktrees

The code lives in the private GitHub repository [Srikaranv5/SustainableCity](https://github.com/Srikaranv5/SustainableCity), branch `main`. Its first commit is the 1.0.0 baseline. Pull before starting work. Each parallel coding agent uses a separate Git worktree and delivers scoped commits that Integration applies to `main`.

## Rules

- Keep the engine free of browser and UI dependencies, and deterministic (seeded randomness only).
- Production views consume the same city, clock, assumptions, and event ledger. Maps and replay only read those results.
- Keep fixtures in test-only modules.
- Label modeled results as simulated. Keep core data and assets local, with no runtime network requests.
- Use Node 22 (`.nvmrc`). Node 24 works with npm engine warnings only.
- Run `npm run check` and `npm run test:e2e` before handing off changes. Report the branch or commit , the actual test results, and unresolved issues in PROGRESS.md.
