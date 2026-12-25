# @jitaspace/background-jobs-triggerdev

## 0.2.0 — 2026-06-13

- Migrate the EVE-data background jobs to Trigger.dev via a ports-and-adapters
  split: platform-agnostic job logic in `@jitaspace/background-jobs`, run by the
  Trigger.dev adapter (`@jitaspace/background-jobs-triggerdev`). Adds a Trigger.dev
  background-jobs dashboard to the web `/status` page. ([#556](https://github.com/joaomlneto/jitaspace/pull/556))
