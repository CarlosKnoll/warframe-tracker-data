import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { decideResult, fetchCalendar, planCollection } from './collector.mjs';

const directory = process.argv[2];
if (!directory || !path.isAbsolute(directory)) throw new Error('Pass an absolute publication directory');
const root = path.join(directory, 'v1', 'live', 'calendar');
const stateFile = path.join(root, 'state.json');
let state = {};
try { state = JSON.parse(await readFile(stateFile, 'utf8')); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
const now = Date.now();
const plan = planCollection({ now, state, forceRetry: process.env.RETRY_EXHAUSTED === 'true' });
if (plan.action === 'skip') {
  console.log('Calendar collection skipped:', plan.reason);
} else {
  let languages, error;
  try { languages = await fetchCalendar(); }
  catch (err) { error = err; console.warn('Calendar collection failed:', err.message); }
  const result = decideResult({ now, state, plan, languages, error, retryAfterMs: error?.retryAfterMs ?? 0 });
  await mkdir(path.join(root, 'objects'), { recursive: true });
  if (result.publication) {
    const { body, manifest } = result.publication;
    await writeFile(path.join(root, manifest.path), body);
    await writeFile(path.join(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    console.log('Published Calendar', manifest.slot, manifest.status, manifest.hash);
  } else console.log('Calendar collection:', result.state.pending.status, result.state.pending.reason);
  await writeFile(stateFile, JSON.stringify(result.state, null, 2) + '\n');
}
