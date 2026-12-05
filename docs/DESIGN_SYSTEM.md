# WasteWise design system

The WasteWise mark draws a W as a directional stroke. The pale green badge is the dark-surface mark and favicon. The inverse badge is available for light backgrounds. The compact mark pairs with the WasteWise name in the top bar and expanded rail.

Shared colors, spacing, elevation and motion live in `src/styles/product.css`. Use pine surfaces for navigation and panels, muted gray-green for supporting text, and pale green for primary actions. Amber and red carry urgency with matching words. Models use a separate natural-material palette. The existing local font stack picks Inter when installed, followed by the system UI sans-serif. Metrics use tabular figures.

Desktop and laptop are the presentation targets. Use a 64 px rail or a 212 px expanded sidebar above 790 px. On narrower screens the modal navigation traps focus and returns focus to its trigger. Use an inspection column when room permits and an inline scrollable inspector on narrow screens. Keep native controls, visible focus, descriptive chart headings, tables and a keyboard-accessible bin directory.


## Verified token pairs

WCAG relative-luminance calculations yield 14.84:1 for primary text on a panel, 9.92:1 for secondary text on a panel, 6.79:1 for muted text on a raised panel and 10.41:1 for the primary-action label. These measurements cover token pairs. Map overlays and legacy component states require their own review.
