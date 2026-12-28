import { createHash } from 'node:crypto';
import { LIVE_LANGUAGES } from '../languages.mjs';
import { calendarSlot } from './slot.mjs';

const RESET_DELAY_MS = 3 * 60_000;
const RETRY_LIMIT_MS = 3 * 60 * 60_000;
const DELAYS = [5, 10, 20, 30].map(n => n * 60_000);
const text = v => typeof v === 'string' && v.trim().length > 0;
const hash = value => createHash('sha256').update(value).digest('hex');

export function normalizeCalendar(raw) {
  if (!Array.isArray(raw?.days)) throw new Error('Missing calendar days');
  const days = [];
  for (const day of raw.days) {
    if (!Array.isArray(day?.events)) throw new Error('Invalid calendar day');
    const events = [];
    for (const event of day.events) {
      if (event?.type !== 'Big Prize!') continue;
      if (!text(day.date) || !text(event.reward)) throw new Error('Invalid calendar prize');
      events.push({ type: 'Big Prize!', reward: event.reward.trim(),
        uniqueName: text(event.uniqueName) ? event.uniqueName.trim() : null });
    }
    if (events.length) days.push({ date: day.date.trim(), events });
  }
  if (!days.length) throw new Error('Calendar has no prizes');
  return { days };
}

// Ignore dates and event ordering when comparing prize content across weeks.
export function fingerprint(calendar) {
  const prizes = calendar.days.flatMap(day => day.events.map(e =>
    JSON.stringify([e.uniqueName ?? '', e.reward.toLowerCase()])));
  return hash(JSON.stringify(prizes.sort()));
}

export function planCollection({ now, state = {}, forceRetry = false }) {
  const current = calendarSlot(now);
  if (now < current.validFrom + RESET_DELAY_MS) return { action: 'skip', reason: 'reset_delay' };
  if (state.accepted?.slot === current.slot) return { action: 'skip', reason: 'already_collected' };
  const pending = state.pending?.slot === current.slot ? state.pending : null;
  if (pending?.status === 'exhausted' && !forceRetry) return { action: 'skip', reason: 'exhausted' };
  if (pending && pending.status !== 'exhausted' && now < pending.nextAttemptAt) return { action: 'skip', reason: 'cooldown' };
  return { action: 'collect', current, pending };
}

export function decideResult({ now, state = {}, plan, languages, error, retryAfterMs = 0 }) {
  if (plan.action !== 'collect') throw new Error('Collection plan required');
  const { current, pending } = plan;
  const fingerprints = languages ? Object.fromEntries(LIVE_LANGUAGES.map(lang =>
    [lang, fingerprint(languages[lang])])) : null;
  const unchanged = fingerprints && state.accepted && LIVE_LANGUAGES.some(lang =>
    fingerprints[lang] === state.accepted.fingerprints?.[lang]);
  if (!error && fingerprints && !unchanged) {
    const body = JSON.stringify({ schemaVersion: 1, languages });
    const digest = hash(body);
    const manifest = { schemaVersion: 1, endpoint: 'calendar', slot: current.slot,
      status: state.accepted ? 'observed-change' : 'baseline',
      validFrom: new Date(current.validFrom).toISOString(),
      validUntil: new Date(current.validUntil).toISOString(),
      hash: digest, path: 'objects/' + digest + '.json' };
    return { publication: { body, manifest },
      state: { accepted: { slot: current.slot, hash: digest, fingerprints }, pending: null } };
  }
  const attempts = (pending?.attempts ?? 0) + 1;
  const firstAttemptAt = pending?.firstAttemptAt ?? now;
  const exhausted = now - firstAttemptAt >= RETRY_LIMIT_MS;
  return { state: { ...state, pending: { slot: current.slot,
    status: exhausted ? 'exhausted' : 'pending', attempts, firstAttemptAt,
    nextAttemptAt: exhausted ? null : now + Math.max(DELAYS[Math.min(attempts - 1, DELAYS.length - 1)], retryAfterMs),
    reason: error ? 'request_or_validation_failed' : 'unchanged_prizes' } } };
}

export async function fetchCalendar(fetchImpl = fetch) {
  const languages = {};
  for (const lang of LIVE_LANGUAGES) {
    const response = await fetchImpl('https://api.warframestat.us/pc/calendar?language=' + encodeURIComponent(lang),
      { signal: AbortSignal.timeout(20_000), cache: 'no-store' });
    if (!response.ok) {
      const header = response.headers.get('retry-after');
      const seconds = Number(header);
      const error = new Error('Calendar API returned HTTP ' + response.status);
      error.retryAfterMs = !header ? 0 : Number.isFinite(seconds) ? Math.max(0, seconds * 1000)
        : Math.max(0, Date.parse(header) - Date.now()) || 0;
      throw error;
    }
    languages[lang] = normalizeCalendar(await response.json());
  }
  return languages;
}
