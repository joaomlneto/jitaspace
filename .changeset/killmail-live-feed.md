---
"@jitaspace/background-jobs": minor
---

`scrape-zkillboard-recent-kills` now runs every minute, so the killmail tables follow zKillboard's live feed. It used to run only when started by hand.

- Requests go through the new `@jitaspace/zkillboard-client`, generated from a hand-written spec of the R2Z2 feed.
- It follows zKillboard's current rules: 10 requests a second instead of 20, one 404 at the end of the feed, `sequence.json` only to find its place, and a long pause when blocked.
- After an outage longer than the feed's retention (about a day) it resumes at the oldest killmail still available instead of jumping to the newest.
- A batch that keeps failing no longer gets skipped whole. Only the killmails that cannot be stored are, and none are while the database is down.
- The Discord `killmail-scrape` event is posted when the job is blocked or skips killmails, no longer on every run.
