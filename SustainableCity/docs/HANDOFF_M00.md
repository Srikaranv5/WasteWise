# WasteWise handoff after M00

M00 sets up Node 22 and the npm scaffold. The entry page is an initialization smoke test. See [PROGRESS.md](PROGRESS.md) for checks and [AGENTS.md](../AGENTS.md) for ownership.

Integration's next task is M01. Freeze the city, bin, truck, forecast, routing, scenario, simulation, and metrics contracts. Define the eight engine exports, planar kilometers, simulation minutes, seed streams, and simultaneous-event ordering.

After M01 lands, branch from its checkpoint. Engine takes M02, M04, M06, M07, M09, and M10. Maps takes M05 and M08 and coordinates M13 replay with Integration. Analytics takes M11 while Integration builds the shell and state.

```sh
git worktree list
git worktree add -b agent/wastewise-engine ../wastewise-engine main
cd ../wastewise-engine
nvm use
npm ci
npm run check
```

Deliver a scoped commit with actual checks and issues. Integration applies each commit to `main`, rechecks acceptance, and updates the tracker. The pre-existing untracked `hi` file is outside project scope.
