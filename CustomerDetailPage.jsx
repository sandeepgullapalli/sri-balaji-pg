import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Phone,
  Mail,
  MapPin,
  BedDouble,
  Calendar,
  LogOut,
  RotateCcw,
  Download,
  ShieldPlus,
  Trash2,
  Upload,
  ArrowRightLeft,
} from 'lucide-react';
import { api } from '../api/client';
import { useToast } from '../context/ToastContext';
import {
  ConfirmDialog,
  ErrorBanner,
  Modal,
  Spinner,
  StatusBadge,
} from '../components/ui';
import { CustomerAvatar } from '../components/AuthImage';
import { formatCurrency, formatDate, todayISO } from '../utils/format';

export default function CustomerDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [detail, setDetail] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutDate, setCheckoutDate] = useState(todayISO());
  const [checkoutNotes, setCheckoutNotes] = useState('');

  const [rejoinOpen, setRejoinOpen] = useState(false);
  const [rejoinForm, setRejoinForm] = useState({ joining_date: todayISO(), expected_checkout_date: '', room_id: '', bed_id: '', monthly_rent: '', security_deposit: '' });

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({ room_id: '', bed_id: '', monthly_rent: '' });

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [d, r] = await Promise.all([
        api.get(`/api/customers/${id}`),
        api.get('/api/rooms'),
      ]);
      setDetail(d);
      setRooms(r);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [id]);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await api.upload(`/api/customers/${id}/photo`, file);
      toast.success('Profile photo updated.');
      await load();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const handleCheckout = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/api/customers/${id}/checkout`, {
        actual_checkout_date: checkoutDate,
        notes: checkoutNotes.trim() || null,
      });
      toast.success('Customer checked out and bed released.');
      setCheckoutOpen(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRejoin = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/api/customers/${id}/rejoin`, {
        joining_date: rejoinForm.joining_date,
        expected_checkout_date: rejoinForm.expected_checkout_date || null,
        room_id: Number(rejoinForm.room_id),
        bed_id: Number(rejoinForm.bed_id),
        monthly_rent: rejoinForm.monthly_rent ? Number(rejoinForm.monthly_rent) : null,
        security_deposit: rejoinForm.security_deposit ? Number(rejoinForm.security_deposit) : null,
      });
      toast.success('Customer rejoined and bed allocated.');
      setRejoinOpen(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAssignBed = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post('/api/rooms/allocate', {
        customer_id: Number(id),
        room_id: Number(assignForm.room_id),
        bed_id: Number(assignForm.bed_id),
        monthly_rent: assignForm.monthly_rent !== '' ? Number(assignForm.monthly_rent) : null,
        transfer_date: todayISO(),
      });
      toast.success('Room and bed assigned successfully.');
      setAssignOpen(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    setBusy(true);
    try {
      await api.delete(`/api/customers/${id}`);
      toast.success('Customer deleted.');
      navigate('/customers');
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  };

  if (loading) return <Spinner label="Loading customer profile..." />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!detail) return null;

  const { customer: c, stay_history, payments, vaccinations } = detail;
  const selectedRejoinRoom = rooms.find((r) => String(r.id) === String(rejoinForm.room_id));
  const freeBeds = selectedRejoinRoom ? selectedRejoinRoom.beds.filter((b) => !b.is_occupied) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/customers" className="btn-secondary !py-2">
          <ArrowLeft className="w-4 h-4" />
          Back to Customers
        </Link>
        <div className="flex flex-wrap gap-2">
          {c.status === 'active' ? (
            <>
              <button
                onClick={() => {
                  setAssignForm({ room_id: '', bed_id: '', monthly_rent: String(c.monthly_rent || '') });
                  setAssignOpen(true);
                }}
                className="btn-primary"
              >
                <ArrowRightLeft className="w-4 h-4" />
                {c.room_number ? 'Transfer Bed' : 'Assign Room & Bed'}
              </button>
              <button onClick={() => setCheckoutOpen(true)} className="btn-secondary text-amber-600 dark:text-amber-400">
                <LogOut className="w-4 h-4" />
                Check Out
              </button>
            </>
          ) : (
            <button onClick={() => setRejoinOpen(true)} className="btn-primary">
              <RotateCcw className="w-4 h-4" />
              Rejoin Resident
            </button>
          )}
          <button onClick={() => setDeleteOpen(true)} className="btn-danger">
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
        </div>
      </div>

      {/* Profile Header Card */}
      <div className="card p-6">
        <div className="flex flex-col md:flex-row gap-6 items-start">
          <div className="relative group">
            <CustomerAvatar customerId={c.id} name={c.full_name} hasPhoto={Boolean(c.photo_filename)} size="xl" />
            <label className="absolute -bottom-2 -right-2 p-2 rounded-xl bg-brand-600 text-white shadow cursor-pointer hover:bg-brand-700" title="Upload Photo">
              <Upload className="w-3.5 h-3.5" />
              <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handlePhotoUpload} />
            </label>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{c.full_name}</h1>
              <StatusBadge status={c.status} />
              <StatusBadge status={c.fee_status} />
            </div>
            <p className="text-sm font-medium text-slate-500 mt-0.5">{c.customer_code}</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-5">
              <div className="flex items-start gap-2.5 text-sm">
                <Phone className="w-4 h-4 text-brand-500 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs text-slate-400">Mobile / Emergency</div>
                  <div className="font-semibold text-slate-900 dark:text-white">{c.mobile}</div>
                  <div className="text-xs text-slate-500">{c.emergency_contact_name ? `${c.emergency_contact_name}: ` : ''}{c.emergency_contact_number}</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 text-sm">
                <BedDouble className="w-4 h-4 text-brand-500 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs text-slate-400">Room Allocation</div>
                  <div className="font-semibold text-slate-900 dark:text-white">
                    {c.room_number ? `Room ${c.room_number} · ${c.bed_number}` : 'Unassigned'}
                  </div>
                  <div className="text-xs text-slate-500">Rent: {formatCurrency(c.monthly_rent)} · Dep: {formatCurrency(c.security_deposit)}</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 text-sm">
                <Calendar className="w-4 h-4 text-brand-500 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs text-slate-400">Stay Duration</div>
                  <div className="font-semibold text-slate-900 dark:text-white">{c.duration_days} day(s)</div>
                  <div className="text-xs text-slate-500">Joined {formatDate(c.joining_date)}</div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 text-sm">
                <Mail className="w-4 h-4 text-brand-500 mt-0.5 shrink-0" />
                <div>
                  <div className="text-xs text-slate-400">Pending Balance</div>
                  <div className={`font-bold ${c.pending_balance > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {formatCurrency(c.pending_balance)}
                  </div>
                  <div className="text-xs text-slate-500">{c.email || 'No email added'}</div>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-2.5 mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300">
              <MapPin className="w-4 h-4 text-slate-400 mt-0.5 shrink-0" />
              <span>{c.address}</span>
            </div>
            {(c.id_proof_type || c.expected_checkout_date || c.actual_checkout_date) && (
              <div className="flex flex-wrap gap-x-6 gap-y-1 mt-2 text-xs text-slate-500">
                {c.id_proof_type && <span>ID: {c.id_proof_type} {c.id_proof_number ? `(${c.id_proof_number})` : ''}</span>}
                {c.expected_checkout_date && <span>Expected Checkout: {formatDate(c.expected_checkout_date)}</span>}
                {c.actual_checkout_date && <span>Actual Checkout: {formatDate(c.actual_checkout_date)}</span>}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Payments & Stay History */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Payment History</h2>
            <Link to="/fees" className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline">Manage Fees</Link>
          </div>
          {payments.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">No payment invoices recorded.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className="table-th">Month</th>
                    <th className="table-th text-right">Due</th>
                    <th className="table-th text-right">Paid</th>
                    <th className="table-th">Status</th>
                    <th className="table-th text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="table-td">
                        <div className="font-semibold">{p.billing_month}</div>
                        <div className="text-xs text-slate-500 capitalize">{p.payment_type}</div>
                      </td>
                      <td className="table-td text-right">{formatCurrency(p.amount_due)}</td>
                      <td className="table-td text-right font-medium text-emerald-600 dark:text-emerald-400">{formatCurrency(p.amount_paid)}</td>
                      <td className="table-td"><StatusBadge status={p.status} /></td>
                      <td className="table-td text-right">
                        <button
                          onClick={() => api.download(`/api/payments/${p.id}/receipt`, `receipt_${p.id}.pdf`).catch((e) => toast.error(e.message))}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/40"
                          title="Download Receipt PDF"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Stay & Room History</h2>
          </div>
          {stay_history.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-8">No history events yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {stay_history.map((h) => (
                <div key={h.id} className="px-5 py-3.5 flex items-start justify-between gap-4">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-white capitalize">
                      {h.event_type.replace('_', ' ')} — Room {h.room_number_snapshot} ({h.bed_number_snapshot})
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">{h.notes || 'Recorded event'}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">{formatDate(h.event_date)}</div>
                    <div className="text-[11px] text-slate-400">{formatCurrency(h.monthly_rent_snapshot)}/mo</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Private Vaccination Records */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldPlus className="w-4 h-4 text-brand-600" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Private Vaccination Records (Admin Only)</h2>
          </div>
          <Link to="/vaccinations" className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline">Manage Health Records</Link>
        </div>
        {vaccinations.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-8">No optional vaccination records added.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Vaccine</th>
                  <th className="table-th">Date</th>
                  <th className="table-th">Doses</th>
                  <th className="table-th">Next Dose</th>
                  <th className="table-th">Status</th>
                  <th className="table-th text-right">Certificate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {vaccinations.map((v) => (
                  <tr key={v.id}>
                    <td className="table-td font-semibold">{v.vaccine_name}</td>
                    <td className="table-td">{formatDate(v.vaccination_date)}</td>
                    <td className="table-td">{v.doses_taken}</td>
                    <td className="table-td">{formatDate(v.next_dose_date)}</td>
                    <td className="table-td"><StatusBadge status={v.status} /></td>
                    <td className="table-td text-right">
                      {v.certificate_filename ? (
                        <button
                          onClick={() => api.download(`/api/vaccinations/${v.id}/certificate`, v.certificate_original_name || 'certificate').catch((e) => toast.error(e.message))}
                          className="text-xs font-semibold text-brand-600 hover:underline inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" /> Download
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">None</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Checkout Modal */}
      <Modal open={checkoutOpen} onClose={() => setCheckoutOpen(false)} title="Check Out Customer" size="sm">
        <form onSubmit={handleCheckout} className="space-y-4">
          <p className="text-sm text-slate-500">Checking out <strong>{c.full_name}</strong> will automatically release their bed and mark them as a former customer.</p>
          <div>
            <label className="label">Actual Checkout Date *</label>
            <input type="date" required className="input" value={checkoutDate} onChange={(e) => setCheckoutDate(e.target.value)} />
          </div>
          <div>
            <label className="label">Notes</label>
            <textarea className="input" rows={2} value={checkoutNotes} onChange={(e) => setCheckoutNotes(e.target.value)} placeholder="Deposit settled / reason" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCheckoutOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={busy} className="btn-danger">{busy ? 'Processing...' : 'Confirm Check Out'}</button>
          </div>
        </form>
      </Modal>

      {/* Rejoin Modal */}
      <Modal open={rejoinOpen} onClose={() => setRejoinOpen(false)} title="Rejoin Former Customer" size="md">
        <form onSubmit={handleRejoin} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Room *</label>
              <select
                required
                className="input"
                value={rejoinForm.room_id}
                onChange={(e) => {
                  const r = rooms.find((item) => String(item.id) === e.target.value);
                  setRejoinForm({ ...rejoinForm, room_id: e.target.value, bed_id: '', monthly_rent: r ? String(r.monthly_rent) : '' });
                }}
              >
                <option value="">Select Room</option>
                {rooms.filter((r) => r.available_beds > 0).map((r) => (
                  <option key={r.id} value={r.id}>Room {r.room_number} ({r.available_beds} free)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Available Bed *</label>
              <select required className="input" value={rejoinForm.bed_id} onChange={(e) => setRejoinForm({ ...rejoinForm, bed_id: e.target.value })} disabled={!rejoinForm.room_id}>
                <option value="">Select Bed</option>
                {freeBeds.map((b) => (
                  <option key={b.id} value={b.id}>{b.bed_number}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">New Joining Date *</label>
              <input type="date" required className="input" value={rejoinForm.joining_date} onChange={(e) => setRejoinForm({ ...rejoinForm, joining_date: e.target.value })} />
            </div>
            <div>
              <label className="label">Expected Checkout</label>
              <input type="date" className="input" value={rejoinForm.expected_checkout_date} onChange={(e) => setRejoinForm({ ...rejoinForm, expected_checkout_date: e.target.value })} />
            </div>
            <div>
              <label className="label">Monthly Rent (₹)</label>
              <input type="number" min="0" className="input" value={rejoinForm.monthly_rent} onChange={(e) => setRejoinForm({ ...rejoinForm, monthly_rent: e.target.value })} />
            </div>
            <div>
              <label className="label">Security Deposit (₹)</label>
              <input type="number" min="0" className="input" value={rejoinForm.security_deposit} onChange={(e) => setRejoinForm({ ...rejoinForm, security_deposit: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRejoinOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={busy} className="btn-primary">{busy ? 'Saving...' : 'Rejoin & Allocate'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
        title="Delete Customer?"
        message={`Permanently delete ${c.full_name} and all linked history? This cannot be undone.`}
        confirmLabel="Delete Permanently"
        loading={busy}
      />

      {/* Assign / Transfer Bed Modal */}
      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title={c.room_number ? 'Transfer Room / Bed' : 'Assign Room & Bed'} size="md">
        {rooms.length === 0 || rooms.every((r) => r.available_beds === 0) ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-800 dark:text-amber-200">
              No rooms with available beds exist yet. Please create a room first under <strong>Rooms & Beds</strong>.
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignOpen(false)} className="btn-secondary">Close</button>
              <Link to="/rooms" className="btn-primary">Go to Rooms & Beds</Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleAssignBed} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Room *</label>
                <select
                  required
                  className="input"
                  value={assignForm.room_id}
                  onChange={(e) => {
                    const r = rooms.find((item) => String(item.id) === e.target.value);
                    setAssignForm({ room_id: e.target.value, bed_id: '', monthly_rent: r ? String(r.monthly_rent) : '' });
                  }}
                >
                  <option value="">— Select Room —</option>
                  {rooms.filter((r) => r.available_beds > 0).map((r) => (
                    <option key={r.id} value={r.id}>Room {r.room_number} ({r.available_beds} free)</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Available Bed *</label>
                <select
                  required
                  className="input"
                  value={assignForm.bed_id}
                  onChange={(e) => setAssignForm({ ...assignForm, bed_id: e.target.value })}
                  disabled={!assignForm.room_id}
                >
                  <option value="">— Select Bed —</option>
                  {(rooms.find((r) => String(r.id) === String(assignForm.room_id))?.beds || [])
                    .filter((b) => !b.is_occupied)
                    .map((b) => (
                      <option key={b.id} value={b.id}>{b.bed_number}</option>
                    ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="label">Monthly Rent (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  className="input"
                  value={assignForm.monthly_rent}
                  onChange={(e) => setAssignForm({ ...assignForm, monthly_rent: e.target.value })}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setAssignOpen(false)} className="btn-secondary">Cancel</button>
              <button type="submit" disabled={busy} className="btn-primary">{busy ? 'Saving...' : 'Confirm Assignment'}</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
