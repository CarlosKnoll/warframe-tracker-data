# Live Sortie publication

The dedicated `live-sortie.yml` workflow publishes only to the orphan `live-data` branch. It does not change `releases`, package versions or the static publication workflow. Static push validation ignores live-only files and its own workflow configuration; pull requests still validate. Static content changes retain their existing triggers. The live workflow does not push to `main`.

## Languages

Edit `scripts/live/languages.json` to choose the API language codes for all live collectors. Keep `en` as the fallback and use unique lowercase codes supported by WarframeStat. Adding a code changes the next collected object; the web app falls back to English until its own locale support is added.

## Operation

- Run at 12:03 America/Toronto and reconcile every five minutes. GitHub may delay or drop scheduled runs. The reconciliation schedule also recovers missed daily runs.
- Fetch English and Portuguese Sorties from WarframeStat. Normalize the three mission variants and hash their actual content. API timestamps are not freshness evidence.
- Bootstrap publishes a clearly marked `baseline`. Subsequent slots require changed mission content in both languages. This is labeled `observed-change` because a change is evidence, not proof, of freshness.
- Unchanged content, malformed responses and request failures retain the previous publication. Retry after 5, 10, 20 and then 30 minutes, respecting a longer Retry-After. After three hours of attempts the slot is marked exhausted. The next slot starts a new attempt.
- Use Actions → Publish live Sortie → Run workflow with `retry_exhausted` to retry an exhausted slot. This never bypasses content checks.
- The current slot is determined from Eastern noon using the time-zone database. Verify the reset assumption if the game changes its schedule.

## Files on live-data

```text
v1/live/sortie/manifest.json
v1/live/sortie/objects/<sha256>.json
v1/live/sortie/state.json
```

The manifest points to a content-addressed JSON object. State tracks accepted fingerprints and pending retries. The workflow publishes state, object and manifest in one commit and serializes runs. A conflicting push fails safely and is reconciled on the next scheduled run. Existing objects are retained for clients with an older manifest.

## Client contract

The web app requests the manifest from the `live-data` branch, verifies the SHA-256 of the exact UTF-8 object bytes, and caches the validated object per device. It checks every five minutes while Tasks is visible and when entering the tab. An expired slot is never presented as current. A baseline is unverified. Task completion resets at the slot boundary independently of publication and is preserved when data arrives later.

A repeated real rotation and a stale response can be indistinguishable. The conservative policy leaves such a slot unresolved and requires review. A changed payload can also contain stale fields. Add an independent authoritative rotation source if one becomes available.

## Local verification

Run `node --test tests/live-sortie.test.mjs`. The tests use fixtures and do not contact the API or publish anything. The workflow requires repository Actions permission to write contents and permission to create the `live-data` branch. Branch protection must permit that bot push. Scheduled workflows run from the default branch after the source changes are merged. The five-minute reconciliation schedule can use up to 288 runs per day, even when collection is skipped.
