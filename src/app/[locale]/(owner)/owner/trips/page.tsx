'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { Link, useRouter } from '@/i18n/routing';
import { useTranslations } from 'next-intl';
import { Trip } from '@/types/trip';
import OwnerShell from '@/components/owner/OwnerShell';
import {
  Calendar,
  Plus,
  Bus as BusIcon,
  Clock,
  MapPin,
  ArrowRight,
  Ban,
  CheckCircle2,
  AlertCircle,
  Tag,
  Eye,
  RefreshCw,
  Users,
  ClipboardList,
  Radio,
  X,
  UserPlus,
  Trash2,
  Phone
} from 'lucide-react';

interface TripStat {
  bookedSeatsCount: number;
  bookingsCount: number;
  boardedCount: number;
  grossRevenue: number;
  ownerNetRevenue: number;
}

interface ManifestPassenger {
  id: string;
  bookingReference: string;
  cCode: string;
  passengerName: string;
  passengerPhone: string;
  seats: string[];
  totalAmount: number;
  status: string;
  boarded: boolean;
  boardedAt?: string | null;
}

interface ManifestData {
  summary: {
    totalSeats: number;
    confirmedSeats: number;
    boardedSeats: number;
    pendingSeats: number;
    cancelledBookings: number;
    grossRevenue: number;
  };
  manifest: ManifestPassenger[];
  assignedCrew: Array<{
    id: number;
    staffId: string;
    assignedRole: string;
    name: string;
    phone: string;
  }>;
}

interface StaffRosterMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: 'Conductor' | 'Driver';
  status: 'active' | 'inactive';
}

interface TripAssignment {
  id: number;
  tripId: string;
  staffId: string;
  assignedRole: 'Conductor' | 'Driver';
  name: string;
  phone: string;
  email: string;
}

export default function TripsManagementPage() {
  const { user, isOwner, isAdmin, loading: authLoading, authFetch } = useAuth();
  const router = useRouter();
  const t = useTranslations('trips');

  const [trips, setTrips] = useState<Trip[]>([]);
  const [tripStats, setTripStats] = useState<Record<string, TripStat>>({});
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<'all' | 'scheduled' | 'cancelled'>('all');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Inline Fare & Last-Minute Deal Modal State
  const [fareModalTrip, setFareModalTrip] = useState<Trip | null>(null);
  const [fareInput, setFareInput] = useState('');
  const [lmEnabledInput, setLmEnabledInput] = useState(true);
  const [lmDiscountInput, setLmDiscountInput] = useState(15);
  const [lmWindowInput, setLmWindowInput] = useState(180);
  const [savingFare, setSavingFare] = useState(false);

  // Passenger Manifest Drawer State
  const [manifestTrip, setManifestTrip] = useState<Trip | null>(null);
  const [manifestLoading, setManifestLoading] = useState(false);
  const [manifestData, setManifestData] = useState<ManifestData | null>(null);

  // Crew Assignment Drawer State
  const [assignTrip, setAssignTrip] = useState<Trip | null>(null);
  const [assignLoading, setAssignLoading] = useState(false);
  const [staffRoster, setStaffRoster] = useState<StaffRosterMember[]>([]);
  const [tripAssignments, setTripAssignments] = useState<TripAssignment[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState('');
  const [selectedCrewRole, setSelectedCrewRole] = useState<'Conductor' | 'Driver'>('Conductor');
  const [assignBusy, setAssignBusy] = useState(false);

  const loadTrips = useCallback(async () => {
    if (!user) return;
    try {
      const [tripsRes, overviewRes] = await Promise.all([
        authFetch(`/api/trips?ownerId=${encodeURIComponent(user.uid)}`),
        authFetch('/api/owner/overview').catch(() => null)
      ]);
      const tripsJson = await tripsRes.json();
      setTrips(tripsJson.trips || []);
      if (overviewRes && overviewRes.ok) {
        const ovJson = await overviewRes.json();
        setTripStats(ovJson.tripStats || {});
      }
    } catch (err) {
      console.error('Error loading trips:', err);
    } finally {
      setLoading(false);
    }
  }, [user, authFetch]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      Promise.resolve().then(() => setLoading(false));
      return;
    }
    Promise.resolve().then(() => loadTrips());
  }, [authLoading, user, loadTrips]);

  const handleToggleTripStatus = async (tripId: string, currentStatus: string) => {
    const nextStatus = currentStatus === 'cancelled' ? 'scheduled' : 'cancelled';
    setUpdatingId(tripId);
    setNotice(null);
    try {
      const res = await authFetch(`/api/trips/${tripId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update trip status');
      setTrips((prev) =>
        prev.map((tr) => (tr.id === tripId ? { ...tr, status: nextStatus as Trip['status'] } : tr))
      );
      setNotice({
        type: 'success',
        message: nextStatus === 'cancelled' ? 'Trip schedule cancelled.' : 'Trip schedule reactivated.'
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update trip status'
      });
    } finally {
      setUpdatingId(null);
    }
  };

  const openFareModal = (trip: Trip) => {
    setFareModalTrip(trip);
    setFareInput(String(Number(trip.farePerSeat || trip.baseFare || 0)));
    setLmEnabledInput(trip.lastMinuteEnabled !== false);
    setLmDiscountInput(Number(trip.lastMinuteDiscountPct ?? 15));
    setLmWindowInput(Number(trip.lastMinuteWindowMinutes ?? 180));
  };

  const handleSaveFare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fareModalTrip) return;
    const newFare = Number(fareInput);
    if (!Number.isFinite(newFare) || newFare <= 0 || newFare > 50000) {
      setNotice({ type: 'error', message: 'Enter a valid fare between Rs. 1 and Rs. 50,000.' });
      return;
    }
    setSavingFare(true);
    setNotice(null);
    try {
      const res = await authFetch(`/api/trips/${fareModalTrip.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          farePerSeat: newFare,
          lastMinuteEnabled: lmEnabledInput,
          lastMinuteDiscountPct: lmDiscountInput,
          lastMinuteWindowMinutes: lmWindowInput
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update fare');
      setTrips((prev) =>
        prev.map((tr) =>
          tr.id === fareModalTrip.id
            ? {
                ...tr,
                baseFare: newFare,
                farePerSeat: newFare,
                lastMinuteEnabled: lmEnabledInput,
                lastMinuteDiscountPct: lmDiscountInput,
                lastMinuteWindowMinutes: lmWindowInput
              }
            : tr
        )
      );
      setNotice({
        type: 'success',
        message: `Fare updated to Rs. ${newFare.toLocaleString('en-LK')} (Last-Minute Fill: ${
          lmEnabledInput ? `${lmDiscountInput}% off, last ${Math.round(lmWindowInput / 60)}h @ 2% fee` : 'Off'
        }).`
      });
      setFareModalTrip(null);
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update ticket fare'
      });
    } finally {
      setSavingFare(false);
    }
  };

  const openManifestModal = async (trip: Trip) => {
    setManifestTrip(trip);
    setManifestData(null);
    setManifestLoading(true);
    try {
      const res = await authFetch(`/api/trips/${trip.id}/manifest`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load manifest');
      setManifestData(data);
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to load passenger manifest'
      });
      setManifestTrip(null);
    } finally {
      setManifestLoading(false);
    }
  };

  const openAssignModal = async (trip: Trip) => {
    setAssignTrip(trip);
    setAssignLoading(true);
    try {
      const [staffRes, assignRes] = await Promise.all([
        authFetch('/api/owner/staff'),
        authFetch(`/api/trips/${trip.id}/assign`)
      ]);
      const [staffJson, assignJson] = await Promise.all([staffRes.json(), assignRes.json()]);
      const activeRoster: StaffRosterMember[] = (staffJson.staff || []).filter(
        (s: StaffRosterMember) => s.status === 'active'
      );
      setStaffRoster(activeRoster);
      setTripAssignments(assignJson.assignments || []);
      if (activeRoster.length > 0) {
        setSelectedStaffId(activeRoster[0].id);
        setSelectedCrewRole(activeRoster[0].role);
      } else {
        setSelectedStaffId('');
      }
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to load crew assignments'
      });
      setAssignTrip(null);
    } finally {
      setAssignLoading(false);
    }
  };

  const handleAssignCrew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignTrip || !selectedStaffId) return;
    setAssignBusy(true);
    try {
      const res = await authFetch(`/api/trips/${assignTrip.id}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          staffId: selectedStaffId,
          assignedRole: selectedCrewRole
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to assign crew');

      const refreshRes = await authFetch(`/api/trips/${assignTrip.id}/assign`);
      const refreshJson = await refreshRes.json();
      setTripAssignments(refreshJson.assignments || []);
      setNotice({ type: 'success', message: `${selectedCrewRole} assigned to trip.` });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to assign crew'
      });
    } finally {
      setAssignBusy(false);
    }
  };

  const handleRemoveAssignment = async (staffId: string) => {
    if (!assignTrip) return;
    setAssignBusy(true);
    try {
      const res = await authFetch(
        `/api/trips/${assignTrip.id}/assign?staffId=${encodeURIComponent(staffId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to unassign crew');
      setTripAssignments((prev) => prev.filter((a) => a.staffId !== staffId));
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to remove assignment'
      });
    } finally {
      setAssignBusy(false);
    }
  };

  if (authLoading) {
    return (
      <OwnerShell title={t('title')} subtitle={t('subtitle')}>
        <div className="min-h-[45vh] flex flex-col items-center justify-center">
          <div className="w-10 h-10 border-4 border-[#cf6030] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">Loading operator studio...</p>
        </div>
      </OwnerShell>
    );
  }

  if (!user || (!isOwner && !isAdmin)) {
    return (
      <OwnerShell title="Operator Trips Portal">
        <div className="max-w-md mx-auto bg-white p-8 rounded-3xl border border-slate-200 text-center shadow-lg my-10">
          <Calendar className="w-12 h-12 text-[#cf6030] mx-auto mb-3" />
          <h2 className="text-xl font-black text-[#0f1b2d] mb-2">Bus Operator Access Required</h2>
          <p className="text-sm text-slate-500 mb-6">
            Sign in with a registered Bus Operator account to schedule trips, view manifests, and assign crew.
          </p>
          <button
            type="button"
            onClick={() => router.push('/owner/buses')}
            className="w-full bg-[#0f1b2d] text-white font-bold py-3 rounded-xl cursor-pointer"
          >
            Go to Operator Studio
          </button>
        </div>
      </OwnerShell>
    );
  }

  const filteredTrips = trips
    .filter((tr) => {
      if (filterTab === 'all') return true;
      return tr.status === filterTab;
    })
    .sort((a, b) => {
      const dateDiff = a.departureDate.localeCompare(b.departureDate);
      if (dateDiff !== 0) return dateDiff;
      return (a.departureTime || '').localeCompare(b.departureTime || '');
    });

  return (
    <OwnerShell
      title={t('title')}
      subtitle={t('subtitle')}
      actions={
        <Link
          href="/owner/trips/new"
          className="inline-flex items-center justify-center gap-2 bg-[#cf6030] hover:bg-[#ad4825] text-white font-bold px-5 py-2.5 rounded-xl transition shadow-md text-xs sm:text-sm"
        >
          <Plus className="w-4 h-4" />
          <span>{t('scheduleNewTrip')}</span>
        </Link>
      }
    >
      {notice && (
        <div
          className={`p-4 rounded-xl text-sm font-semibold mb-6 flex items-center justify-between gap-3 ${
            notice.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0" />
            )}
            <span>{notice.message}</span>
          </div>
          <button type="button" onClick={() => setNotice(null)} className="p-1 text-slate-400 hover:text-slate-600">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2 mb-6 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setFilterTab('all')}
          className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer ${
            filterTab === 'all' ? 'bg-[#0f1b2d] text-white' : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          All Trips ({trips.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterTab('scheduled')}
          className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer ${
            filterTab === 'scheduled' ? 'bg-[#0f1b2d] text-white' : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Scheduled & Active ({trips.filter((tr) => tr.status === 'scheduled').length})
        </button>
        <button
          type="button"
          onClick={() => setFilterTab('cancelled')}
          className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition cursor-pointer ${
            filterTab === 'cancelled' ? 'bg-[#0f1b2d] text-white' : 'bg-white text-slate-600 border border-slate-200'
          }`}
        >
          Cancelled ({trips.filter((tr) => tr.status === 'cancelled').length})
        </button>
      </div>

      {/* Trips List */}
      {loading ? (
        <div className="min-h-[35vh] flex flex-col items-center justify-center">
          <div className="w-10 h-10 border-4 border-[#cf6030] border-t-transparent rounded-full animate-spin mb-3" />
          <p className="text-sm font-medium text-slate-500">Loading scheduled trips & revenue stats...</p>
        </div>
      ) : filteredTrips.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-slate-300 p-12 text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-orange-50 text-[#cf6030] flex items-center justify-center mx-auto mb-4">
            <Calendar className="w-7 h-7" />
          </div>
          <h3 className="text-lg font-black text-[#0f1b2d] mb-1">{t('noTrips')}</h3>
          <p className="text-sm text-slate-500 mb-6">{t('noTripsDesc')}</p>
          <Link
            href="/owner/trips/new"
            className="inline-flex items-center gap-2 bg-[#cf6030] hover:bg-[#ad4825] text-white font-bold px-6 py-3 rounded-xl transition text-sm"
          >
            <Plus className="w-4 h-4" />
            <span>{t('scheduleFirstTrip')}</span>
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTrips.map((trip) => {
            const lockedCount = trip.bookedSeats ? Object.keys(trip.bookedSeats).length : 0;
            const stats = tripStats[trip.id];
            const bookedCount = Math.max(lockedCount, stats?.bookedSeatsCount || 0);
            const totalSeats = trip.busSnapshot?.totalSeats || 40;
            const occupancyPct = Math.min(100, Math.round((bookedCount / totalSeats) * 100));
            const fare = Number(trip.farePerSeat || trip.baseFare || 0);
            const isUpdating = updatingId === trip.id;

            return (
              <div
                key={trip.id}
                className={`bg-white rounded-3xl border p-5 sm:p-6 transition-all shadow-2xs hover:shadow-md ${
                  trip.status === 'cancelled' ? 'border-red-200 bg-red-50/20 opacity-85' : 'border-slate-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  {/* Left: Bus + Route */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2.5">
                      <span className="font-mono text-xs font-black tracking-wider bg-amber-300 text-slate-950 px-2.5 py-0.5 rounded-md border border-slate-900">
                        {trip.busSnapshot?.regNumber || 'BUS'}
                      </span>
                      <span className="font-bold text-sm text-[#0f1b2d] flex items-center gap-1.5">
                        <BusIcon className="w-3.5 h-3.5 text-slate-400" />
                        {trip.busSnapshot?.name}
                      </span>
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {trip.busSnapshot?.type}
                      </span>
                      <span
                        className={`text-[11px] font-black px-2.5 py-0.5 rounded-full capitalize ${
                          trip.status === 'cancelled'
                            ? 'bg-red-100 text-red-700'
                            : trip.status === 'departed'
                            ? 'bg-sky-100 text-sky-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {trip.status}
                      </span>
                      {trip.lastMinuteEnabled !== false && (
                        <span
                          className={`text-[11px] font-black px-2.5 py-0.5 rounded-full ${
                            trip.lastMinute?.isActive
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-amber-50 text-amber-800 border border-amber-200'
                          }`}
                        >
                          {trip.lastMinute?.isActive
                            ? `⚡ Last-Minute LIVE (${trip.lastMinute.countdownLabel})`
                            : `Flash Fill: -${Number(trip.lastMinuteDiscountPct ?? 15)}% (2% Fee)`}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 font-black text-lg text-[#0f1b2d] mb-2">
                      <span>{trip.routeSnapshot?.startCity}</span>
                      <ArrowRight className="w-4 h-4 text-[#cf6030]" />
                      <span>{trip.routeSnapshot?.endCity}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 font-medium">
                      <span className="flex items-center gap-1.5 font-bold text-slate-700">
                        <Calendar className="w-3.5 h-3.5 text-[#cf6030]" />
                        {trip.departureDate}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        Dep: <strong className="text-slate-700">{trip.departureTime}</strong>
                        {trip.arrivalTime && (
                          <> &bull; Arr: <strong className="text-slate-700">{trip.arrivalTime}</strong></>
                        )}
                      </span>
                      {trip.routeSnapshot?.stops && trip.routeSnapshot.stops.length > 0 && (
                        <span className="flex items-center gap-1 text-[11px]">
                          <MapPin className="w-3 h-3 text-slate-400" />
                          {trip.routeSnapshot.stops.map((s) => s.city).join(', ')}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Middle: Fare + Occupancy + Revenue */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-6 lg:border-l border-slate-100 lg:pl-6">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                        Seat Fare
                      </span>
                      <div className="text-xl font-black text-[#cf6030] tabular-nums">
                        Rs. {fare.toLocaleString('en-LK')}
                      </div>
                      <button
                        type="button"
                        onClick={() => openFareModal(trip)}
                        className="text-xs font-bold text-[#0f1b2d] hover:text-[#cf6030] underline inline-flex items-center gap-1 mt-0.5 cursor-pointer"
                      >
                        <Tag className="w-3 h-3" />
                        <span>Edit Fare</span>
                      </button>
                    </div>

                    <div>
                      <div className="text-xs font-bold text-slate-700 tabular-nums">
                        {bookedCount}/{totalSeats} seats ({occupancyPct}%)
                      </div>
                      <div className="w-28 h-2 bg-slate-100 rounded-full overflow-hidden mt-1 mb-1">
                        <div
                          className={`h-full rounded-full ${
                            [
                              'w-0',
                              'w-[10%]',
                              'w-[20%]',
                              'w-[30%]',
                              'w-[40%]',
                              'w-[50%]',
                              'w-[60%]',
                              'w-[70%]',
                              'w-[80%]',
                              'w-[90%]',
                              'w-full'
                            ][Math.min(10, Math.max(0, Math.round(occupancyPct / 10)))]
                          } ${
                            occupancyPct > 80
                              ? 'bg-red-500'
                              : occupancyPct > 40
                              ? 'bg-[#cf6030]'
                              : 'bg-emerald-500'
                          }`}
                        />
                      </div>
                      <div className="text-[11px] font-bold text-emerald-700 tabular-nums">
                        Net: Rs. {(stats?.ownerNetRevenue || 0).toLocaleString('en-LK')}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Operational Action Toolbar */}
                <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void openManifestModal(trip)}
                      className="px-3.5 py-2 rounded-xl bg-[#0f1b2d] hover:bg-[#182942] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ClipboardList className="w-3.5 h-3.5 text-[#cf6030]" />
                      <span>Passenger Manifest</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void openAssignModal(trip)}
                      className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0f1b2d] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5 text-[#cf6030]" />
                      <span>Assign Driver / Conductor</span>
                    </button>

                    <Link
                      href={`/driver/tracking/${trip.id}`}
                      className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Radio className="w-3.5 h-3.5" />
                      <span>Driver GPS</span>
                    </Link>

                    <Link
                      href={`/book/${trip.id}`}
                      target="_blank"
                      onClick={() => {
                        try {
                          sessionStorage.setItem(`trip_cache_${trip.id}`, JSON.stringify(trip));
                        } catch {}
                      }}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-slate-600 hover:text-[#cf6030] hover:border-[#cf6030] text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Seat Map</span>
                    </Link>
                  </div>

                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => void handleToggleTripStatus(trip.id, trip.status)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
                      trip.status === 'cancelled'
                        ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                        : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                    }`}
                  >
                    {isUpdating ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : trip.status === 'cancelled' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Reactivate</span>
                      </>
                    ) : (
                      <>
                        <Ban className="w-3.5 h-3.5" />
                        <span>Cancel Trip</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Inline Fare Modal */}
      {fareModalTrip && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
              <h3 className="font-black text-[#0f1b2d] text-base">Update Individual Bus Fare</h3>
              <button
                type="button"
                onClick={() => setFareModalTrip(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 mb-4">
              {fareModalTrip.routeSnapshot?.startCity} &rarr; {fareModalTrip.routeSnapshot?.endCity} ({fareModalTrip.departureDate} • {fareModalTrip.departureTime})
            </p>

            <form onSubmit={handleSaveFare} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase mb-1.5">
                  Fare Per Seat (LKR)
                </label>
                <input
                  type="number"
                  min={1}
                  max={50000}
                  step="10"
                  required
                  value={fareInput}
                  onChange={(e) => setFareInput(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 font-black text-lg text-[#0f1b2d] focus:border-[#cf6030] outline-none"
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-amber-50/70 border border-amber-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-slate-900">
                    Last-Minute Fill (2% Commission)
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={lmEnabledInput}
                      onChange={(e) => setLmEnabledInput(e.target.checked)}
                      className="w-4 h-4 accent-[#cf6030]"
                    />
                    <span>{lmEnabledInput ? 'ON' : 'OFF'}</span>
                  </label>
                </div>
                {lmEnabledInput && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                        Window
                      </label>
                      <select
                        value={lmWindowInput}
                        onChange={(e) => setLmWindowInput(Number(e.target.value))}
                        className="w-full px-2.5 py-2 rounded-lg border border-amber-200 bg-white text-xs font-bold"
                      >
                        <option value={120}>2 hrs before</option>
                        <option value={180}>3 hrs before</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                        Discount (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        step="5"
                        value={lmDiscountInput}
                        onChange={(e) => setLmDiscountInput(Number(e.target.value))}
                        className="w-full px-2.5 py-2 rounded-lg border border-amber-200 bg-white text-xs font-bold"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setFareModalTrip(null)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingFare}
                  className="px-5 py-2.5 rounded-xl bg-[#cf6030] hover:bg-[#ad4825] text-white text-xs font-black disabled:opacity-50 cursor-pointer"
                >
                  {savingFare ? 'Saving...' : 'Save Fare'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Passenger Seat Manifest Modal */}
      {manifestTrip && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-6 py-4 bg-[#0f1b2d] text-white flex items-center justify-between">
              <div>
                <h3 className="font-black text-base">
                  Passenger Seat Manifest — {manifestTrip.routeSnapshot?.startCity} &rarr; {manifestTrip.routeSnapshot?.endCity}
                </h3>
                <p className="text-xs text-slate-300">
                  {manifestTrip.departureDate} at {manifestTrip.departureTime} &bull; {manifestTrip.busSnapshot?.regNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManifestTrip(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {manifestLoading ? (
                <div className="py-12 text-center text-sm text-slate-500">Loading passenger manifest...</div>
              ) : manifestData ? (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                      <span className="text-[10px] font-bold uppercase text-slate-400 block">Booked Seats</span>
                      <span className="text-lg font-black text-[#0f1b2d]">
                        {manifestData.summary.confirmedSeats} / {manifestData.summary.totalSeats}
                      </span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200">
                      <span className="text-[10px] font-bold uppercase text-emerald-700 block">Boarded</span>
                      <span className="text-lg font-black text-emerald-800">{manifestData.summary.boardedSeats}</span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200">
                      <span className="text-[10px] font-bold uppercase text-amber-700 block">Pending Locks</span>
                      <span className="text-lg font-black text-amber-800">{manifestData.summary.pendingSeats}</span>
                    </div>
                    <div className="p-3.5 rounded-2xl bg-orange-50 border border-orange-200">
                      <span className="text-[10px] font-bold uppercase text-[#ad4825] block">Gross Revenue</span>
                      <span className="text-lg font-black text-[#cf6030]">
                        Rs. {manifestData.summary.grossRevenue.toLocaleString('en-LK')}
                      </span>
                    </div>
                  </div>

                  {manifestData.manifest.length === 0 ? (
                    <div className="p-10 text-center bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-sm text-slate-500">
                      No passenger reservations on this trip yet.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-2xl">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 border-b border-slate-200 font-black uppercase text-slate-500">
                          <tr>
                            <th className="px-4 py-3">Seats</th>
                            <th className="px-4 py-3">Passenger</th>
                            <th className="px-4 py-3">Reference & C-Code</th>
                            <th className="px-4 py-3">Fare</th>
                            <th className="px-4 py-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {manifestData.manifest.map((row) => (
                            <tr key={row.id} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3">
                                <div className="flex flex-wrap gap-1">
                                  {row.seats.map((s) => (
                                    <span
                                      key={s}
                                      className="px-2 py-0.5 rounded bg-[#0f1b2d] text-white font-black text-[11px]"
                                    >
                                      {s}
                                    </span>
                                  ))}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-bold text-[#0f1b2d]">{row.passengerName}</div>
                                <div className="text-slate-500 font-mono inline-flex items-center gap-1">
                                  <Phone className="w-3 h-3" />
                                  {row.passengerPhone}
                                </div>
                              </td>
                              <td className="px-4 py-3 font-mono">
                                <div className="font-bold text-slate-800">{row.bookingReference}</div>
                                {row.cCode && <div className="text-[#cf6030] font-black">C-{row.cCode}</div>}
                              </td>
                              <td className="px-4 py-3 font-black text-[#0f1b2d] tabular-nums">
                                Rs. {row.totalAmount.toLocaleString('en-LK')}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2 py-0.5 rounded-full font-black uppercase text-[10px] ${
                                    row.boarded
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : row.status === 'confirmed'
                                      ? 'bg-sky-100 text-sky-800'
                                      : row.status === 'cancelled'
                                      ? 'bg-red-100 text-red-700'
                                      : 'bg-amber-100 text-amber-800'
                                  }`}
                                >
                                  {row.boarded ? 'Boarded' : row.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Assign Driver / Conductor Modal */}
      {assignTrip && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-black text-[#0f1b2d] text-base">Assign Driver & Conductor</h3>
                <p className="text-xs text-slate-500">
                  {assignTrip.routeSnapshot?.startCity} &rarr; {assignTrip.routeSnapshot?.endCity} ({assignTrip.departureDate})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAssignTrip(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {assignLoading ? (
              <div className="py-8 text-center text-sm text-slate-500">Loading crew roster...</div>
            ) : (
              <>
                <div className="space-y-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Assigned Crew ({tripAssignments.length})
                  </h4>
                  {tripAssignments.length === 0 ? (
                    <p className="text-xs text-slate-500 p-3 bg-slate-50 rounded-xl border border-slate-200">
                      No staff assigned yet. Assign a crew member below so they can access Trip GPS & Ticket Scanner.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {tripAssignments.map((a) => (
                        <div
                          key={a.id}
                          className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                        >
                          <div>
                            <span className="font-black text-[#0f1b2d]">{a.name}</span>
                            <span className="ml-2 px-2 py-0.5 rounded bg-orange-100 text-[#ad4825] font-bold text-[10px]">
                              {a.assignedRole}
                            </span>
                            <div className="text-slate-500 font-mono mt-0.5">{a.phone || a.email}</div>
                          </div>
                          <button
                            type="button"
                            disabled={assignBusy}
                            onClick={() => void handleRemoveAssignment(a.staffId)}
                            className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                            title="Unassign"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {staffRoster.length === 0 ? (
                  <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                    <p className="font-bold">You have not added any active Driver or Conductor login accounts yet.</p>
                    <Link
                      href="/owner/contacts"
                      className="inline-flex items-center gap-1.5 font-black text-[#cf6030] underline"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Create Crew Account in Crew & Contacts &rarr;
                    </Link>
                  </div>
                ) : (
                  <form onSubmit={handleAssignCrew} className="space-y-3 pt-2 border-t border-slate-100">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                          Select Crew Member
                        </label>
                        <select
                          value={selectedStaffId}
                          onChange={(e) => setSelectedStaffId(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                        >
                          {staffRoster.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.role})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase mb-1">
                          Trip Role
                        </label>
                        <select
                          value={selectedCrewRole}
                          onChange={(e) => setSelectedCrewRole(e.target.value as 'Conductor' | 'Driver')}
                          className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-bold bg-white"
                        >
                          <option value="Conductor">Conductor</option>
                          <option value="Driver">Driver</option>
                        </select>
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={assignBusy}
                      className="w-full py-2.5 rounded-xl bg-[#cf6030] hover:bg-[#ad4825] text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>{assignBusy ? 'Assigning...' : 'Assign to Trip'}</span>
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </OwnerShell>
  );
}
