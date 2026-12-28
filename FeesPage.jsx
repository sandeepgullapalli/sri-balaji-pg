import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  IndianRupee,
  Plus,
  Search,
  Download,
  BellRing,
  CheckCircle2,
  CalendarPlus,
  Trash2,
  History,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import {
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  Spinner,
  StatCard,
  StatusBadge,
} from '../components/ui';
import { currentMonthYM, formatCurrency, formatDate, todayISO } from '../utils/format';

export default function FeesPage() {
  const toast = useToast();
  const [payments, setPayments] = useState([]);
  const [summary, setSummary] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [month, setMonth] = useState(currentMonthYM());
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({ customer_id: '', billing_month: currentMonthYM(), payment_type: 'rent', amount_due: '', due_date: todayISO(), notes: '' });

  const [recordTarget, setRecordTarget] = useState(null);
  const [recordForm, setRecordForm] = useState({ amount: '', payment_date: todayISO(), payment_method: 'UPI', transaction_reference: '', notes: '' });

  const [historyTarget, setHistoryTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (month) qs.set('billing_month', month);
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const [pRes, sRes, cRes] = await Promise.all([
        api.get(`/api/payments?${qs.toString()}`),
        api.get(`/api/payments/summary?billing_month=${month || currentMonthYM()}`),
        api.get('/api/customers?status=active'),
      ]);
      setPayments(pRes);
      setSummary(sRes);
      setCustomers(cRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [month, statusFilter, search]);

  const handleGenerateMonthly = async () => {
    setBusy(true);
    try {
      const res = await api.post('/api/payments/generate-monthly', { billing_month: month || currentMonthYM() });
      toast.success(res.message);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateInvoice = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/api/payments', {
        customer_id: Number(createForm.customer_id),
        billing_month: createForm.billing_month,
        payment_type: createForm.payment_type,
        amount_due: Number(createForm.amount_due),
        due_date: createForm.due_date,
        notes: createForm.notes.trim() || null,
      });
      toast.success('Pending invoice created (unpaid until confirmed payment is recorded).');
      setCreateOpen(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const openRecord = (p) => {
    setRecordTarget(p);
    setRecordForm({
      amount: String(p.pending_balance),
      payment_date: todayISO(),
      payment_method: 'UPI',
      transaction_reference: '',
      notes: '',
    });
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!recordTarget) return;
    setBusy(true);
    try {
      const res = await api.post(`/api/payments/${recordTarget.id}/record`, {
        amount: Number(recordForm.amount),
        payment_date: recordForm.payment_date,
        payment_method: recordForm.payment_method,
        transaction_reference: recordForm.transaction_reference.trim() || null,
        notes: recordForm.notes.trim() || null,
      });
      toast.success(`Confirmed payment recorded! Receipt: ${res.receipt_number}`);
      setRecordTarget(null);
      await load();
      window.dispatchEvent(new CustomEvent('staydesk:notifications-updated'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleReminder = async (p) => {
    try {
      const res = await api.post(`/api/payments/${p.id}/reminder`, {});
      toast.success(res.message);
      await load();
      window.dispatchEvent(new CustomEvent('staydesk:notifications-updated'));
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.delete(`/api/payments/${deleteTarget.id}`);
      toast.success('Unpaid invoice deleted.');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fee Management"
        subtitle="Track monthly rent, confirm real payments, detect overdue balances, and issue PDF receipts"
        actions={
          <>
            <button onClick={handleGenerateMonthly} disabled={busy} className="btn-secondary">
              <CalendarPlus className="w-4 h-4" />
              Generate Month Dues
            </button>
            <button onClick={() => setCreateOpen(true)} className="btn-primary">
              <Plus className="w-4 h-4" />
              New Invoice
            </button>
          </>
        }
      />

      {/* Monthly Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard title="Billed This Month" value={formatCurrency(summary.total_due)} subtitle={`${summary.total_invoices} invoice(s)`} icon={IndianRupee} tone="brand" />
          <StatCard title="Confirmed Collected" value={formatCurrency(summary.total_collected)} subtitle={`${summary.paid_count} paid · ${summary.partial_count} partial`} icon={CheckCircle2} tone="emerald" />
          <StatCard title="Pending Balance" value={formatCurrency(summary.total_pending)} subtitle={`${summary.pending_count} pending`} icon={BellRing} tone="amber" />
          <StatCard title="Overdue Amount" value={formatCurrency(summary.total_overdue)} subtitle={`${summary.overdue_count} overdue invoice(s)`} icon={AlertTriangle} tone="rose" />
        </div>
      )}

      {/* Filters */}
      <div className="card p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input className="input pl-10" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search resident name, mobile, room, or receipt #..." />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input type="month" className="input !w-auto" value={month} onChange={(e) => setMonth(e.target.value)} />
          <button type="button" onClick={() => setMonth('')} className="btn-secondary !py-2 text-xs">
            All Months
          </button>
          <select className="input !w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="paid">Paid</option>
            <option value="partial">Partial</option>
            <option value="pending">Pending</option>
            <option value="overdue">Overdue</option>
          </select>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading payment ledger..." />
        ) : payments.length === 0 ? (
          <EmptyState
            icon={IndianRupee}
            title="No payment invoices found"
            description="Generate monthly dues for active customers or create an individual invoice."
            action={
              <button onClick={handleGenerateMonthly} className="btn-primary">
                <CalendarPlus className="w-4 h-4" />
                Generate {month || currentMonthYM()} Dues
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Resident</th>
                  <th className="table-th">Month / Type</th>
                  <th className="table-th">Due Date</th>
                  <th className="table-th text-right">Due</th>
                  <th className="table-th text-right">Paid</th>
                  <th className="table-th text-right">Pending</th>
                  <th className="table-th">Method / Date</th>
                  <th className="table-th">Status</th>
                  <th className="table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {payments.map((p) => (
                  <tr key={p.id} className={p.status === 'overdue' ? 'bg-rose-50/40 dark:bg-rose-950/15' : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'}>
                    <td className="table-td">
                      <Link to={`/customers/${p.customer_id}`} className="font-semibold text-slate-900 dark:text-white hover:text-brand-600">
                        {p.customer_name}
                      </Link>
                      <div className="text-xs text-slate-500">{p.room_number ? `Room ${p.room_number}` : p.customer_code} · {p.customer_mobile}</div>
                    </td>
                    <td className="table-td">
                      <div className="font-semibold">{p.billing_month}</div>
                      <div className="text-xs text-slate-500 capitalize">{p.payment_type}</div>
                    </td>
                    <td className="table-td whitespace-nowrap">{formatDate(p.due_date)}</td>
                    <td className="table-td text-right font-medium">{formatCurrency(p.amount_due)}</td>
                    <td className="table-td text-right font-semibold text-emerald-600 dark:text-emerald-400">{formatCurrency(p.amount_paid)}</td>
                    <td className="table-td text-right font-bold text-slate-900 dark:text-white">{formatCurrency(p.pending_balance)}</td>
                    <td className="table-td whitespace-nowrap">
                      {p.payment_method ? (
                        <>
                          <div className="text-xs font-semibold">{p.payment_method}</div>
                          <div className="text-xs text-slate-500">{formatDate(p.payment_date)}</div>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">Unpaid</span>
                      )}
                    </td>
                    <td className="table-td"><StatusBadge status={p.status} /></td>
                    <td className="table-td">
                      <div className="flex items-center justify-end gap-1">
                        {p.pending_balance > 0 && (
                          <button
                            onClick={() => openRecord(p)}
                            className="btn-primary !py-1.5 !px-2.5 !text-xs"
                            title="Record Confirmed Payment"
                          >
                            Record Paid
                          </button>
                        )}
                        {p.transactions?.length > 0 && (
                          <button
                            onClick={() => setHistoryTarget(p)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/40"
                            title="Payment History"
                          >
                            <History className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => api.download(`/api/payments/${p.id}/receipt`, `receipt_${p.receipt_number || p.id}.pdf`).catch((e) => toast.error(e.message))}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                          title="Download PDF Receipt"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {p.pending_balance > 0 && (
                          <button
                            onClick={() => handleReminder(p)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                            title="Send Payment Reminder"
                          >
                            <BellRing className="w-4 h-4" />
                          </button>
                        )}
                        {!p.is_confirmed && (
                          <button
                            onClick={() => setDeleteTarget(p)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            title="Delete Unpaid Invoice"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Pending Invoice Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Fee Invoice" subtitle="Invoices are always created as Pending until a confirmed payment is recorded." size="md">
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div>
            <label className="label">Customer *</label>
            <select
              required
              className="input"
              value={createForm.customer_id}
              onChange={(e) => {
                const c = customers.find((x) => String(x.id) === e.target.value);
                setCreateForm({ ...createForm, customer_id: e.target.value, amount_due: c ? String(c.monthly_rent) : '' });
              }}
            >
              <option value="">Select Customer</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.full_name} ({c.room_number ? `Room ${c.room_number}` : c.customer_code})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Billing Month *</label>
              <input type="month" required className="input" value={createForm.billing_month} onChange={(e) => setCreateForm({ ...createForm, billing_month: e.target.value })} />
            </div>
            <div>
              <label className="label">Fee Type *</label>
              <select className="input" value={createForm.payment_type} onChange={(e) => setCreateForm({ ...createForm, payment_type: e.target.value })}>
                <option value="rent">Monthly Rent</option>
                <option value="deposit">Security Deposit</option>
                <option value="maintenance">Maintenance</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div>
              <label className="label">Amount Due (₹) *</label>
              <input type="number" min="1" step="0.01" required className="input" value={createForm.amount_due} onChange={(e) => setCreateForm({ ...createForm, amount_due: e.target.value })} />
            </div>
            <div>
              <label className="label">Due Date *</label>
              <input type="date" required className="input" value={createForm.due_date} onChange={(e) => setCreateForm({ ...createForm, due_date: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Notes</label>
            <input className="input" value={createForm.notes} onChange={(e) => setCreateForm({ ...createForm, notes: e.target.value })} placeholder="Optional billing note" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={busy} className="btn-primary">{busy && <Loader2 className="w-4 h-4 animate-spin" />}Create Invoice</button>
          </div>
        </form>
      </Modal>

      {/* Record Confirmed Payment Modal */}
      <Modal
        open={Boolean(recordTarget)}
        onClose={() => setRecordTarget(null)}
        title="Record Confirmed Payment"
        subtitle={recordTarget ? `${recordTarget.customer_name} · ${recordTarget.billing_month} · Pending: ${formatCurrency(recordTarget.pending_balance)}` : ''}
        size="md"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-3 text-xs text-amber-800 dark:text-amber-200">
            Only record a payment after funds have been verified. Digital payments (UPI / Bank Transfer) require a transaction reference.
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Confirmed Amount (₹) *</label>
              <input
                type="number"
                min="0.01"
                max={recordTarget?.pending_balance || undefined}
                step="0.01"
                required
                className="input"
                value={recordForm.amount}
                onChange={(e) => setRecordForm({ ...recordForm, amount: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Payment Date *</label>
              <input type="date" required className="input" value={recordForm.payment_date} onChange={(e) => setRecordForm({ ...recordForm, payment_date: e.target.value })} />
            </div>
            <div>
              <label className="label">Payment Method *</label>
              <select className="input" value={recordForm.payment_method} onChange={(e) => setRecordForm({ ...recordForm, payment_method: e.target.value })}>
                <option value="UPI">UPI</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Cash">Cash</option>
              </select>
            </div>
            <div>
              <label className="label">
                Transaction Ref {recordForm.payment_method !== 'Cash' ? '*' : '(Optional)'}
              </label>
              <input
                className="input"
                required={recordForm.payment_method !== 'Cash'}
                value={recordForm.transaction_reference}
                onChange={(e) => setRecordForm({ ...recordForm, transaction_reference: e.target.value })}
                placeholder={recordForm.payment_method === 'Cash' ? 'Cash receipt note' : 'UTR / UPI Ref No'}
              />
            </div>
          </div>
          <div>
            <label className="label">Notes</label>
            <input className="input" value={recordForm.notes} onChange={(e) => setRecordForm({ ...recordForm, notes: e.target.value })} placeholder="Confirmed by admin" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRecordTarget(null)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={busy} className="btn-primary">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              Confirm & Generate Receipt
            </button>
          </div>
        </form>
      </Modal>

      {/* Transaction History Modal */}
      <Modal
        open={Boolean(historyTarget)}
        onClose={() => setHistoryTarget(null)}
        title="Confirmed Payment History"
        subtitle={historyTarget ? `${historyTarget.customer_name} · ${historyTarget.billing_month}` : ''}
        size="md"
      >
        <div className="space-y-3">
          {historyTarget?.transactions?.map((tx) => (
            <div key={tx.id} className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{tx.receipt_number}</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {formatDate(tx.payment_date)} · {tx.payment_method} {tx.transaction_reference ? `· Ref: ${tx.transaction_reference}` : ''}
                </div>
              </div>
              <div className="text-sm font-extrabold text-emerald-600 dark:text-emerald-400">
                {formatCurrency(tx.amount)}
              </div>
            </div>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Unpaid Invoice?"
        message="Only invoices with zero confirmed payments can be deleted. Proceed?"
        confirmLabel="Delete Invoice"
        loading={busy}
      />
    </div>
  );
}
