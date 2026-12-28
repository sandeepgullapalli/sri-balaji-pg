import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, Lock, User, ShieldCheck, Moon, Sun, Eye, EyeOff, ArrowRight, Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

export default function LoginPage() {
  const { setupRequired, login, setup } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (setupRequired) {
      if (password.length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }
    setSubmitting(true);
    try {
      if (setupRequired) {
        await setup({
          username: username.trim(),
          full_name: fullName.trim(),
          email: email.trim() || null,
          password,
        });
        toast.success('Admin account created! Welcome to Sri Balaji PG.');
      } else {
        await login(username.trim(), password);
        toast.success('Signed in successfully.');
      }
      navigate('/');
    } catch (err) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#090d16] relative">
      <button
        onClick={toggleTheme}
        className="absolute top-5 right-5 z-20 p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 shadow-sm transition-colors"
        aria-label="Toggle theme"
      >
        {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
      </button>

      {/* Left Brand Showcase */}
      <div className="hidden lg:flex lg:w-1/2 relative overflow-hidden bg-gradient-to-br from-brand-700 via-brand-600 to-violet-700 p-12 flex-col justify-between text-white">
        <div className="absolute -top-24 -left-24 w-96 h-96 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 w-96 h-96 rounded-full bg-violet-400/20 blur-3xl" />

        <div className="relative flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center border border-white/25">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <div className="text-xl font-extrabold tracking-tight">Sri Balaji PG</div>
            <div className="text-xs text-brand-100 uppercase tracking-widest">PG Management Platform</div>
          </div>
        </div>

        <div className="relative space-y-6 max-w-lg">
          <h1 className="text-4xl font-extrabold leading-tight tracking-tight">
            Manage every bed, tenant, fee, and report from one secure dashboard.
          </h1>
          <p className="text-brand-100 text-base leading-relaxed">
            Built for paying guest operators who need reliable room occupancy tracking, verified fee collection, PDF receipts, private health records, and automated alerts.
          </p>
          <div className="grid grid-cols-2 gap-4 pt-2">
            {[
              ['Zero Double Booking', 'Enforced bed-level locking'],
              ['Verified Receipts', 'Confirmed payments only'],
              ['Admin-Only Privacy', 'JWT + bcrypt protection'],
              ['Instant Exports', 'CSV, Excel & PDF reports'],
            ].map(([title, sub]) => (
              <div key={title} className="rounded-xl bg-white/10 backdrop-blur-sm border border-white/15 p-3.5">
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-xs text-brand-100 mt-0.5">{sub}</p>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-brand-100/80">
          Sri Balaji PG Management System · Secure Administrator Access
        </p>
      </div>

      {/* Right Auth Form */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md animate-fade-in">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-600 to-violet-600 flex items-center justify-center text-white shadow-glow">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">Sri Balaji PG</div>
              <div className="text-[11px] uppercase tracking-widest text-slate-400">PG Management</div>
            </div>
          </div>

          <div className="card p-7 sm:p-8 shadow-soft">
            <div className="flex items-center gap-2.5 text-brand-600 dark:text-brand-400 mb-3">
              <ShieldCheck className="w-5 h-5" />
              <span className="text-xs font-bold uppercase tracking-wider">
                {setupRequired ? 'First-Time Setup' : 'Authorized Admin Only'}
              </span>
            </div>

            <h2 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {setupRequired ? 'Create Admin Account' : 'Sign in to Dashboard'}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-6">
              {setupRequired
                ? 'Set up your primary administrator credentials to initialize the system.'
                : 'Enter your administrator credentials to manage PG operations.'}
            </p>

            {error && (
              <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 px-4 py-3 text-sm text-rose-700 dark:text-rose-300 font-medium">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {setupRequired && (
                <div>
                  <label className="label">Full Name *</label>
                  <input
                    className="input"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Rajesh Kumar"
                  />
                </div>
              )}

              <div>
                <label className="label">Admin Username *</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    className="input pl-10"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. admin"
                  />
                </div>
              </div>

              {setupRequired && (
                <div>
                  <label className="label">Email (Optional)</label>
                  <input
                    type="email"
                    className="input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@yourpg.com"
                  />
                </div>
              )}

              <div>
                <label className="label">Password *</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPwd ? 'text' : 'password'}
                    className="input pl-10 pr-10"
                    required
                    autoComplete={setupRequired ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={setupRequired ? 'Minimum 8 characters' : 'Enter password'}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    aria-label="Toggle password visibility"
                  >
                    {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {setupRequired && (
                <div>
                  <label className="label">Confirm Password *</label>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    className="input"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                  />
                </div>
              )}

              <button type="submit" disabled={submitting} className="btn-primary w-full !py-3 mt-2">
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {setupRequired ? 'Creating Account...' : 'Signing In...'}
                  </>
                ) : (
                  <>
                    {setupRequired ? 'Create Admin & Continue' : 'Sign In'}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
