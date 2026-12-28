import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  RefreshCw,
  Trash2,
  AlertCircle,
  CalendarClock,
  UserPlus,
  ShieldPlus,
  Clock,
} from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Badge, EmptyState, ErrorBanner, PageHeader, Spinner } from '../components/ui';
import { formatDate } from '../utils/format';

export default function NotificationsPage() {
  const toast = useToast();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (typeFilter !== 'all') qs.set('type', typeFilter);
      if (unreadOnly) qs.set('unread_only', 'true');
      const res = await api.get(`/api/notifications?${qs.toString()}`);
      setItems(res);
      window.dispatchEvent(new CustomEvent('staydesk:notifications-updated'));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [typeFilter, unreadOnly]);

  const handleRefresh = async () => {
    try {
      const res = await api.post('/api/notifications/refresh', {});
      toast.success(res.message);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleRead = async (id) => {
    try {
      await api.post(`/api/notifications/${id}/read`, {});
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleReadAll = async () => {
    try {
      await api.post('/api/notifications/read-all', {});
      toast.success('All notifications marked as read.');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async (id) => {
    try {
      await api.delete(`/api/notifications/${id}`);
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const iconMap = {
    fee_overdue: { icon: AlertCircle, cls: 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400' },
    fee_due: { icon: Clock, cls: 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400' },
    new_customer: { icon: UserPlus, cls: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400' },
    upcoming_checkout: { icon: CalendarClock, cls: 'bg-sky-100 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400' },
    vaccine_due: { icon: ShieldPlus, cls: 'bg-violet-100 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400' },
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications Center"
        subtitle="Automated alerts for overdue fees, upcoming dues, checkouts, registrations, and vaccine doses"
        actions={
          <>
            <button onClick={handleRefresh} className="btn-secondary">
              <RefreshCw className="w-4 h-4" />
              Scan for Alerts
            </button>
            <button onClick={handleReadAll} className="btn-primary">
              <CheckCheck className="w-4 h-4" />
              Mark All Read
            </button>
          </>
        }
      />

      <div className="card p-4 flex flex-wrap items-center justify-between gap-3">
        <select className="input !w-auto" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
          <option value="all">All Alert Types</option>
          <option value="fee_overdue">Overdue Payments</option>
          <option value="fee_due">Upcoming Fee Dues</option>
          <option value="new_customer">New Registrations</option>
          <option value="upcoming_checkout">Upcoming Checkouts</option>
          <option value="vaccine_due">Upcoming Vaccine Doses</option>
        </select>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} className="rounded text-brand-600" />
          Show unread only
        </label>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="card divide-y divide-slate-100 dark:divide-slate-800/70">
        {loading ? (
          <Spinner label="Loading notifications..." />
        ) : items.length === 0 ? (
          <EmptyState icon={Bell} title="You're all caught up!" description="No matching notifications right now. Click 'Scan for Alerts' to check for new dues or upcoming checkouts." />
        ) : (
          items.map((n) => {
            const meta = iconMap[n.type] || { icon: Bell, cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300' };
            const Icon = meta.icon;
            return (
              <div
                key={n.id}
                className={`p-4 sm:p-5 flex items-start gap-4 transition-colors ${
                  !n.is_read ? 'bg-brand-50/40 dark:bg-brand-950/15' : ''
                }`}
              >
                <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${meta.cls}`}>
                  <Icon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{n.title}</h3>
                    {!n.is_read && <Badge variant="brand">New</Badge>}
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{n.message}</p>
                  <p className="text-xs text-slate-400 mt-1.5">{formatDate(n.created_at)}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!n.is_read && (
                    <button onClick={() => handleRead(n.id)} className="btn-secondary !py-1.5 !px-2.5 !text-xs">
                      Mark Read
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(n.id)}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    title="Delete Notification"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
