import { readFileSync } from 'node:fs';

// Use API language codes. English is the fallback for clients without a translation.
const languages = JSON.parse(readFileSync(new URL('./languages.json', import.meta.url), 'utf8'));
if (!Array.isArray(languages) || !languages.includes('en') ||
    languages.some(lang => typeof lang !== 'string' || !/^[a-z]{2,3}(?:-[a-z]{2,4})?$/.test(lang)) ||
    new Set(languages).size !== languages.length) {
  throw new Error('Invalid live language configuration');
}

export const LIVE_LANGUAGES = Object.freeze(languages);
