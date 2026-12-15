'use client';

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Link } from '@/i18n/routing';
import Header from '@/components/shared/Header';
import Footer from '@/components/shared/Footer';
import {
  ShieldCheck,
  Bus,
  Lock,
  CheckCircle2,
  AlertCircle,
  Mail,
  User as UserIcon,
  Phone,
  MapPin,
  FileText
} from 'lucide-react';

function extractInviteToken(): string {
  if (typeof window === 'undefined') return '';
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const searchParams = new URLSearchParams(window.location.search);
  const raw = hashParams.get('invite') || searchParams.get('invite') || '';

  if (raw) {
    try {
      sessionStorage.setItem('lb_owner_invite_token', raw);
    } catch {
      // ignore storage errors
    }
    searchParams.delete('invite');
    const cleanSearch = searchParams.toString();
    const cleanUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}`;
    window.history.replaceState(null, '', cleanUrl);
    return raw;
  }

  try {
    return sessionStorage.getItem('lb_owner_invite_token') || '';
  } catch {
    return '';
  }
}

export default function PrivateOwnerOnboardingPage() {
  const { user, loading: authLoading, authFetch, refreshRole } = useAuth();

  const [inviteToken, setInviteToken] = useState('');
  const [inviteChecking, setInviteChecking] = useState(true);
  const [inviteValid, setInviteValid] = useState(false);
  const [inviteOperatorName, setInviteOperatorName] = useState('');
  const [inviteRestrictedEmail, setInviteRestrictedEmail] = useState('');
  const [inviteError, setInviteError] = useState('');

  // Inline auth when user isn't signed in yet
  const [authMode, setAuthMode] = useState<'signup' | 'login'>('signup');
  const [authName, setAuthName] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [authError, setAuthError] = useState('');

  // Operator registration details
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [nic, setNic] = useState('');
  const [address, setAddress] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submittedMessage, setSubmittedMessage] = useState('');

  useEffect(() => {
    let active = true;
    const token = extractInviteToken();
    Promise.resolve().then(() => {
      if (!active) return;
      setInviteToken(token);
      if (!token) {
        setInviteChecking(false);
        setInviteValid(false);
        setInviteError('This private Bus Operator onboarding portal requires an official invitation link from the Super Admin.');
        return;
      }

      fetch(`/api/auth/owner-register?invite=${encodeURIComponent(token)}`)
        .then(async (res) => {
          const data = await res.json().catch(() => ({}));
          if (!active) return;
          if (!res.ok || !data.valid) {
            setInviteValid(false);
            setInviteError(data.error || 'Invitation link is invalid, expired, or already claimed.');
          } else {
            setInviteValid(true);
            if (data.operatorName) {
              setInviteOperatorName(data.operatorName);
              setCompanyName(data.operatorName);
            }
            if (data.invitedEmail) {
              setInviteRestrictedEmail(data.invitedEmail);
              setAuthEmail(data.invitedEmail);
            }
          }
        })
        .catch(() => {
          if (active) {
            setInviteValid(false);
            setInviteError('Unable to verify invitation right now. Please try again.');
          }
        })
        .finally(() => {
          if (active) setInviteChecking(false);
        });
    });

    return () => {
      active = false;
    };
  }, []);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);

    try {
      const targetEmail = (inviteRestrictedEmail || authEmail).trim();
      if (authMode === 'signup') {
        const { error } = await supabase.auth.signUp({
          email: targetEmail,
          password: authPassword,
          options: {
            data: {
              name: authName.trim() || companyName || 'Bus Operator',
              displayName: authName.trim() || companyName || 'Bus Operator',
              full_name: authName.trim() || companyName || 'Bus Operator'
            }
          }
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: targetEmail,
          password: authPassword
        });
        if (error) throw error;
      }
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed. Please check credentials.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleOwnerOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setSubmitting(true);

    try {
      const res = await authFetch('/api/auth/owner-register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteToken,
          name: companyName,
          phone,
          nic,
          address
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to submit bus operator application.');
      }

      try {
        sessionStorage.removeItem('lb_owner_invite_token');
      } catch {
        // ignore storage errors
      }
      await refreshRole();
      setSubmittedMessage(
        data.message || 'Your Bus Operator application has been submitted for final Super Admin approval.'
      );
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Unable to submit onboarding details.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f7f8fa]">
      <Header />

      <main className="flex-1 max-w-2xl w-full mx-auto px-4 py-12">
        {inviteChecking || authLoading ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-12 text-center shadow-xs">
            <div className="w-10 h-10 border-4 border-[#cf6030] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm font-bold text-slate-600">Verifying private operator invitation...</p>
          </div>
        ) : !inviteValid ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-8 sm:p-10 text-center shadow-sm space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" />
            </div>
            <h1 className="text-2xl font-black text-[#0f1b2d]">Private Invitation Required</h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">
              {inviteError ||
                'Bus Operator registration is invite-only on LankaBus. Contact the platform Super Admin to receive your private onboarding link.'}
            </p>
            <div className="pt-2">
              <Link
                href="/"
                className="inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#0f1b2d] text-white text-sm font-bold"
              >
                Back to Home
              </Link>
            </div>
          </div>
        ) : submittedMessage ? (
          <div className="bg-white rounded-3xl border border-emerald-200 p-8 sm:p-10 text-center shadow-sm space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h1 className="text-2xl font-black text-[#0f1b2d]">Onboarding Submitted</h1>
            <p className="text-sm text-slate-600 leading-relaxed max-w-md mx-auto">{submittedMessage}</p>
            <div className="pt-2 flex flex-wrap justify-center gap-3">
              <Link
                href="/owner/buses"
                className="px-6 py-3 rounded-xl bg-[#cf6030] hover:bg-[#ad4825] text-white text-sm font-black"
              >
                Go to Operator Studio
              </Link>
              <Link
                href="/"
                className="px-6 py-3 rounded-xl border border-slate-200 text-slate-700 text-sm font-bold"
              >
                Home
              </Link>
            </div>
          </div>
        ) : (
          <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-9 shadow-sm space-y-6">
            <div className="border-b border-slate-100 pb-5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black uppercase tracking-wider mb-3">
                <ShieldCheck className="w-4 h-4" />
                <span>Verified Private Operator Invitation</span>
              </div>
              <h1 className="text-2xl font-black text-[#0f1b2d]">
                Bus Operator Onboarding{inviteOperatorName ? ` — ${inviteOperatorName}` : ''}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Complete registration using your private Super Admin link. Once activated, you receive 95% net earnings (5% platform fee) with optional Direct Bank Settlement.
              </p>
            </div>

            {!user ? (
              <form onSubmit={handleAuthSubmit} className="space-y-4">
                <div className="flex items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                  <span className="font-bold text-slate-700">
                    Step 1: {authMode === 'signup' ? 'Create Operator Login' : 'Sign In to Existing Account'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAuthMode(authMode === 'signup' ? 'login' : 'signup')}
                    className="font-black text-[#cf6030] hover:underline cursor-pointer"
                  >
                    {authMode === 'signup' ? 'Already have an account? Log In' : 'Need a new login? Sign Up'}
                  </button>
                </div>

                {authError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                {authMode === 'signup' && (
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                      Full Name
                    </label>
                    <div className="relative">
                      <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={authName}
                        onChange={(e) => setAuthName(e.target.value)}
                        placeholder="Owner / Authorized Manager Name"
                        className="pl-10 pr-4 py-3 rounded-xl border border-slate-300 w-full text-sm outline-none focus:border-[#cf6030]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      disabled={Boolean(inviteRestrictedEmail)}
                      value={inviteRestrictedEmail || authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="operator@company.lk"
                      className="pl-10 pr-4 py-3 rounded-xl border border-slate-300 w-full text-sm outline-none focus:border-[#cf6030] disabled:bg-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={authPassword}
                    onChange={(e) => setAuthPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="px-4 py-3 rounded-xl border border-slate-300 w-full text-sm outline-none focus:border-[#cf6030]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={authSubmitting}
                  className="w-full py-3.5 rounded-xl bg-[#0f1b2d] hover:bg-[#182942] text-white font-black text-sm cursor-pointer disabled:opacity-50"
                >
                  {authSubmitting ? 'Signing In...' : authMode === 'signup' ? 'Continue as Operator' : 'Sign In & Continue'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleOwnerOnboarding} className="space-y-4">
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 flex items-center justify-between">
                  <span>Signed in as: <strong>{user.email}</strong></span>
                  <span className="text-emerald-700 font-black">Step 2: Business Details</span>
                </div>

                {submitError && (
                  <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{submitError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    Company / Bus Operator Name *
                  </label>
                  <div className="relative">
                    <Bus className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="e.g. Lanka Highway Express"
                      className="pl-10 pr-4 py-3 rounded-xl border border-slate-300 w-full text-sm outline-none focus:border-[#cf6030]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    Official Mobile Phone *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0771234567"
                      className="pl-10 pr-4 py-3 rounded-xl border border-slate-300 w-full text-sm font-mono outline-none focus:border-[#cf6030]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    National ID (NIC) / Business Reg *
                  </label>
                  <div className="relative">
                    <FileText className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={nic}
                      onChange={(e) => setNic(e.target.value)}
                      placeholder="199512345678 or 912345678V"
                      className="pl-10 pr-4 py-3 rounded-xl border border-slate-300 w-full text-sm font-mono uppercase outline-none focus:border-[#cf6030]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1">
                    Depot / Office Address *
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="e.g. Bastian Mawatha Depot, Colombo 11"
                      className="pl-10 pr-4 py-3 rounded-xl border border-slate-300 w-full text-sm outline-none focus:border-[#cf6030]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-xl bg-[#cf6030] hover:bg-[#ad4825] text-white font-black text-sm cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Submitting Application...' : 'Complete Operator Registration'}
                </button>
              </form>
            )}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
