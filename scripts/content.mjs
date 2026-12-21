import { readFileSync, readdirSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv from 'ajv';
import JSON5 from 'json5';

export const root = fileURLToPath(new URL('../', import.meta.url));
const readJson = file => JSON.parse(readFileSync(file, 'utf8'));
const ajv = new Ajv({ allErrors: true, strict: true });
// Validate actual calendar dates, including month lengths and leap years.
ajv.addFormat('date', {
  type: 'string',
  validate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }
});
const validators = Object.fromEntries(['tasks', 'rewards', 'manifest', 'icon-priority'].map(name => [
  name, ajv.compile(readJson(path.join(root, 'schemas', name + '.schema.json')))
]));

export function validateDocument(name, value) {
  const validate = validators[name];
  if (!validate) throw new Error('Unknown document type: ' + name);
  if (!validate(value)) {
    throw new Error(name + ': ' + ajv.errorsText(validate.errors, { separator: '\n' }));
  }
}

function readJson5(file) {
  try {
    return JSON5.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(file + ': ' + error.message, { cause: error });
  }
}

// JSON5 permits non-finite numbers. They cannot be published as JSON.
function assertJsonValue(value, location = '$') {
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error(location + ': non-finite number');
  }
  if (value === null || ['string', 'boolean', 'number'].includes(typeof value)) return;
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertJsonValue(item, location + '[' + index + ']'));
    return;
  }
  if (typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new Error(location + ': not a JSON value');
  }
  for (const [key, item] of Object.entries(value)) assertJsonValue(item, location + '.' + key);
}

export function validateDataset(catalog, rewards) {
  assertJsonValue(catalog);
  assertJsonValue(rewards);
  validateDocument('tasks', catalog);
  validateDocument('rewards', rewards);
  const ids = new Set();
  const orders = new Set();
  for (const task of catalog.tasks) {
    if (ids.has(task.id)) throw new Error('Duplicate task ID: ' + task.id);
    if (orders.has(task.sortOrder)) throw new Error('Duplicate sortOrder: ' + task.sortOrder);
    if (!task.id.startsWith(task.tier + '.')) throw new Error('Tier does not match ID: ' + task.id);
    const cardOrders = new Set();
    for (const tab of rewards.rewards[task.id]?.tabs ?? []) {
      for (const group of tab.groups) for (const row of group.rewards) {
        if (row.cardOrder == null) continue;
        if (cardOrders.has(row.cardOrder)) throw new Error('Duplicate cardOrder in ' + task.id + ': ' + row.cardOrder);
        cardOrders.add(row.cardOrder);
      }
    }
    ids.add(task.id);
    orders.add(task.sortOrder);
    if (!Object.hasOwn(rewards.rewards, task.id)) throw new Error('Missing rewards: ' + task.id);
  }
  for (const id of Object.keys(rewards.rewards)) {
    if (!ids.has(id)) throw new Error('Rewards without a task: ' + id);
  }
}

export function loadIconPriority() {
  const priority = readJson5(path.join(root, 'content', 'tasks', 'icon-priority.json5'));
  validateDocument('icon-priority', priority);
  const names = priority.names.map(name => name.toLowerCase());
  if (new Set(names).size !== names.length) throw new Error('Duplicate icon priority name');
  return priority;
}

export function loadDataset() {
  loadIconPriority();
  const directory = path.join(root, 'content', 'tasks', 'rewards');
  const catalog = readJson5(path.join(root, 'content', 'tasks', 'catalog.json5'));
  const rewards = { rewards: {} };
  const files = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.json5'))
    .map(entry => entry.name).sort();
  for (const file of files) {
    const match = /^(daily|weekly)-([a-z0-9]+(?:-[a-z0-9]+)*)\.json5$/.exec(file);
    if (!match) throw new Error('Invalid reward filename: ' + file);
    const id = match[1] + '.' + match[2];
    rewards.rewards[id] = readJson5(path.join(directory, file));
  }
  validateDataset(catalog, rewards);
  // Use catalog order for stable output, independent of filesystem enumeration.
  rewards.rewards = Object.fromEntries(catalog.tasks.map(task => [task.id, rewards.rewards[task.id]]));
  return { catalog, rewards };
}

export function makeManifest(revision, sourceCommit = null) {
  const manifest = {
    schemaVersion: 1, revision, sourceCommit,
    files: {
      catalog: 'revisions/' + revision + '/tasks/catalog.json',
      rewards: 'revisions/' + revision + '/tasks/rewards.json',
      iconPriority: 'revisions/' + revision + '/tasks/icon-priority.json'
    }
  };
  validateDocument('manifest', manifest);
  return manifest;
}

export async function writeDataset(output, revision, sourceCommit = null) {
  const { catalog, rewards } = loadDataset();
  const manifest = makeManifest(revision, sourceCommit);
  const versionDir = path.join(output, 'v1');
  const dataDir = path.join(versionDir, 'revisions', revision, 'tasks');
  await mkdir(dataDir, { recursive: true });
  const write = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
  await write(path.join(dataDir, 'catalog.json'), catalog);
  await write(path.join(dataDir, 'rewards.json'), rewards);
  await write(path.join(dataDir, 'icon-priority.json'), loadIconPriority());
  await write(path.join(versionDir, 'manifest.json'), manifest);
  return manifest;
}
