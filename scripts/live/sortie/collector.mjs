import { createHash } from 'node:crypto';
import { sortieSlot } from './slot.mjs';
import { LIVE_LANGUAGES } from '../languages.mjs';

export const LANGUAGES = LIVE_LANGUAGES;
export const RESET_DELAY_MS = 3 * 60_000;
const RETRY_LIMIT_MS = 3 * 60 * 60_000;
const RETRY_DELAYS = [5, 10, 20, 30].map(n => n * 60_000);
const text = value => typeof value === 'string' && value.trim().length > 0;
export const sha256 = value => createHash('sha256').update(value).digest('hex');

export function normalizeSortie(raw) {
  if (!Array.isArray(raw?.variants) || raw.variants.length !== 3) {
    throw new Error('Expected three Sortie variants');
  }
  return {
    variants: raw.variants.map(v => {
      if (!v || !text(v.node) || !text(v.missionType) || !text(v.modifier)) {
        throw new Error('Invalid Sortie variant');
      }
      return { node: v.node.trim(), missionType: v.missionType.trim(), modifier: v.modifier.trim() };
    })
  };
}

export function fingerprints(languages) {
  return Object.fromEntries(LANGUAGES.map(lang => [lang, sha256(JSON.stringify(languages[lang]))]));
}

function retryDelay(attempts) {
  return RETRY_DELAYS[Math.min(attempts - 1, RETRY_DELAYS.length - 1)];
}

// Pure decision function. The API expiry and activation timestamps are deliberately unused.
export function planCollection({ now, state = {}, forceRetry = false }) {
  const current = sortieSlot(now);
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
  const hashes = languages ? fingerprints(languages) : null;
  const unchanged = hashes && state.accepted && LANGUAGES.some(
    lang => hashes[lang] === state.accepted.fingerprints?.[lang]
  );
  if (!error && hashes && !unchanged) {
    const object = { schemaVersion: 1, languages };
    const body = JSON.stringify(object);
    const hash = sha256(body);
    const manifest = {
      schemaVersion: 1, endpoint: 'sortie', slot: current.slot,
      status: state.accepted ? 'observed-change' : 'baseline',
      validFrom: new Date(current.validFrom).toISOString(),
      validUntil: new Date(current.validUntil).toISOString(),
      hash, path: 'objects/' + hash + '.json'
    };
    return {
      publication: { body, manifest },
      state: { accepted: { slot: current.slot, hash, fingerprints: hashes }, pending: null }
    };
  }
  const attempts = (pending?.attempts ?? 0) + 1;
  const firstAttemptAt = pending?.firstAttemptAt ?? now;
  const exhausted = now - firstAttemptAt >= RETRY_LIMIT_MS;
  const delay = Math.max(retryDelay(attempts), retryAfterMs);
  return {
    state: {
      ...state,
      pending: {
        slot: current.slot, status: exhausted ? 'exhausted' : 'pending',
        attempts, firstAttemptAt, nextAttemptAt: exhausted ? null : now + delay,
        reason: error ? 'request_or_validation_failed' : 'unchanged_rotation'
      }
    }
  };
}

export async function fetchSortie(fetchImpl = fetch) {
  const languages = {};
  let retryAfterMs = 0;
  for (const lang of LANGUAGES) {
    const response = await fetchImpl('https://api.warframestat.us/' + lang + '/sortie', {
      signal: AbortSignal.timeout(20_000), cache: 'no-store'
    });
    if (!response.ok) {
      const header = response.headers.get('retry-after');
      if (header) {
        const seconds = Number(header);
        retryAfterMs = Number.isFinite(seconds) ? Math.max(0, seconds * 1000)
          : Math.max(0, Date.parse(header) - Date.now()) || 0;
      }
      const error = new Error('Sortie API returned HTTP ' + response.status);
      error.retryAfterMs = retryAfterMs;
      throw error;
    }
    languages[lang] = normalizeSortie(await response.json());
  }
  return languages;
}
