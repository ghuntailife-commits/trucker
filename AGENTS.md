# Dispatch | Codex

GitHub main is authoritative. Codex owns interface and usability. Claude Code owns dialing rules, data and engine. Each reviews the other’s branch before George deploys.

Before editing, record the intended files, owner and scope in CURRENT_WORK.md. Use a small branch for one feature. Never push directly to main. Use “contacts” on screen. Mark anything George has not approved as **Proposed** in BUSINESS_RULES.md. Post the Vercel preview for George and log every session in DEVELOPMENT_LOG.md. Leave deployment to George.

Start each session by reading [CURRENT_WORK.md](CURRENT_WORK.md) and [PROJECT_CONTEXT.md](PROJECT_CONTEXT.md). Follow the same handoff process as Claude Code. Read [BUSINESS_RULES.md](BUSINESS_RULES.md) for workflow changes, [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) for UI changes and the latest [DEVELOPMENT_LOG.md](DEVELOPMENT_LOG.md) entries for decisions.

- Check the repository, branch, commit and local changes before editing. Fetch the relevant refs when available. Report stale or offline context.
- Respect existing local work. Never discard, stash, overwrite or switch away from a contributor’s changes without their direction. Use an isolated worktree if needed.
- Keep each task on its own branch. Coordinate overlapping files and database changes through the relevant pull request. Read newer PR updates before acting.
- Use synthetic records and mocked providers for tests. Keep customer data, credentials, transcripts and environment files out of Git and handoffs.
- Record the change, evidence, remaining work and release state in the shared files with the implementation. Documentation alone never authorizes a deployment, migration or customer communication.
