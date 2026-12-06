// Philippine holidays from the Nager.Date public API (free, no key).
// If the API fails or has no Philippine data, a built-in list of fixed-date holidays is used instead.
const API = 'https://date.nager.at/api/v3/PublicHolidays/';
const cache = {}; // year -> { 'YYYY-MM-DD': 'Holiday name' } (only successful API answers are kept)

const FIXED = [
  ['01-01', "New Year's Day"], ['04-09', 'Araw ng Kagitingan'], ['05-01', 'Labor Day'], ['06-12', 'Independence Day'],
  ['08-21', 'Ninoy Aquino Day'], ['11-01', "All Saints' Day"], ['11-30', 'Bonifacio Day'], ['12-08', 'Feast of the Immaculate Conception'],
  ['12-24', 'Christmas Eve'], ['12-25', 'Christmas Day'], ['12-30', 'Rizal Day'], ['12-31', "New Year's Eve"],
];

// Holy Week, Eid and Chinese New Year move every year, so they only come from the API.
export function builtInHolidays(year) {
  const out = {};
  FIXED.forEach(([md, name]) => { out[year + '-' + md] = name; });
  const d = new Date(Date.UTC(year, 7, 31)); // National Heroes Day = last Monday of August
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() - 1);
  out[d.toISOString().slice(0, 10)] = 'National Heroes Day';
  return out;
}

async function fromNager(year, ms = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(API + year + '/PH', { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const list = await res.json(); // an empty body (no data for this country) throws here
    if (!Array.isArray(list) || list.length === 0) throw new Error('No holidays returned');
    const map = {};
    for (const h of list) map[h.date] = map[h.date] ? map[h.date] + ' / ' + h.name : h.name;
    return map;
  } finally {
    clearTimeout(timer);
  }
}

// -> { map: { '2026-12-25': 'Christmas Day' }, source: 'nager' | 'builtin' | 'mixed' }
export async function getHolidayInfo(years) {
  const map = {}, sources = new Set();
  for (const y of years) {
    if (!cache[y]) {
      try { cache[y] = await fromNager(y); sources.add('nager'); }
      catch (e) { Object.assign(map, builtInHolidays(y)); sources.add('builtin'); continue; }
    } else sources.add('nager');
    Object.assign(map, cache[y]);
  }
  return { map, source: sources.size === 1 ? [...sources][0] : 'mixed' };
}

export const sourceLabel = (s) => (s === 'nager' ? 'Nager.Date' : s === 'builtin' ? 'built-in list (Nager.Date unavailable)' : 'Nager.Date + built-in list');

// ---- plain helpers (no network) ----
const MANILA_MS = 8 * 3600 * 1000; // the Philippines is UTC+8 all year
export const manilaDay = (iso) => new Date(Date.parse(iso) + MANILA_MS).toISOString().slice(0, 10);
export const todayManila = () => manilaDay(new Date().toISOString());
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);

// the next n holidays from today on, with "in how many days"
export function upcoming(map, today, n = 8) {
  return Object.keys(map).filter((k) => k >= today).sort().slice(0, n).map((k) => ({ date: k, name: map[k], inDays: dayDiff(today, k) }));
}

// Average sales per day on holidays vs other days. sales = the admin screen's list ({ total, created_at }).
// Only days that had sales, before today. Needs 1+ holiday day and 3+ other days, otherwise null.
export function holidayImpact(sales, map, today) {
  const perDay = {};
  for (const o of sales) { const k = manilaDay(o.created_at); perDay[k] = (perDay[k] || 0) + Number(o.total); }
  const h = [], o = [];
  for (const k of Object.keys(perDay)) { if (k >= today) continue; (map[k] ? h : o).push(perDay[k]); }
  if (h.length < 1 || o.length < 3) return null;
  const avg = (x) => x.reduce((s, v) => s + v, 0) / x.length;
  const H = avg(h), O = avg(o);
  return { holidayDays: h.length, otherDays: o.length, holidayAvg: H, otherAvg: O, diffPct: O > 0 ? Math.round(((H - O) / O) * 1000) / 10 : null };
}

// ingredients at or within 50% above their reorder level
export function lowStock(ingredients) {
  return ingredients
    .filter((i) => Number(i.stock) <= Number(i.reorder_level) * 1.5)
    .map((i) => ({ name: i.name, unit: i.unit, stock: Number(i.stock), reorder: Number(i.reorder_level), below: Number(i.stock) <= Number(i.reorder_level) }));
}