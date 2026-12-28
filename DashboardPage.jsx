import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Users,
  BedDouble,
  DoorOpen,
  IndianRupee,
  AlertCircle,
  UserPlus,
  CalendarClock,
  Sparkles,
  ArrowRight,
  BedSingle,
  RefreshCw,
  Database,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { api } from '../api/client';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { ErrorBanner, PageHeader, Spinner, StatCard, StatusBadge, ConfirmDialog } from '../components/ui';
import { formatCurrency, formatDate } from '../utils/format';

export default function DashboardPage() {
  const { isDark } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [demoModal, setDemoModal] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/dashboard');
      setData(res);
      window.dispatchEvent(new CustomEvent('staydesk:notifications-updated'));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleLoadDemo = async () => {
    setDemoLoading(true);
    try {
      const res = await api.post('/api/demo/seed', {});
      toast.success(res.message || 'Optional demo data loaded.');
      setDemoModal(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDemoLoading(false);
    }
  };

  if (loading) return <Spinner label="Loading live dashboard metrics..." />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return null;

  const { stats, monthly_chart, fee_distribution, room_status, recent_registrations, upcoming_dues, currency_symbol: sym } = data;
  const nonZeroFees = fee_distribution.filter((f) => f.value > 0);
  const gridColor = isDark ? '#1e293b' : '#e2e8f0';
  const textColor = isDark ? '#94a3b8' : '#64748b';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard Overview"
        subtitle={`Live operational snapshot for ${data.current_month} · All metrics calculated directly from database`}
        actions={
          <>
            <button onClick={load} className="btn-secondary">
              <RefreshCw className="w-4 h-4" />
              Refresh
            </button>
            <Link to="/customers" className="btn-primary">
              <UserPlus className="w-4 h-4" />
              Add Customer
            </Link>
          </>
        }
      />

      {/* Live Database Connection Strip */}
      {data.db_status?.connected && (
        <div className="card px-4 py-3 flex flex-wrap items-center justify-between gap-3 border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <Database className="w-4 h-4" />
            <span>Database Connected ({data.db_status.dialect})</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
            <span>Rooms: <strong>{data.db_status.tables.rooms}</strong></span>
            <span>Beds: <strong>{data.db_status.tables.beds}</strong></span>
            <span>Customers: <strong>{data.db_status.tables.customers}</strong></span>
            <span>Payments: <strong>{data.db_status.tables.payments}</strong></span>
            <span>Health: <strong>{data.db_status.tables.vaccinations}</strong></span>
            <span>Alerts: <strong>{data.db_status.tables.notifications}</strong></span>
          </div>
        </div>
      )}

      {/* Empty DB Banner with Optional Demo Mode */}
      {data.is_empty && (
        <div className="card p-5 border-brand-200 dark:border-brand-800/60 bg-gradient-to-r from-brand-50 via-white to-violet-50 dark:from-brand-950/40 dark:via-slate-900 dark:to-violet-950/30">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-brand-600 text-white flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">Your database is clean & ready</h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                  No hardcoded customer records are pre-loaded. Start by creating your real rooms & customers, or explicitly load optional demo data to explore all charts and reports.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button onClick={() => setDemoModal(true)} className="btn-secondary">
                <Sparkles className="w-4 h-4 text-brand-600" />
                Load Demo Data
              </button>
              <Link to="/rooms" className="btn-primary">
                Add First Room
              </Link>
            </div>
          </div>
        </div>
      )}

      {data.has_demo_data && !data.is_empty && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-medium text-amber-800 dark:text-amber-200">
          <span>Optional Demo Mode data is currently active. You can remove it anytime from Settings.</span>
          <Link to="/settings" className="underline hover:opacity-80 shrink-0">Manage Demo Mode</Link>
        </div>
      )}

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Total Active Customers"
          value={stats.total_customers}
          subtitle={`${stats.former_customers} former resident(s)`}
          icon={Users}
          tone="brand"
        />
        <StatCard
          title="Occupied Beds"
          value={stats.occupied_beds}
          subtitle={`${stats.occupancy_rate}% occupancy rate`}
          icon={BedDouble}
          tone="emerald"
        />
        <StatCard
          title="Available Beds"
          value={stats.available_beds}
          subtitle={`Out of ${stats.total_beds} total bed(s)`}
          icon={BedSingle}
          tone="sky"
        />
        <StatCard
          title="Total Rooms"
          value={stats.total_rooms}
          subtitle={`${room_status.available} open · ${room_status.partial} partial · ${room_status.full} full`}
          icon={DoorOpen}
          tone="violet"
        />
        <StatCard
          title="Monthly Fee Collection"
          value={formatCurrency(stats.monthly_fee_collection, sym)}
          subtitle={`Target: ${formatCurrency(stats.monthly_fee_target, sym)}`}
          icon={IndianRupee}
          tone="emerald"
        />
        <StatCard
          title="Pending Payments"
          value={formatCurrency(stats.pending_payments, sym)}
          subtitle={`${stats.overdue_count} overdue invoice(s)`}
          icon={AlertCircle}
          tone="rose"
        />
        <StatCard
          title="New Registrations"
          value={stats.new_registrations}
          subtitle="Joined in last 30 days"
          icon={UserPlus}
          tone="brand"
        />
        <StatCard
          title="Upcoming Fee Dues"
          value={stats.upcoming_dues_count}
          subtitle="Due within 14 days / overdue"
          icon={CalendarClock}
          tone="amber"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Paid vs Unpaid Bar Chart */}
        <div className="card p-5 xl:col-span-2">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Paid vs Unpaid Fees</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">6-month fee collection breakdown</p>
            </div>
            <div className="flex items-center gap-4 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" /> Paid</span>
              <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Unpaid</span>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly_chart} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: textColor, fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: textColor, fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${sym}${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0f172a' : '#ffffff',
                    borderColor: isDark ? '#334155' : '#e2e8f0',
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                  formatter={(v) => formatCurrency(v, sym)}
                />
                <Bar dataKey="paid" name="Paid Fees" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={36} />
                <Bar dataKey="unpaid" name="Unpaid Fees" fill="#ef4444" radius={[6, 6, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Current Month Invoice Status Pie */}
        <div className="card p-5 flex flex-col">
          <div className="mb-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Current Month Status</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Invoice breakdown for {data.current_month}</p>
          </div>
          <div className="h-52 flex-1 flex items-center justify-center">
            {nonZeroFees.length === 0 ? (
              <p className="text-sm text-slate-400">No invoices generated this month</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroFees}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={80}
                    paddingAngle={3}
                  >
                    {nonZeroFees.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#0f172a' : '#ffffff',
                      borderColor: isDark ? '#334155' : '#e2e8f0',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            {fee_distribution.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800/50">
                <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.name}
                </span>
                <span className="font-bold text-slate-900 dark:text-white">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Monthly Revenue Trend Area Chart */}
      <div className="card p-5">
        <div className="mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Monthly Revenue Trend</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">Total billed revenue vs confirmed collected revenue</p>
        </div>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={monthly_chart}>
              <defs>
                <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#6366f1" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="paidGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
              <XAxis dataKey="label" tick={{ fill: textColor, fontSize: 12 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: textColor, fontSize: 12 }} axisLine={false} tickLine={false} tickFormatter={(v) => `${sym}${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`} />
              <Tooltip
                contentStyle={{
                  backgroundColor: isDark ? '#0f172a' : '#ffffff',
                  borderColor: isDark ? '#334155' : '#e2e8f0',
                  borderRadius: '12px',
                  fontSize: '12px',
                }}
                formatter={(v) => formatCurrency(v, sym)}
              />
              <Area type="monotone" dataKey="revenue" name="Billed Revenue" stroke="#6366f1" strokeWidth={2.5} fill="url(#revGrad)" />
              <Area type="monotone" dataKey="paid" name="Collected" stroke="#10b981" strokeWidth={2.5} fill="url(#paidGrad)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bottom Tables */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Recent Registrations */}
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">New Customer Registrations</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Most recently joined residents</p>
            </div>
            <Link to="/customers" className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-1">
              View All <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {recent_registrations.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-10">No customers registered yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-th">Customer</th>
                    <th className="table-th">Room</th>
                    <th className="table-th">Joined</th>
                    <th className="table-th">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {recent_registrations.map((c) => (
                    <tr
                      key={c.id}
                      onClick={() => navigate(`/customers/${c.id}`)}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="table-td">
                        <div className="font-semibold text-slate-900 dark:text-white">{c.full_name}</div>
                        <div className="text-xs text-slate-500">{c.customer_code}</div>
                      </td>
                      <td className="table-td">
                        {c.room_number ? `${c.room_number} · ${c.bed_number}` : <span className="text-slate-400">Unassigned</span>}
                      </td>
                      <td className="table-td whitespace-nowrap">{formatDate(c.joining_date)}</td>
                      <td className="table-td"><StatusBadge status={c.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Upcoming Fee Due Dates */}
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Upcoming & Overdue Dues</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">Requires payment confirmation</p>
            </div>
            <Link to="/fees" className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline flex items-center gap-1">
              Manage Fees <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          {upcoming_dues.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-10">No upcoming or overdue fees!</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-th">Resident</th>
                    <th className="table-th">Due Date</th>
                    <th className="table-th text-right">Pending</th>
                    <th className="table-th">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {upcoming_dues.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => navigate('/fees')}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <td className="table-td">
                        <div className="font-semibold text-slate-900 dark:text-white">{p.customer_name}</div>
                        <div className="text-xs text-slate-500">{p.billing_month}{p.room_number ? ` · Room ${p.room_number}` : ''}</div>
                      </td>
                      <td className="table-td whitespace-nowrap">{formatDate(p.due_date)}</td>
                      <td className="table-td text-right font-semibold text-slate-900 dark:text-white">{formatCurrency(p.pending_balance, sym)}</td>
                      <td className="table-td"><StatusBadge status={p.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={demoModal}
        onClose={() => setDemoModal(false)}
        onConfirm={handleLoadDemo}
        title="Load Optional Demo Data?"
        message="This will add sample rooms, beds, customers, monthly payment records, and vaccination entries tagged as demo data. You can clear all demo data anytime from Settings without affecting real records."
        confirmLabel="Load Demo Data"
        danger={false}
        loading={demoLoading}
      />
    </div>
  );
}
