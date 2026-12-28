import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Search,
  BedDouble,
  Pencil,
  Trash2,
  ArrowRightLeft,
  Loader2,
  DoorOpen,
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
} from '../components/ui';
import { formatCurrency, todayISO } from '../utils/format';

const initialRoom = {
  room_number: '',
  floor_number: '1',
  room_type: 'Double Sharing',
  total_beds: '2',
  monthly_rent: '8500',
  amenities: 'Wi-Fi, Attached Bath, Wardrobe',
  notes: '',
};

export default function RoomsPage() {
  const toast = useToast();
  const [rooms, setRooms] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [occFilter, setOccFilter] = useState('all');

  const [roomModal, setRoomModal] = useState(false);
  const [editingRoom, setEditingRoom] = useState(null);
  const [roomForm, setRoomForm] = useState(initialRoom);

  const [allocModal, setAllocModal] = useState(false);
  const [allocForm, setAllocForm] = useState({ customer_id: '', room_id: '', bed_id: '', monthly_rent: '', transfer_date: todayISO(), notes: '' });

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (occFilter !== 'all') qs.set('occupancy', occFilter);
      if (search.trim()) qs.set('search', search.trim());
      const [rRes, cRes] = await Promise.all([
        api.get(`/api/rooms?${qs.toString()}`),
        api.get('/api/customers?status=active'),
      ]);
      setRooms(rRes);
      setCustomers(cRes);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(load, 180);
    return () => clearTimeout(t);
  }, [occFilter, search]);

  const openAddRoom = () => {
    setEditingRoom(null);
    setRoomForm(initialRoom);
    setRoomModal(true);
  };

  const openEditRoom = (r) => {
    setEditingRoom(r);
    setRoomForm({
      room_number: r.room_number,
      floor_number: String(r.floor_number),
      room_type: r.room_type,
      total_beds: String(r.total_beds),
      monthly_rent: String(r.monthly_rent),
      amenities: r.amenities || '',
      notes: r.notes || '',
    });
    setRoomModal(true);
  };

  const openAllocate = (room = null, bed = null) => {
    setAllocForm({
      customer_id: '',
      room_id: room ? String(room.id) : '',
      bed_id: bed ? String(bed.id) : '',
      monthly_rent: room ? String(room.monthly_rent) : '',
      transfer_date: todayISO(),
      notes: '',
    });
    setAllocModal(true);
  };

  const handleSaveRoom = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        room_number: roomForm.room_number.trim(),
        floor_number: Number(roomForm.floor_number),
        room_type: roomForm.room_type.trim(),
        total_beds: Number(roomForm.total_beds),
        monthly_rent: Number(roomForm.monthly_rent),
        amenities: roomForm.amenities.trim() || null,
        notes: roomForm.notes.trim() || null,
      };
      if (editingRoom) {
        await api.put(`/api/rooms/${editingRoom.id}`, payload);
        toast.success(`Room ${payload.room_number} updated.`);
      } else {
        await api.post('/api/rooms', payload);
        toast.success(`Room ${payload.room_number} created with ${payload.total_beds} bed(s).`);
      }
      setRoomModal(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAllocate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post('/api/rooms/allocate', {
        customer_id: Number(allocForm.customer_id),
        room_id: Number(allocForm.room_id),
        bed_id: Number(allocForm.bed_id),
        monthly_rent: allocForm.monthly_rent !== '' ? Number(allocForm.monthly_rent) : null,
        transfer_date: allocForm.transfer_date || todayISO(),
        notes: allocForm.notes.trim() || null,
      });
      toast.success('Room/bed allocated successfully.');
      setAllocModal(false);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoom = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await api.delete(`/api/rooms/${deleteTarget.id}`);
      toast.success(`Room ${deleteTarget.room_number} deleted.`);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const statusStyles = {
    available: {
      border: 'border-emerald-300/80 dark:border-emerald-800/80',
      badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
      dot: 'bg-emerald-500',
      label: 'Available',
    },
    partial: {
      border: 'border-amber-300/80 dark:border-amber-800/80',
      badge: 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
      dot: 'bg-amber-500',
      label: 'Partially Occupied',
    },
    full: {
      border: 'border-rose-300/80 dark:border-rose-800/80',
      badge: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
      dot: 'bg-rose-500',
      label: 'Fully Occupied',
    },
  };

  const allocRoomObj = rooms.find((r) => String(r.id) === String(allocForm.room_id));
  const allocFreeBeds = allocRoomObj ? allocRoomObj.beds.filter((b) => !b.is_occupied) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Room & Bed Management"
        subtitle="Visual occupancy map with double-allocation protection and instant bed transfers"
        actions={
          <>
            <button onClick={() => openAllocate()} className="btn-secondary">
              <ArrowRightLeft className="w-4 h-4" />
              Allocate / Transfer
            </button>
            <button onClick={openAddRoom} className="btn-primary">
              <Plus className="w-4 h-4" />
              Add Room
            </button>
          </>
        }
      />

      {/* Legend & Filters */}
      <div className="card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
          <span className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
            <span className="w-3 h-3 rounded-full bg-emerald-500" /> Green: Available
          </span>
          <span className="flex items-center gap-2 text-amber-700 dark:text-amber-300">
            <span className="w-3 h-3 rounded-full bg-amber-500" /> Yellow: Partially Occupied
          </span>
          <span className="flex items-center gap-2 text-rose-700 dark:text-rose-300">
            <span className="w-3 h-3 rounded-full bg-rose-500" /> Red: Fully Occupied
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              className="input pl-9 !py-2 w-56"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search room or amenity..."
            />
          </div>
          <select className="input !w-auto !py-2" value={occFilter} onChange={(e) => setOccFilter(e.target.value)}>
            <option value="all">All Statuses</option>
            <option value="available">Available (Green)</option>
            <option value="partial">Partially Occupied (Yellow)</option>
            <option value="full">Fully Occupied (Red)</option>
          </select>
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <Spinner label="Loading rooms & bed availability..." />
      ) : rooms.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={DoorOpen}
            title="No rooms configured"
            description="Create your first PG room to automatically generate trackable beds and prevent double allocation."
            action={
              <button onClick={openAddRoom} className="btn-primary">
                <Plus className="w-4 h-4" />
                Add First Room
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {rooms.map((r) => {
            const st = statusStyles[r.occupancy_status] || statusStyles.available;
            const pct = r.total_beds > 0 ? Math.round((r.occupied_beds / r.total_beds) * 100) : 0;
            return (
              <div key={r.id} className={`card border-2 ${st.border} p-5 flex flex-col gap-4 hover:shadow-soft transition-all`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <h3 className="text-xl font-extrabold text-slate-900 dark:text-white">Room {r.room_number}</h3>
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${st.badge}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                        {st.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      Floor {r.floor_number} · {r.room_type} · <strong className="text-slate-700 dark:text-slate-200">{formatCurrency(r.monthly_rent)}/mo</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button onClick={() => openEditRoom(r)} className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40" title="Edit Room">
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => setDeleteTarget(r)} className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40" title="Delete Room">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Capacity Bar */}
                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    <span>{r.occupied_beds} occupied / {r.total_beds} total beds</span>
                    <span className="font-bold">{r.available_beds} available</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${st.dot}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {/* Visual Bed Map */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {r.beds.map((bed) =>
                    bed.is_occupied ? (
                      <Link
                        key={bed.id}
                        to={`/customers/${bed.current_customer_id}`}
                        className="rounded-xl p-2.5 border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 hover:border-rose-400 transition-colors"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                          <BedDouble className="w-3.5 h-3.5" />
                          {bed.bed_number}
                        </div>
                        <p className="text-[11px] font-medium text-slate-700 dark:text-slate-300 truncate mt-1">
                          {bed.customer_name || 'Occupied'}
                        </p>
                      </Link>
                    ) : (
                      <button
                        key={bed.id}
                        type="button"
                        onClick={() => openAllocate(r, bed)}
                        className="rounded-xl p-2.5 border border-dashed border-emerald-300 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/30 text-left transition-colors"
                      >
                        <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                          <BedDouble className="w-3.5 h-3.5" />
                          {bed.bed_number}
                        </div>
                        <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 mt-1">
                          + Assign
                        </p>
                      </button>
                    )
                  )}
                </div>

                {r.amenities && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800 truncate">
                    {r.amenities}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Room Modal */}
      <Modal
        open={roomModal}
        onClose={() => setRoomModal(false)}
        title={editingRoom ? `Edit Room ${editingRoom.room_number}` : 'Add New Room'}
        size="md"
      >
        <form onSubmit={handleSaveRoom} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Room Number *</label>
              <input className="input" required value={roomForm.room_number} onChange={(e) => setRoomForm({ ...roomForm, room_number: e.target.value })} placeholder="e.g. 101" />
            </div>
            <div>
              <label className="label">Floor Number *</label>
              <input type="number" className="input" required value={roomForm.floor_number} onChange={(e) => setRoomForm({ ...roomForm, floor_number: e.target.value })} />
            </div>
            <div>
              <label className="label">Room Type *</label>
              <select className="input" value={roomForm.room_type} onChange={(e) => setRoomForm({ ...roomForm, room_type: e.target.value })}>
                <option value="Single">Single</option>
                <option value="Single AC">Single AC</option>
                <option value="Single Deluxe">Single Deluxe</option>
                <option value="Double Sharing">Double Sharing</option>
                <option value="Double Sharing AC">Double Sharing AC</option>
                <option value="Triple Sharing">Triple Sharing</option>
                <option value="Triple Sharing AC">Triple Sharing AC</option>
                <option value="Four Sharing">Four Sharing</option>
              </select>
            </div>
            <div>
              <label className="label">Total Bed Capacity *</label>
              <input type="number" min="1" max="20" required className="input" value={roomForm.total_beds} onChange={(e) => setRoomForm({ ...roomForm, total_beds: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Monthly Rent Per Bed (₹) *</label>
              <input type="number" min="0" step="0.01" required className="input" value={roomForm.monthly_rent} onChange={(e) => setRoomForm({ ...roomForm, monthly_rent: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Amenities</label>
              <input className="input" value={roomForm.amenities} onChange={(e) => setRoomForm({ ...roomForm, amenities: e.target.value })} placeholder="AC, Wi-Fi, Attached Bath, Balcony" />
            </div>
            <div className="sm:col-span-2">
              <label className="label">Notes</label>
              <textarea className="input" rows={2} value={roomForm.notes} onChange={(e) => setRoomForm({ ...roomForm, notes: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRoomModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editingRoom ? 'Save Changes' : 'Create Room'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Allocate / Transfer Modal */}
      <Modal
        open={allocModal}
        onClose={() => setAllocModal(false)}
        title="Allocate or Transfer Bed"
        subtitle="Automatically releases previous bed and prevents double allocation"
        size="md"
      >
        {rooms.length === 0 || rooms.every((r) => r.available_beds === 0) ? (
          <div className="space-y-4 py-2">
            <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm text-amber-800 dark:text-amber-200">
              {rooms.length === 0
                ? 'No rooms have been added yet. Create a room first to automatically generate beds (B1, B2, etc.) for allocation.'
                : 'All beds across all rooms are currently occupied. Add a new room or increase a room’s bed capacity.'}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAllocModal(false)} className="btn-secondary">Close</button>
              <button
                type="button"
                onClick={() => {
                  setAllocModal(false);
                  openAddRoom();
                }}
                className="btn-primary"
              >
                <Plus className="w-4 h-4" />
                Add New Room
              </button>
            </div>
          </div>
        ) : (
        <form onSubmit={handleAllocate} className="space-y-4">
          <div>
            <label className="label">Select Active Customer *</label>
            <select required className="input" value={allocForm.customer_id} onChange={(e) => setAllocForm({ ...allocForm, customer_id: e.target.value })}>
              <option value="">— Choose Customer —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.customer_code}) {c.room_number ? `[Currently: ${c.room_number}-${c.bed_number}]` : '[Unassigned]'}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="label">Target Room *</label>
              <select
                required
                className="input"
                value={allocForm.room_id}
                onChange={(e) => {
                  const r = rooms.find((item) => String(item.id) === e.target.value);
                  setAllocForm({ ...allocForm, room_id: e.target.value, bed_id: '', monthly_rent: r ? String(r.monthly_rent) : '' });
                }}
              >
                <option value="">— Select Room —</option>
                {rooms.filter((r) => r.available_beds > 0).map((r) => (
                  <option key={r.id} value={r.id}>Room {r.room_number} ({r.available_beds} available)</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Available Bed *</label>
              <select required className="input" value={allocForm.bed_id} onChange={(e) => setAllocForm({ ...allocForm, bed_id: e.target.value })} disabled={!allocForm.room_id}>
                <option value="">— Select Bed —</option>
                {allocFreeBeds.map((b) => (
                  <option key={b.id} value={b.id}>{b.bed_number}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Updated Monthly Rent (₹)</label>
              <input type="number" min="0" step="0.01" className="input" value={allocForm.monthly_rent} onChange={(e) => setAllocForm({ ...allocForm, monthly_rent: e.target.value })} />
            </div>
            <div>
              <label className="label">Effective Date *</label>
              <input type="date" required className="input" value={allocForm.transfer_date} onChange={(e) => setAllocForm({ ...allocForm, transfer_date: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">Notes</label>
            <input className="input" value={allocForm.notes} onChange={(e) => setAllocForm({ ...allocForm, notes: e.target.value })} placeholder="Reason for allocation or transfer" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAllocModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              Confirm Allocation
            </button>
          </div>
        </form>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteRoom}
        title="Delete Room?"
        message={deleteTarget ? `Delete Room ${deleteTarget.room_number}? Only rooms with zero occupied beds can be removed.` : ''}
        confirmLabel="Delete Room"
        loading={saving}
      />
    </div>
  );
}
