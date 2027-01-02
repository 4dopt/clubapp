import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  QrCode,
  Users,
  Calendar,
  Clock,
  Search,
  Download,
  RefreshCw,
  Filter,
  CheckCircle2,
  CalendarClock,
  TrendingUp,
  Sparkles,
} from 'lucide-react';
import { supabase } from '../supabase';
import {
  fetchAllMembersFromSupabase,
  fetchBookingsFromSupabase,
  deriveMemberIdFromUuid,
} from '../supabaseService';
import { User } from '../api';
import { BookingItem } from '../bookingsStore';
import { sanitizeCsvCell } from '../utils/securityGuard';

type TimeScope =
  | 'today'
  | 'yesterday'
  | 'past_7'
  | 'past_30'
  | 'future_7'
  | 'future_all'
  | 'custom'
  | 'all';

type VisitKindFilter = 'all' | 'card_scan' | 'booking_checkin' | 'future_booking';
type DetailTab = 'log' | 'members';

interface UnifiedVisitRecord {
  id: string;
  userId: string;
  memberName: string;
  memberId: string;
  memberEmail: string;
  memberTier: 'Silver' | 'Gold' | 'Platinum';
  dateStr: string; // YYYY-MM-DD (Europe/London)
  timeStr: string; // HH:MM
  sortTimestamp: number;
  kind: 'card_scan' | 'booking_checkin' | 'future_booking';
  temporal: 'past' | 'today' | 'future';
  activityId: string;
  activityLabel: string;
  locationLabel: string;
  partySize: number;
  pointsAwarded: number;
  bookingCode?: string;
  paymentStatus?: 'paid' | 'pay_at_desk' | 'comp';
  priceLabel?: string;
  bookingStatus?: string;
}

function toLondonDateStr(dateInput: Date | string): string {
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(d);
  } catch {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
  }
}

function toLondonTimeStr(dateInput: Date | string): string {
  try {
    const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
    if (isNaN(d.getTime())) return '--:--';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d);
  } catch {
    return '--:--';
  }
}

function shiftIsoDate(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatFriendlyDate(isoDate: string, todayIso: string, yesterdayIso: string, tomorrowIso: string): string {
  if (isoDate === todayIso) return 'Today';
  if (isoDate === yesterdayIso) return 'Yesterday';
  if (isoDate === tomorrowIso) return 'Tomorrow';
  try {
    const [y, m, d] = isoDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    return dt.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
  } catch {
    return isoDate;
  }
}

function isVisitCheckInTransaction(txn: any): boolean {
  if (!txn || txn.type !== 'earn') return false;
  const title = String(txn.title || '').trim();
  if (!title) return false;
  if (/^Welcome Bonus/i.test(title)) return false;
  if (/Referral Bonus/i.test(title)) return false;
  if (/Tier Upgrade/i.test(title)) return false;
  if (/Daily Spin/i.test(title)) return false;
  return /Visit Check-in|Reception check-in|Card Scan|Check-In/i.test(title);
}

function inferActivityFromTxnTitle(title: string): { activityId: string; activityLabel: string; bookingCode?: string } {
  const codeMatch = title.match(/\((PG-BK[A-Z0-9-]+)\)/i);
  const bookingCode = codeMatch ? codeMatch[1].toUpperCase() : undefined;

  if (/9\s*Holes/i.test(title)) {
    return { activityId: 'nine-holes', activityLabel: '9 Holes Course', bookingCode };
  }
  if (/Putt\s*Crazy|Minigolf/i.test(title)) {
    return { activityId: 'putt-crazy', activityLabel: 'Putt Crazy Minigolf', bookingCode };
  }
  if (/Darts/i.test(title)) {
    return { activityId: 'darts-interactive', activityLabel: 'Darts Interactive', bookingCode };
  }
  if (/Coaching|Lesson/i.test(title)) {
    return { activityId: 'golf-coaching', activityLabel: 'PGA Golf Coaching', bookingCode };
  }
  if (/Fitting/i.test(title)) {
    return { activityId: 'club-fitting', activityLabel: 'Custom Club Fitting', bookingCode };
  }
  return { activityId: 'driving-range', activityLabel: 'Driving Range Card Scan', bookingCode };
}

export function AdminVisits() {
  const navigate = useNavigate();

  const [members, setMembers] = useState<User[]>([]);
  const [txns, setTxns] = useState<any[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Filters
  const todayIso = useMemo(() => toLondonDateStr(new Date()), []);
  const yesterdayIso = useMemo(() => shiftIsoDate(todayIso, -1), [todayIso]);
  const tomorrowIso = useMemo(() => shiftIsoDate(todayIso, 1), [todayIso]);

  const [timeScope, setTimeScope] = useState<TimeScope>('today');
  const [customFrom, setCustomFrom] = useState<string>(() => shiftIsoDate(toLondonDateStr(new Date()), -7));
  const [customTo, setCustomTo] = useState<string>(() => shiftIsoDate(toLondonDateStr(new Date()), 7));
  const [kindFilter, setKindFilter] = useState<VisitKindFilter>('all');
  const [activityFilter, setActivityFilter] = useState<string>('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'Silver' | 'Gold' | 'Platinum'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [detailTab, setDetailTab] = useState<DetailTab>('log');

  const loadVisitsData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const [memberList, { data: txnRows }, bookingList] = await Promise.all([
        fetchAllMembersFromSupabase(),
        supabase
          .from('transactions')
          .select('*')
          .eq('type', 'earn')
          .order('created_at', { ascending: false })
          .limit(3000),
        fetchBookingsFromSupabase(),
      ]);

      setMembers(memberList || []);
      setTxns(Array.isArray(txnRows) ? txnRows : []);
      setBookings(Array.isArray(bookingList) ? bookingList : []);
    } catch (err) {
      console.error('Failed to load visits & scans data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadVisitsData(false);
  }, [loadVisitsData]);

  // Build unified dataset combining Member Card Scans (transactions) + Past/Today/Future Bookings
  const allRecords = useMemo<UnifiedVisitRecord[]>(() => {
    const memberById = new Map<string, User>();
    const memberByCode = new Map<string, User>();
    for (const m of members) {
      memberById.set(m.id, m);
      if (m.member_id) memberByCode.set(m.member_id.toUpperCase(), m);
    }

    const records: UnifiedVisitRecord[] = [];
    const bookingCodesWithCheckInTxn = new Set<string>();

    // 1. Real Card Scans & Reception Check-In Transactions
    for (const t of txns) {
      if (!isVisitCheckInTransaction(t)) continue;
      const createdIso = String(t.created_at || '');
      const dateStr = toLondonDateStr(createdIso);
      if (!dateStr) continue;

      const timeStr = toLondonTimeStr(createdIso);
      const m = memberById.get(t.user_id);
      const inferred = inferActivityFromTxnTitle(String(t.title || ''));
      if (inferred.bookingCode) {
        bookingCodesWithCheckInTxn.add(inferred.bookingCode);
      }

      const isBookingTxn = Boolean(inferred.bookingCode) || /^Reception check-in:/i.test(String(t.title || ''));
      const temporal: 'past' | 'today' | 'future' =
        dateStr < todayIso ? 'past' : dateStr > todayIso ? 'future' : 'today';

      records.push({
        id: `txn_${t.id}`,
        userId: String(t.user_id || ''),
        memberName: m?.name || 'Club Member',
        memberId: m?.member_id || deriveMemberIdFromUuid(String(t.user_id || '')),
        memberEmail: m?.email || '',
        memberTier: (m?.tier as 'Silver' | 'Gold' | 'Platinum') || 'Silver',
        dateStr,
        timeStr,
        sortTimestamp: new Date(createdIso).getTime() || 0,
        kind: isBookingTxn ? 'booking_checkin' : 'card_scan',
        temporal,
        activityId: inferred.activityId,
        activityLabel: inferred.activityLabel,
        locationLabel: isBookingTxn ? `Booking ${inferred.bookingCode || ''}`.trim() : 'Reception QR / ID Scan',
        partySize: 1,
        pointsAwarded: Math.abs(Number(t.points) || 0),
        bookingCode: inferred.bookingCode,
      });
    }

    // 2. Bookings (Past Completed, Today Arriving/Completed, and Future Scheduled)
    for (const b of bookings) {
      if (b.status === 'cancelled') continue;
      const bCode = String(b.booking_code || '').toUpperCase();
      // Avoid double-counting a completed booking if its reception check-in transaction was already added above
      if (bCode && bookingCodesWithCheckInTxn.has(bCode) && b.status === 'completed') {
        continue;
      }

      const dateStr = String(b.date || '').slice(0, 10);
      if (!dateStr) continue;
      const timeStr = String(b.time || '12:00').slice(0, 5);
      const m =
        memberById.get(b.user_id) ||
        (b.user_member_id ? memberByCode.get(b.user_member_id.toUpperCase()) : undefined);

      const isCheckedIn = b.status === 'completed' || Boolean(b.checked_in_at);
      const temporal: 'past' | 'today' | 'future' =
        dateStr < todayIso ? 'past' : dateStr > todayIso ? 'future' : 'today';

      // Past un-checked-in bookings that were marked no-show are excluded from active visit counts
      if (b.status === 'no-show') continue;

      const kind: 'booking_checkin' | 'future_booking' =
        isCheckedIn ? 'booking_checkin' : 'future_booking';

      const parsedTs = new Date(`${dateStr}T${timeStr}:00`).getTime() || 0;

      records.push({
        id: `bk_${b.id}`,
        userId: b.user_id || m?.id || b.user_member_id || b.id,
        memberName: m?.name || b.user_name || 'Club Member',
        memberId: m?.member_id || b.user_member_id || 'PG-MEMBER',
        memberEmail: m?.email || '',
        memberTier: (m?.tier || b.member_tier || 'Silver') as 'Silver' | 'Gold' | 'Platinum',
        dateStr,
        timeStr: b.checked_in_at ? toLondonTimeStr(b.checked_in_at) : timeStr,
        sortTimestamp: b.checked_in_at ? new Date(b.checked_in_at).getTime() || parsedTs : parsedTs,
        kind,
        temporal,
        activityId: b.activity_id || 'driving-range',
        activityLabel: b.activity_name || 'Booked Session',
        locationLabel: b.bay_assignment || 'Assigned at Reception',
        partySize: Math.max(1, Number(b.party_size) || 1),
        pointsAwarded: isCheckedIn ? 100 : 0,
        bookingCode: b.booking_code,
        paymentStatus: b.payment_status,
        priceLabel: b.price,
        bookingStatus: b.status,
      });
    }

    return records.sort((a, b) => b.sortTimestamp - a.sortTimestamp);
  }, [members, txns, bookings, todayIso]);

  // Always-visible Global Snapshot KPIs (Today Card Scans, Today Total Visits, Past Visits, Future Visits)
  const globalSnapshot = useMemo(() => {
    const todayCardScans = allRecords.filter(
      (r) => r.dateStr === todayIso && (r.kind === 'card_scan' || r.kind === 'booking_checkin')
    );
    const uniqueMembersScannedToday = new Set(
      todayCardScans.map((r) => r.userId || r.memberId)
    ).size;

    const todayScheduledRemaining = allRecords.filter(
      (r) => r.dateStr === todayIso && r.kind === 'future_booking'
    );
    const totalVisitsToday = todayCardScans.length + todayScheduledRemaining.length;
    const uniqueMembersVisitingToday = new Set(
      [...todayCardScans, ...todayScheduledRemaining].map((r) => r.userId || r.memberId)
    ).size;

    const pastCompletedVisits = allRecords.filter(
      (r) => r.dateStr < todayIso && (r.kind === 'card_scan' || r.kind === 'booking_checkin')
    );
    const uniquePastVisitors = new Set(
      pastCompletedVisits.map((r) => r.userId || r.memberId)
    ).size;

    const futureScheduled = allRecords.filter(
      (r) => r.dateStr > todayIso || (r.dateStr === todayIso && r.kind === 'future_booking')
    );
    const futureTotalPlayers = futureScheduled.reduce((sum, r) => sum + (r.partySize || 1), 0);

    return {
      cardScansTodayCount: todayCardScans.length,
      uniqueMembersScannedToday,
      totalVisitsToday,
      todayAwaitingCount: todayScheduledRemaining.length,
      uniqueMembersVisitingToday,
      pastVisitsCount: pastCompletedVisits.length,
      uniquePastVisitors,
      futureBookingsCount: futureScheduled.length,
      futureTotalPlayers,
    };
  }, [allRecords, todayIso]);

  // Date window calculation for current TimeScope
  const activeDateBounds = useMemo<{ from: string | null; to: string | null; label: string }>(() => {
    const past7Start = shiftIsoDate(todayIso, -6);
    const past30Start = shiftIsoDate(todayIso, -29);
    const future7End = shiftIsoDate(todayIso, 7);

    switch (timeScope) {
      case 'today':
        return { from: todayIso, to: todayIso, label: `Today (${todayIso})` };
      case 'yesterday':
        return { from: yesterdayIso, to: yesterdayIso, label: `Yesterday (${yesterdayIso})` };
      case 'past_7':
        return { from: past7Start, to: todayIso, label: `Past 7 Days (${past7Start} → ${todayIso})` };
      case 'past_30':
        return { from: past30Start, to: todayIso, label: `Past 30 Days (${past30Start} → ${todayIso})` };
      case 'future_7':
        return { from: todayIso, to: future7End, label: `Today & Next 7 Days (${todayIso} → ${future7End})` };
      case 'future_all':
        return { from: todayIso, to: null, label: `Upcoming & Future Visits (From ${todayIso})` };
      case 'custom': {
        const f = customFrom && customTo && customFrom > customTo ? customTo : customFrom;
        const t = customFrom && customTo && customFrom > customTo ? customFrom : customTo;
        return { from: f || null, to: t || null, label: `Custom Range (${f || '...'} → ${t || '...'})` };
      }
      case 'all':
      default:
        return { from: null, to: null, label: 'All History, Today & Future' };
    }
  }, [timeScope, todayIso, yesterdayIso, customFrom, customTo]);

  // Filtered records matching all active filters
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return allRecords.filter((r) => {
      if (activeDateBounds.from && r.dateStr < activeDateBounds.from) return false;
      if (activeDateBounds.to && r.dateStr > activeDateBounds.to) return false;

      // When user explicitly picks "Upcoming & Future", hide already-completed check-ins from earlier today
      if (timeScope === 'future_all' && r.dateStr === todayIso && r.kind !== 'future_booking') {
        return false;
      }

      if (kindFilter !== 'all' && r.kind !== kindFilter) return false;
      if (activityFilter !== 'all' && r.activityId !== activityFilter) return false;
      if (tierFilter !== 'all' && r.memberTier !== tierFilter) return false;

      if (q) {
        const hay = `${r.memberName} ${r.memberId} ${r.memberEmail} ${r.bookingCode || ''} ${r.activityLabel} ${r.locationLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [allRecords, activeDateBounds, timeScope, todayIso, kindFilter, activityFilter, tierFilter, searchQuery]);

  // Filtered summary metrics
  const filteredStats = useMemo(() => {
    const cardScans = filteredRecords.filter((r) => r.kind === 'card_scan').length;
    const bookingCheckins = filteredRecords.filter((r) => r.kind === 'booking_checkin').length;
    const futureScheduled = filteredRecords.filter((r) => r.kind === 'future_booking').length;
    const uniqueMembers = new Set(filteredRecords.map((r) => r.userId || r.memberId)).size;
    const totalPlayers = filteredRecords.reduce((s, r) => s + (r.partySize || 1), 0);
    return {
      total: filteredRecords.length,
      cardScans,
      bookingCheckins,
      futureScheduled,
      uniqueMembers,
      totalPlayers,
    };
  }, [filteredRecords]);

  // Daily breakdown bars for the filtered records (up to 14 dates around the filtered set)
  const dailyBreakdown = useMemo(() => {
    const byDate = new Map<
      string,
      {
        dateStr: string;
        completedCount: number;
        futureCount: number;
        uniqueUsers: Set<string>;
      }
    >();

    // Seed contiguous days if bounded to <= 14 days so 0-visit days still show on the timeline
    if (activeDateBounds.from && activeDateBounds.to) {
      const startMs = new Date(`${activeDateBounds.from}T00:00:00Z`).getTime();
      const endMs = new Date(`${activeDateBounds.to}T00:00:00Z`).getTime();
      const spanDays = Math.round((endMs - startMs) / 86400000);
      if (spanDays >= 0 && spanDays <= 14) {
        for (let i = 0; i <= spanDays; i++) {
          const d = shiftIsoDate(activeDateBounds.from, i);
          byDate.set(d, { dateStr: d, completedCount: 0, futureCount: 0, uniqueUsers: new Set() });
        }
      }
    }

    for (const r of filteredRecords) {
      const entry = byDate.get(r.dateStr) || {
        dateStr: r.dateStr,
        completedCount: 0,
        futureCount: 0,
        uniqueUsers: new Set<string>(),
      };
      if (r.kind === 'future_booking') entry.futureCount += 1;
      else entry.completedCount += 1;
      entry.uniqueUsers.add(r.userId || r.memberId);
      byDate.set(r.dateStr, entry);
    }

    return Array.from(byDate.values())
      .sort((a, b) => a.dateStr.localeCompare(b.dateStr))
      .slice(-14)
      .map((d) => ({
        dateStr: d.dateStr,
        shortLabel:
          d.dateStr === todayIso
            ? 'Today'
            : new Date(`${d.dateStr}T00:00:00Z`).toLocaleDateString('en-GB', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                timeZone: 'UTC',
              }),
        completedCount: d.completedCount,
        futureCount: d.futureCount,
        totalCount: d.completedCount + d.futureCount,
        uniqueMembers: d.uniqueUsers.size,
      }));
  }, [filteredRecords, activeDateBounds, todayIso]);

  const maxDailyTotal = useMemo(
    () => Math.max(...dailyBreakdown.map((d) => d.totalCount), 1),
    [dailyBreakdown]
  );

  // Member frequency aggregation for "By Member" tab
  const memberFrequencyList = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        memberName: string;
        memberId: string;
        memberEmail: string;
        memberTier: 'Silver' | 'Gold' | 'Platinum';
        cardScans: number;
        bookingCheckins: number;
        futureBookings: number;
        totalVisits: number;
        pointsEarnedFromVisits: number;
        latestDate: string;
        latestTime: string;
      }
    >();

    for (const r of filteredRecords) {
      const key = r.userId || r.memberId;
      const existing = map.get(key) || {
        key,
        memberName: r.memberName,
        memberId: r.memberId,
        memberEmail: r.memberEmail,
        memberTier: r.memberTier,
        cardScans: 0,
        bookingCheckins: 0,
        futureBookings: 0,
        totalVisits: 0,
        pointsEarnedFromVisits: 0,
        latestDate: r.dateStr,
        latestTime: r.timeStr,
      };

      if (r.kind === 'card_scan') existing.cardScans += 1;
      else if (r.kind === 'booking_checkin') existing.bookingCheckins += 1;
      else existing.futureBookings += 1;

      existing.totalVisits += 1;
      existing.pointsEarnedFromVisits += r.pointsAwarded || 0;

      if (`${r.dateStr} ${r.timeStr}` > `${existing.latestDate} ${existing.latestTime}`) {
        existing.latestDate = r.dateStr;
        existing.latestTime = r.timeStr;
      }
      map.set(key, existing);
    }

    return Array.from(map.values()).sort((a, b) => b.totalVisits - a.totalVisits);
  }, [filteredRecords]);

  const handleExportCsv = () => {
    const rows = [
      ['PLAYGOLF NORTHWICK PARK — MEMBER CARD SCANS & VISITS REPORT'],
      ['Filter Scope', activeDateBounds.label],
      ['Generated At', new Date().toLocaleString('en-GB')],
      ['Unique Members in Filter', String(filteredStats.uniqueMembers)],
      ['Card Scans', String(filteredStats.cardScans)],
      ['Booked Check-Ins', String(filteredStats.bookingCheckins)],
      ['Future Scheduled Visits', String(filteredStats.futureScheduled)],
      [],
      [
        'Date',
        'Time (UK)',
        'Member Name',
        'Member ID',
        'Email',
        'Tier',
        'Visit Type',
        'Activity',
        'Location / Bay',
        'Players',
        'Points Credited',
        'Booking Ref',
        'Payment Status',
      ],
      ...filteredRecords.map((r) => [
        sanitizeCsvCell(r.dateStr),
        sanitizeCsvCell(r.timeStr),
        `"${sanitizeCsvCell(r.memberName).replace(/"/g, '""')}"`,
        sanitizeCsvCell(r.memberId),
        sanitizeCsvCell(r.memberEmail),
        sanitizeCsvCell(r.memberTier),
        r.kind === 'card_scan'
          ? 'Member Card Scan'
          : r.kind === 'booking_checkin'
          ? 'Booked Visit (Checked In)'
          : 'Future Scheduled Visit',
        `"${sanitizeCsvCell(r.activityLabel).replace(/"/g, '""')}"`,
        `"${sanitizeCsvCell(r.locationLabel).replace(/"/g, '""')}"`,
        String(r.partySize || 1),
        String(r.pointsAwarded || 0),
        sanitizeCsvCell(r.bookingCode || ''),
        sanitizeCsvCell(r.paymentStatus || ''),
      ]),
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((row) => row.join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `playgolf_scans_and_visits_${todayIso}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) {
    return (
      <div style={{ padding: '48px 20px', textAlign: 'center', color: '#64748b', fontSize: '0.95rem', fontWeight: 600 }}>
        Loading Member Scans &amp; Visits...
      </div>
    );
  }

  return (
    <div className="admin-page-container" style={{ color: '#0f172a', flex: 1 }}>
      {/* Top Navigation Row */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => navigate('/admin')}
          style={{
            background: '#ffffff',
            border: '1px solid #cbd5e1',
            color: '#334155',
            padding: '9px 16px',
            borderRadius: '999px',
            fontSize: '0.84rem',
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <ArrowLeft size={16} /> Back to Reception Desk
        </button>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => loadVisitsData(true)}
            disabled={refreshing}
            style={{
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              padding: '9px 14px',
              borderRadius: '12px',
              fontSize: '0.82rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={15} /> {refreshing ? 'Refreshing...' : 'Refresh Live'}
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            style={{
              background: '#047857',
              border: 'none',
              color: '#ffffff',
              padding: '9px 16px',
              borderRadius: '12px',
              fontSize: '0.82rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(4, 120, 87, 0.22)',
            }}
          >
            <Download size={15} /> Export Filtered CSV
          </button>
        </div>
      </div>

      {/* Page Title */}
      <div>
        <h1
          style={{
            fontSize: '1.6rem',
            fontWeight: 800,
            color: '#0f172a',
            display: 'flex',
            alignItems: 'center',
            gap: '9px',
            lineHeight: 1.2,
            marginBottom: '6px',
          }}
        >
          <QrCode size={25} style={{ color: '#047857', flexShrink: 0 }} /> Member Card Scans &amp; Visits
        </h1>
        <p style={{ fontSize: '0.92rem', color: '#475569', lineHeight: 1.45 }}>
          Track exactly how many unique members scanned their digital card today, total club visits today, past check-in history, and upcoming future scheduled visits.
        </p>
      </div>

      {/* 1. ALWAYS-VISIBLE LIVE SNAPSHOT: TODAY SCANS, TODAY VISITS, PAST, FUTURE */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '12px',
        }}
      >
        {/* Card 1: Members Who Scanned Card Today */}
        <button
          type="button"
          onClick={() => {
            setTimeScope('today');
            setKindFilter('card_scan');
          }}
          style={{
            textAlign: 'left',
            background: 'linear-gradient(135deg, #ecfdf5 0%, #ffffff 100%)',
            border: timeScope === 'today' && kindFilter === 'card_scan' ? '2px solid #047857' : '1.5px solid #a7f3d0',
            borderRadius: '18px',
            padding: '16px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#047857', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Members Scanned Today
            </span>
            <QrCode size={18} color="#047857" />
          </div>
          <div style={{ fontSize: '2.1rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.05 }}>
            {globalSnapshot.uniqueMembersScannedToday}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#065f46', fontWeight: 700, marginTop: '6px' }}>
            {globalSnapshot.cardScansTodayCount} total reception scans today
          </div>
        </button>

        {/* Card 2: Total Member Visits Today */}
        <button
          type="button"
          onClick={() => {
            setTimeScope('today');
            setKindFilter('all');
          }}
          style={{
            textAlign: 'left',
            background: 'linear-gradient(135deg, #f0f9ff 0%, #ffffff 100%)',
            border: timeScope === 'today' && kindFilter === 'all' ? '2px solid #0284c7' : '1.5px solid #bae6fd',
            borderRadius: '18px',
            padding: '16px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Visits Today
            </span>
            <Users size={18} color="#0284c7" />
          </div>
          <div style={{ fontSize: '2.1rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.05 }}>
            {globalSnapshot.totalVisitsToday}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 700, marginTop: '6px' }}>
            {globalSnapshot.uniqueMembersVisitingToday} unique members &bull; {globalSnapshot.todayAwaitingCount} still arriving
          </div>
        </button>

        {/* Card 3: Past Verified Visits */}
        <button
          type="button"
          onClick={() => {
            setTimeScope('past_30');
            setKindFilter('all');
          }}
          style={{
            textAlign: 'left',
            background: '#ffffff',
            border: timeScope === 'past_30' || timeScope === 'past_7' || timeScope === 'yesterday' ? '2px solid #7e22ce' : '1px solid #e2e8f0',
            borderRadius: '18px',
            padding: '16px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#7e22ce', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Past Visits (Before Today)
            </span>
            <Clock size={18} color="#7e22ce" />
          </div>
          <div style={{ fontSize: '2.1rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.05 }}>
            {globalSnapshot.pastVisitsCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#6b21a8', fontWeight: 700, marginTop: '6px' }}>
            Across {globalSnapshot.uniquePastVisitors} unique members &bull; Tap to filter
          </div>
        </button>

        {/* Card 4: Future Scheduled Visits */}
        <button
          type="button"
          onClick={() => {
            setTimeScope('future_all');
            setKindFilter('future_booking');
          }}
          style={{
            textAlign: 'left',
            background: 'linear-gradient(135deg, #fffbeb 0%, #ffffff 100%)',
            border: timeScope === 'future_all' || timeScope === 'future_7' ? '2px solid #d97706' : '1.5px solid #fde68a',
            borderRadius: '18px',
            padding: '16px',
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 800, color: '#b45309', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Future Scheduled Visits
            </span>
            <CalendarClock size={18} color="#d97706" />
          </div>
          <div style={{ fontSize: '2.1rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.05 }}>
            {globalSnapshot.futureBookingsCount}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#92400e', fontWeight: 700, marginTop: '6px' }}>
            {globalSnapshot.futureTotalPlayers} expected players booked ahead
          </div>
        </button>
      </div>

      {/* 2. FILTER CONTROL PANEL (PAST, TODAY, FUTURE, CUSTOM DATES, TYPE, ACTIVITY, TIER, SEARCH) */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '20px',
          padding: '18px',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          gap: '14px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '0.9rem', fontWeight: 800, color: '#0f172a' }}>
            <Filter size={16} color="#047857" /> Filter Scans &amp; Visits (Past, Today &amp; Future)
          </div>
          <span
            style={{
              fontSize: '0.76rem',
              fontWeight: 800,
              color: '#047857',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              padding: '4px 10px',
              borderRadius: '999px',
            }}
          >
            Showing: {activeDateBounds.label}
          </span>
        </div>

        {/* Time Period Pills */}
        <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>
          {[
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: 'past_7', label: 'Past 7 Days' },
            { id: 'past_30', label: 'Past 30 Days' },
            { id: 'future_7', label: 'Next 7 Days' },
            { id: 'future_all', label: 'All Future Visits' },
            { id: 'all', label: 'All Past & Future' },
            { id: 'custom', label: 'Custom Dates...' },
          ].map((p) => {
            const active = timeScope === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setTimeScope(p.id as TimeScope);
                  if (p.id === 'future_all' || p.id === 'future_7') {
                    if (kindFilter === 'card_scan') setKindFilter('all');
                  }
                }}
                style={{
                  padding: '8px 13px',
                  borderRadius: '999px',
                  border: active ? '1.5px solid #047857' : '1px solid #cbd5e1',
                  background: active ? '#047857' : '#f8fafc',
                  color: active ? '#ffffff' : '#334155',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Custom Date Pickers (when Custom Dates is selected) */}
        {timeScope === 'custom' && (
          <div
            style={{
              display: 'flex',
              gap: '12px',
              flexWrap: 'wrap',
              alignItems: 'center',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '14px',
              padding: '12px 14px',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', fontWeight: 800, color: '#334155' }}>
              From:
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                style={{
                  padding: '7px 10px',
                  borderRadius: '9px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: '#0f172a',
                }}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.8rem', fontWeight: 800, color: '#334155' }}>
              To:
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                style={{
                  padding: '7px 10px',
                  borderRadius: '9px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  color: '#0f172a',
                }}
              />
            </label>
          </div>
        )}

        {/* Secondary Filter Row: Visit Type, Activity, Tier, Search */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
            gap: '10px',
          }}
        >
          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#64748b', marginBottom: '4px' }}>
              Scan / Visit Type
            </label>
            <select
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as VisitKindFilter)}
              style={{
                width: '100%',
                height: '40px',
                padding: '0 10px',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                fontSize: '0.82rem',
                fontWeight: 700,
                color: '#0f172a',
              }}
            >
              <option value="all">All Scans &amp; Visits</option>
              <option value="card_scan">Member Card Scans Only</option>
              <option value="booking_checkin">Booked Visits (Checked In)</option>
              <option value="future_booking">Future Scheduled Bookings</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#64748b', marginBottom: '4px' }}>
              Activity / Department
            </label>
            <select
              value={activityFilter}
              onChange={(e) => setActivityFilter(e.target.value)}
              style={{
                width: '100%',
                height: '40px',
                padding: '0 10px',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                fontSize: '0.82rem',
                fontWeight: 700,
                color: '#0f172a',
              }}
            >
              <option value="all">All Club Activities</option>
              <option value="driving-range">Driving Range &amp; Card Scans</option>
              <option value="nine-holes">9 Holes Golf Course</option>
              <option value="putt-crazy">Putt Crazy Minigolf</option>
              <option value="golf-coaching">PGA Coaching</option>
              <option value="club-fitting">Club Fitting</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#64748b', marginBottom: '4px' }}>
              Member Tier
            </label>
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value as any)}
              style={{
                width: '100%',
                height: '40px',
                padding: '0 10px',
                borderRadius: '10px',
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                fontSize: '0.82rem',
                fontWeight: 700,
                color: '#0f172a',
              }}
            >
              <option value="all">All Tiers</option>
              <option value="Platinum">Platinum VIP</option>
              <option value="Gold">Gold Tier</option>
              <option value="Silver">Silver / Club Member</option>
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#64748b', marginBottom: '4px' }}>
              Search Member or Ref
            </label>
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }}
              />
              <input
                type="text"
                placeholder="Name, PG-ID, email, PG-BK..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: '100%',
                  height: '40px',
                  padding: '0 10px 0 33px',
                  borderRadius: '10px',
                  border: '1px solid #cbd5e1',
                  background: '#f8fafc',
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: '#0f172a',
                }}
              />
            </div>
          </div>
        </div>

        {/* Active Filter Totals Strip */}
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '14px',
            padding: '11px 14px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            fontSize: '0.82rem',
          }}
        >
          <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontWeight: 700, color: '#334155' }}>
            <span>
              Matching Visits: <strong style={{ color: '#0f172a' }}>{filteredStats.total}</strong>
            </span>
            <span>
              Unique Members: <strong style={{ color: '#047857' }}>{filteredStats.uniqueMembers}</strong>
            </span>
            <span>
              Card Scans: <strong style={{ color: '#047857' }}>{filteredStats.cardScans}</strong>
            </span>
            <span>
              Booked Check-Ins: <strong style={{ color: '#0284c7' }}>{filteredStats.bookingCheckins}</strong>
            </span>
            <span>
              Future Scheduled: <strong style={{ color: '#b45309' }}>{filteredStats.futureScheduled}</strong>
            </span>
          </div>

          {(timeScope !== 'today' || kindFilter !== 'all' || activityFilter !== 'all' || tierFilter !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setTimeScope('today');
                setKindFilter('all');
                setActivityFilter('all');
                setTierFilter('all');
                setSearchQuery('');
              }}
              style={{
                background: 'none',
                border: 'none',
                color: '#0284c7',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Reset to Today
            </button>
          )}
        </div>
      </div>

      {/* 3. DAILY TIMELINE CHART (COMPLETED SCANS vs FUTURE SCHEDULED) */}
      {dailyBreakdown.length > 1 && (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '20px',
            padding: '18px 20px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '14px' }}>
            <div>
              <h2 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', margin: 0, display: 'flex', alignItems: 'center', gap: '7px' }}>
                <TrendingUp size={18} color="#047857" /> Daily Scans &amp; Visits Breakdown
              </h2>
              <p style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                Green bars show verified card scans &amp; check-ins; amber bars show upcoming scheduled bookings.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '12px', fontSize: '0.75rem', fontWeight: 800 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#047857' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#10b981' }} /> Scanned / Checked In
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#b45309' }}>
                <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#f59e0b' }} /> Future Scheduled
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${dailyBreakdown.length}, minmax(44px, 1fr))`,
              gap: '8px',
              alignItems: 'end',
              overflowX: 'auto',
              paddingTop: '10px',
            }}
          >
            {dailyBreakdown.map((d) => {
              const completedHeight = Math.round((d.completedCount / maxDailyTotal) * 96);
              const futureHeight = Math.round((d.futureCount / maxDailyTotal) * 96);
              const isTodayBar = d.dateStr === todayIso;
              return (
                <div
                  key={d.dateStr}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <div style={{ fontSize: '0.74rem', fontWeight: 900, color: '#0f172a' }}>
                    {d.totalCount}
                  </div>
                  <div
                    style={{
                      width: '100%',
                      maxWidth: '34px',
                      height: '104px',
                      background: '#f1f5f9',
                      borderRadius: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'flex-end',
                      overflow: 'hidden',
                      border: isTodayBar ? '1.5px solid #047857' : '1px solid #e2e8f0',
                    }}
                    title={`${d.shortLabel}: ${d.completedCount} scanned/checked-in, ${d.futureCount} scheduled (${d.uniqueMembers} unique members)`}
                  >
                    {d.futureCount > 0 && (
                      <div
                        style={{
                          height: `${Math.max(6, futureHeight)}px`,
                          background: 'linear-gradient(180deg, #fbbf24 0%, #f59e0b 100%)',
                        }}
                      />
                    )}
                    {d.completedCount > 0 && (
                      <div
                        style={{
                          height: `${Math.max(6, completedHeight)}px`,
                          background: 'linear-gradient(180deg, #10b981 0%, #047857 100%)',
                        }}
                      />
                    )}
                  </div>
                  <div
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: isTodayBar ? 900 : 700,
                      color: isTodayBar ? '#047857' : '#475569',
                      textAlign: 'center',
                      lineHeight: 1.15,
                    }}
                  >
                    {d.shortLabel}
                  </div>
                  <div style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: 700 }}>
                    {d.uniqueMembers} {d.uniqueMembers === 1 ? 'mbr' : 'mbrs'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. VIEW SWITCHER TABS: ITEMIZED LOG vs BY MEMBER FREQUENCY */}
      <div
        style={{
          display: 'flex',
          background: '#e2e8f0',
          padding: '5px',
          borderRadius: '14px',
          gap: '6px',
          maxWidth: '520px',
        }}
      >
        <button
          type="button"
          onClick={() => setDetailTab('log')}
          style={{
            flex: 1,
            padding: '10px 14px',
            borderRadius: '10px',
            border: 'none',
            background: detailTab === 'log' ? '#ffffff' : 'transparent',
            color: detailTab === 'log' ? '#047857' : '#475569',
            fontWeight: 800,
            fontSize: '0.84rem',
            cursor: 'pointer',
            boxShadow: detailTab === 'log' ? 'var(--shadow-sm)' : 'none',
          }}
        >
          1. Detailed Scans &amp; Visits ({filteredRecords.length})
        </button>

        <button
          type="button"
          onClick={() => setDetailTab('members')}
          style={{
            flex: 1,
            padding: '10px 14px',
            borderRadius: '10px',
            border: 'none',
            background: detailTab === 'members' ? '#ffffff' : 'transparent',
            color: detailTab === 'members' ? '#047857' : '#475569',
            fontWeight: 800,
            fontSize: '0.84rem',
            cursor: 'pointer',
            boxShadow: detailTab === 'members' ? 'var(--shadow-sm)' : 'none',
          }}
        >
          2. By Member Summary ({memberFrequencyList.length})
        </button>
      </div>

      {/* 5. TAB CONTENT */}
      {detailTab === 'log' ? (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '20px',
            padding: '18px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          {filteredRecords.length === 0 ? (
            <div style={{ padding: '32px 16px', textAlign: 'center', color: '#64748b' }}>
              <Calendar size={32} style={{ margin: '0 auto 8px auto', display: 'block', color: '#94a3b8' }} />
              <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#0f172a', marginBottom: '4px' }}>
                No scans or visits match this filter
              </div>
              <div style={{ fontSize: '0.84rem' }}>
                Try switching the time filter above to <strong>Past 7 Days</strong>, <strong>All Future Visits</strong>, or <strong>All Past &amp; Future</strong>.
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredRecords.slice(0, 250).map((r) => {
                const isCardScan = r.kind === 'card_scan';
                const isFuture = r.kind === 'future_booking';
                return (
                  <div
                    key={r.id}
                    style={{
                      background: isFuture ? '#fffbeb' : '#f8fafc',
                      border: isFuture ? '1px solid #fde68a' : '1px solid #e2e8f0',
                      borderRadius: '14px',
                      padding: '13px 15px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                        {/* Date & Time Badge */}
                        <span
                          style={{
                            background: r.dateStr === todayIso ? '#047857' : isFuture ? '#d97706' : '#e2e8f0',
                            color: r.dateStr === todayIso || isFuture ? '#ffffff' : '#334155',
                            fontSize: '0.73rem',
                            fontWeight: 900,
                            padding: '3px 9px',
                            borderRadius: '7px',
                          }}
                        >
                          {formatFriendlyDate(r.dateStr, todayIso, yesterdayIso, tomorrowIso)} &bull; {r.timeStr}
                        </span>

                        {/* Kind Pill */}
                        <span
                          style={{
                            background: isCardScan ? '#ecfdf5' : isFuture ? '#fef3c7' : '#e0f2fe',
                            color: isCardScan ? '#047857' : isFuture ? '#92400e' : '#0369a1',
                            border: isCardScan
                              ? '1px solid #a7f3d0'
                              : isFuture
                              ? '1px solid #fcd34d'
                              : '1px solid #bae6fd',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            padding: '2px 8px',
                            borderRadius: '999px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          {isCardScan ? (
                            <>
                              <QrCode size={12} /> Card Scan
                            </>
                          ) : isFuture ? (
                            <>
                              <CalendarClock size={12} /> Future Booking
                            </>
                          ) : (
                            <>
                              <CheckCircle2 size={12} /> Booked Check-In
                            </>
                          )}
                        </span>

                        {/* Tier Pill */}
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: '6px',
                            background:
                              r.memberTier === 'Platinum'
                                ? '#0f172a'
                                : r.memberTier === 'Gold'
                                ? '#fef3c7'
                                : '#f1f5f9',
                            color:
                              r.memberTier === 'Platinum'
                                ? '#5eead4'
                                : r.memberTier === 'Gold'
                                ? '#b45309'
                                : '#475569',
                          }}
                        >
                          {r.memberTier}
                        </span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
                          {r.memberName}
                        </span>
                        <span style={{ fontSize: '0.78rem', fontFamily: 'monospace', fontWeight: 800, color: '#047857' }}>
                          {r.memberId}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '2px', fontWeight: 600 }}>
                        {r.activityLabel} &bull; {r.locationLabel}
                        {r.partySize > 1 ? ` • ${r.partySize} Players` : ''}
                        {r.bookingCode ? ` • Ref: ${r.bookingCode}` : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                      {isFuture ? (
                        <span
                          style={{
                            background: r.paymentStatus === 'pay_at_desk' ? '#fef3c7' : '#ecfdf5',
                            color: r.paymentStatus === 'pay_at_desk' ? '#b45309' : '#047857',
                            border: `1px solid ${r.paymentStatus === 'pay_at_desk' ? '#fcd34d' : '#a7f3d0'}`,
                            padding: '4px 10px',
                            borderRadius: '999px',
                            fontSize: '0.75rem',
                            fontWeight: 800,
                          }}
                        >
                          {r.paymentStatus === 'pay_at_desk'
                            ? `Collect ${r.priceLabel || ''} at Desk`
                            : `Scheduled (${r.priceLabel || 'Booked'})`}
                        </span>
                      ) : (
                        <span
                          style={{
                            background: '#ecfdf5',
                            color: '#047857',
                            border: '1px solid #a7f3d0',
                            padding: '4px 11px',
                            borderRadius: '999px',
                            fontSize: '0.78rem',
                            fontWeight: 800,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          <Sparkles size={12} /> +{r.pointsAwarded} PTS
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {filteredRecords.length > 250 && (
                <div style={{ textAlign: 'center', fontSize: '0.8rem', color: '#64748b', paddingTop: '6px', fontWeight: 700 }}>
                  Showing latest 250 of {filteredRecords.length} records. Click &ldquo;Export Filtered CSV&rdquo; above to download all rows.
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '20px',
            padding: '18px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          {memberFrequencyList.length === 0 ? (
            <div style={{ padding: '32px 16px', textAlign: 'center', color: '#64748b', fontSize: '0.88rem' }}>
              No member visits found for the selected filter.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {memberFrequencyList.map((m) => (
                <div
                  key={m.key}
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: '14px',
                    padding: '14px 16px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>{m.memberName}</span>
                      <span style={{ fontSize: '0.78rem', fontFamily: 'monospace', fontWeight: 800, color: '#047857' }}>
                        {m.memberId}
                      </span>
                      <span
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          padding: '2px 7px',
                          borderRadius: '6px',
                          background: '#e2e8f0',
                          color: '#334155',
                        }}
                      >
                        {m.memberTier}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '4px', fontWeight: 600 }}>
                      <strong>{m.cardScans}</strong> Card {m.cardScans === 1 ? 'Scan' : 'Scans'} &bull;{' '}
                      <strong>{m.bookingCheckins}</strong> Booked {m.bookingCheckins === 1 ? 'Check-In' : 'Check-Ins'}
                      {m.futureBookings > 0 ? ` • ${m.futureBookings} Upcoming Scheduled` : ''} &bull; Latest:{' '}
                      {formatFriendlyDate(m.latestDate, todayIso, yesterdayIso, tomorrowIso)} ({m.latestTime})
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    <span
                      style={{
                        background: '#047857',
                        color: '#ffffff',
                        padding: '6px 12px',
                        borderRadius: '999px',
                        fontSize: '0.8rem',
                        fontWeight: 900,
                      }}
                    >
                      {m.totalVisits} {m.totalVisits === 1 ? 'Visit' : 'Visits'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
