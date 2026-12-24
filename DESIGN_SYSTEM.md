# Dispatch design direction

George chose the Executive + Blend direction. Preserve the custom identity, information density and fast agent workflow. Evaluate refinements against the current screen before removing a detail.

Use “contacts” throughout the interface. The approved Contacts scope lives in [business rules](BUSINESS_RULES.md). Additional recommendations are **proposed**.

## Visual language

- Reuse the theme variables in `app/globals.css`. Use `--panel`, `--panel2`, `--line`, `--text`, `--muted` and `--accent`. Keep serif headings and tabular figures. Align amounts and counts for scanning.
- Daylight tables should feel light with subtle tonal depth, quiet dividers and restrained shadows. Avoid a solid navy block across the main table. Reserve navy for accents and deliberate focal points.
- Night mode should retain surface separation and readable secondary details. Check forced light, forced dark and system theme. Pair status colors with text or symbols.
- Use subtle gradients to distinguish important cards. Keep controls and dense rows visually calm. Match existing radius, spacing and focus styles.

## Screen priorities

**Home.** Preserve weekly ALP, tomorrow’s appointment count, prior-period comparison, Today targets, goal editing and range switching. Keep graph units, period labels and standard versus trial breakdown visible. Background refreshes should preserve the user’s place.

**Contacts.** Prioritize name, next action and relevant timing. Keep appointment confirmation, callbacks, no-shows and sales context available. Keep optional columns, density and filters usable while a record is open. Review the sidebar, compact navigation and overview independently. Charts should explain their scope and provide values without relying solely on hover.

**Calendar.** Keep rescheduling reversible before confirmation, show conflicts and retain local appointment time across daylight saving changes. Offer a keyboard or tap alternative to dragging. Test stacked reminders and crowded days.

## Interaction review

Prefer brief feedback for hover, press, selection and panel transitions. Respect reduced motion. Reserve count-up animation for deliberate changes. Never delay disposition entry or auto-advance for decorative effects.

Check keyboard focus, zoom, touch targets, long names, empty states, failed saves, loading, narrow widths, horizontal scrolling and contrast. Use synthetic records in screenshots. Record what was actually inspected.

## Shared design review

Claude Code leads design and implementation. Codex brings a second design perspective early and checks the rendered result. Follow the [workflow](WORKFLOW.md). Keep useful details from either assistant. George decides material tradeoffs.

- Start with a real agent task. For example, after a callback is saved, can the agent tell when it will happen and resume the same place in the queue?
- Codex should proactively identify the highest-value refinements. Give the precise location, change, reason and a quick test. Look at grouping, alignment, typography, zoom, empty space, feedback, error recovery, tap targets and keyboard focus.
- Claude captures the actual rendered feature at 100% and 67% desktop zoom and roughly 390 px mobile width, in daylight and night mode for visual releases. Use consistent fictional records, show important interactions, and label simulated zoom or partial previews. Include the commit, dimensions and a preview link when available.
- Compare against the previous screen. Check representative long values, empty/loading/error states, and one complete task with mouse, keyboard or touch as appropriate. Separate release blockers from optional polish. Do not slow an unrelated backend change with redundant screenshots.
