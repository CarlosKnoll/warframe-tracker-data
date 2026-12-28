import test from 'node:test';
import assert from 'node:assert/strict';
import { LIVE_LANGUAGES } from '../scripts/live/languages.mjs';
import { calendarSlot } from '../scripts/live/calendar/slot.mjs';
import { decideResult, fetchCalendar, fingerprint, normalizeCalendar, planCollection } from '../scripts/live/calendar/collector.mjs';

const now = Date.parse('2026-12-28T00:05:00Z');
const raw = n => ({ season: 'Winter', days: [{ date: 'January 1', events: [
  { type: 'To Do', reward: 'ignored' },
  { type: 'Big Prize!', reward: 'Prize ' + n, uniqueName: '/Items/' + n }
] }] });
const langs = n => Object.fromEntries(LIVE_LANGUAGES.map(lang => [lang, normalizeCalendar(raw(n))]));
const collect = (time, state, languages, extra = {}) => decideResult({
  now: time, state, plan: planCollection({ now: time, state }), languages, ...extra
});

test('weekly UTC boundary and initial delay', () => {
  assert.equal(calendarSlot(Date.parse('2026-12-27T23:59:59Z')).slot, '2026-12-21');
  assert.equal(calendarSlot(now).slot, '2026-12-28');
  assert.equal(planCollection({ now: now - 240000 }).reason, 'reset_delay');
});
test('only prizes and item identifiers are retained', () => {
  assert.deepEqual(normalizeCalendar(raw(1)).days[0].events, [
    { type: 'Big Prize!', reward: 'Prize 1', uniqueName: '/Items/1' }
  ]);
  assert.throws(() => normalizeCalendar({ days: [] }));
  assert.throws(() => normalizeCalendar({ days: [{ events: null }] }));
});
test('changed dates and timestamps cannot make old prizes fresh', () => {
  const initial = collect(now, {}, langs(1));
  assert.equal(initial.publication.manifest.status, 'baseline');
  const next = now + 7 * 86400000;
  const stale = langs(1);
  stale.en.days[0].date = 'February 1';
  assert.equal(fingerprint(stale.en), fingerprint(langs(1).en));
  const pending = collect(next, initial.state, stale);
  assert.equal(pending.state.pending.reason, 'unchanged_prizes');
  assert.equal(planCollection({ now: next + 60000, state: pending.state }).reason, 'cooldown');
  const fresh = collect(next + 300000, pending.state, langs(2));
  assert.equal(fresh.publication.manifest.status, 'observed-change');
});
test('failures retain the previous publication and exhaust retries', () => {
  const initial = collect(now, {}, langs(1)).state;
  const next = now + 7 * 86400000;
  const failed = collect(next, initial, undefined, { error: new Error('offline'), retryAfterMs: 600000 });
  assert.deepEqual(failed.state.accepted, initial.accepted);
  assert.equal(failed.state.pending.nextAttemptAt, next + 600000);
  const exhausted = collect(next + 3 * 3600000, failed.state, langs(1));
  assert.equal(exhausted.state.pending.status, 'exhausted');
  assert.equal(planCollection({ now: next + 3 * 3600000, state: exhausted.state }).reason, 'exhausted');
  assert.equal(planCollection({ now: next + 3 * 3600000, state: exhausted.state, forceRetry: true }).action, 'collect');
});
test('fetches configured languages and rejects HTTP errors', async () => {
  const urls = [];
  const data = await fetchCalendar(async url => { urls.push(url); return { ok: true, json: async () => raw(2) }; });
  assert.deepEqual(Object.keys(data), LIVE_LANGUAGES);
  assert.equal(urls.length, LIVE_LANGUAGES.length);
  await assert.rejects(fetchCalendar(async () => ({ ok: false, status: 429,
    headers: new Headers({ 'retry-after': '60' }) })), err => err.retryAfterMs === 60000);
});
