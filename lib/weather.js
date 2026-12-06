const LAT = 10.3157;
const LON = 123.8854;
const API = 'https://api.open-meteo.com/v1/forecast';

export async function getWeather(pastDays = 14, ms = 10000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const url = `${API}?latitude=${LAT}&longitude=${LON}&daily=weather_code,temperature_2m_max,precipitation_sum&past_days=${pastDays}&forecast_days=1&timezone=Asia%2FManila`;
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const d = (await res.json()).daily;
    const map = {};
    d.time.forEach((day, i) => {
      map[day] = { code: d.weather_code[i], temp: d.temperature_2m_max[i], rain: d.precipitation_sum[i] };
    });
    return map;
  } finally {
    clearTimeout(timer);
  }
}

export function weatherIcon(code) {
  if (code === 0) return '☀️';
  if (code <= 3) return '⛅';
  if (code <= 48) return '🌫️';
  if (code <= 57) return '🌦️';
  if (code <= 67 || (code >= 80 && code <= 82)) return '🌧️';
  if (code >= 95) return '⛈️';
  return '☁️';
}

const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const compare = (a, b) => ({ aAvg: avg(a), bAvg: avg(b), aDays: a.length, bDays: b.length,
  diffPct: avg(b) > 0 ? Math.round(((avg(a) - avg(b)) / avg(b)) * 1000) / 10 : null });

export function weatherImpact(rows) {
  const ok = rows.filter((r) => r.sales > 0 && r.temp != null && r.rain != null);
  if (ok.length < 4) return { rain: null, heat: null };
  const rainy = ok.filter((r) => r.rain >= 1).map((r) => r.sales);
  const dry = ok.filter((r) => r.rain < 1).map((r) => r.sales);
  const temps = ok.map((r) => r.temp).sort((a, b) => a - b);
  const med = temps[Math.floor(temps.length / 2)];
  const hot = ok.filter((r) => r.temp > med).map((r) => r.sales);
  const cool = ok.filter((r) => r.temp <= med).map((r) => r.sales);
  return {
    rain: rainy.length >= 2 && dry.length >= 2 ? compare(rainy, dry) : null,
    heat: hot.length >= 2 && cool.length >= 2 ? compare(hot, cool) : null,
  };
}  