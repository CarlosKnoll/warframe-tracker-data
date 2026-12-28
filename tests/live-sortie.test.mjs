import test from 'node:test';
import assert from 'node:assert/strict';
import { sortieSlot } from '../scripts/live/sortie/slot.mjs';
import { LANGUAGES, decideResult, fetchSortie, fingerprints, normalizeSortie, planCollection, sha256 } from '../scripts/live/sortie/collector.mjs';

const ms = s => Date.parse(s);
const now = ms('2026-12-28T17:05:00Z');
const raw = n => ({ expiry: '2099-01-01T00:00:00Z', variants: [1, 2, 3].map(i =>
  ({ node: 'Node ' + i + ':' + n, missionType: 'Capture', modifier: 'Modifier' })) });
const languages = n => Object.fromEntries(LANGUAGES.map(lang => [lang, normalizeSortie(raw(n))]));
const collect = (time, state, langs, extra = {}) => decideResult({
  now: time, state, plan: planCollection({ now: time, state }), languages: langs, ...extra
});

test('Eastern noon follows DST and changes slot exactly at reset', () => {
  assert.equal(sortieSlot(ms('2026-03-08T15:59:59Z')).slot, '2026-03-07');
  assert.equal(sortieSlot(ms('2026-03-08T16:00:00Z')).slot, '2026-03-08');
  assert.equal(sortieSlot(ms('2026-03-07T18:00:00Z')).validUntil, ms('2026-03-08T16:00:00Z'));
  assert.equal(sortieSlot(ms('2026-11-01T17:00:00Z')).validFrom, ms('2026-11-01T17:00:00Z'));
  assert.equal(sortieSlot(ms('2026-10-31T18:00:00Z')).validUntil, ms('2026-11-01T17:00:00Z'));
});

test('bootstrap is explicitly unverified and the published object is content addressed', () => {
  const result = collect(now, {}, languages(1));
  assert.equal(result.publication.manifest.status, 'baseline');
  assert.equal(sha256(result.publication.body), result.publication.manifest.hash);
  assert.equal(result.state.accepted.slot, '2026-12-28');
  assert.equal(planCollection({ now, state: result.state }).reason, 'already_collected');
});

test('updated timestamps cannot make unchanged missions fresh', () => {
  const initial = collect(now, {}, languages(1)).state;
  const tomorrow = now + 86400000;
  const stale = collect(tomorrow, initial, languages(1));
  assert.equal(stale.publication, undefined);
  assert.equal(stale.state.pending.reason, 'unchanged_rotation');
  assert.equal(planCollection({ now: tomorrow + 60000, state: stale.state }).reason, 'cooldown');
  const retry = collect(tomorrow + 300000, stale.state, languages(2));
  assert.equal(retry.publication.manifest.status, 'observed-change');
  assert.equal(retry.state.pending, null);
  assert.notDeepEqual(fingerprints(languages(1)), fingerprints(languages(2)));
});

test('one unchanged language holds the entire publication', { skip: LANGUAGES.length < 2 }, () => {
  const initial = collect(now, {}, languages(1)).state;
  const mixed = languages(2);
  mixed[LANGUAGES.at(-1)] = languages(1)[LANGUAGES.at(-1)];
  const result = collect(now + 86400000, initial, mixed);
  assert.equal(result.publication, undefined);
  assert.equal(result.state.pending.reason, 'unchanged_rotation');
});

test('errors retain accepted state, respect rate limits and exhaust after three hours', () => {
  const initial = collect(now, {}, languages(1)).state;
  const time = now + 86400000;
  const failed = collect(time, initial, undefined, { error: new Error('offline'), retryAfterMs: 900000 });
  assert.deepEqual(failed.state.accepted, initial.accepted);
  assert.equal(failed.state.pending.nextAttemptAt, time + 900000);
  const exhausted = collect(time + 10800000, failed.state, languages(1));
  assert.equal(exhausted.state.pending.status, 'exhausted');
  assert.equal(planCollection({ now: time + 10800001, state: exhausted.state }).reason, 'exhausted');
  assert.equal(planCollection({ now: time + 10800001, state: exhausted.state, forceRetry: true }).action, 'collect');
  assert.equal(planCollection({ now: time + 86400000, state: exhausted.state }).action, 'collect');
});

test('reset delay and malformed responses are handled', async () => {
  assert.equal(planCollection({ now: ms('2026-12-28T17:01:00Z') }).reason, 'reset_delay');
  assert.throws(() => normalizeSortie({ variants: [] }));
  assert.throws(() => normalizeSortie({ variants: [{}, {}, {}] }));
  const fetched = await fetchSortie(async url => ({
    ok: true, json: async () => raw(url.includes('/pt/') ? 2 : 1)
  }));
  assert.deepEqual(Object.keys(fetched), LANGUAGES);
  assert.equal(fetched.en.variants[0].node, 'Node 1:1');
  await assert.rejects(fetchSortie(async () => ({
    ok: false, status: 429, headers: new Headers({ 'retry-after': '60' })
  })), err => err.retryAfterMs === 60000);
});
