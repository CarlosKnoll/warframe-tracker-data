# Live 1999 Calendar rewards

The dedicated workflow publishes to `live-data/v1/live/calendar/`. It runs after Monday 00:00 UTC and reconciles every five minutes. It shares the publication concurrency group with Sortie. Both workflows push only their own files to the live-data branch.

The collector uses `scripts/live/languages.json` and requests `/pc/calendar?language=<code>`. It keeps Big Prize events, their day labels and item paths for shard icons. The object contains only this public reward information.

The first publication is an unverified baseline. Later weeks require changed prize fingerprints in every configured language. Dates, season labels and API timestamps cannot establish freshness. Repeated real prizes can be indistinguishable from stale data. Retry after 5, 10, 20 and then 30 minutes, honoring Retry-After, and mark exhausted after three hours. Manual dispatch can retry an exhausted slot.

The manifest points to a SHA-256-addressed object. The web app checks it every five minutes in Tasks, validates the hash, and hides expired data. A new publication does not reset task completion. If the branch is unavailable, Calendar details remain unknown until a valid publication arrives.

Run `node --test tests/live-calendar.test.mjs` locally. Tests use fixtures. Actions needs contents write permission and permission to create or update live-data. The five-minute watchdog uses up to 288 runs per day.
