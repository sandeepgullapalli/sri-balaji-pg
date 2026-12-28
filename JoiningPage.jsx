import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarClock, Clock, LogOut, Users } from 'lucide-react';
import { api } from '../api/client';
import { ErrorBanner, PageHeader, Spinner, StatCard, StatusBadge } from '../components/ui';
import { formatCurrency, formatDate } from '../utils/format';

export default function JoiningPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('stays');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/api/customers/joining/overview');
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (loading) return <Spinner label="Loading joining & stay records..." />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return null;

  const activeCount = data.customers.filter((c) => c.status === 'active').length;
  const checkedOutCount = data.customers.filter((c) => c.status === 'former').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Joining Date & Stay Management"
        subtitle="Track joining dates, expected vs actual checkouts, duration of stay, and registration history"
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard title="Active Residents" value={activeCount} subtitle="Currently staying" icon={Users} tone="emerald" />
        <StatCard title="Upcoming Checkouts" value={data.upcoming_checkouts.length} subtitle="Scheduled departures" icon={CalendarClock} tone="amber" />
        <StatCard title="Completed Checkouts" value={checkedOutCount} subtitle="Former residents" icon={LogOut} tone="brand" />
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: 'stays', label: 'Customer Stays & Duration' },
          { id: 'upcoming', label: `Upcoming Checkouts (${data.upcoming_checkouts.length})` },
          { id: 'history', label: 'Registration & Room History' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold transition-all ${
              tab === t.id
                ? 'bg-brand-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="card overflow-hidden">
        {tab === 'stays' && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Customer</th>
                  <th className="table-th">Joining Date</th>
                  <th className="table-th">Expected Checkout</th>
                  <th className="table-th">Actual Checkout</th>
                  <th className="table-th">Duration</th>
                  <th className="table-th">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {data.customers.length === 0 ? (
                  <tr><td colSpan={6} className="text-center py-10 text-sm text-slate-400">No stay records yet.</td></tr>
                ) : (
                  data.customers.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="table-td">
                        <Link to={`/customers/${c.id}`} className="font-semibold text-slate-900 dark:text-white hover:text-brand-600">{c.full_name}</Link>
                        <div className="text-xs text-slate-500">{c.customer_code} {c.room_number ? `· Room ${c.room_number}` : ''}</div>
                      </td>
                      <td className="table-td whitespace-nowrap">{formatDate(c.joining_date)}</td>
                      <td className="table-td whitespace-nowrap">{formatDate(c.expected_checkout_date)}</td>
                      <td className="table-td whitespace-nowrap">{formatDate(c.actual_checkout_date)}</td>
                      <td className="table-td whitespace-nowrap font-semibold">
                        <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-brand-500" /> {c.duration_days} days</span>
                      </td>
                      <td className="table-td"><StatusBadge status={c.status} /></td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'upcoming' && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Customer</th>
                  <th className="table-th">Room / Bed</th>
                  <th className="table-th">Expected Checkout</th>
                  <th className="table-th">Joined</th>
                  <th className="table-th text-right">Pending Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {data.upcoming_checkouts.length === 0 ? (
                  <tr><td colSpan={5} className="text-center py-10 text-sm text-slate-400">No upcoming checkouts scheduled.</td></tr>
                ) : (
                  data.upcoming_checkouts.map((c) => (
                    <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                      <td className="table-td">
                        <Link to={`/customers/${c.id}`} className="font-semibold text-slate-900 dark:text-white hover:text-brand-600">{c.full_name}</Link>
                        <div className="text-xs text-slate-500">{c.mobile}</div>
                      </td>
                      <td className="table-td">{c.room_number ? `Room ${c.room_number} · ${c.bed_number}` : 'Unassigned'}</td>
                      <td className="table-td font-semibold text-amber-600 dark:text-amber-400">{formatDate(c.expected_checkout_date)}</td>
                      <td className="table-td">{formatDate(c.joining_date)}</td>
                      <td className="table-td text-right font-semibold">{formatCurrency(c.pending_balance)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'history' && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Event Date</th>
                  <th className="table-th">Event</th>
                  <th className="table-th">Customer</th>
                  <th className="table-th">Room / Bed</th>
                  <th className="table-th text-right">Rent</th>
                  <th className="table-th">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {data.history.length === 0 ? (
                  <tr><td colSpan={6} className="text-center py-10 text-sm text-slate-400">No history events recorded.</td></tr>
                ) : (
                  data.history.map((h) => (
                    <tr key={h.id}>
                      <td className="table-td whitespace-nowrap">{formatDate(h.event_date)}</td>
                      <td className="table-td capitalize font-semibold">{h.event_type.replace('_', ' ')}</td>
                      <td className="table-td">
                        <Link to={`/customers/${h.customer_id}`} className="font-semibold hover:text-brand-600">{h.customer_name}</Link>
                        <div className="text-xs text-slate-500">{h.customer_code}</div>
                      </td>
                      <td className="table-td">{h.room_number_snapshot} / {h.bed_number_snapshot}</td>
                      <td className="table-td text-right">{formatCurrency(h.monthly_rent_snapshot)}</td>
                      <td className="table-td text-xs text-slate-500">{h.notes || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
