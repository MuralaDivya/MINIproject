import React, { useState } from 'react';
import { AuthUser } from '../types/index.js';
import { apiFetch, setAuthToken } from '../lib/api.js';
import {
  Lock,
  UserPlus,
  ShieldCheck,
  AlertCircle,
  Loader2,
  ArrowLeft,
  CheckCircle2
} from 'lucide-react';

interface AuthViewProps {
  hasAdmin: boolean;
  adminPasscodeRequired: boolean;
  onAuthenticated: (user: AuthUser) => void;
  onCancelToGuest: () => void;
}

export const AuthView: React.FC<AuthViewProps> = ({
  hasAdmin,
  adminPasscodeRequired,
  onAuthenticated,
  onCancelToGuest
}) => {
  const [mode, setMode] = useState<'login' | 'register' | 'bootstrap_admin'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passcode, setPasscode] = useState('');
  const [piiConsentAi, setPiiConsentAi] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      let endpoint = '/api/auth/login';
      let payload: Record<string, any> = { email, password };

      if (mode === 'register') {
        endpoint = '/api/auth/register';
        payload = { name, email, password, piiConsentAi };
      } else if (mode === 'bootstrap_admin') {
        endpoint = '/api/auth/bootstrap-admin';
        payload = { name, email, password, ...(passcode.trim() ? { passcode: passcode.trim() } : {}) };
      }

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Authentication failed');
      }

      if (data.token && data.user) {
        setAuthToken(data.token);
        onAuthenticated(data.user);
      } else {
        throw new Error('Server did not return a session token.');
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Unable to sign in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="px-4 sm:px-8 py-8 max-w-4xl mx-auto space-y-5">
      <button
        type="button"
        onClick={onCancelToGuest}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D8C2B2] hover:text-[#FFAB70] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Back to Workspace
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Context & Privacy Column */}
        <div className="lg:col-span-5 bg-gradient-to-br from-[#432A20] via-[#593522] to-[#754126] border border-[#684632] rounded-xl p-7 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="w-10 h-10 rounded-lg bg-[#261912] border border-[#F47732]/45 text-[#F47732] flex items-center justify-center">
              <Lock className="w-4 h-4" />
            </div>
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold tracking-[0.09em] uppercase text-[#FFAB70]">
                CareerIQ Account Access
              </div>
              <h2 className="text-xl font-semibold text-[#FFF0E5] tracking-tight">
                Private, Evidence-Backed Career Workspace
              </h2>
              <p className="text-xs text-[#D8C2B2] leading-relaxed">
                Keep your resume drafts, skill gap analyses, assessment scores, and learning progress isolated to your personal account.
              </p>
            </div>
          </div>

          <ul className="space-y-3 pt-4 border-t border-[#684632] text-xs text-[#D8C2B2]">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#F47732] shrink-0 mt-0.5" />
              <span>Automatic contact detail redaction before any AI processing.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#F47732] shrink-0 mt-0.5" />
              <span>Session stays strictly in memory while this tab is open.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#F47732] shrink-0 mt-0.5" />
              <span>Grounded career alignment across O*NET 29.1 and ESCO v1.1.</span>
            </li>
          </ul>
        </div>

        {/* Auth Form Card */}
        <div className="lg:col-span-7 bg-[#432A20] border border-[#684632] rounded-xl p-7 space-y-6">
          <div className="space-y-1">
            <h3 className="text-lg font-semibold text-[#FFF0E5] tracking-tight">
              {mode === 'login'
                ? 'Sign In to CareerIQ'
                : mode === 'register'
                ? 'Create Your Account'
                : 'Initial Admin Setup'}
            </h3>
            <p className="text-xs text-[#D8C2B2] leading-relaxed">
              {mode === 'login'
                ? 'Access your saved profile, assessments, and personalized learning roadmap.'
                : mode === 'register'
                ? 'Create a personal account to keep your career history and assessments private.'
                : 'No administrator exists yet. Configure the primary administrator account.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-1 rounded-lg bg-[#261912] border border-[#684632] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-[#F47732] text-[#20120B]'
                  : 'text-[#D8C2B2] hover:text-[#FFF0E5]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'register'
                  ? 'bg-[#F47732] text-[#20120B]'
                  : 'text-[#D8C2B2] hover:text-[#FFF0E5]'
              }`}
            >
              Register
            </button>
            {!hasAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMode('bootstrap_admin');
                  setErrorMsg(null);
                }}
                className={`flex-1 py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  mode === 'bootstrap_admin'
                    ? 'bg-[#F47732] text-[#20120B]'
                    : 'text-[#D8C2B2] hover:text-[#FFF0E5]'
                }`}
              >
                Admin Setup
              </button>
            )}
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-[#522521] border border-[#FF847C]/45 text-xs text-[#FFEAE8] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-[#FF847C]" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode !== 'login' && (
              <div>
                <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Aarav Sharma"
                  className="ciq-input w-full px-3 py-2 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">
                Password {mode !== 'login' ? '(min 8 characters)' : ''}
              </label>
              <input
                type="password"
                required
                minLength={mode === 'login' ? 1 : 8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="ciq-input w-full px-3 py-2 text-sm"
              />
            </div>

            {mode === 'bootstrap_admin' && adminPasscodeRequired && (
              <div>
                <label className="block text-xs font-semibold text-[#FFF0E5] mb-1.5">
                  Server Admin Passcode
                </label>
                <input
                  type="password"
                  required
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter server admin passcode"
                  className="ciq-input w-full px-3 py-2 text-sm"
                />
              </div>
            )}

            {mode === 'register' && (
              <label className="flex items-start gap-2.5 text-xs text-[#D8C2B2] cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={piiConsentAi}
                  onChange={(e) => setPiiConsentAi(e.target.checked)}
                  className="mt-0.5 rounded border-[#684632] accent-[#F47732]"
                />
                <span>
                  Allow AI-assisted resume reading and career coaching (contact details like email and phone are automatically removed before AI requests).
                </span>
              </label>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="ciq-btn-primary w-full py-2.5 px-4 rounded-lg text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Please wait...
                </>
              ) : mode === 'login' ? (
                'Sign In'
              ) : mode === 'register' ? (
                <>
                  <UserPlus className="w-4 h-4" />
                  Create Account
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4" />
                  Initialize Admin Account
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
