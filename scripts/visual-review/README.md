# Dispatch screenshot review

Claude captures the candidate. Codex compares the same revision and checks design, interactions and engineering independently. George decides release. This is a local tool for trusted Dispatch checkouts, with no upload, CI, paid AI or release step.

## First use from a feature checkout

Use Node 24, Git and npm. Start in the target repository with its normal dependencies installed. If needed, run npm ci in a fresh checkout. Keep the tool in a sibling worktree while its PR is pending.

```sh
git fetch origin review/visual-checks
git worktree add --detach ../dispatch-review-tools origin/review/visual-checks
cd ../dispatch-review-tools/scripts/visual-review
npm ci
npx playwright install chromium
node --test check.test.mjs
cd -
```

Reuse the same tools checkout. To update a clean detached tools checkout, fetch the branch and run git switch --detach origin/review/visual-checks there, then repeat its npm setup. A compatible Chromium binary can also be supplied via REVIEW_CHROMIUM.

## Each review

Run from the feature root. Use one command per affected screen.

```sh
node ../dispatch-review-tools/scripts/visual-review/run.mjs --page coaching
node ../dispatch-review-tools/scripts/visual-review/run.mjs --page patterns --expect-ai
```

For matching before and after pictures, prepare a sibling checkout once at the agreed base SHA with its own dependencies. Use the same browser and machine for both sides.

```sh
git fetch origin main
git worktree add --detach ../dispatch-before origin/main
npm ci --prefix ../dispatch-before
node ../dispatch-review-tools/scripts/visual-review/run.mjs --page patterns --expect-ai --before ../dispatch-before
```

Check the base SHA before reuse. Pass --root for a different candidate or --out for a fresh output directory. The default is an ignored dist-demo subdirectory. Output folders must be new. Open index.html locally. It includes the PNGs and click-to-zoom. Share that single file through approved private channels. Use review.md for the handoff and review.json for check details. Include the PR, base, candidate, tool revision, local changes, test results, unresolved findings and next owner. Clean reruns on the exact commit are best for final review.

## Coverage and limits

- Six viewport captures per side in light and dark. Desktop is 1500 × 950. Simulated 67% uses 2239 × 1418 CSS pixels at 0.67 device scale. Mobile uses Chromium touch emulation at 390 × 844. Verify device-specific issues on hardware and zoom-sensitive issues with actual browser zoom.
- Coaching checks 7 and 30 day bar counts and cancels an assignment. Patterns opens Me → Show patterns. An available AI panel gets a second, scrolled capture. --expect-ai requires it on the candidate. This only checks the fictional interface. Results, home, today, appointments and contacts check navigation. See scenarios.mjs for extensions.
- The browser uses a fresh offline context, local fonts, a fixed date, a seeded random sequence and an in-memory demo build with blank live configuration and no real seed. Never use real datasets, secrets or untrusted checkouts. Dependency installation needs network access. This exercise cannot validate Next.js server behavior, production access, AI quality or spend.
- A failed interaction, unexpected request, page exception or document overflow returns nonzero. Any incomplete run needs investigation. Check clipping hints manually for intentional ellipses. Pixel differences highlight changes, including intentional ones. Review selection, keyboard focus, scroll, data labels, chart meaning, contrast, density and tap targets manually. Automated success grants no release approval.
