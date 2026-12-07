import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, TextInput, Modal, Switch, Alert, ActivityIndicator, RefreshControl, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { createClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import HolidaysScreen from './HolidaysScreen';
import WeatherSales from './WeatherSales';
import ReportsScreen from './ReportsScreen';

const MODES = ['Cash', 'GCash', 'Card'];
const TABS = [['dash', '📊', 'Dashboard'], ['sales', '🧾', 'Sales'], ['prod', '📦', 'Products'], ['inv', '🥬', 'Inventory'], ['hol', '🎉', 'Holidays'], ['rep', '📑', 'Reports'], ['staff', '👥', 'Staff']];
const RANGES = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [0, 'All']];
const peso = (n) => '₱' + Number(n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
const stamp = (d) => { const x = new Date(d); return x.toLocaleDateString() + ' ' + pad(x.getHours()) + ':' + pad(x.getMinutes()); };
const itemsOf = (sale) => (Array.isArray(sale.items) ? sale.items : []);
const num = (v) => Number(String(v).replace(',', '.'));
const DOMAIN = '@vendora.local'; // hidden suffix used by LoginScreen, so new accounts can sign in with just a username
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const UNITS = ['g', 'kg', 'ml', 'L', 'pcs'];
const short = (v) => (v >= 1000 ? (v / 1000).toFixed(1).replace('.0', '') + 'k' : String(Math.round(v)));
const weekStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - x.getDay()); return x; };
const monthKey = (d) => { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1); };
const periodLabel = (kind, k) => {
  const [y, m, d] = k.split('-').map(Number);
  if (kind === 'month') return MONTHS[m - 1] + ' ' + y;
  if (kind === 'week') return 'Week of ' + MONTHS[m - 1] + ' ' + d;
  return WEEKDAYS[new Date(y, m - 1, d).getDay()] + ', ' + MONTHS[m - 1] + ' ' + d;
};

function Chips({ opts, cur, on }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
      {opts.map(([v, label]) => (
        <TouchableOpacity key={String(v)} style={[s.chip, cur === v && s.chipActive]} onPress={() => on(v)}>
          <Text style={[s.chipText, cur === v && s.chipTextActive]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

export default function AdminScreen({ userId, adminName }) {
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [staff, setStaff] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('dash');
  const [range, setRange] = useState(7);
  const [cashier, setCashier] = useState('all');
  const [openSale, setOpenSale] = useState(null);
  const [form, setForm] = useState(null);
  const [stockForm, setStockForm] = useState(null);
  const [ingForm, setIngForm] = useState(null);
  const [acctForm, setAcctForm] = useState(null);
  const [bsPeriod, setBsPeriod] = useState('day');

  const load = async () => {
    const [a, b, c, d] = await Promise.all([
      supabase.from('orders')
        .select('id, cashier_id, total, payment_method, amount_received, created_at, order_items(product_name, size_label, unit_price, quantity)')
        .order('created_at', { ascending: false }).limit(1000),
      supabase.from('products').select('id, name, category, active, product_variants(id, size_label, price)').order('name'),
      supabase.from('profiles').select('id, username, role').order('username'),
      supabase.from('ingredients').select('id, name, unit, stock, reorder_level').order('name'),
    ]);
    const err = a.error || b.error || c.error || d.error;
    if (err) Alert.alert('Error', err.message);
    // Flatten orders into the shape the screens below use
    setSales((a.data || []).map((o) => ({
      id: o.id,
      cashier_id: o.cashier_id,
      total: Number(o.total),
      payment_mode: o.payment_method,
      amount_paid: o.amount_received == null ? Number(o.total) : Number(o.amount_received),
      created_at: o.created_at,
      items: (o.order_items || []).map((i) => ({
        product: i.product_name,
        name: i.size_label ? `${i.product_name} (${i.size_label})` : i.product_name,
        price: Number(i.unit_price),
        qty: Number(i.quantity),
      })),
    })));
    setProducts(b.data || []);
    setStaff(c.data || []);
    setIngredients(d.data || []);
    setLoading(false);
    setRefreshing(false);
  };
  useEffect(() => { load(); }, []);

  const nameOf = (id) => (staff.find((p) => p.id === id) || {}).username || 'Cashier';
  const cashiers = useMemo(() => staff.filter((p) => String(p.role).toLowerCase() === 'cashier'), [staff]);

  const inRange = useMemo(() => {
    // Calendar days: "Today" starts at midnight, "7 days" = today and the 6 days before it
    let from = null;
    if (range !== 0) { from = new Date(); from.setHours(0, 0, 0, 0); from.setDate(from.getDate() - (range - 1)); }
    return sales.filter((x) => (!from || new Date(x.created_at) >= from) && (cashier === 'all' || x.cashier_id === cashier));
  }, [sales, range, cashier]);

  const stats = useMemo(() => {
    const total = inRange.reduce((a, x) => a + Number(x.total), 0);
    const byMode = MODES.map((m) => [m, inRange.filter((x) => x.payment_mode === m).reduce((a, x) => a + Number(x.total), 0)]);
    const days = {};
    inRange.forEach((x) => { const k = dayKey(x.created_at); days[k] = (days[k] || 0) + Number(x.total); });
    const dayList = Object.keys(days).sort().slice(-7).map((k) => [k, days[k]]);
    const top = {};
    inRange.forEach((x) => itemsOf(x).forEach((i) => {
      const t = top[i.product] || (top[i.product] = { qty: 0, rev: 0 });
      t.qty += Number(i.qty); t.rev += Number(i.qty) * Number(i.price);
    }));
    const topList = Object.entries(top).sort((a, b) => b[1].qty - a[1].qty).slice(0, 5);
    return { total, byMode, dayList, topList, max: Math.max(1, ...dayList.map((d) => d[1])) };
  }, [inRange]);

  // Best seller of every day / week / month (uses all loaded sales, so it does not depend on the range chips)
  const bestSellers = useMemo(() => {
    const keyOf = { day: dayKey, week: (d) => dayKey(weekStart(d)), month: monthKey }[bsPeriod];
    const buckets = {};
    sales.filter((x) => cashier === 'all' || x.cashier_id === cashier).forEach((x) => {
      const b = buckets[keyOf(x.created_at)] || (buckets[keyOf(x.created_at)] = {});
      itemsOf(x).forEach((i) => {
        const t = b[i.product] || (b[i.product] = { name: i.product, qty: 0, rev: 0 });
        t.qty += i.qty; t.rev += i.qty * i.price;
      });
    });
    const limit = { day: 7, week: 8, month: 6 }[bsPeriod];
    return Object.keys(buckets).sort().reverse().slice(0, limit).map((k) => {
      const list = Object.values(buckets[k]).sort((a, b) => b.qty - a.qty || b.rev - a.rev);
      return { key: k, label: periodLabel(bsPeriod, k), top: list[0], next: list.slice(1, 3) };
    }).filter((b) => b.top);
  }, [sales, cashier, bsPeriod]);

  // ----- Products (a product has one or more sizes, each with its own price) -----
  const openNewProduct = () => setForm({ name: '', category: '', active: true, variants: [{ size_label: 'Regular', price: '' }] });
  const openEditProduct = (p) => setForm({
    id: p.id, name: p.name, category: p.category || '', active: p.active,
    variants: (p.product_variants || []).map((v) => ({ id: v.id, size_label: v.size_label, price: String(v.price) })),
  });
  const setVariant = (idx, patch) =>
    setForm({ ...form, err: null, variants: form.variants.map((v, i) => (i === idx ? { ...v, ...patch } : v)) });

  const saveProduct = async () => {
    const name = form.name.trim(), category = form.category.trim();
    const vs = form.variants.map((v) => ({ ...v, size_label: v.size_label.trim(), priceNum: num(v.price) }));
    if (!name || !category) return setForm({ ...form, err: 'Name and category are required.' });
    if (vs.length === 0 || vs.some((v) => !v.size_label || !(v.priceNum > 0))) {
      return setForm({ ...form, err: 'Each size needs a label and a price above 0.' });
    }
    let id = form.id;
    if (id) {
      const { error } = await supabase.from('products').update({ name, category, active: form.active }).eq('id', id);
      if (error) return setForm({ ...form, err: error.message });
    } else {
      const { data, error } = await supabase.from('products').insert({ name, category, active: form.active }).select('id').single();
      if (error) return setForm({ ...form, err: error.message });
      id = data.id;
    }
    for (const v of vs) {
      const row = { size_label: v.size_label, price: v.priceNum };
      const { error } = v.id
        ? await supabase.from('product_variants').update(row).eq('id', v.id)
        : await supabase.from('product_variants').insert({ ...row, product_id: id });
      if (error) return setForm({ ...form, id, err: error.message });
    }
    setForm(null);
    load();
  };

  // Past orders keep their own copy of the name and price, so a product is hidden instead of erased
  const toggleActive = () => Alert.alert(
    form.active ? 'Hide product' : 'Show product',
    form.active ? `${form.name} will disappear from the cashier screen. Past sales are kept.` : `${form.name} will appear on the cashier screen again.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: form.active ? 'Hide' : 'Show', style: form.active ? 'destructive' : 'default', onPress: async () => {
        const { error } = await supabase.from('products').update({ active: !form.active }).eq('id', form.id);
        if (error) return setForm({ ...form, err: error.message });
        setForm(null);
        load();
      } },
    ]
  );

  // ----- Inventory -----
  const saveStock = async () => {
    const amount = num(stockForm.amount);
    if (!amount) return setStockForm({ ...stockForm, err: 'Enter an amount. Use a minus sign to remove stock.' });
    const { error } = await supabase.rpc('restock_ingredient', {
      p_ingredient: stockForm.id, p_amount: amount, p_reason: amount > 0 ? 'restock' : 'adjustment',
    });
    if (error) return setStockForm({ ...stockForm, err: error.message });
    setStockForm(null);
    load();
  };

  const saveIngredient = async () => {
    const f = ingForm, name = f.name.trim(), unit = f.unit.trim();
    const reorder = num(f.reorder || 0), start = num(f.stock || 0);
    if (!name || !unit) return setIngForm({ ...f, err: 'Name and unit are required.' });
    if (isNaN(reorder) || reorder < 0 || isNaN(start) || start < 0) return setIngForm({ ...f, err: 'Stock and reorder level must be 0 or more.' });
    if (ingredients.some((i) => i.id !== f.id && i.name.toLowerCase() === name.toLowerCase())) return setIngForm({ ...f, err: 'That ingredient already exists.' });
    setIngForm({ ...f, busy: true, err: null });
    if (f.id) {
      const { error } = await supabase.from('ingredients').update({ name, unit, reorder_level: reorder }).eq('id', f.id);
      if (error) return setIngForm({ ...f, busy: false, err: error.message });
    } else {
      const { data, error } = await supabase.from('ingredients').insert({ name, unit, stock: 0, reorder_level: reorder }).select('id').single();
      if (error) return setIngForm({ ...f, busy: false, err: error.message });
      if (start > 0) {
        // Go through the same function as restocking, so the starting stock is logged like any other movement
        const r = await supabase.rpc('restock_ingredient', { p_ingredient: data.id, p_amount: start, p_reason: 'restock' });
        if (r.error) { load(); return setIngForm({ ...f, id: data.id, busy: false, err: 'Ingredient added, but starting stock failed: ' + r.error.message }); }
      }
    }
    setIngForm(null);
    load();
  };

  // Keep the same capitalisation the existing accounts already use in the database
  const capitalRoles = staff.some((p) => /^[A-Z]/.test(p.role || ''));
  const roleValue = (r) => (capitalRoles ? r.charAt(0).toUpperCase() + r.slice(1) : r);

  const saveAccount = async () => {
    const f = acctForm;
    if (f.id) {
      if (f.id === userId && f.role !== 'admin') return setAcctForm({ ...f, err: 'You cannot remove your own admin access.' });
      setAcctForm({ ...f, busy: true, err: null });
      const { error } = await supabase.from('profiles').update({ role: roleValue(f.role) }).eq('id', f.id);
      if (error) return setAcctForm({ ...f, busy: false, err: error.message });
      setAcctForm(null);
      return load();
    }
    const name = f.username.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,}$/.test(name)) return setAcctForm({ ...f, err: 'Username needs 3+ letters or numbers, no spaces or @.' });
    if (f.password.length < 6) return setAcctForm({ ...f, err: 'Password needs at least 6 characters.' });
    if (staff.some((p) => String(p.username).toLowerCase() === name)) return setAcctForm({ ...f, err: 'That username is already taken.' });
    setAcctForm({ ...f, busy: true, err: null });
    // A separate client that does not keep a session, so creating the account never logs the admin out
    const tmp = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const { data, error } = await tmp.auth.signUp({ email: name + DOMAIN, password: f.password, options: { data: { username: name, role: roleValue(f.role) } } });
    if (error) return setAcctForm({ ...f, busy: false, err: error.message });
    if (!data.user || (data.user.identities && data.user.identities.length === 0)) return setAcctForm({ ...f, busy: false, err: 'That username is already taken.' });
    const { error: pe } = await supabase.from('profiles').upsert({ id: data.user.id, username: name, role: roleValue(f.role) });
    if (pe) { load(); return setAcctForm({ ...f, busy: false, err: 'Login created, but the profile could not be saved: ' + pe.message }); }
    setAcctForm(null);
    load();
  };

  const rangeName = (RANGES.find((r) => r[0] === range) || [0, ''])[1];

  if (loading) return <View style={s.center}><ActivityIndicator size="large" color="#4f46e5" /></View>;

  const cashierChips = <Chips opts={[['all', 'All cashiers'], ...cashiers.map((c) => [c.id, c.username || 'Cashier'])]} cur={cashier} on={setCashier} />;
  const lowStock = ingredients.filter((i) => Number(i.stock) <= Number(i.reorder_level));

  const Dashboard = () => (
    <>
      <Chips opts={RANGES} cur={range} on={setRange} />
      {cashierChips}
      <View style={s.hero}>
        <Text style={s.heroLabel}>Total sales</Text>
        <Text style={s.heroValue}>{peso(stats.total)}</Text>
      </View>
      {stats.topList[0] && (
        <View style={s.best}>
          <Text style={s.bestLabel}>🏆 Best seller · {rangeName}</Text>
          <Text style={s.bestName}>{stats.topList[0][0]}</Text>
          <Text style={s.bestSub}>{stats.topList[0][1].qty} sold · {peso(stats.topList[0][1].rev)}</Text>
        </View>
      )}
      <View style={s.kpis}>
        <View style={s.kpi}><Text style={s.kpiLabel}>Transactions</Text><Text style={s.kpiValue}>{inRange.length}</Text></View>
        <View style={s.kpi}><Text style={s.kpiLabel}>Average sale</Text><Text style={s.kpiValue}>{peso(inRange.length ? stats.total / inRange.length : 0)}</Text></View>
      </View>
      {lowStock.length > 0 && (
        <TouchableOpacity style={s.warn} onPress={() => setTab('inv')}>
          <Text style={s.warnText}>⚠ {lowStock.length} ingredient{lowStock.length > 1 ? 's' : ''} low on stock. Tap to view.</Text>
        </TouchableOpacity>
      )}
      <View style={s.panel}>
        <Text style={s.panelTitle}>Sales trend</Text>
        {stats.dayList.length === 0 ? <Text style={s.empty}>No sales in this range.</Text> : (
          <View style={s.chart}>
            {stats.dayList.map(([k, v]) => (
              <View key={k} style={s.barCol}>
                <Text style={s.barValue} numberOfLines={1}>{short(v)}</Text>
                <View style={[s.bar, { height: Math.max(3, Math.round((v / stats.max) * 100)) }]} />
                <Text style={s.barLabel}>{k.slice(5).replace('-', '/')}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
      <WeatherSales sales={sales} />
      <View style={s.panel}>
        <Text style={s.panelTitle}>Best sellers over time</Text>
        <Chips opts={[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']]} cur={bsPeriod} on={setBsPeriod} />
        {bestSellers.length === 0 && <Text style={s.empty}>No sales yet.</Text>}
        {bestSellers.map((b) => (
          <View key={b.key} style={s.line}>
            <View style={s.flex}>
              <Text style={s.sub}>{b.label}</Text>
              <Text style={s.bold}>🏆 {b.top.name}</Text>
              {b.next.length > 0 && <Text style={s.sub}>Then: {b.next.map((n) => `${n.name} (${n.qty})`).join(', ')}</Text>}
            </View>
            <Text style={s.bold}>{b.top.qty} sold</Text>
          </View>
        ))}
      </View>
      <View style={s.panel}>
        <Text style={s.panelTitle}>By payment mode</Text>
        {stats.byMode.map(([m, v]) => <View key={m} style={s.line}><Text>{m}</Text><Text style={s.bold}>{peso(v)}</Text></View>)}
      </View>
      <View style={s.panel}>
        <Text style={s.panelTitle}>Top products (by units sold)</Text>
        {stats.topList.length === 0 && <Text style={s.empty}>Nothing sold yet.</Text>}
        {stats.topList.map(([n, t]) => (
          <View key={n} style={s.line}>
            <View style={s.flex}><Text style={s.bold}>{n}</Text><Text style={s.sub}>{t.qty} sold</Text></View>
            <Text style={s.bold}>{peso(t.rev)}</Text>
          </View>
        ))}
      </View>
    </>
  );

  const Sales = () => {
    const rows = inRange.slice(0, 200), groups = [];
    rows.forEach((x) => {
      const k = dayKey(x.created_at);
      let g = groups[groups.length - 1];
      if (!g || g.key !== k) { g = { key: k, rows: [], total: 0 }; groups.push(g); }
      g.rows.push(x); g.total += x.total;
    });
    return (
      <>
        <Chips opts={RANGES} cur={range} on={setRange} />
        {cashierChips}
        <Text style={s.summary}>{rangeName}: {inRange.length} sale{inRange.length === 1 ? '' : 's'} · {peso(stats.total)}{inRange.length > 200 ? ' (showing the latest 200)' : ''}</Text>
        <View style={s.panel}>
          {inRange.length === 0 && <Text style={s.empty}>No sales for {rangeName.toLowerCase()}.</Text>}
          {groups.map((g) => (
            <View key={g.key}>
              <View style={s.dayHead}>
                <Text style={s.dayHeadText}>{periodLabel('day', g.key)}</Text>
                <Text style={s.dayHeadText}>{g.rows.length} · {peso(g.total)}</Text>
              </View>
              {g.rows.map((x) => (
                <View key={x.id}>
                  <TouchableOpacity style={s.line} onPress={() => setOpenSale(openSale === x.id ? null : x.id)}>
                    <View style={s.flex}>
                      <Text style={s.bold}>{x.payment_mode} · {peso(x.total)}</Text>
                      <Text style={s.sub}>{stamp(x.created_at)} · {nameOf(x.cashier_id)}</Text>
                    </View>
                    <Text style={s.sub}>{openSale === x.id ? '▲' : '▼'}</Text>
                  </TouchableOpacity>
                  {openSale === x.id && (
                    <View style={s.detail}>
                      {itemsOf(x).map((i, n) => <View key={n} style={s.detailRow}><Text>{i.name} × {i.qty}</Text><Text>{peso(i.price * i.qty)}</Text></View>)}
                      <View style={s.detailRow}><Text style={s.sub}>Paid / change</Text><Text>{peso(x.amount_paid)} / {peso(Math.max(0, x.amount_paid - x.total))}</Text></View>
                    </View>
                  )}
                </View>
              ))}
            </View>
          ))}
        </View>
      </>
    );
  };

  const Products = () => (
    <>
      <TouchableOpacity style={s.primary} onPress={openNewProduct}>
        <Text style={s.primaryText}>+ Add product</Text>
      </TouchableOpacity>
      <View style={s.panel}>
        {products.length === 0 && <Text style={s.empty}>No products yet.</Text>}
        {products.map((p) => (
          <TouchableOpacity key={p.id} style={[s.line, !p.active && s.dim]} onPress={() => openEditProduct(p)}>
            <View style={s.flex}>
              <Text style={s.bold}>{p.name}{p.active ? '' : '  (hidden)'}</Text>
              <Text style={s.sub}>{p.category || 'No category'}</Text>
              <Text style={s.sub}>{(p.product_variants || []).map((v) => `${v.size_label} ${peso(v.price)}`).join('  ·  ') || 'No sizes yet'}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    </>
  );

  const Inventory = () => (
    <>
      <TouchableOpacity style={s.primary} onPress={() => setIngForm({ name: '', unit: 'g', stock: '', reorder: '' })}>
        <Text style={s.primaryText}>+ Add ingredient</Text>
      </TouchableOpacity>
      {lowStock.length > 0 && (
        <View style={s.warn}><Text style={s.warnText}>⚠ {lowStock.length} ingredient{lowStock.length > 1 ? 's are' : ' is'} at or below the reorder level.</Text></View>
      )}
      <View style={s.panel}>
        {ingredients.length === 0 && <Text style={s.empty}>No ingredients yet.</Text>}
        {ingredients.map((g) => {
          const low = Number(g.stock) <= Number(g.reorder_level);
          return (
            <TouchableOpacity key={g.id} style={s.line} onPress={() => setStockForm({ id: g.id, name: g.name, unit: g.unit, reorder: g.reorder_level, amount: '' })}>
              <View style={s.flex}>
                <Text style={s.bold}>{g.name}</Text>
                <Text style={s.sub}>Reorder at {Number(g.reorder_level)} {g.unit}</Text>
              </View>
              <View style={s.right}>
                <Text style={[s.bold, low && s.red]}>{Number(g.stock)} {g.unit}</Text>
                <Text style={[s.badge, low ? s.badgeLow : s.badgeOk]}>{low ? 'Low' : 'OK'}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={s.hint}>Stock goes down automatically with every sale. Tap an ingredient to add or remove stock, or to edit its details.</Text>
    </>
  );

  const Staff = () => (
    <>
      <TouchableOpacity style={s.primary} onPress={() => setAcctForm({ username: '', password: '', role: 'cashier' })}>
        <Text style={s.primaryText}>+ Add account</Text>
      </TouchableOpacity>
      <View style={s.panel}>
        {staff.length === 0 && <Text style={s.empty}>No accounts found.</Text>}
        {staff.map((p) => (
          <TouchableOpacity key={p.id} style={s.line} onPress={() => setAcctForm({ id: p.id, username: p.username, role: String(p.role).toLowerCase() })}>
            <View style={s.flex}>
              <Text style={s.bold}>{p.username || '(no username)'}{p.id === userId ? '  (you)' : ''}</Text>
              <Text style={s.sub}>{sales.filter((x) => x.cashier_id === p.id).length} sales recorded</Text>
            </View>
            <Text style={s.role}>{p.role}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </>
  );

  return (
    <View style={s.container}>
      <StatusBar style="light" />
      <View style={s.header}>
        <View>
          <Text style={s.brand}>Vendora</Text>
          <Text style={s.who}>Admin: {adminName}</Text>
        </View>
        <TouchableOpacity style={s.logout} onPress={() => supabase.auth.signOut()}>
          <Text style={s.logoutText}>Log out</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={s.body} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}>
        {tab === 'dash' && Dashboard()}
        {tab === 'sales' && Sales()}
        {tab === 'prod' && Products()}
        {tab === 'inv' && Inventory()}
        {tab === 'hol' && <HolidaysScreen sales={sales} ingredients={ingredients} />} 
        {tab === 'rep' && <ReportsScreen sales={sales} />}
        {tab === 'staff' && Staff()}
      </ScrollView>

      <View style={s.tabs}>
        {TABS.map(([k, icon, label]) => (
          <TouchableOpacity key={k} style={s.tab} onPress={() => setTab(k)}>
            <Text style={s.tabIcon}>{icon}</Text>
            <Text style={[s.tabText, tab === k && s.tabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Modal visible={!!form} transparent animationType="slide" onRequestClose={() => setForm(null)}>
        <View style={s.backdrop}>
          {form && (
            <ScrollView style={s.sheetWrap} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
              <Text style={s.sheetTitle}>{form.id ? 'Edit product' : 'New product'}</Text>
              <Text style={s.label}>Name</Text>
              <TextInput style={s.input} value={form.name} onChangeText={(v) => setForm({ ...form, name: v, err: null })} />
              <Text style={s.label}>Category</Text>
              <TextInput style={s.input} value={form.category} onChangeText={(v) => setForm({ ...form, category: v, err: null })} />
              <Chips opts={[...new Set(products.map((p) => p.category).filter(Boolean))].map((c) => [c, c])} cur={form.category} on={(v) => setForm({ ...form, category: v, err: null })} />

              <Text style={s.label}>Sizes and prices</Text>
              {form.variants.map((v, idx) => (
                <View key={v.id || 'new' + idx} style={s.variantRow}>
                  <TextInput style={[s.input, s.flex]} placeholder="Size (e.g. Small)" value={v.size_label} onChangeText={(t) => setVariant(idx, { size_label: t })} />
                  <TextInput style={[s.input, s.priceInput]} placeholder="Price" keyboardType="decimal-pad" value={v.price} onChangeText={(t) => setVariant(idx, { price: t })} />
                  {!v.id && form.variants.length > 1 ? (
                    <TouchableOpacity onPress={() => setForm({ ...form, variants: form.variants.filter((_, i) => i !== idx) })}>
                      <Text style={s.removeX}>✕</Text>
                    </TouchableOpacity>
                  ) : <View style={s.removeX} />}
                </View>
              ))}
              <TouchableOpacity onPress={() => setForm({ ...form, variants: [...form.variants, { size_label: '', price: '' }] })}>
                <Text style={s.link}>+ Add another size</Text>
              </TouchableOpacity>

              <View style={s.switchRow}>
                <Text style={s.bold}>Show on cashier screen</Text>
                <Switch value={form.active} onValueChange={(v) => setForm({ ...form, active: v })} trackColor={{ true: '#4f46e5' }} />
              </View>

              {form.err && <Text style={s.error}>{form.err}</Text>}
              <TouchableOpacity style={s.primary} onPress={saveProduct}><Text style={s.primaryText}>Save</Text></TouchableOpacity>
              {form.id && <TouchableOpacity style={s.cancel} onPress={toggleActive}><Text style={s.deleteText}>{form.active ? 'Hide product' : 'Show product'}</Text></TouchableOpacity>}
              <TouchableOpacity style={s.cancel} onPress={() => setForm(null)}><Text style={s.cancelText}>Cancel</Text></TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </Modal>

      <Modal visible={!!stockForm} transparent animationType="fade" onRequestClose={() => setStockForm(null)}>
        <View style={s.backdrop}>
          {stockForm && (
            <View style={[s.sheetWrap, s.sheet]}>
              <Text style={s.sheetTitle}>{stockForm.name}</Text>
              <Text style={s.sub}>Amount to add ({stockForm.unit}). Use a minus sign to remove stock.</Text>
              <TextInput style={[s.input, { marginTop: 12 }]} keyboardType="numbers-and-punctuation" placeholder="e.g. 500 or -50" value={stockForm.amount}
                onChangeText={(v) => setStockForm({ ...stockForm, amount: v, err: null })} autoFocus />
              {stockForm.err && <Text style={s.error}>{stockForm.err}</Text>}
              <TouchableOpacity style={s.primary} onPress={saveStock}><Text style={s.primaryText}>Update stock</Text></TouchableOpacity>
              <TouchableOpacity style={s.cancel} onPress={() => { setIngForm({ id: stockForm.id, name: stockForm.name, unit: stockForm.unit, reorder: String(Number(stockForm.reorder)) }); setStockForm(null); }}><Text style={s.link}>Edit name, unit or reorder level</Text></TouchableOpacity>
              <TouchableOpacity style={s.cancel} onPress={() => setStockForm(null)}><Text style={s.cancelText}>Cancel</Text></TouchableOpacity>
            </View>
          )}
        </View>
      </Modal>

      <Modal visible={!!ingForm} transparent animationType="slide" onRequestClose={() => setIngForm(null)}>
        <View style={s.backdrop}>
          {ingForm && (
            <ScrollView style={s.sheetWrap} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
              <Text style={s.sheetTitle}>{ingForm.id ? 'Edit ingredient' : 'New ingredient'}</Text>
              <Text style={s.label}>Name</Text>
              <TextInput style={s.input} placeholder="e.g. Coffee beans" value={ingForm.name} onChangeText={(v) => setIngForm({ ...ingForm, name: v, err: null })} />
              <Text style={s.label}>Unit</Text>
              <TextInput style={s.input} placeholder="e.g. g, ml, pcs" autoCapitalize="none" value={ingForm.unit} onChangeText={(v) => setIngForm({ ...ingForm, unit: v, err: null })} />
              <Chips opts={UNITS.map((u) => [u, u])} cur={ingForm.unit} on={(v) => setIngForm({ ...ingForm, unit: v, err: null })} />
              {!ingForm.id && (
                <>
                  <Text style={s.label}>Starting stock</Text>
                  <TextInput style={s.input} keyboardType="decimal-pad" placeholder="0" value={ingForm.stock} onChangeText={(v) => setIngForm({ ...ingForm, stock: v, err: null })} />
                </>
              )}
              <Text style={s.label}>Reorder level (warn when stock is at or below this)</Text>
              <TextInput style={s.input} keyboardType="decimal-pad" placeholder="0" value={ingForm.reorder} onChangeText={(v) => setIngForm({ ...ingForm, reorder: v, err: null })} />
              {ingForm.err && <Text style={s.error}>{ingForm.err}</Text>}
              <TouchableOpacity style={s.primary} onPress={saveIngredient} disabled={ingForm.busy}>
                {ingForm.busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>Save</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={s.cancel} onPress={() => setIngForm(null)}><Text style={s.cancelText}>Cancel</Text></TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </Modal>

      <Modal visible={!!acctForm} transparent animationType="slide" onRequestClose={() => setAcctForm(null)}>
        <View style={s.backdrop}>
          {acctForm && (
            <ScrollView style={s.sheetWrap} contentContainerStyle={s.sheet} keyboardShouldPersistTaps="handled">
              <Text style={s.sheetTitle}>{acctForm.id ? 'Edit account' : 'New account'}</Text>
              <Text style={s.label}>Username</Text>
              {acctForm.id
                ? <Text style={s.bold}>{acctForm.username}</Text>
                : <TextInput style={s.input} autoCapitalize="none" autoCorrect={false} placeholder="e.g. maria" value={acctForm.username} onChangeText={(v) => setAcctForm({ ...acctForm, username: v, err: null })} />}
              {!acctForm.id && (
                <>
                  <Text style={s.label}>Password</Text>
                  <TextInput style={s.input} secureTextEntry placeholder="At least 6 characters" value={acctForm.password} onChangeText={(v) => setAcctForm({ ...acctForm, password: v, err: null })} />
                </>
              )}
              <Text style={s.label}>Role</Text>
              <Chips opts={[['cashier', 'Cashier'], ['admin', 'Admin']]} cur={acctForm.role} on={(v) => setAcctForm({ ...acctForm, role: v, err: null })} />
              {acctForm.err && <Text style={s.error}>{acctForm.err}</Text>}
              <TouchableOpacity style={s.primary} onPress={saveAccount} disabled={acctForm.busy}>
                {acctForm.busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryText}>{acctForm.id ? 'Save role' : 'Create account'}</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={s.cancel} onPress={() => setAcctForm(null)}><Text style={s.cancelText}>Cancel</Text></TouchableOpacity>
            </ScrollView>
          )}
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f7ff' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#f5f7ff' },
  flex: { flex: 1 },
  right: { alignItems: 'flex-end' },
  bold: { fontWeight: '700', color: '#1f2937' },
  red: { color: '#ef4444' },
  sub: { fontSize: 12, color: '#6b7280' },
  hint: { fontSize: 12, color: '#6b7280', textAlign: 'center', marginTop: 4 },
  empty: { textAlign: 'center', color: '#9ca3af', padding: 16 },
  dim: { opacity: 0.5 },
  header: { backgroundColor: '#4f46e5', paddingTop: 52, paddingBottom: 16, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brand: { color: '#fff', fontSize: 22, fontWeight: '800' },
  who: { color: '#c7d2fe', fontSize: 13, marginTop: 2 },
  logout: { backgroundColor: '#ef4444', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8 },
  logoutText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  body: { padding: 12, paddingBottom: 24 },
  chips: { paddingBottom: 10, gap: 8 },
  chip: { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, backgroundColor: '#fff', borderWidth: 1, borderColor: '#e5e7eb' },
  chipActive: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  chipText: { color: '#374151', fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  hero: { backgroundColor: '#4f46e5', borderRadius: 14, padding: 16, marginBottom: 10 },
  heroLabel: { color: '#c7d2fe', fontSize: 13 },
  heroValue: { color: '#fff', fontSize: 30, fontWeight: '800' },
  best: { backgroundColor: '#eef2ff', borderRadius: 14, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#c7d2fe' },
  bestLabel: { fontSize: 12, color: '#6b7280' },
  bestName: { fontSize: 18, fontWeight: '800', color: '#1f2937', marginTop: 2 },
  bestSub: { fontSize: 12, color: '#4f46e5', fontWeight: '600', marginTop: 2 },
  warn: { backgroundColor: '#fef2f2', borderColor: '#fecaca', borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 10 },
  warnText: { color: '#991b1b', fontWeight: '700' },
  kpis: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  kpi: { flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e5e7eb' },
  kpiLabel: { fontSize: 12, color: '#6b7280' },
  kpiValue: { fontSize: 20, fontWeight: '800', color: '#1f2937', marginTop: 2 },
  panel: { backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 10 },
  panelTitle: { fontSize: 15, fontWeight: '800', color: '#1f2937', marginBottom: 6 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#f3f4f6', gap: 8 },
  role: { color: '#4f46e5', fontWeight: '700', fontSize: 13 },
  badge: { fontSize: 11, fontWeight: '700', paddingVertical: 2, paddingHorizontal: 8, borderRadius: 10, overflow: 'hidden', marginTop: 4 },
  badgeLow: { backgroundColor: '#fee2e2', color: '#991b1b' },
  badgeOk: { backgroundColor: '#dcfce7', color: '#166534' },
  chart: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 10 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: '100%', backgroundColor: '#6366f1', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barValue: { fontSize: 10, color: '#374151', fontWeight: '700', marginBottom: 3 },
  barLabel: { fontSize: 11, color: '#6b7280', marginTop: 4 },
  summary: { fontSize: 12, color: '#6b7280', marginBottom: 8, marginLeft: 2 },
  dayHead: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12, paddingBottom: 4 },
  dayHeadText: { fontSize: 12, fontWeight: '800', color: '#4f46e5' },
  detail: { backgroundColor: '#f5f7ff', borderRadius: 8, padding: 10, marginBottom: 6 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  tabs: { flexDirection: 'row', backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#e5e7eb', paddingBottom: 18 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  tabIcon: { fontSize: 20 },
  tabText: { fontSize: 11, color: '#6b7280', marginTop: 2 },
  tabTextActive: { color: '#4f46e5', fontWeight: '800' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheetWrap: { flexGrow: 0, backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  sheet: { padding: 20, paddingBottom: 32 },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: '#1f2937', marginBottom: 4 },
  label: { fontSize: 13, fontWeight: '600', color: '#6b7280', marginTop: 14, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 10, padding: 12, fontSize: 16, marginBottom: 8 },
  variantRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  priceInput: { width: 100 },
  removeX: { width: 24, textAlign: 'center', color: '#ef4444', fontWeight: '800', fontSize: 16 },
  link: { color: '#4f46e5', fontWeight: '700', marginTop: 4, marginBottom: 6 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 14 },
  error: { color: '#ef4444', marginTop: 8 },
  primary: { backgroundColor: '#4f46e5', borderRadius: 10, padding: 15, alignItems: 'center', marginTop: 12, marginBottom: 10 },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  cancel: { alignItems: 'center', padding: 12 },
  cancelText: { color: '#6b7280', fontWeight: '600' },
  deleteText: { color: '#ef4444', fontWeight: '700' },
});