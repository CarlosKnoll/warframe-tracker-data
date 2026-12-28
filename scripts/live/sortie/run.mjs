import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { decideResult, fetchSortie, planCollection } from './collector.mjs';

// The workflow supplies a worktree of live-data, never the source checkout.
const directory = process.argv[2];
if (!directory || !path.isAbsolute(directory)) throw new Error('Pass an absolute publication directory');
const root = path.join(directory, 'v1', 'live', 'sortie');
const stateFile = path.join(root, 'state.json');
let state = {};
try {
  state = JSON.parse(await readFile(stateFile, 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const now = Date.now();
const plan = planCollection({ now, state, forceRetry: process.env.RETRY_EXHAUSTED === 'true' });
if (plan.action === 'skip') {
  console.log('Sortie collection skipped:', plan.reason);
} else {
  let languages, error;
  try { languages = await fetchSortie(); }
  catch (err) { error = err; console.warn('Sortie collection failed:', err.message); }
  const result = decideResult({ now, state, plan, languages, error, retryAfterMs: error?.retryAfterMs ?? 0 });
  await mkdir(path.join(root, 'objects'), { recursive: true });
  if (result.publication) {
    const { body, manifest } = result.publication;
    await writeFile(path.join(root, manifest.path), body, 'utf8');
    await writeFile(path.join(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    console.log('Published Sortie', manifest.slot, manifest.status, manifest.hash);
  } else {
    console.log('Sortie collection:', result.state.pending.status, result.state.pending.reason);
  }
  await writeFile(stateFile, JSON.stringify(result.state, null, 2) + '\n');
}
