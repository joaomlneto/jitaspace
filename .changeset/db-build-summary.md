---
"@jitaspace/db": minor
---

Added the `BuildSummary` model: a short, AI-written description of what one EVE client build changed, keyed by build number. `summary` is null when the model declined to write one. Requires a schema push (`pnpm db:diff`, then `pnpm db:push`).
