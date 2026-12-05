# WasteWise development instructions

Start with the [milestone tracker](docs/PROGRESS.md), [master plan](MASTER_PLAN.md), and [M00 handoff](docs/HANDOFF_M00.md). Review the [shared contracts](docs/CONTRACTS.md) before changing public interfaces.

Each coding agent uses a separate Git worktree. Integration owns root configuration, domain, shell, state, docs, and browser tests. Engine owns `src/engine/` and its tests. Maps owns `src/features/city2d/` and `src/features/city3d/`. Analytics owns the other feature folders and coordinated UI files. Coordinate changes to shared contracts with Integration before editing them.

Keep the engine free of browser and UI dependencies. Production views consume the same city, clock, assumptions, and event ledger. Maps and replay only read those results. Keep fixtures in test-only modules. Use Node 22 on the path and run `npm run check` before handing off changes. Report the branch or commit, actual test results, and unresolved issues.

Label modeled results as simulated. Keep core data and assets local.
