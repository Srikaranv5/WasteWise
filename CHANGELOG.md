# Changelog

## Unreleased

- TRK-03 is now a reserve truck. At 10:00 each day the adaptive policy sends it to bins forecast to overflow before the 20:00 shift, and only if any are at risk. Seven-day overflow falls 90% (was 49%) for 8.8% more cost.

### Added
- `scripts/report.py` turns the Insights CSV into a plain-English council summary. Standard library only.
- README screenshots in `docs/screenshots/`.

### Changed
- The README now leads with the problem, simulated Toronto results, sustainability, innovation and viability, and uses the navigation names City, Fleet & Routes and Insights.
- Since 1.1.0: the Living Toronto 3D scene with simulated traffic and a guided tour, and the product experience overhaul (collapsible shell, city-first opening, reworked bin inspector, Fleet & Routes and Insights). See the milestone tracker.

## 1.1.0 · 2026-12-05

Toronto is now the only map (M20). All results are simulated.

### Changed
- The app opens directly on the Toronto Pilot (Riverside–Leslieville). It shows a loading screen while the bundled dataset loads, and an error with **Try again** if it cannot load.
- The scenario event is the Riverside demand event. Demo step 2 is **Announce the Riverside event**.
- Unit and browser tests run on the Toronto dataset.

### Removed
- Fictional Harbor City, the procedural `createCity` generator, the city environment selector, and the `?city=` parameter.

## 1.0.0 · 2026-12-05

First complete release. Milestones M00–M18 are done; M19 (Toronto pilot district) is planned. All results are simulated.

### Added
- Production entry point now mounts the full application instead of the M00 smoke page (M12).
- 3D trucks are larger, with a colored ground halo and a screen-sized marker that stays visible above buildings and shows the truck ID on hover or selection (M13).
- Demo guide shows "Step N of 6" and announces each step to screen readers (M14).
- All workspaces and the 3D scene preload 1.2 s after startup, so navigation and the demo never wait on a download (M16).
- Strategy Comparison exports its totals as CSV, using the page's sign convention and labelled as simulated (M18).
- Settings validation names each out-of-range field, marks it invalid, and focuses the first one. Whole-minute fields say so in their range hint (M18).
- `run.bat` launcher for Windows, with a `preview` mode for the production build.
- Browser tests for vehicles, workflows, phone layout, CSV download, preloading, and demo preference safety; unit tests for persistence, the 30-day end of run, CSV export, and settings validation.

### Fixed
- Running the demo no longer overwrites saved preferences. Previously, changing any setting after a demo saved the demo's default assumptions over the user's own values.
- Changing pages no longer scrolls the clock out of view. Focus moves to the page content without scrolling, and each page opens at the top.
- The page content area no longer shows a large focus ring after navigation.
- The comparison table stacks into labelled cards on phones instead of clipping its last column.
- The comparison bar chart shows its zero baseline, and its heading keeps "CO₂" capitalized.
- Settings explains that a −8% change means the adaptive value is 8% lower.

### Changed
- Version 0.1.0 → 1.0.0.
- Vite's chunk-size warning limit is 1,000 kB. Only the lazily loaded Three.js scene (about 930 kB, 253 kB gzip) exceeds 500 kB.
