import React, { useEffect, useState } from 'react';
import {
  ShieldPlus,
  Plus,
  Search,
  Pencil,
  Trash2,
  Download,
  Upload,
  Lock,
  Loader2,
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
  StatusBadge,
} from '../components/ui';
import { formatDate, todayISO } from '../utils/format';

const initialForm = {
  customer_id: '',
  vaccine_name: '',
  vaccination_date: todayISO(),
  doses_taken: '1',
  next_dose_date: '',
  status: 'partially_vaccinated',
  notes: '',
};

export default function VaccinationsPage() {
  const toast = useToast();
  const [records, setRecords] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [certFile, setCertFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (search.trim()) qs.set('search', search.trim());
      const [vRes, cRes] = await Promise.all([
        api.get(`/api/vaccinations?${qs.toString()}`),
        api.get('/api/customers?status=all'),
      ]);
      setRecords(vRes);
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
  }, [statusFilter, search]);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...initialForm, vaccination_date: todayISO() });
    setCertFile(null);
    setModalOpen(true);
  };

  const openEdit = (v) => {
    setEditing(v);
    setForm({
      customer_id: String(v.customer_id),
      vaccine_name: v.vaccine_name,
      vaccination_date: v.vaccination_date,
      doses_taken: String(v.doses_taken),
      next_dose_date: v.next_dose_date || '',
      status: v.status,
      notes: v.notes || '',
    });
    setCertFile(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        vaccine_name: form.vaccine_name.trim(),
        vaccination_date: form.vaccination_date,
        doses_taken: Number(form.doses_taken || 1),
        next_dose_date: form.next_dose_date || null,
        status: form.status,
        notes: form.notes.trim() || null,
      };
      let saved;
      if (editing) {
        saved = await api.put(`/api/vaccinations/${editing.id}`, payload);
        toast.success('Vaccination record updated.');
      } else {
        saved = await api.post('/api/vaccinations', { ...payload, customer_id: Number(form.customer_id) });
        toast.success('Vaccination record added.');
      }
      if (certFile && saved?.id) {
        await api.upload(`/api/vaccinations/${saved.id}/certificate`, certFile);
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.delete(`/api/vaccinations/${deleteTarget.id}`);
      toast.success('Record deleted.');
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vaccination & Health Records"
        subtitle="Optional resident health records — private & strictly accessible only to authenticated admins"
        actions={
          <button onClick={openAdd} className="btn-primary">
            <Plus className="w-4 h-4" />
            Add Health Record
          </button>
        }
      />

      <div className="rounded-xl border border-brand-200 dark:border-brand-800/60 bg-brand-50/70 dark:bg-brand-950/30 px-4 py-3 flex items-center gap-3 text-xs font-medium text-brand-800 dark:text-brand-200">
        <Lock className="w-4 h-4 shrink-0" />
        <span>Privacy Notice: All vaccination certificates are stored outside public web roots and delivered exclusively through authenticated admin-only API endpoints.</span>
      </div>

      <div className="card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input className="input pl-10" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search customer name or vaccine..." />
        </div>
        <select className="input !w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All Statuses</option>
          <option value="partially_vaccinated">Partially Vaccinated</option>
          <option value="fully_vaccinated">Fully Vaccinated</option>
          <option value="booster_due">Booster Due</option>
          <option value="completed">Completed</option>
        </select>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading private health records..." />
        ) : records.length === 0 ? (
          <EmptyState
            icon={ShieldPlus}
            title="No vaccination records yet"
            description="Add optional vaccination records and upload certificates securely for authorized admin access."
            action={
              <button onClick={openAdd} className="btn-primary">
                <Plus className="w-4 h-4" />
                Add Record
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Customer</th>
                  <th className="table-th">Vaccine Name</th>
                  <th className="table-th">Vaccination Date</th>
                  <th className="table-th">Doses</th>
                  <th className="table-th">Next Dose Date</th>
                  <th className="table-th">Status</th>
                  <th className="table-th">Certificate</th>
                  <th className="table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {records.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="table-td">
                      <div className="font-semibold text-slate-900 dark:text-white">{v.customer_name}</div>
                      <div className="text-xs text-slate-500">{v.customer_code}{v.room_number ? ` · Room ${v.room_number}` : ''}</div>
                    </td>
                    <td className="table-td font-medium">{v.vaccine_name}</td>
                    <td className="table-td whitespace-nowrap">{formatDate(v.vaccination_date)}</td>
                    <td className="table-td">{v.doses_taken}</td>
                    <td className="table-td whitespace-nowrap">{formatDate(v.next_dose_date)}</td>
                    <td className="table-td"><StatusBadge status={v.status} /></td>
                    <td className="table-td">
                      {v.certificate_filename ? (
                        <button
                          onClick={() => api.download(`/api/vaccinations/${v.id}/certificate`, v.certificate_original_name || 'certificate').catch((e) => toast.error(e.message))}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                        >
                          <Download className="w-3.5 h-3.5" /> Download
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">None</span>
                      )}
                    </td>
                    <td className="table-td">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(v)} className="p-2 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40" title="Edit">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button onClick={() => setDeleteTarget(v)} className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40" title="Delete">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Vaccination Record' : 'Add Vaccination Record'} size="md">
        <form onSubmit={handleSubmit} className="space-y-4">
          {!editing && (
            <div>
              <label className="label">Customer *</label>
              <select required className="input" value={form.customer_id} onChange={(e) => setForm({ ...form, customer_id: e.target.value })}>
                <option value="">— Select Customer —</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>{c.full_name} ({c.customer_code})</option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="label">Vaccine Name *</label>
              <input className="input" required value={form.vaccine_name} onChange={(e) => setForm({ ...form, vaccine_name: e.target.value })} placeholder="e.g. Covishield, Influenza, Hepatitis B" />
            </div>
            <div>
              <label className="label">Vaccination Date *</label>
              <input type="date" required className="input" value={form.vaccination_date} onChange={(e) => setForm({ ...form, vaccination_date: e.target.value })} />
            </div>
            <div>
              <label className="label">Number of Doses *</label>
              <input type="number" min="1" max="20" required className="input" value={form.doses_taken} onChange={(e) => setForm({ ...form, doses_taken: e.target.value })} />
            </div>
            <div>
              <label className="label">Next Dose Date (Optional)</label>
              <input type="date" className="input" value={form.next_dose_date} onChange={(e) => setForm({ ...form, next_dose_date: e.target.value })} />
            </div>
            <div>
              <label className="label">Vaccination Status *</label>
              <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="partially_vaccinated">Partially Vaccinated</option>
                <option value="fully_vaccinated">Fully Vaccinated</option>
                <option value="booster_due">Booster Due</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label">Upload Certificate (Optional — PDF/JPG/PNG)</label>
            <label className="input flex items-center gap-2 cursor-pointer text-slate-500">
              <Upload className="w-4 h-4 shrink-0" />
              <span className="truncate text-xs">{certFile ? certFile.name : 'Choose certificate file (max 5MB)'}</span>
              <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => setCertFile(e.target.files?.[0] || null)} />
            </label>
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional medical remarks" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? 'Save Changes' : 'Save Record'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Vaccination Record?"
        message="Permanently delete this health record and its uploaded certificate file?"
        confirmLabel="Delete Record"
        loading={saving}
      />
    </div>
  );
}
