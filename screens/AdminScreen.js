import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TouchableOpacity, ScrollView, TextInput, Modal, Alert, ActivityIndicator, RefreshControl, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { supabase } from '../lib/supabase';

const MODES = ['Cash', 'GCash', 'Card'];
const TABS = [['dash', '📊', 'Dashboard'], ['sales', '🧾', 'Sales'], ['prod', '📦', 'Products'], ['staff', '👥', 'Staff']];
const RANGES = [[1, 'Today'], [7, '7 days'], [30, '30 days'], [0, 'All']];
const peso = (n) => '₱' + Number(n || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
const stamp = (d) => { const x = new Date(d); return x.toLocaleDateString() + ' ' + pad(x.getHours()) + ':' + pad(x.getMinutes()); };
const itemsOf = (sale) => (Array.isArray(sale.items) ? sale.items : []);

export default function AdminScreen({ userId, adminName }) {
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('dash');
  const [range, setRange] = useState(7);
  const [cashier, setCashier] = useState('all');
  const [openSale, setOpenSale] = useState(null);
  const [form, setForm] = useState(null);

  const load = async () => {
    const [a, b, c] = await Promise.all([
      supabase.from('sales').select('id, cashier_id, total, payment_mode, amount_paid, change, items, created_at').order('created_at', { ascending: false }).limit(1000),
      supabase.from('products').select('id, name, price, category').order('name'),
      supabase.from('profiles').select('id, username, role').order('username'),
    ]);
    const err = a.error || b.error || c.error;
    if (err) Alert.alert('Error', err.message);
    setSales(a.data || []);
    setProducts(b.data || []);
    setStaff(c.data || []);
    setLoading(false);
    setRefreshing(false);
  };
  useEffect(() => { load(); }, []);

  const nameOf = (id) => (staff.find((p) => p.id === id) || {}).username || 'Cashier';
  const cashiers = useMemo(() => staff.filter((p) => String(p.role).toLowerCase() === 'cashier'), [staff]);

  const inRange = useMemo(() => {
    const from = range === 0 ? null : new Date(Date.now() - (range === 1 ? 0 : range * 864e5));
    if (range === 1) from.setHours(0, 0, 0, 0);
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
      const t = top[i.name] || (top[i.name] = { qty: 0, rev: 0 });
      t.qty += Number(i.qty); t.rev += Number(i.qty) * Number(i.price);
    }));
    const topList = Object.entries(top).sort((a, b) => b[1].rev - a[1].rev).slice(0, 5);
    return { total, byMode, dayList, topList, max: Math.max(1, ...dayList.map((d) => d[1])) };
  }, [inRange]);

  const saveProduct = async () => {
    const name = form.name.trim(), price = Number(form.price), category = form.category.trim();
    if (!name || !(price > 0) || !category) return setForm({ ...form, err: 'Name, price and category are required.' });
    const row = { name, price, category };
    const { error } = form.id ? await supabase.from('products').update(row).eq('id', form.id) : await supabase.from('products').insert(row);
    if (error) return setForm({ ...form, err: error.message });
    setForm(null);
    load();
  };

  const deleteProduct = () => Alert.alert('Delete product', `Remove ${form.name}?`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => {
      const { error } = await supabase.from('products').delete().eq('id', form.id);
      if (error) return setForm({ ...form, err: error.message });
      setForm(null);
      load();
    } },
  ]);

  if (loading) return <View style={s.center}><ActivityIndicator size="large" color="#4f46e5" /></View>;

  const Chips = ({ opts, cur, on }) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
      {opts.map(([v, label]) => (
        <TouchableOpacity key={String(v)} style={[s.chip, cur === v && s.chipActive]} onPress={() => on(v)}>
          <Text style={[s.chipText, cur === v && s.chipTextActive]}>{label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
  const cashierChips = <Chips opts={[['all', 'All cashiers'], ...cashiers.map((c) => [c.id, c.username])]} cur={cashier} on={setCashier} />;

  const Dashboard = () => (
    <>
      <Chips opts={RANGES} cur={range} on={setRange} />
      {cashierChips}
      <View style={s.hero}>
        <Text style={s.heroLabel}>Total sales</Text>
        <Text style={s.heroValue}>{peso(stats.total)}</Text>
      </View>
      <View style={s.kpis}>
        <View style={s.kpi}><Text style={s.kpiLabel}>Transactions</Text><Text style={s.kpiValue}>{inRange.length}</Text></View>
        <View style={s.kpi}><Text style={s.kpiLabel}>Average sale</Text><Text style={s.kpiValue}>{peso(inRange.length ? stats.total / inRange.length : 0)}</Text></View>
      </View>
      <View style={s.panel}>
        <Text style={s.panelTitle}>Sales trend</Text>
        {stats.dayList.length === 0 && <Text style={s.empty}>No sales in this range.</Text>}
        <View style={s.bars}>
          {stats.dayList.map(([k, v]) => (
            <View key={k} style={s.barCol}>
              <View style={[s.bar, { height: Math.max(3, (v / stats.max) * 100) + '%' }]} />
              <Text style={s.barLabel}>{k.slice(8)}</Text>
            </View>
          ))}
        </View>
      </View>
      <View style={s.panel}>
        <Text style={s.panelTitle}>By payment mode</Text>
        {stats.byMode.map(([m, v]) => <View key={m} style={s.line}><Text>{m}</Text><Text style={s.bold}>{peso(v)}</Text></View>)}
      </View>
      <View style={s.panel}>
        <Text style={s.panelTitle}>Top products</Text>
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

  const Sales = () => (
    <>
      <Chips opts={RANGES} cur={range} on={setRange} />
      {cashierChips}
      <View style={s.panel}>
        {inRange.length === 0 && <Text style={s.empty}>No sales found.</Text>}
        {inRange.slice(0, 100).map((x) => (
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
                <View style={s.detailRow}><Text style={s.sub}>Paid / change</Text><Text>{peso(x.amount_paid)} / {peso(x.change)}</Text></View>
              </View>
            )}
          </View>
        ))}
      </View>
    </>
  );

  const Products = () => (
    <>
      <TouchableOpacity style={s.primary} onPress={() => setForm({ name: '', price: '', category: '' })}>
        <Text style={s.primaryText}>+ Add product</Text>
      </TouchableOpacity>
      <View style={s.panel}>
        {products.length === 0 && <Text style={s.empty}>No products yet.</Text>}
        {products.map((p) => (
          <TouchableOpacity key={p.id} style={s.line} onPress={() => setForm({ id: p.id, name: p.name, price: String(p.price), category: p.category })}>
            <View style={s.flex}><Text style={s.bold}>{p.name}</Text><Text style={s.sub}>{p.category}</Text></View>
            <Text style={s.price}>{peso(p.price)}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </>
  );

  const Staff = () => (
    <View style={s.panel}>
      {staff.length === 0 && <Text style={s.empty}>No accounts found.</Text>}
      {staff.map((p) => (
        <View key={p.id} style={s.line}>
          <View style={s.flex}>
            <Text style={s.bold}>{p.username}</Text>
            <Text style={s.sub}>{sales.filter((x) => x.cashier_id === p.id).length} sales recorded</Text>
          </View>
          <Text style={s.role}>{p.role}</Text>
        </View>
      ))}
    </View>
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
              <Text style={s.label}>Price (₱)</Text>
              <TextInput style={s.input} keyboardType="decimal-pad" value={form.price} onChangeText={(v) => setForm({ ...form, price: v, err: null })} />
              <Text style={s.label}>Category</Text>
              <TextInput style={s.input} value={form.category} onChangeText={(v) => setForm({ ...form, category: v, err: null })} />
              <Chips opts={[...new Set(products.map((p) => p.category))].map((c) => [c, c])} cur={form.category} on={(v) => setForm({ ...form, category: v, err: null })} />
              {form.err && <Text style={s.error}>{form.err}</Text>}
              <TouchableOpacity style={s.primary} onPress={saveProduct}><Text style={s.primaryText}>Save</Text></TouchableOpacity>
              {form.id && <TouchableOpacity style={s.cancel} onPress={deleteProduct}><Text style={s.deleteText}>Delete product</Text></TouchableOpacity>}
              <TouchableOpacity style={s.cancel} onPress={() => setForm(null)}><Text style={s.cancelText}>Cancel</Text></TouchableOpacity>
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
  bold: { fontWeight: '700', color: '#1f2937' },
  sub: { fontSize: 12, color: '#6b7280' },
  empty: { textAlign: 'center', color: '#9ca3af', padding: 16 },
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
  kpis: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  kpi: { flex: 1, backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e5e7eb' },
  kpiLabel: { fontSize: 12, color: '#6b7280' },
  kpiValue: { fontSize: 20, fontWeight: '800', color: '#1f2937', marginTop: 2 },
  panel: { backgroundColor: '#fff', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#e5e7eb', marginBottom: 10 },
  panelTitle: { fontSize: 15, fontWeight: '800', color: '#1f2937', marginBottom: 6 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#f3f4f6', gap: 8 },
  price: { fontWeight: '700', color: '#4f46e5' },
  role: { color: '#4f46e5', fontWeight: '700', fontSize: 13 },
  bars: { flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: 6 },
  barCol: { flex: 1, height: '100%', justifyContent: 'flex-end', alignItems: 'center' },
  bar: { width: '100%', backgroundColor: '#6366f1', borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  barLabel: { fontSize: 11, color: '#6b7280', marginTop: 2 },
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
  error: { color: '#ef4444', marginTop: 8 },
  primary: { backgroundColor: '#4f46e5', borderRadius: 10, padding: 15, alignItems: 'center', marginTop: 12, marginBottom: 10 },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  cancel: { alignItems: 'center', padding: 12 },
  cancelText: { color: '#6b7280', fontWeight: '600' },
  deleteText: { color: '#ef4444', fontWeight: '700' },
});
