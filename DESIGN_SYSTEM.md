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
