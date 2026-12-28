export function calendarSlot(now = Date.now()) {
  const d = new Date(now);
  const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const validFrom = midnight - ((d.getUTCDay() + 6) % 7) * 86400000;
  return { slot: new Date(validFrom).toISOString().slice(0, 10),
    validFrom, validUntil: validFrom + 7 * 86400000 };
}
