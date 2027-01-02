# Dispatch · Shared development documentation

Start with [current work](CURRENT_WORK.md) and [workflow](WORKFLOW.md). See [Claude Code](CLAUDE.md), [Codex](AGENTS.md) and the [restart guide](DISPATCH_HANDOFF.md). This branch contains handoffs. Check main and production separately.

## Original project notes

The next generation of the George Truckers dialing system: a web app with one shared database for every agent.

- `src/rules/` follow-up rules and the Today ranking (pure functions, no database)
- `test/` automated tests for every rule (`npm test`)
- `docs/CHANGELOG.md` everything that changed from the v27 sheet, and why
- `docs/TEST-CHECKLIST.md` the rules checklist the tests cover

Status: stage 1 of 8 (rules + tests). See the plan doc for the stages.
