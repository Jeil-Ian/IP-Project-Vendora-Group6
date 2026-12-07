import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, Alert, ActivityIndicator, StyleSheet } from 'react-native';
import { supabase } from '../lib/supabase';
import {
  manilaKey, addDays, weekStartKey, monthStartKey, addMonths, monthEndKey, monthWeeks,
  dayLabel, shortLabel, monthLabel, rangeLabel, clock12, summarize, pctChange, comparisons,
} from '../lib/reportMath';

const MODES = ['Cash', 'GCash', 'Card'];
const VIEWS = [['z', 'Z Reading'], ['week', 'Week'], ['month', 'Month'], ['cmp', 'Compare']];
const peso = (n) => '₱' + Number(n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function Chips({ opts, cur, on }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
      {opts.map(([v, label]) => (
        <TouchableOpacity key={v} style={[s.chip, cur === v && s.chipActive]} onPress={() => on(v)}>
          <Text style={[s.chipText, cur === v && s.chipTextActive]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

function Nav({ title, sub, onPrev, onNext, nextOff }) {
  return (
    <View style={s.nav}>
      <TouchableOpacity style={s.navBtn} onPress={onPrev}><Text style={s.navArrow}>‹</Text></TouchableOpacity>
      <View style={s.navMid}>
        <Text style={s.navTitle}>{title}</Text>
        {!!sub && <Text style={s.sub}>{sub}</Text>}
      </View>
      <TouchableOpacity style={[s.navBtn, nextOff && s.dim]} onPress={onNext} disabled={nextOff}><Text style={s.navArrow}>›</Text></TouchableOpacity>
    </View>
  );
}

// ---------------------------------------------------------------- Z reading
function ZView({ sales, today }) {
  const [day, setDay] = useState(today);
  const [preview, setPreview] = useState(null);
  const [saved, setSaved] = useState(null);
  const [closed, setClosed] = useState([]);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    setErr('');
    const [p, one, hist] = await Promise.all([
      supabase.rpc('z_preview', { p_day: day }),
      supabase.from('z_readings').select('*').eq('business_date', day).maybeSingle(),
      supabase.from('z_readings').select('business_date, gross_sales, transactions, closed_at').order('business_date', { ascending: false }).limit(60),
    ]);
    setBusy(false);
    const e = p.error || one.error || hist.error;
    if (e) {
      setPreview(null);
      setSaved(null);
      setErr(/function|z_readings|schema cache/i.test(e.message) ? 'The Z reading is not set up in the database yet. Run migration 3 in the Supabase SQL Editor.' : e.message);
      return;
    }
    setPreview(p.data);
    setSaved(one.data || null);
    setClosed(hist.data || []);
  }, [day]);
  useEffect(() => { load(); }, [load]);

  // What the screen shows: the saved Z reading if the day is closed, otherwise the live preview.
  const view = saved || preview;
  const byPay = useMemo(() => {
    const rows = (view && view.by_payment) || [];
    const known = MODES.map((m) => [m, rows.find((r) => r.mode === m)]);
    const other = rows.filter((r) => !MODES.includes(r.mode)).map((r) => [r.mode, r]);
    return [...known, ...other].map(([m, r]) => [m, r ? Number(r.total) : 0, r ? Number(r.count) : 0]);
  }, [view]);

  const closedSet = useMemo(() => new Set(closed.map((c) => c.business_date)), [closed]);
  const notClosed = useMemo(() => {
    const days = new Set(sales.map((x) => manilaKey(x.created_at)));
    return [...days].filter((k) => k < today && !closedSet.has(k)).sort().reverse().slice(0, 7);
  }, [sales, closedSet, today]);

  const canClose = !!preview && !saved && preview.can_close;
  const opens = preview ? clock12(preview.opens_at) : '';

  const askClose = () => Alert.alert(
    'Close the day?',
    `This saves the Z reading for ${dayLabel(day)}. It cannot be changed or undone afterwards.`,
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Close day', style: 'destructive',
        onPress: async () => {
          setBusy(true);
          const { error } = await supabase.rpc('close_day', { p_day: day });
          if (error) { setBusy(false); return Alert.alert('Cannot close the day', error.message); }
          Alert.alert('Day closed', `The Z reading for ${dayLabel(day)} is saved.`);
          load();
        },
      },
    ]
  );

  return (
    <>
      <Nav
        title={dayLabel(day)}
        sub={day === today ? 'Today (Manila time)' : ''}
        onPrev={() => setDay(addDays(day, -1))}
        onNext={() => setDay(addDays(day, 1))}
        nextOff={day >= today}
      />
      {busy && <ActivityIndicator color="#4f46e5" style={s.spin} />}
      {!!err && <View style={s.warn}><Text style={s.warnText}>{err}</Text></View>}

      {!!view && (
        <>
          <View style={[s.hero, saved && s.heroSaved]}>
            <Text style={s.heroLabel}>{saved ? 'Z READING · CLOSED' : 'X READING · LIVE PREVIEW'}</Text>
            <Text style={s.heroValue}>{peso(view.gross_sales)}</Text>
            <Text style={s.heroSub}>
              {Number(view.transactions)} transaction{Number(view.transactions) === 1 ? '' : 's'}
              {saved ? ' · saved ' + new Date(saved.closed_at).toLocaleString() : ''}
            </Text>
          </View>

          <View style={s.panel}>
            <Text style={s.panelTitle}>By payment mode</Text>
            {byPay.map(([m, total, n]) => (
              <View key={m} style={s.line}><Text>{m} <Text style={s.sub}>({n})</Text></Text><Text style={s.bold}>{peso(total)}</Text></View>
            ))}
          </View>

          <View style={s.panel}>
            <Text style={s.panelTitle}>By cashier</Text>
            {(view.by_cashier || []).length === 0 && <Text style={s.empty}>No sales on this day.</Text>}
            {(view.by_cashier || []).map((c, i) => (
              <View key={c.cashier_id || i} style={s.line}>
                <Text>{c.username} <Text style={s.sub}>({c.count})</Text></Text>
                <Text style={s.bold}>{peso(c.total)}</Text>
              </View>
            ))}
          </View>

          <View style={s.panel}>
            <Text style={s.panelTitle}>Best sellers</Text>
            {(view.top_products || []).length === 0 && <Text style={s.empty}>Nothing sold.</Text>}
            {(view.top_products || []).map((p, i) => (
              <View key={p.name} style={s.line}>
                <View style={s.flex}><Text style={s.bold}>{i === 0 ? '🏆 ' : ''}{p.name}</Text><Text style={s.sub}>{p.qty} sold</Text></View>
                <Text style={s.bold}>{peso(p.revenue)}</Text>
              </View>
            ))}
          </View>

          {saved ? (
            <View style={s.note}><Text style={s.noteText}>🔒 This day is closed. The saved figures cannot be edited.</Text></View>
          ) : (
            <>
              <TouchableOpacity style={[s.closeBtn, !canClose && s.closeOff]} disabled={!canClose || busy} onPress={askClose}>
                <Text style={s.closeText}>{canClose ? '🧾 Close day (Z reading)' : `Close day opens at ${opens}`}</Text>
              </TouchableOpacity>
              <Text style={s.hint}>The closing time is checked on the server in Manila time, so changing the phone clock does not unlock it.</Text>
            </>
          )}
        </>
      )}

      {notClosed.length > 0 && (
        <View style={s.panel}>
          <Text style={s.panelTitle}>Days with sales not closed yet</Text>
          <Chips opts={notClosed.map((k) => [k, shortLabel(k)])} cur={day} on={setDay} />
        </View>
      )}

      <View style={s.panel}>
        <Text style={s.panelTitle}>Closed days</Text>
        {closed.length === 0 && <Text style={s.empty}>No Z readings saved yet.</Text>}
        {closed.map((c) => (
          <TouchableOpacity key={c.business_date} style={s.line} onPress={() => setDay(c.business_date)}>
            <View style={s.flex}><Text style={s.bold}>{dayLabel(c.business_date)}</Text><Text style={s.sub}>{c.transactions} transactions</Text></View>
            <Text style={s.bold}>{peso(c.gross_sales)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </>
  );
}

// ---------------------------------------------------------------- Week (Sun-Sat)
function WeekView({ sales, today }) {
  const [off, setOff] = useState(0);
  const start = addDays(weekStartKey(today), off * 7);
  const end = addDays(start, 6);
  const r = useMemo(() => summarize(sales, start, end), [sales, start, end]);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const max = Math.max(1, ...days.map((d) => r.days[d] || 0));
  return (
    <>
      <Nav title={rangeLabel(start, end)} sub="Sunday to Saturday" onPrev={() => setOff(off - 1)} onNext={() => setOff(off + 1)} nextOff={off >= 0} />
      <Totals r={r} />
      <View style={s.panel}>
        <Text style={s.panelTitle}>Sales per day</Text>
        {days.map((d) => (
          <View key={d} style={s.barRow}>
            <Text style={s.barDay}>{dayLabel(d).slice(0, 3)} {d.slice(8)}</Text>
            <View style={s.barTrack}><View style={[s.barFill, { width: ((r.days[d] || 0) / max) * 100 + '%' }]} /></View>
            <Text style={s.barVal}>{peso(r.days[d] || 0)}</Text>
          </View>
        ))}
      </View>
      <Best r={r} />
    </>
  );
}

// ---------------------------------------------------------------- Month, week by week
function MonthView({ sales, today }) {
  const [off, setOff] = useState(0);
  const ms = addMonths(monthStartKey(today), off);
  const me = monthEndKey(ms);
  const r = useMemo(() => summarize(sales, ms, me), [sales, ms, me]);
  const weeks = useMemo(() => monthWeeks(ms).map(([a, b], i) => ({ i: i + 1, a, b, r: summarize(sales, a, b) })), [sales, ms]);
  const max = Math.max(1, ...weeks.map((w) => w.r.total));
  return (
    <>
      <Nav title={monthLabel(ms)} onPrev={() => setOff(off - 1)} onNext={() => setOff(off + 1)} nextOff={off >= 0} />
      <Totals r={r} />
      <View style={s.panel}>
        <Text style={s.panelTitle}>Week by week</Text>
        {weeks.map((w) => (
          <View key={w.a} style={s.weekBlock}>
            <View style={s.barRow}>
              <Text style={s.barDay}>Week {w.i}</Text>
              <View style={s.barTrack}><View style={[s.barFill, { width: (w.r.total / max) * 100 + '%' }]} /></View>
              <Text style={s.barVal}>{peso(w.r.total)}</Text>
            </View>
            <Text style={s.sub}>{rangeLabel(w.a, w.b)} · {w.r.count} transactions{w.r.best ? ` · 🏆 ${w.r.best.name} (${w.r.best.qty})` : ''}</Text>
          </View>
        ))}
      </View>
      <Best r={r} />
    </>
  );
}

// ---------------------------------------------------------------- This week / month vs the last one
function CompareView({ sales, today }) {
  const c = useMemo(() => comparisons(today), [today]);
  const rows = [
    ['This week vs last week', c.week],
    ['This month vs last month', c.month],
  ].map(([title, w]) => ({ title, w, cur: summarize(sales, ...w.cur), prev: summarize(sales, ...w.prev) }));
  return (
    <>
      {rows.map(({ title, w, cur, prev }) => (
        <View key={title} style={s.panel}>
          <Text style={s.panelTitle}>{title}</Text>
          <Text style={s.sub}>{rangeLabel(...w.cur)} compared with the same days: {rangeLabel(...w.prev)}</Text>
          {[['Sales', cur.total, prev.total, peso], ['Transactions', cur.count, prev.count, String], ['Average sale', cur.avg, prev.avg, peso]].map(([label, a, b, f]) => (
            <View key={label} style={s.line}>
              <View style={s.flex}><Text style={s.bold}>{label}</Text><Text style={s.sub}>before: {f(b)}</Text></View>
              <View style={s.right}>
                <Text style={s.bold}>{f(a)}</Text>
                <Text style={[s.delta, a >= b ? s.up : s.down]}>{pctChange(a, b)}</Text>
              </View>
            </View>
          ))}
          <View style={s.line}>
            <Text style={s.bold}>Best seller</Text>
            <Text style={s.sub}>{cur.best ? `${cur.best.name} (${cur.best.qty})` : '—'} · before: {prev.best ? `${prev.best.name} (${prev.best.qty})` : '—'}</Text>
          </View>
        </View>
      ))}
    </>
  );
}

function Totals({ r }) {
  return (
    <View style={s.kpis}>
      <View style={s.kpi}><Text style={s.kpiLabel}>Sales</Text><Text style={s.kpiValue}>{peso(r.total)}</Text></View>
      <View style={s.kpi}><Text style={s.kpiLabel}>Transactions</Text><Text style={s.kpiValue}>{r.count}</Text></View>
      <View style={s.kpi}><Text style={s.kpiLabel}>Average</Text><Text style={s.kpiValue}>{peso(r.avg)}</Text></View>
    </View>
  );
}

function Best({ r }) {
  return (
    <View style={s.panel}>
      <Text style={s.panelTitle}>Best sellers</Text>
      {r.list.length === 0 && <Text style={s.empty}>No sales in this period.</Text>}
      {r.list.slice(0, 5).map((p, i) => (
        <View key={p.name} style={s.line}>
          <View style={s.flex}><Text style={s.bold}>{i === 0 ? '🏆 ' : ''}{p.name}</Text><Text style={s.sub}>{p.qty} sold</Text></View>
          <Text style={s.bold}>{peso(p.rev)}</Text>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- Screen
export default function ReportsScreen({ sales }) {
  const [view, setView] = useState('z');
  const today = manilaKey(Date.now());
  return (
    <>
      <Chips opts={VIEWS} cur={view} on={setView} />
      {view === 'z' && <ZView sales={sales} today={today} />}
      {view === 'week' && <WeekView sales={sales} today={today} />}
      {view === 'month' && <MonthView sales={sales} today={today} />}
      {view === 'cmp' && <CompareView sales={sales} today={today} />}
      {view !== 'z' && sales.length >= 1000 && (
        <Text style={s.hint}>Based on the latest 1,000 sales loaded in the app, so very old periods may be incomplete.</Text>
      )}
    </>
  );
}

const s = StyleSheet.create({
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
  dim: { opacity: 0.4 },
  bold: { fontWeight: '700', color: '#1f2937' },
  sub: { fontSize: 12, color: '#6b7280' },
  hint: { fontSize: 12, color: '#6b7280', textAlign: 'center', marginTop: 4, marginBottom: 8 },
  empty: { textAlign: 'center', color: '#9ca3af', padding: 16 },
  spin: { marginVertical: 8 },
  chips: { paddingBottom: 10, gap: 8 },
  chip: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb' },
  chipActive: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  chipText: { color: '#374151', fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  nav: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 10 },
  navBtn: { paddingHorizontal: 18, paddingVertical: 10 },
  navArrow: { fontSize: 26, color: '#4f46e5', fontWeight: '800' },
  navMid: { flex: 1, alignItems: 'center' },
  navTitle: { fontSize: 16, fontWeight: '800', color: '#1f2937' },
  hero: { backgroundColor: '#4f46e5', borderRadius: 14, padding: 16, marginBottom: 10 },
  heroSaved: { backgroundColor: '#166534' },
  heroLabel: { color: '#e0e7ff', fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  heroValue: { color: '#fff', fontSize: 30, fontWeight: '800' },
  heroSub: { color: '#e0e7ff', fontSize: 13, marginTop: 2 },
  warn: { backgroundColor: '#fef2f2', borderColor: '#fecaca', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  warnText: { color: '#991b1b', fontWeight: '700' },
  note: { backgroundColor: '#f0fdf4', borderColor: '#bbf7d0', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  noteText: { color: '#166534', fontWeight: '700', textAlign: 'center' },
  kpis: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  kpi: { flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#e5e7eb' },
  kpiLabel: { fontSize: 12, color: '#6b7280' },
  kpiValue: { fontSize: 16, fontWeight: '800', color: '#1f2937', marginTop: 2 },
  panel: { backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 10 },
  panelTitle: { fontSize: 15, fontWeight: '800', color: '#1f2937', marginBottom: 6 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#f3f4f6', gap: 8 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5 },
  barDay: { width: 56, fontSize: 12, color: '#374151', fontWeight: '600' },
  barTrack: { flex: 1, height: 10, backgroundColor: '#eef2ff', borderRadius: 5, overflow: 'hidden' },
  barFill: { height: 10, backgroundColor: '#6366f1', borderRadius: 5 },
  barVal: { width: 84, textAlign: 'right', fontSize: 12, fontWeight: '700', color: '#1f2937' },
  weekBlock: { paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#f3f4f6' },
  delta: { fontSize: 12, fontWeight: '800', marginTop: 2 },
  up: { color: '#166534' },
  down: { color: '#b91c1c' },
  closeBtn: { backgroundColor: '#4f46e5', borderRadius: 12, paddingVertical: 14, alignItems: 'center', marginBottom: 6 },
  closeOff: { backgroundColor: '#9ca3af' },
  closeText: { color: '#fff', fontWeight: '800', fontSize: 15 },
});