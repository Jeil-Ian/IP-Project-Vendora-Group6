// Date and report math for the Reports tab. Every day is a "YYYY-MM-DD" key in MANILA time,
// so the numbers match the database Z reading no matter what timezone the phone is set to.
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const manilaKey = (t) => new Date(new Date(t).getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const toDate = (k) => new Date(k + 'T00:00:00Z');
export const addDays = (k, n) => { const d = toDate(k); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const weekStartKey = (k) => addDays(k, -toDate(k).getUTCDay()); // weeks run Sunday to Saturday
export const monthStartKey = (k) => k.slice(0, 8) + '01';
export const addMonths = (k, n) => { const d = toDate(monthStartKey(k)); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
export const monthEndKey = (k) => addDays(addMonths(k, 1), -1);

export const dayLabel = (k) => { const d = toDate(k); return WEEKDAYS[d.getUTCDay()] + ', ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); };
export const shortLabel = (k) => { const d = toDate(k); return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate(); };
export const monthLabel = (k) => { const d = toDate(k); return MONTHS[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
export const rangeLabel = (a, b) => (a === b ? shortLabel(a) : shortLabel(a) + ' – ' + shortLabel(b));

// "20:30" -> "8:30 PM"
export const clock12 = (hhmm) => {
  if (!/^\d{1,2}:\d{2}/.test(String(hhmm || ''))) return '';
  const [h, m] = String(hhmm).split(':').map(Number);
  return (h % 12 || 12) + ':' + String(m || 0).padStart(2, '0') + ' ' + (h >= 12 ? 'PM' : 'AM');
};

// The weeks (Sun-Sat) that touch a month, cut off at the month's first and last day.
export const monthWeeks = (monthStart) => {
  const end = monthEndKey(monthStart);
  const out = [];
  let cur = monthStart;
  while (cur <= end) {
    const weekEnd = addDays(weekStartKey(cur), 6);
    const to = weekEnd < end ? weekEnd : end;
    out.push([cur, to]);
    cur = addDays(to, 1);
  }
  return out;
};

// Totals for sales whose Manila day is between from and to (inclusive).
// sale shape (from AdminScreen): { total, created_at, items: [{ product, qty, price }] }
export const summarize = (sales, from, to) => {
  let total = 0;
  let count = 0;
  const days = {};
  const prod = {};
  sales.forEach((x) => {
    const k = manilaKey(x.created_at);
    if (k < from || k > to) return;
    total += Number(x.total);
    count += 1;
    days[k] = (days[k] || 0) + Number(x.total);
    (x.items || []).forEach((i) => {
      const p = prod[i.product] || (prod[i.product] = { name: i.product, qty: 0, rev: 0 });
      p.qty += Number(i.qty);
      p.rev += Number(i.qty) * Number(i.price);
    });
  });
  const list = Object.values(prod).sort((a, b) => b.qty - a.qty || b.rev - a.rev);
  return { total, count, avg: count ? total / count : 0, days, best: list[0] || null, list };
};

// Change from "before" to "now", as text.
export const pctChange = (now, before) => {
  if (before === 0) return now === 0 ? '0%' : 'new';
  const p = Math.round(((now - before) / before) * 100);
  return (p > 0 ? '+' : '') + p + '%';
};

// Same-length comparison windows so a half-finished week is not compared with a full one.
export const comparisons = (today) => {
  const ws = weekStartKey(today);
  const ms = monthStartKey(today);
  const pms = addMonths(ms, -1);
  const span = Number(today.slice(8, 10)) - 1; // days into the month
  const pmsEnd = monthEndKey(pms);
  const pmTo = addDays(pms, span) < pmsEnd ? addDays(pms, span) : pmsEnd;
  return {
    week: { cur: [ws, today], prev: [addDays(ws, -7), addDays(today, -7)] },
    month: { cur: [ms, today], prev: [pms, pmTo] },
  };
};