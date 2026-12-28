import React, { useEffect, useState } from 'react';
import { Database, Lock, Sparkles, Trash2, Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ConfirmDialog, PageHeader, Badge } from '../components/ui';

export default function SettingsPage() {
  const { admin } = useAuth();
  const toast = useToast();

  const [demoInfo, setDemoInfo] = useState(null);
  const [pwdForm, setPwdForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [pwdSaving, setPwdSaving] = useState(false);

  const [seedModal, setSeedModal] = useState(false);
  const [clearModal, setClearModal] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const loadDemoInfo = () => {
    api.get('/api/demo/status').then(setDemoInfo).catch(() => {});
  };

  useEffect(() => {
    loadDemoInfo();
  }, []);

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    if (pwdForm.new_password.length < 8) {
      toast.error('New password must be at least 8 characters.');
      return;
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      toast.error('New passwords do not match.');
      return;
    }
    setPwdSaving(true);
    try {
      await api.post('/api/auth/change-password', {
        current_password: pwdForm.current_password,
        new_password: pwdForm.new_password,
      });
      toast.success('Admin password updated successfully.');
      setPwdForm({ current_password: '', new_password: '', confirm_password: '' });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPwdSaving(false);
    }
  };

  const handleSeedDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await api.post('/api/demo/seed', {});
      toast.success(res.message);
      setSeedModal(false);
      loadDemoInfo();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setDemoBusy(true);
    try {
      const res = await api.delete('/api/demo/clear');
      toast.success(res.message);
      setClearModal(false);
      loadDemoInfo();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <PageHeader
        title="Settings & Security"
        subtitle="Manage administrator credentials, system status, and optional demo mode"
      />

      {/* Admin Info */}
      <div className="card p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-brand-400 flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Administrator Profile</h2>
            <p className="text-xs text-slate-500">Signed in with JWT session & bcrypt password hashing</p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
            <p className="text-xs text-slate-500">Full Name</p>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5">{admin?.full_name}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
            <p className="text-xs text-slate-500">Username</p>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5">@{admin?.username}</p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60">
            <p className="text-xs text-slate-500">Database Engine</p>
            <p className="font-semibold text-slate-900 dark:text-white mt-0.5 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-brand-500" />
              {demoInfo?.db_dialect || 'Loading...'}
            </p>
          </div>
        </div>
      </div>

      {/* Change Password */}
      <div className="card p-6">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">Change Admin Password</h2>
            <p className="text-xs text-slate-500">Passwords are salted and hashed with bcrypt</p>
          </div>
        </div>
        <form onSubmit={handlePasswordChange} className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="label">Current Password *</label>
            <input type="password" required className="input" value={pwdForm.current_password} onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })} />
          </div>
          <div>
            <label className="label">New Password *</label>
            <input type="password" required minLength={8} className="input" value={pwdForm.new_password} onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })} />
          </div>
          <div>
            <label className="label">Confirm New Password *</label>
            <input type="password" required minLength={8} className="input" value={pwdForm.confirm_password} onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })} />
          </div>
          <div className="sm:col-span-3 flex justify-end">
            <button type="submit" disabled={pwdSaving} className="btn-primary">
              {pwdSaving && <Loader2 className="w-4 h-4 animate-spin" />}
              Update Password
            </button>
          </div>
        </form>
      </div>

      {/* Optional Demo Mode */}
      <div className="card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Optional Demo Mode</h2>
                {demoInfo?.has_demo_data ? (
                  <Badge variant="amber" dot>Demo Active</Badge>
                ) : (
                  <Badge variant="slate">Off</Badge>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1 max-w-lg">
                Load sample rooms, customers, payments, and vaccination records solely for evaluation. Demo records are tagged separately and can be removed cleanly without affecting your real records.
              </p>
              {demoInfo?.has_demo_data && (
                <p className="text-xs font-medium text-amber-600 dark:text-amber-400 mt-1.5">
                  Currently loaded: {demoInfo.demo_rooms} demo room(s), {demoInfo.demo_customers} demo customer(s).
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            {!demoInfo?.has_demo_data ? (
              <button onClick={() => setSeedModal(true)} className="btn-primary">
                <Sparkles className="w-4 h-4" />
                Load Demo Data
              </button>
            ) : (
              <button onClick={() => setClearModal(true)} className="btn-danger">
                <Trash2 className="w-4 h-4" />
                Clear Demo Data
              </button>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={seedModal}
        onClose={() => setSeedModal(false)}
        onConfirm={handleSeedDemo}
        title="Load Optional Demo Data?"
        message="This will insert 6 sample rooms, 8 sample residents, 4 months of payment invoices/transactions, and sample vaccination records. You can delete them all in one click later."
        confirmLabel="Load Demo Data"
        danger={false}
        loading={demoBusy}
      />

      <ConfirmDialog
        open={clearModal}
        onClose={() => setClearModal(false)}
        onConfirm={handleClearDemo}
        title="Clear All Demo Data?"
        message="This will remove all records tagged as Demo Mode. Any real customers or rooms you added manually will remain untouched."
        confirmLabel="Clear Demo Data"
        loading={demoBusy}
      />
    </div>
  );
}
