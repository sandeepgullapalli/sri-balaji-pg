import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  UserPlus,
  Search,
  Eye,
  Pencil,
  Trash2,
  Users,
  Upload,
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
import { CustomerAvatar } from '../components/AuthImage';
import { formatCurrency, formatDate, todayISO } from '../utils/format';

const initialForm = {
  full_name: '',
  mobile: '',
  email: '',
  emergency_contact_name: '',
  emergency_contact_number: '',
  address: '',
  id_proof_type: 'Aadhaar',
  id_proof_number: '',
  joining_date: todayISO(),
  expected_checkout_date: '',
  room_id: '',
  bed_id: '',
  monthly_rent: '',
  security_deposit: '0',
  rent_due_day: '5',
  notes: '',
  generate_initial_rent: true,
};

export default function CustomersPage() {
  const toast = useToast();
  const [customers, setCustomers] = useState([]);
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('active');
  const [feeFilter, setFeeFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [photoFile, setPhotoFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  // Quick Add Room inline helper when registering a customer
  const [quickRoomOpen, setQuickRoomOpen] = useState(false);
  const [quickRoomForm, setQuickRoomForm] = useState({ room_number: '', floor_number: '1', room_type: 'Double Sharing', total_beds: '2', monthly_rent: '8500' });
  const [quickRoomSaving, setQuickRoomSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (feeFilter !== 'all') qs.set('fee_status', feeFilter);
      if (sortBy) qs.set('sort_by', sortBy);
      if (search.trim()) qs.set('search', search.trim());
      const [custRes, roomRes] = await Promise.all([
        api.get(`/api/customers?${qs.toString()}`),
        api.get('/api/rooms'),
      ]);
      setCustomers(custRes);
      setRooms(roomRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [statusFilter, feeFilter, sortBy, search]);

  const availableBedsForRoom = useMemo(() => {
    const r = rooms.find((item) => String(item.id) === String(form.room_id));
    if (!r) return [];
    return r.beds.filter((b) => !b.is_occupied || (editing && b.id === editing.bed_id));
  }, [rooms, form.room_id, editing]);

  const openAdd = () => {
    setEditing(null);
    setForm({ ...initialForm, joining_date: todayISO() });
    setPhotoFile(null);
    setModalOpen(true);
  };

  const openEdit = (c) => {
    setEditing(c);
    setForm({
      full_name: c.full_name || '',
      mobile: c.mobile || '',
      email: c.email || '',
      emergency_contact_name: c.emergency_contact_name || '',
      emergency_contact_number: c.emergency_contact_number || '',
      address: c.address || '',
      id_proof_type: c.id_proof_type || 'Aadhaar',
      id_proof_number: c.id_proof_number || '',
      joining_date: c.joining_date || todayISO(),
      expected_checkout_date: c.expected_checkout_date || '',
      room_id: c.room_id ? String(c.room_id) : '',
      bed_id: c.bed_id ? String(c.bed_id) : '',
      monthly_rent: String(c.monthly_rent ?? ''),
      security_deposit: String(c.security_deposit ?? '0'),
      rent_due_day: String(c.rent_due_day ?? '5'),
      notes: c.notes || '',
      generate_initial_rent: false,
    });
    setPhotoFile(null);
    setModalOpen(true);
  };

  const handleRoomChange = (roomId) => {
    const selected = rooms.find((r) => String(r.id) === String(roomId));
    setForm((prev) => ({
      ...prev,
      room_id: roomId,
      bed_id: '',
      monthly_rent: selected ? String(selected.monthly_rent) : prev.monthly_rent,
    }));
  };

  const handleQuickCreateRoom = async () => {
    if (!quickRoomForm.room_number.trim()) {
      toast.error('Please enter a room number (e.g. 101).');
      return;
    }
    setQuickRoomSaving(true);
    try {
      const created = await api.post('/api/rooms', {
        room_number: quickRoomForm.room_number.trim(),
        floor_number: Number(quickRoomForm.floor_number || 1),
        room_type: quickRoomForm.room_type,
        total_beds: Number(quickRoomForm.total_beds || 1),
        monthly_rent: Number(quickRoomForm.monthly_rent || 0),
      });
      const updatedRooms = await api.get('/api/rooms');
      setRooms(updatedRooms);
      const firstFreeBed = created.beds?.find((b) => !b.is_occupied);
      setForm((prev) => ({
        ...prev,
        room_id: String(created.id),
        bed_id: firstFreeBed ? String(firstFreeBed.id) : '',
        monthly_rent: String(created.monthly_rent),
      }));
      setQuickRoomOpen(false);
      setQuickRoomForm({ room_number: '', floor_number: '1', room_type: 'Double Sharing', total_beds: '2', monthly_rent: '8500' });
      toast.success(`Room ${created.room_number} created (${created.total_beds} bed(s)) and selected!`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setQuickRoomSaving(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (form.room_id && !form.bed_id) {
      toast.error('Please select an available bed for the chosen room.');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        full_name: form.full_name.trim(),
        mobile: form.mobile.trim(),
        email: form.email.trim() || null,
        emergency_contact_name: form.emergency_contact_name.trim() || null,
        emergency_contact_number: form.emergency_contact_number.trim(),
        address: form.address.trim(),
        id_proof_type: form.id_proof_type || null,
        id_proof_number: form.id_proof_number.trim() || null,
        joining_date: form.joining_date,
        expected_checkout_date: form.expected_checkout_date || null,
        room_id: form.room_id ? Number(form.room_id) : null,
        bed_id: form.bed_id ? Number(form.bed_id) : null,
        monthly_rent: form.monthly_rent !== '' ? Number(form.monthly_rent) : null,
        security_deposit: Number(form.security_deposit || 0),
        rent_due_day: Number(form.rent_due_day || 5),
        notes: form.notes.trim() || null,
      };
      let saved;
      if (editing) {
        saved = await api.put(`/api/customers/${editing.id}`, payload);
        toast.success(`Updated ${saved.full_name}.`);
      } else {
        saved = await api.post('/api/customers', { ...payload, generate_initial_rent: form.generate_initial_rent });
        toast.success(`Registered ${saved.full_name} (${saved.customer_code}).`);
      }
      if (photoFile && saved?.id) {
        await api.upload(`/api/customers/${saved.id}/photo`, photoFile);
      }
      setModalOpen(false);
      await load();
      window.dispatchEvent(new CustomEvent('staydesk:notifications-updated'));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/api/customers/${deleteTarget.id}`);
      toast.success(`Deleted ${deleteTarget.full_name}.`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Customer Management"
        subtitle="Manage active residents, former residents, room allocations, deposits, and payment statuses"
        actions={
          <button onClick={openAdd} className="btn-primary">
            <UserPlus className="w-4 h-4" />
            Add New Customer
          </button>
        }
      />

      {/* Filter Toolbar */}
      <div className="card p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            className="input pl-10"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, mobile, customer ID, or room number..."
          />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <select className="input !w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="active">Active Customers</option>
            <option value="former">Former Customers</option>
            <option value="all">All Customers</option>
          </select>
          <select className="input !w-auto" value={feeFilter} onChange={(e) => setFeeFilter(e.target.value)}>
            <option value="all">All Fee Statuses</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="partial">Partial</option>
            <option value="overdue">Overdue</option>
          </select>
          <select className="input !w-auto" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
            <option value="newest">Sort: Newest</option>
            <option value="name">Sort: Name (A-Z)</option>
            <option value="joining_date">Sort: Joining Date</option>
            <option value="room">Sort: Room No</option>
            <option value="rent">Sort: Monthly Rent</option>
            <option value="pending">Sort: Pending Balance</option>
          </select>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="card overflow-hidden">
        {loading ? (
          <Spinner label="Loading customers..." />
        ) : customers.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No customers found"
            description="Adjust your search/filters or register your first paying guest customer."
            action={
              <button onClick={openAdd} className="btn-primary">
                <UserPlus className="w-4 h-4" />
                Add Customer
              </button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr>
                  <th className="table-th">Customer</th>
                  <th className="table-th">Mobile & Emergency</th>
                  <th className="table-th">Room / Bed</th>
                  <th className="table-th">Joined</th>
                  <th className="table-th text-right">Rent / Deposit</th>
                  <th className="table-th">Fee Status</th>
                  <th className="table-th">Status</th>
                  <th className="table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="table-td">
                      <div className="flex items-center gap-3">
                        <CustomerAvatar customerId={c.id} name={c.full_name} hasPhoto={Boolean(c.photo_filename)} size="md" />
                        <div>
                          <Link to={`/customers/${c.id}`} className="font-semibold text-slate-900 dark:text-white hover:text-brand-600 dark:hover:text-brand-400">
                            {c.full_name}
                          </Link>
                          <div className="text-xs text-slate-500">{c.customer_code}</div>
                        </div>
                      </div>
                    </td>
                    <td className="table-td">
                      <div className="font-medium text-slate-800 dark:text-slate-200">{c.mobile}</div>
                      <div className="text-xs text-slate-500">Emg: {c.emergency_contact_number}</div>
                    </td>
                    <td className="table-td">
                      {c.room_number ? (
                        <span className="font-semibold text-slate-900 dark:text-white">
                          Room {c.room_number} · <span className="text-brand-600 dark:text-brand-400">{c.bed_number}</span>
                        </span>
                      ) : (
                        <span className="text-slate-400">Unassigned</span>
                      )}
                    </td>
                    <td className="table-td whitespace-nowrap">
                      <div>{formatDate(c.joining_date)}</div>
                      <div className="text-xs text-slate-500">{c.duration_days} day(s)</div>
                    </td>
                    <td className="table-td text-right whitespace-nowrap">
                      <div className="font-semibold text-slate-900 dark:text-white">{formatCurrency(c.monthly_rent)}</div>
                      <div className="text-xs text-slate-500">Dep: {formatCurrency(c.security_deposit)}</div>
                    </td>
                    <td className="table-td">
                      <StatusBadge status={c.fee_status} />
                      {c.pending_balance > 0 && (
                        <div className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-1">
                          Due: {formatCurrency(c.pending_balance)}
                        </div>
                      )}
                    </td>
                    <td className="table-td">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="table-td">
                      <div className="flex items-center justify-end gap-1">
                        <Link
                          to={`/customers/${c.id}`}
                          className="p-2 rounded-lg text-slate-500 hover:text-brand-600 hover:bg-brand-50 dark:hover:bg-brand-950/40"
                          title="View Profile"
                        >
                          <Eye className="w-4 h-4" />
                        </Link>
                        <button
                          onClick={() => openEdit(c)}
                          className="p-2 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                          title="Edit Customer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteTarget(c)}
                          className="p-2 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Delete Customer"
                        >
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

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Customer — ${editing.customer_code}` : 'Register New Customer'}
        subtitle="Preventing duplicate mobile numbers and double bed allocation automatically"
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Full Name *</label>
              <input className="input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Full legal name" />
            </div>
            <div>
              <label className="label">Mobile Number *</label>
              <input className="input" required value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} placeholder="+91 98765 43210" />
            </div>
            <div>
              <label className="label">Email (Optional)</label>
              <input type="email" className="input" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@example.com" />
            </div>
            <div>
              <label className="label">Emergency Contact Number *</label>
              <input className="input" required value={form.emergency_contact_number} onChange={(e) => setForm({ ...form, emergency_contact_number: e.target.value })} placeholder="+91 98765 00000" />
            </div>
            <div>
              <label className="label">Emergency Contact Name</label>
              <input className="input" value={form.emergency_contact_name} onChange={(e) => setForm({ ...form, emergency_contact_name: e.target.value })} placeholder="Parent / Guardian" />
            </div>
            <div>
              <label className="label">Customer Photo (Optional)</label>
              <label className="input flex items-center gap-2 cursor-pointer text-slate-500">
                <Upload className="w-4 h-4 shrink-0" />
                <span className="truncate text-xs">{photoFile ? photoFile.name : 'Choose JPG/PNG/WEBP (max 5MB)'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>

          <div>
            <label className="label">Permanent Address *</label>
            <textarea className="input" rows={2} required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="House/Street, City, State, PIN" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">ID Proof Type</label>
              <select className="input" value={form.id_proof_type} onChange={(e) => setForm({ ...form, id_proof_type: e.target.value })}>
                <option value="Aadhaar">Aadhaar</option>
                <option value="PAN">PAN Card</option>
                <option value="Passport">Passport</option>
                <option value="Driving License">Driving License</option>
                <option value="Voter ID">Voter ID</option>
              </select>
            </div>
            <div>
              <label className="label">ID Proof Number</label>
              <input className="input" value={form.id_proof_number} onChange={(e) => setForm({ ...form, id_proof_number: e.target.value })} placeholder="Optional reference" />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                Room Allocation & Billing
              </h3>
              {(!editing || editing.status === 'active') && (
                <button
                  type="button"
                  onClick={() => setQuickRoomOpen((v) => !v)}
                  className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                >
                  {quickRoomOpen ? 'Hide Quick Room Form' : '+ Quick Add Room'}
                </button>
              )}
            </div>

            {rooms.length === 0 && !quickRoomOpen && (
              <div className="mb-4 rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                  No rooms exist in the database yet, so room & bed lists are empty. Create your first room to allocate a bed.
                </p>
                <button
                  type="button"
                  onClick={() => setQuickRoomOpen(true)}
                  className="btn-primary !py-1.5 !px-3 !text-xs shrink-0"
                >
                  + Add First Room
                </button>
              </div>
            )}

            {quickRoomOpen && (
              <div className="mb-4 rounded-xl border border-brand-200 dark:border-brand-800/70 bg-brand-50/50 dark:bg-brand-950/25 p-4 space-y-3">
                <p className="text-xs font-bold text-brand-700 dark:text-brand-300">Quick Create Room (beds auto-generated as B1, B2...)</p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <input
                    className="input !py-2 !text-xs"
                    placeholder="Room # (101)"
                    value={quickRoomForm.room_number}
                    onChange={(e) => setQuickRoomForm({ ...quickRoomForm, room_number: e.target.value })}
                  />
                  <input
                    type="number"
                    className="input !py-2 !text-xs"
                    placeholder="Floor"
                    value={quickRoomForm.floor_number}
                    onChange={(e) => setQuickRoomForm({ ...quickRoomForm, floor_number: e.target.value })}
                  />
                  <select
                    className="input !py-2 !text-xs"
                    value={quickRoomForm.room_type}
                    onChange={(e) => setQuickRoomForm({ ...quickRoomForm, room_type: e.target.value })}
                  >
                    <option value="Single">Single</option>
                    <option value="Single AC">Single AC</option>
                    <option value="Double Sharing">Double Sharing</option>
                    <option value="Triple Sharing">Triple Sharing</option>
                  </select>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    className="input !py-2 !text-xs"
                    placeholder="Beds"
                    value={quickRoomForm.total_beds}
                    onChange={(e) => setQuickRoomForm({ ...quickRoomForm, total_beds: e.target.value })}
                  />
                  <input
                    type="number"
                    min="0"
                    className="input !py-2 !text-xs"
                    placeholder="Rent (₹)"
                    value={quickRoomForm.monthly_rent}
                    onChange={(e) => setQuickRoomForm({ ...quickRoomForm, monthly_rent: e.target.value })}
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setQuickRoomOpen(false)} className="btn-secondary !py-1.5 !px-3 !text-xs">Cancel</button>
                  <button type="button" onClick={handleQuickCreateRoom} disabled={quickRoomSaving} className="btn-primary !py-1.5 !px-3 !text-xs">
                    {quickRoomSaving ? 'Creating...' : 'Create & Select Room'}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="label">Room Number</label>
                <select className="input" value={form.room_id} onChange={(e) => handleRoomChange(e.target.value)} disabled={editing && editing.status === 'former'}>
                  <option value="">{rooms.length === 0 ? '— No rooms yet (click + Add First Room) —' : '— Unassigned —'}</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      Room {r.room_number} ({r.room_type}) — {r.available_beds} free
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Bed Number</label>
                <select className="input" value={form.bed_id} onChange={(e) => setForm({ ...form, bed_id: e.target.value })} disabled={!form.room_id || (editing && editing.status === 'former')}>
                  <option value="">
                    {!form.room_id
                      ? '— Select a room first —'
                      : availableBedsForRoom.length === 0
                        ? '— No free beds in this room —'
                        : '— Select Available Bed —'}
                  </option>
                  {availableBedsForRoom.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.bed_number} {b.is_occupied ? '(Current)' : '(Available)'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label">Monthly Rent (₹)</label>
                <input type="number" min="0" step="0.01" className="input" value={form.monthly_rent} onChange={(e) => setForm({ ...form, monthly_rent: e.target.value })} placeholder="Auto from room" />
              </div>
              <div>
                <label className="label">Security Deposit (₹)</label>
                <input type="number" min="0" step="0.01" className="input" value={form.security_deposit} onChange={(e) => setForm({ ...form, security_deposit: e.target.value })} />
              </div>
              <div>
                <label className="label">Joining Date *</label>
                <input type="date" required className="input" value={form.joining_date} onChange={(e) => setForm({ ...form, joining_date: e.target.value })} />
              </div>
              <div>
                <label className="label">Expected Checkout Date</label>
                <input type="date" className="input" value={form.expected_checkout_date} onChange={(e) => setForm({ ...form, expected_checkout_date: e.target.value })} />
              </div>
              <div>
                <label className="label">Monthly Due Day (1–28)</label>
                <input type="number" min="1" max="28" className="input" value={form.rent_due_day} onChange={(e) => setForm({ ...form, rent_due_day: e.target.value })} />
              </div>
            </div>
          </div>

          {!editing && (
            <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={form.generate_initial_rent}
                onChange={(e) => setForm({ ...form, generate_initial_rent: e.target.checked })}
                className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Auto-generate initial monthly rent invoice (marked Pending until confirmed payment)
            </label>
          )}

          <div>
            <label className="label">Notes</label>
            <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional preferences or remarks" />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? 'Save Changes' : 'Register Customer'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Customer Record?"
        message={
          deleteTarget
            ? `Permanently delete ${deleteTarget.full_name} (${deleteTarget.customer_code}), their payment history, and vaccination records? Any occupied bed will be released automatically.`
            : ''
        }
        confirmLabel="Delete Permanently"
        loading={deleting}
      />
    </div>
  );
}
