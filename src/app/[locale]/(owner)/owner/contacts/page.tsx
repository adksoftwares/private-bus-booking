'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import OwnerShell from '@/components/owner/OwnerShell';
import {
  Users,
  Plus,
  Trash2,
  Phone,
  Mail,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  UserX
} from 'lucide-react';

interface StaffAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'Conductor' | 'Driver';
  status: 'active' | 'inactive';
  assignedTripsCount: number;
}

interface PendingStaffInvite {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'Conductor' | 'Driver';
  status: 'pending';
  createdAt: string;
}

interface QuickContact {
  id: string;
  name: string;
  phone: string;
  contact_type: 'driver' | 'conductor' | 'staff';
  can_control_tracking: boolean;
  active: boolean;
}

export default function OwnerContactsAndCrewPage() {
  const { user, isOwner, isAdmin, loading: authLoading, authFetch } = useAuth();

  const [activeTab, setActiveTab] = useState<'crew' | 'directory'>('crew');
  const [staff, setStaff] = useState<StaffAccount[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingStaffInvite[]>([]);
  const [contacts, setContacts] = useState<QuickContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Crew Login Form
  const [crewForm, setCrewForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    role: 'Conductor' as 'Conductor' | 'Driver'
  });
  const [submittingCrew, setSubmittingCrew] = useState(false);

  // Directory Contact Form
  const [contactForm, setContactForm] = useState({
    name: '',
    phone: '',
    contactType: 'driver' as 'driver' | 'conductor' | 'staff'
  });
  const [submittingContact, setSubmittingContact] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [staffRes, contactRes] = await Promise.all([
        authFetch('/api/owner/staff'),
        authFetch('/api/owner/contacts')
      ]);
      const [staffJson, contactJson] = await Promise.all([staffRes.json(), contactRes.json()]);
      if (staffRes.ok) {
        setStaff(staffJson.staff || []);
        setPendingInvites(staffJson.pendingInvites || []);
      }
      if (contactRes.ok) setContacts(contactJson.contacts || []);
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to load crew & contacts'
      });
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  useEffect(() => {
    if (authLoading) return;
    if (!user || (!isOwner && !isAdmin)) {
      Promise.resolve().then(() => setLoading(false));
      return;
    }
    Promise.resolve().then(() => loadAll());
  }, [authLoading, user, isOwner, isAdmin, loadAll]);

  const handleCreateCrew = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingCrew(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/owner/staff', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(crewForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add crew account');

      setNotice({
        type: 'success',
        message: data.inviteSent
          ? data.message || `Invitation sent to ${crewForm.email}. Waiting for their approval in Profile.`
          : data.linkedExisting
            ? `${crewForm.name} updated on your crew roster.`
            : `Crew login created for ${crewForm.name} (${crewForm.email}).`
      });
      setCrewForm({ name: '', email: '', phone: '', password: '', role: 'Conductor' });
      await loadAll();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to create crew login'
      });
    } finally {
      setSubmittingCrew(false);
    }
  };

  const handleToggleCrewStatus = async (member: StaffAccount) => {
    const nextStatus = member.status === 'active' ? 'inactive' : 'active';
    try {
      const res = await authFetch('/api/owner/staff', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: member.id, status: nextStatus })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update status');
      setStaff((prev) => prev.map((s) => (s.id === member.id ? { ...s, status: nextStatus } : s)));
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update crew status'
      });
    }
  };

  const handleDeleteCrew = async (staffId: string) => {
    try {
      const res = await authFetch(`/api/owner/staff?id=${encodeURIComponent(staffId)}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to remove crew account');
      setStaff((prev) => prev.filter((s) => s.id !== staffId));
      setNotice({ type: 'success', message: 'Crew member removed from your roster.' });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to remove crew member'
      });
    }
  };

  const handleCreateContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingContact(true);
    setNotice(null);
    try {
      const res = await authFetch('/api/owner/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactForm)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save contact');
      setContactForm({ name: '', phone: '', contactType: 'driver' });
      setNotice({ type: 'success', message: 'Quick directory contact saved.' });
      await loadAll();
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save contact'
      });
    } finally {
      setSubmittingContact(false);
    }
  };

  const handleDeleteContact = async (id: string) => {
    try {
      const res = await authFetch(`/api/owner/contacts?id=${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Failed to remove contact');
      setContacts((prev) => prev.filter((c) => c.id !== id));
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to remove contact'
      });
    }
  };

  if (authLoading || loading) {
    return (
      <OwnerShell title="Crew & Contacts" subtitle="Manage Driver/Conductor login accounts and quick tracking contacts.">
        <div className="min-h-[35vh] flex flex-col items-center justify-center">
          <div className="w-10 h-10 border-4 border-[#cf6030] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Loading crew directory...</p>
        </div>
      </OwnerShell>
    );
  }

  return (
    <OwnerShell
      title="Crew Accounts & Dispatch Contacts"
      subtitle="Create Conductor/Driver logins for QR boarding & Trip GPS, or maintain your quick operator phone book."
    >
      {notice && (
        <div
          className={`p-4 rounded-xl text-sm font-semibold mb-6 flex items-center gap-3 border ${
            notice.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-red-50 text-red-800 border-red-200'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span>{notice.message}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-6 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('crew')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
            activeTab === 'crew'
              ? 'bg-[#0f1b2d] text-white'
              : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Login Staff Accounts ({staff.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('directory')}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
            activeTab === 'directory'
              ? 'bg-[#0f1b2d] text-white'
              : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Driver Tracking Contacts ({contacts.length})
        </button>
      </div>

      {activeTab === 'crew' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Create Staff Login Card */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 shadow-xs h-fit">
            <h2 className="text-base font-black text-[#0f1b2d] flex items-center gap-2 mb-1">
              <Users className="w-4 h-4 text-[#cf6030]" />
              <span>Add Driver / Conductor Login</span>
            </h2>
            <p className="text-xs text-slate-500 mb-5">
              Staff sign in with this email to access Trip GPS and QR ticket verification for assigned trips.
            </p>

            <form onSubmit={handleCreateCrew} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Kamal Silva"
                  value={crewForm.name}
                  onChange={(e) => setCrewForm({ ...crewForm, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium outline-none focus:border-[#cf6030]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Crew Role *</label>
                  <select
                    value={crewForm.role}
                    onChange={(e) => setCrewForm({ ...crewForm, role: e.target.value as 'Conductor' | 'Driver' })}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white outline-none focus:border-[#cf6030]"
                  >
                    <option value="Conductor">Conductor</option>
                    <option value="Driver">Driver</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 uppercase mb-1">Mobile *</label>
                  <input
                    type="tel"
                    required
                    placeholder="0771234567"
                    value={crewForm.phone}
                    onChange={(e) => setCrewForm({ ...crewForm, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm outline-none focus:border-[#cf6030]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Login Email *</label>
                <input
                  type="email"
                  required
                  placeholder="crew@operator.lk"
                  value={crewForm.email}
                  onChange={(e) => setCrewForm({ ...crewForm, email: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#cf6030]"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">
                  Password (min 8 chars for new account)
                </label>
                <input
                  type="password"
                  placeholder="Leave blank if email already registered"
                  value={crewForm.password}
                  onChange={(e) => setCrewForm({ ...crewForm, password: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#cf6030]"
                />
              </div>

              <button
                type="submit"
                disabled={submittingCrew}
                className="w-full py-3 rounded-xl bg-[#cf6030] hover:bg-[#ad4825] text-white font-black text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                <span>{submittingCrew ? 'Saving Crew Account...' : 'Create / Link Crew Account'}</span>
              </button>
            </form>
          </div>

          {/* Staff Roster List */}
          <div className="lg:col-span-7 space-y-3">
            {pendingInvites.length > 0 && (
              <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 space-y-2.5">
                <p className="text-xs font-black uppercase tracking-wider text-amber-800">
                  Pending Crew Invitations ({pendingInvites.length})
                </p>
                {pendingInvites.map((inv) => (
                  <div
                    key={inv.id}
                    className="bg-white rounded-xl border border-amber-200/80 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-black text-[#0f1b2d] mr-2">{inv.name}</span>
                      <span className="text-slate-500">{inv.email}</span>
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                        {inv.role}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-amber-700">
                      Awaiting consent in user Profile
                    </span>
                  </div>
                ))}
              </div>
            )}

            {staff.length === 0 ? (
              <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-10 text-center">
                <ShieldCheck className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-sm font-bold text-[#0f1b2d]">No crew logins registered yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Add Conductors or Drivers on the left, then assign them inside Trips & Manifests.
                </p>
              </div>
            ) : (
              staff.map((member) => (
                <div
                  key={member.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs"
                >
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-black text-base text-[#0f1b2d]">{member.name}</span>
                      <span className="px-2 py-0.5 rounded-md bg-orange-50 text-[#ad4825] text-[11px] font-black border border-orange-200/70">
                        {member.role}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          member.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {member.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Mail className="w-3.5 h-3.5" />
                        {member.email || 'Linked account'}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Phone className="w-3.5 h-3.5" />
                        {member.phone}
                      </span>
                      <span className="font-bold text-slate-600">
                        {member.assignedTripsCount} assigned trips
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleToggleCrewStatus(member)}
                      className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {member.status === 'active' ? (
                        <>
                          <UserX className="w-3.5 h-3.5 text-amber-600" />
                          <span>Deactivate</span>
                        </>
                      ) : (
                        <>
                          <UserCheck className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Activate</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleDeleteCrew(member.id)}
                      className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Remove from roster"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white rounded-3xl border border-slate-200 p-6 shadow-xs h-fit">
            <h2 className="text-base font-black text-[#0f1b2d] mb-1">Add Driver Phone Contact</h2>
            <p className="text-xs text-slate-500 mb-4">
              Quick phone directory for live GPS permission links (`/driver/tracking/[tripId]`).
            </p>
            <form onSubmit={handleCreateContact} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Contact Name *</label>
                <input
                  type="text"
                  required
                  value={contactForm.name}
                  onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                  placeholder="e.g. Nimal Perera"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:border-[#cf6030]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Mobile Number *</label>
                <input
                  type="tel"
                  required
                  value={contactForm.phone}
                  onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
                  placeholder="0771234567"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 font-mono text-sm outline-none focus:border-[#cf6030]"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 uppercase mb-1">Role</label>
                <select
                  value={contactForm.contactType}
                  onChange={(e) =>
                    setContactForm({
                      ...contactForm,
                      contactType: e.target.value as 'driver' | 'conductor' | 'staff'
                    })
                  }
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold bg-white"
                >
                  <option value="driver">Driver</option>
                  <option value="conductor">Conductor</option>
                  <option value="staff">Dispatch Staff</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={submittingContact}
                className="w-full py-3 rounded-xl bg-[#0f1b2d] hover:bg-[#182942] text-white font-black text-sm cursor-pointer disabled:opacity-50"
              >
                {submittingContact ? 'Saving...' : 'Save Directory Contact'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-3">
            {contacts.length === 0 ? (
              <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
                No quick contacts added yet.
              </div>
            ) : (
              contacts.map((c) => (
                <div
                  key={c.id}
                  className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[#0f1b2d]">{c.name}</span>
                      <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                        {c.contact_type}
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-500 mt-0.5">{c.phone}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteContact(c.id)}
                    className="p-2 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
                    title="Delete contact"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </OwnerShell>
  );
}
