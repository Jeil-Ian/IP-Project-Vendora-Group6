import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { getWeather, weatherIcon, weatherImpact } from '../lib/weather';

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
const peso = (n) => '₱' + Number(n || 0).toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const arrow = (p) => (p === null ? '' : p >= 0 ? ' ▲ ' + p + '%' : ' ▼ ' + Math.abs(p) + '%');

export default function WeatherSales({ sales }) {
  const [wx, setWx] = useState(null);
  const [error, setError] = useState(false);

  useEffect(() => { getWeather(14).then(setWx).catch(() => setError(true)); }, []);

  const today = dayKey(new Date());

  const rows = useMemo(() => {
    if (!wx) return [];
    const perDay = {};
    (sales || []).forEach((o) => { const k = dayKey(o.created_at); perDay[k] = (perDay[k] || 0) + Number(o.total); });
    return Object.keys(wx).filter((k) => k <= today).sort()
      .map((k) => ({ day: k, sales: perDay[k] || 0, ...wx[k] }));
  }, [wx, sales, today]);

  const impact = useMemo(() => weatherImpact(rows.filter((r) => r.day < today)), [rows, today]);
  const last7 = rows.slice(-7);
  const max = Math.max(1, ...last7.map((r) => r.sales));

  return (
    <View style={s.panel}>
      <Text style={s.title}>Weather vs sales</Text>
      {error && <Text style={s.empty}>Weather unavailable. Check your connection.</Text>}
      {!error && !wx && <ActivityIndicator style={{ margin: 12 }} color="#4f46e5" />}

      {wx && (
        <>
          {last7.map((r) => (
            <View key={r.day} style={s.row}>
              <Text style={s.date}>{r.day.slice(5).replace('-', '/')}</Text>
              <Text style={s.icon}>{weatherIcon(r.code)}</Text>
              <View style={s.wx}>
                <Text style={s.temp}>{r.temp == null ? '–' : Math.round(r.temp) + '°C'}</Text>
                <Text style={s.rain}>{r.rain == null ? '–' : r.rain + ' mm'}</Text>
              </View>
              <View style={s.track}><View style={[s.fill, { width: Math.max(2, (r.sales / max) * 100) + '%' }]} /></View>
              <Text style={s.amt}>{peso(r.sales)}</Text>
            </View>
          ))}

          <Text style={s.sub}>Past days only count once they have sales.</Text>
          {impact.rain ? (
            <Text style={s.line}>
              🌧️ Rainy days (1 mm+): {peso(impact.rain.aAvg)} avg ({impact.rain.aDays}) vs dry days: {peso(impact.rain.bAvg)} ({impact.rain.bDays}){arrow(impact.rain.diffPct)}
            </Text>
          ) : <Text style={s.line}>🌧️ Rain vs sales: not enough data yet.</Text>}
          {impact.heat ? (
            <Text style={s.line}>
              🌡️ Hotter days: {peso(impact.heat.aAvg)} avg ({impact.heat.aDays}) vs cooler days: {peso(impact.heat.bAvg)} ({impact.heat.bDays}){arrow(impact.heat.diffPct)}
            </Text>
          ) : <Text style={s.line}>🌡️ Heat vs sales: not enough data yet.</Text>}
          <Text style={s.credit}>Weather data by Open-Meteo.com</Text>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  panel: { backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 10 },
  title: { fontSize: 15, fontWeight: '800', color: '#1f2937', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#f3f4f6' },
  date: { width: 44, fontSize: 12, fontWeight: '700', color: '#6b7280' },
  icon: { width: 26, fontSize: 18 },
  wx: { width: 58 },
  temp: { fontSize: 12, fontWeight: '700', color: '#1f2937' },
  rain: { fontSize: 10, color: '#4f46e5' },
  track: { flex: 1, height: 10, backgroundColor: '#eef2ff', borderRadius: 5, overflow: 'hidden', marginHorizontal: 6 },
  fill: { height: '100%', backgroundColor: '#4f46e5', borderRadius: 5 },
  amt: { width: 58, textAlign: 'right', fontSize: 12, fontWeight: '700', color: '#1f2937' },
  sub: { fontSize: 11, color: '#9ca3af', marginTop: 8 },
  line: { color: '#374151', marginTop: 6 },
  empty: { textAlign: 'center', color: '#9ca3af', padding: 12 },
  credit: { fontSize: 11, color: '#9ca3af', textAlign: 'center', marginTop: 10 },
});