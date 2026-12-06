import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import { getHolidayInfo, sourceLabel, upcoming, holidayImpact, lowStock, todayManila } from '../lib/holidays';

const peso = (n) => '₱' + Number(n || 0).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayName = (key) => DAYS[new Date(key + 'T00:00:00Z').getUTCDay()];
const when = (n) => (n === 0 ? 'today' : n === 1 ? 'tomorrow' : 'in ' + n + ' days');

// Philippine holidays (Nager.Date API) next to the shop's own sales and stock.
// sales and ingredients come from AdminScreen, which has already loaded them.
export default function HolidaysScreen({ sales, ingredients }) {
  const [info, setInfo] = useState({ map: {}, source: 'builtin' });
  const [busy, setBusy] = useState(true);

  const load = async () => {
    setBusy(true);
    const y = Number(todayManila().slice(0, 4));
    setInfo(await getHolidayInfo([y - 1, y, y + 1]));
    setBusy(false);
  };
  useEffect(() => { load(); }, []);

  const today = todayManila();
  const next = useMemo(() => upcoming(info.map, today, 8), [info, today]);
  const impact = useMemo(() => holidayImpact(sales || [], info.map, today), [sales, info, today]);
  const soon = next.find((h) => h.inDays <= 3);
  const low = useMemo(() => lowStock(ingredients || []), [ingredients]);

  return (
    <View>
      <View style={s.head}>
        <Text style={s.title}>Philippine holidays</Text>
        <TouchableOpacity onPress={load}><Text style={s.refresh}>↻ Refresh</Text></TouchableOpacity>
      </View>
      {busy && <ActivityIndicator style={{ marginVertical: 24 }} color="#4f46e5" />}

      {!busy && (
        <>
          <View style={s.card}>
            <Text style={s.cardTitle}>Coming up</Text>
            <Text style={s.sub}>Source: {sourceLabel(info.source)}</Text>
            {info.source !== 'nager' && <Text style={s.hint}>The built-in list only has fixed-date holidays. Holy Week and other moving dates need the API.</Text>}
            {next.length === 0 && <Text style={s.sub}>No upcoming holidays found.</Text>}
            {next.map((h) => (
              <View key={h.date} style={s.row}>
                <View style={s.dateBox}><Text style={s.dateDay}>{dayName(h.date)}</Text><Text style={s.dateNum}>{h.date.slice(5).replace('-', '/')}</Text></View>
                <View style={{ flex: 1 }}><Text style={s.bold}>{h.name}</Text><Text style={s.sub}>{when(h.inDays)}</Text></View>
              </View>
            ))}
          </View>

          <View style={s.card}>
            <Text style={s.cardTitle}>Do holidays change your sales?</Text>
            <Text style={s.sub}>Average sales per day with sales, from your recent orders</Text>
            {impact ? (
              <Text style={s.line}>
                Holidays: {peso(impact.holidayAvg)} ({impact.holidayDays} day{impact.holidayDays === 1 ? '' : 's'}) vs other days: {peso(impact.otherAvg)} ({impact.otherDays} days)
                {impact.diffPct === null ? '' : impact.diffPct >= 0 ? '  ▲ ' + impact.diffPct + '%' : '  ▼ ' + Math.abs(impact.diffPct) + '%'}
              </Text>
            ) : <Text style={s.line}>Not enough data yet. Needs at least 1 holiday and 3 other days with sales.</Text>}
          </View>

          <View style={[s.card, soon && low.length > 0 && s.alert]}>
            <Text style={s.cardTitle}>Stock before the next holiday</Text>
            {soon ? <Text style={s.line}>{soon.name} is {when(soon.inDays)}. Check your stock.</Text> : <Text style={s.line}>No holiday in the next 3 days.</Text>}
            {low.length === 0 && <Text style={s.sub}>All ingredients are comfortably above their reorder level.</Text>}
            {low.map((g) => (
              <Text key={g.name} style={[s.line, g.below && s.red]}>{g.below ? '⚠ ' : '• '}{g.name}: {g.stock} {g.unit} left (reorder at {g.reorder}){g.below ? ' — restock now' : ' — running close'}</Text>
            ))}
          </View>
          <Text style={s.credit}>Holidays by Nager.Date</Text>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  title: { fontSize: 17, fontWeight: '800', color: '#1f2937' },
  refresh: { color: '#4f46e5', fontWeight: '700' },
  card: { backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 10 },
  alert: { backgroundColor: '#fffbeb', borderColor: '#fde68a' },
  cardTitle: { fontSize: 15, fontWeight: '800', color: '#1f2937', marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#f3f4f6', marginTop: 6 },
  dateBox: { width: 52, alignItems: 'center', backgroundColor: '#eef2ff', borderRadius: 8, paddingVertical: 4, marginRight: 12 },
  dateDay: { fontSize: 11, color: '#4f46e5', fontWeight: '700' },
  dateNum: { fontSize: 13, fontWeight: '800', color: '#1f2937' },
  sub: { fontSize: 12, color: '#6b7280' },
  hint: { fontSize: 12, color: '#92400e', marginTop: 4 },
  bold: { fontWeight: '700', color: '#1f2937' },
  line: { color: '#374151', marginTop: 6 },
  red: { color: '#b91c1c', fontWeight: '700' },
  credit: { fontSize: 11, color: '#9ca3af', textAlign: 'center', marginVertical: 8 },
});