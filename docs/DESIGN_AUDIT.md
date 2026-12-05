# M21 design audit

Baseline checkpoint: `88fd6d9` on `checkpoint/before-m21`. Captured and inspected the 1440×900 Overview, Digital Twin, planning, comparison, settings, bin, street, and truck playback views. Baseline captures are in `/tmp/wastewise-m21/baseline`.

| Priority | Finding | Effect | Change and ownership |
| --- | --- | --- | --- |
| P0 | Overview opens first, with a static map and eight equally weighted metrics | The strongest interaction is one click away | Open the City and put operational counts first in Overview. App, Overview |
| P0 | Large sidebar, permanent bin explorer, two toolbar rows and repeated location | City area shrinks even while exploring | Compact rail, single city control strip, contextual inspection. AppShell, CityWorkspace |
| P0 | Bin filters precede fill and service data | Selection requires scanning and scrolling | Lead with fill, then readings and provenance. CityWorkspace |
| P0 | Empty optimizer obscures available trucks | Fleet availability is invisible until preview | Always show fleet status and make planning the primary action. Routes |
| P0 | Comparison uses equal-weight panels and vertical bars | Operational trade-offs take longer to read | Paired horizontal bars, leading measures and expandable assumptions. Comparison |
| P1 | Tiny operational labels and conflicting blue/green surface colors | Weak hierarchy and brand cohesion | Semantic surfaces, stronger type, tested contrast and original transit-inspired mark. Shared styles |
| P1 | Default city is dark and spatially distant | Moving vehicles and façades are difficult to read | Focus on the pilot and use readable lighting when opening. CityCamera, Atmosphere |
| P1 | Settings stacks all content without anchors | Methodology and source information are hard to find | Add in-page navigation and preserve the source panel. Settings |

Harbor City and the environment switch were removed before this checkpoint. Local recovery uses dataset retry and the Toronto 2D WebGL fallback.


## Reference observations

The first reference presented several travel-app screens side by side alongside an explicit typography system. WasteWise uses the same review method across its five destinations and defines shared tokens before adjusting individual layouts. [UI Collective workflow](https://www.youtube.com/watch?v=PZ6bYA6NsKo)

The second reference introduced interaction and animation as a distinct design pass. WasteWise applies feedback to actions, selection, fill and camera changes and removes the whole-workspace entrance animation. [Chris Raroque design walkthrough](https://www.youtube.com/watch?v=8mMH6Pq8qnE)

## Final review rubric

| Area | Evidence and limitation |
| --- | --- |
| Hierarchy | City opens first. Four operational measures lead Overview. Supporting measures remain expandable. |
| Typography | Compact product headings, tabular metrics, larger selected fill. Font is resolved by the local operating system. |
| Spacing | Rail leaves more map width. The mobile toolbar wraps and the inspector moves below the map. |
| Brand | Original W mark appears in navigation and favicon. Pine surfaces and pale green actions repeat across workspaces. |
| 3D environment | Full-width city, daylight traffic preview and a tighter pilot composition. Street details still use the existing illustrative asset set. |
| Interaction | A bin can be focused or opened from the directory. Reset has a confirmation dialog after the first step. |
| Motion | Control feedback and camera easing carry state. Whole-page entrance motion was removed. |
| Accessibility | Keyboard navigation, visible focus, chart table and native dialog. Full assistive-technology and WCAG audit remain pending. |
| Data presentation | Strategy starts both bars at zero. Assumptions and unfavorable results remain visible. |
| Performance | See the hardware measurements in PERFORMANCE.md. Windows and the presentation GPU still require a native run. |
