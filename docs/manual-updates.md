# Manual updates

There are datasets curated in this repository with no public endpoint to automatically retrieve and update data. Update the JSON5 source when a reward pool, quantity, probability, rotation or task definition changes.

## What to review

The catalog lives in [content/tasks/catalog.json5](../content/tasks/catalog.json5). Each task has a matching file in [content/tasks/rewards](../content/tasks/rewards). The table identifies the areas to check when game data changes. A listed live reference describes a client integration point. Its availability and presentation depend on the application.

| Task | Curated data to review | Live reference |
| --- | --- | --- |
| Acrithis | Weekly offer pool | None |
| Bird 3 | Archon Shard options and eligibility note | None |
| Natahgasa | Observed vendor rewards, quantities and rotating shard notes | None |
| Descendia | Current Steel Path Infernum 21 reward | None |

A pool describes possible rewards. It does not establish what is available this week. For example, update the `weekly-floor21` group in [weekly-descendia.json5](../content/tasks/rewards/weekly-descendia.json5) only after confirming that week's reward. Comments in the file can record observations and outstanding checks.

## Editing source data

1. Find the task in the catalog and edit its matching reward file. For example, `weekly.descendia` maps to `content/tasks/rewards/weekly-descendia.json5`.
2. Confirm changes against an appropriate source. Record the source, observation date and any uncertainty in a JSON5 comment. Distinguish a confirmed current offer from a possible pool. Do not copy external text or data without checking the source's reuse terms.
3. Update `lastUpdated` on the catalog task when its curated definition has been reviewed and changed. Use a real `YYYY-MM-DD` date. The field is optional and records a source edit, not a live refresh or a guaranteed rotation date.
4. Preserve existing task IDs so clients can retain completion state. If adding a task, choose an unused `sortOrder`, add exactly one matching reward file, and coordinate new localization keys and any client behavior.
5. Keep JSON5 comments and TODOs in the source. Comments are omitted from published JSON. Use schema-defined fields for information that clients must read.

Reward files contain `tabs`. Each tab contains `groups`, and each group contains a `rewards` array. Reward rows require `name` and may include `qty`, `chance`, `options`, `note`, `when`, `icon` or `live` when applicable. Groups can carry an ID, label and other schema-defined metadata. Preserve IDs used by clients. A `liveOnly` group depends on client support for its live reference. See [the reward schema](../schemas/rewards.schema.json) and [the task schema](../schemas/tasks.schema.json) for allowed fields and values.

## Card icon priority

The shared priority list lives in `content/tasks/icon-priority.json5`. Earlier canonical reward names cycle first. Clients should use available live rewards for live rotations and Calendar prizes. When no priority matches, manually marked rows can supply the fallback cycle.

Add `cardOrder` to a reward row to set its position in the fallback cycle. Start at 0 and use a unique order within the task. Rows in the `current-week` group can also serve as manual entries.

## Descendia classification

Descendia uses its manually entered `weekly-floor21` reward to determine its category. A shard makes it an Archon task. Any other reward, or an unknown reward, uses the standard weekly category. The other rare-tier rewards do not affect the category.

## Validate and publish

From the repository root, using Node.js 22 or newer

```sh
npm ci
npm run check
```

Review the diff and open a pull request to `main`. Validation checks the schemas, task IDs, unique sort order and matching reward files. It cannot verify game accuracy or confirm a weekly rotation.

Merging a content change alone does not publish it. To publish, bump the version in `package.json` and `package-lock.json` in the same change, then merge after validation. Follow the [publication instructions](../README.md#publication) for the workflow and manual dispatch behavior. Clients read generated JSON from the `releases` branch. Never edit `dist/` or generated release files by hand.
