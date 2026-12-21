import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadDataset, loadIconPriority, makeManifest, validateDataset, validateDocument, writeDataset } from '../scripts/content.mjs';

test('the authored catalog and reward definitions agree', () => {
  const { catalog, rewards } = loadDataset();
  assert.ok(catalog.tasks.length > 0);
  assert.equal(catalog.tasks.length, Object.keys(rewards.rewards).length);
  assert.ok(rewards.rewards['weekly.natahgasa']);
  assert.ok(rewards.rewards['weekly.circuit']);
  assert.ok(rewards.rewards['weekly.calendar']);
});

test('duplicate IDs, ordering and mismatched tiers are rejected', () => {
  const { catalog, rewards } = loadDataset();
  const duplicate = structuredClone(catalog);
  duplicate.tasks.push({ ...duplicate.tasks[0], sortOrder: 9999 });
  assert.throws(() => validateDataset(duplicate, rewards), /Duplicate task ID/);
  const order = structuredClone(catalog);
  order.tasks[1].sortOrder = order.tasks[0].sortOrder;
  assert.throws(() => validateDataset(order, rewards), /Duplicate sortOrder/);
  const tier = structuredClone(catalog);
  tier.tasks[0].tier = tier.tasks[0].tier === 'daily' ? 'weekly' : 'daily';
  assert.throws(() => validateDataset(tier, rewards), /Tier does not match/);
});

test('missing and orphan reward definitions are rejected', () => {
  const { catalog, rewards } = loadDataset();
  const missing = structuredClone(rewards);
  delete missing.rewards[catalog.tasks[0].id];
  assert.throws(() => validateDataset(catalog, missing), /Missing rewards/);
  const orphan = structuredClone(rewards);
  orphan.rewards['weekly.unused'] = structuredClone(Object.values(rewards.rewards)[0]);
  assert.throws(() => validateDataset(catalog, orphan), /Rewards without a task/);
});

test('invalid fields and non-JSON numbers are rejected', () => {
  const { catalog, rewards } = loadDataset();
  const invalid = structuredClone(catalog);
  invalid.tasks[0].checked = true;
  assert.throws(() => validateDataset(invalid, rewards), /additional properties/);
  const nonfinite = structuredClone(rewards);
  nonfinite.rewards['weekly.natahgasa'].tabs[0].groups[0].rewards[0].qty = Infinity;
  assert.throws(() => validateDataset(catalog, nonfinite), /non-finite/);
  const badChance = structuredClone(rewards);
  badChance.rewards['weekly.natahgasa'].tabs[0].groups[0].rewards[0].chance = 101;
  assert.throws(() => validateDataset(catalog, badChance), /rewards:/);
});

test('manifest rejects invalid revisions and source commits', () => {
  assert.throws(() => makeManifest('../escape'), /manifest:/);
  assert.throws(() => makeManifest('local', 'not-a-sha'), /manifest:/);
  validateDocument('manifest', makeManifest('local'));
});

test('build produces deterministic, revision-specific JSON', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'tracker-data-test-'));
  try {
    const first = path.join(temp, 'first');
    const second = path.join(temp, 'second');
    const manifest = await writeDataset(first, 'test-1');
    await writeDataset(second, 'test-1');
    const manifestPath = path.join('v1', 'manifest.json');
    const read = (dir, file) => readFile(path.join(dir, file), 'utf8');
    assert.equal(await read(first, manifestPath), await read(second, manifestPath));
    for (const file of Object.values(manifest.files)) {
      const relative = path.join('v1', file);
      assert.equal(await read(first, relative), await read(second, relative));
      JSON.parse(await read(first, relative));
    }
    const catalog = JSON.parse(await read(first, path.join('v1', manifest.files.catalog)));
    const rewards = JSON.parse(await read(first, path.join('v1', manifest.files.rewards)));
    validateDataset(catalog, rewards);
    assert.deepEqual({ catalog, rewards }, loadDataset());
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});

test('lastUpdated is optional and must be a real ISO calendar date', () => {
  const { catalog } = loadDataset();
  const task = catalog.tasks[0];
  delete task.lastUpdated;
  validateDocument('tasks', catalog);
  for (const date of ['2026-12-19', '2024-02-29']) {
    task.lastUpdated = date;
    validateDocument('tasks', catalog);
  }
  for (const date of ['2025-02-29', '2026-02-30', '2026-13-01', '19/12/2026', null]) {
    task.lastUpdated = date;
    assert.throws(() => validateDocument('tasks', catalog), /tasks:/);
  }
});

test('card icon orders are nonnegative and unique within a task', () => {
  const { catalog, rewards } = loadDataset();
  const rows = rewards.rewards['weekly.natahgasa'].tabs.flatMap(tab =>
    tab.groups.flatMap(group => group.rewards));
  const marked = rows.filter(row => row.cardOrder != null);
  assert.equal(marked.length, 3);
  marked[1].cardOrder = marked[0].cardOrder;
  assert.throws(() => validateDataset(catalog, rewards), /Duplicate cardOrder/);
  marked[1].cardOrder = -1;
  assert.throws(() => validateDataset(catalog, rewards), /rewards:/);
});

test('the shared icon priority is published with unique names', () => {
  const priority = loadIconPriority();
  assert.ok(priority.names.includes('Umbra Forma'));
  assert.equal(new Set(priority.names.map(name => name.toLowerCase())).size, priority.names.length);
  assert.equal(makeManifest('local').files.iconPriority, 'revisions/local/tasks/icon-priority.json');
  assert.throws(() => validateDocument('icon-priority', { names: ['Kuva', 'Kuva'] }), /icon-priority:/);
});

test('Descendia sits between standard and archon tasks', () => {
  const { catalog } = loadDataset();
  const byId = Object.fromEntries(catalog.tasks.map(task => [task.id, task]));
  assert.equal(byId['weekly.teshin'].sortOrder, 7);
  assert.equal(byId['weekly.descendia'].sortOrder, 8);
  assert.equal(byId['weekly.descendia'].shards, 'dynamic');
  assert.equal(byId['weekly.calendar'].sortOrder, 9);
  assert.equal(byId['weekly.archonhunt'].sortOrder, 10);
});
