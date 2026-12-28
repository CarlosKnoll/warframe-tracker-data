# Warframe Tracker Data

A shared, application-independent source of curated Warframe Tracker content. The first dataset contains built-in Tasks and their rewards. The repository is intended to grow to cover other declarative datasets, such as vendors, when their contracts are defined.

## Manual updates

See the [manual updates guide](metadata/manual-updates.md) for the tasks and rewards not available from public APIs, how to edit them, and how to publish changes.

## Purpose and boundaries

- `content/` is the editable source of truth. JSON5 allows comments, TODOs and trailing commas.
- Applications consume generated standard JSON from the `releases` branch. They do not need a JSON5 parser.
- Web and Tauri can maintain their own loaders, rendering, caching and platform behavior. Neither application's source files are changed by this repository.
- Task completion, custom tasks, synchronization and other user state belong to the applications.
- Live worldstate interpretation, icon resolution and rendering remain application responsibilities. A new live-data mechanism may require an application update.
- This migration preserves the current built-in definitions. It does not yet replace them in either application.
- No Wiki collector is included. Future collectors should use permitted sources, record provenance and submit proposed source changes for review. A possible reward pool does not establish the current rotation.

## Layout

| Path | Purpose |
| --- | --- |
| `content/tasks/catalog.json5` | Built-in task definitions, localization references and default card order |
| `content/tasks/rewards/*.json5` | One reward definition per task |
| `content/tasks/icon-priority.json5` | Shared task card reward icon priority |
| `schemas/` | JSON Schema contracts for the catalog, rewards and manifest |
| `scripts/content.mjs` | Parsing, validation, consistency checks and output generation |
| `scripts/validate.mjs` and `scripts/build.mjs` | Command-line entry points |
| `tests/` | Contract, consistency and reproducible-build tests |
| `dist/` | Ignored local build output |
| `.github/workflows/` | Validation and publication automation |

The task IDs and reward definitions were migrated from the existing local desktop and web definitions. Both copies matched at migration time. The catalog records the existing card order in `sortOrder`. The original application data remains in place.

## Local development

Use Node.js 22 or newer.

```sh
npm ci
npm run validate
npm test
npm run build
```

`npm run check` runs all three checks. The default build writes to `dist/` with revision `local`. To choose a revision and output directory, use

```sh
npm run build -- --revision example-1 --out dist
```

The optional `--source-commit` argument accepts a full 40-character Git commit SHA. Publication uses the source commit SHA as the revision.

## Editing tasks

1. Edit `content/tasks/catalog.json5`. Keep an existing ID stable when changing a task. Choose an unused integer `sortOrder`.
2. Add or edit the corresponding reward file. For example, `weekly.natahgasa` maps to `content/tasks/rewards/weekly-natahgasa.json5`.
3. Keep comments and TODOs in the JSON5 source. Put information required by consumers into explicit fields only after updating the contract as needed.
4. Run `npm run check`, review the changes and open a pull request to `main`.
5. Merge the pull request after validation passes. Direct pushes to `main` also trigger validation.

Each catalog task must have exactly one reward file. The validator checks IDs, ordering, tier consistency, reward structure, supported live references and JSON-compatible values. Update tests and schemas deliberately when changing the contract.

## Publication

`Validate content` runs on pull requests and pushes to `main`. It installs dependencies, validates the source, runs tests and builds the generated JSON. Ordinary content changes can be merged without publishing.

`Publish content` is triggered by a push to `main` that changes `package.json`. It compares the version before and after the push using SemVer precedence. Only an increase publishes. Changes to dependencies or other package fields, equal versions, build metadata alone and downgrades do not publish. Introducing the first `package.json` with a valid version publishes the initial dataset.

You can also run **Actions → Publish content → Run workflow** on `main`. A manual run publishes the current package version only if its `v<version>` tag does not exist. Existing tags cause the run to skip publication. To finish an interrupted release whose tag already exists, rerun the original publication workflow instead.

To publish, update the content and bump `package.json` and `package-lock.json` in the same change. For example, `npm version patch --no-git-tag-version` updates the version without creating a local tag or commit. Merge the change into `main` after validation.

The publication job checks out the exact pushed commit, runs the checks again and builds its JSON. It updates `releases`, creates a `v<version>` tag on the generated publication commit and creates a GitHub Release. The source commit remains recorded in the manifest. The workflow skips a superseded version if a different version is already on `main`. Changes merged after the bump with the same version wait for the next bump.

The first publication creates `releases`. Generated revisions are retained and the manifest points to one complete revision. Generated files are never edited by hand. A failed validation leaves the previous publication in place. If publication fails after the branch update, rerun the workflow for that version bump to finish its tag or release. Reusing a published version for a different source commit fails.

## Published contract

The `releases` branch contains paths such as

```text
v1/manifest.json
v1/revisions/<source-commit>/tasks/catalog.json
v1/revisions/<source-commit>/tasks/rewards.json
v1/revisions/<source-commit>/tasks/icon-priority.json
```

The manifest identifies the schema, source commit and revision-specific files. Paths in `files` are relative to the directory containing the manifest.

```json
{
  "schemaVersion": 1,
  "revision": "<source-commit>",
  "sourceCommit": "<source-commit>",
  "files": {
    "catalog": "revisions/<source-commit>/tasks/catalog.json",
    "rewards": "revisions/<source-commit>/tasks/rewards.json",
    "iconPriority": "revisions/<source-commit>/tasks/icon-priority.json"
  }
}
```

Clients can discover the current v1 manifest at
`https://raw.githubusercontent.com/CarlosKnoll/warframe-tracker-data/releases/v1/manifest.json`.

A client should load all files referenced by one manifest, validate them and cache the complete revision before applying it. Keep the previous valid revision or bundled defaults if an update fails. Merge built-in tasks by ID while preserving user completion state and custom tasks. Application integration is a separate change.

The optional `iconPriority` file contains an ordered `names` array of canonical reward names. Clients may use it to cycle matching icons, considering live rewards when available and using manual entries as a fallback. Older v1 manifests may omit the file.

## Versioning decisions

- The package version controls publication. Application versions, content revisions and schema versions advance independently.
- A content revision identifies one source commit. Published revision files remain available for consistent downloads and historical inspection.
- `v1` is the content contract. Compatible corrections and additions can publish another v1 revision.
- Changes that older clients cannot interpret require a new contract version or an explicitly coordinated compatibility strategy. Keep older publication paths available while supported clients use them.
- New fields or live identifiers require checking older clients and schemas before publication. The current schema rejects unknown fields and unsupported live identifiers.

## Extending the repository

Add a new content directory, schema, validation and generated output for each future dataset. Keep application-specific behavior outside the published data. Review source provenance and reuse terms before incorporating external material.

