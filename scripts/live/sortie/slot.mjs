// Sortie resets at noon Eastern, including daylight saving changes.
const eastern = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto', year: 'numeric', month: '2-digit',
  day: '2-digit', hour: '2-digit', hourCycle: 'h23'
});

function partsAt(ms) {
  return Object.fromEntries(eastern.formatToParts(new Date(ms))
    .filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
}

function dateOf(p) {
  return `${p.year}-${p.month}-${p.day}`;
}

function addDays(date, days) {
  const d = new Date(date + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function noon(date) {
  // Toronto noon is 16:00 or 17:00 UTC. Check the zone database for the date.
  for (const hour of ['16', '17']) {
    const ms = Date.parse(date + 'T' + hour + ':00:00Z');
    const p = partsAt(ms);
    if (dateOf(p) === date && p.hour === '12') return ms;
  }
  throw new Error('Cannot resolve Eastern noon for ' + date);
}

export function sortieSlot(now = Date.now()) {
  const p = partsAt(now);
  const date = dateOf(p);
  const slot = Number(p.hour) < 12 ? addDays(date, -1) : date;
  return { slot, validFrom: noon(slot), validUntil: noon(addDays(slot, 1)) };
}
