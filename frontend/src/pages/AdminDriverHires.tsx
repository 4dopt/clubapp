import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Download,
  RefreshCw,
  Filter,
  Search,
  Plus,
  CheckCircle2,
  Clock,
  TrendingUp,
  PoundSterling,
  ShieldCheck,
  CreditCard,
  Banknote,
} from 'lucide-react';
import { useAuth } from '../auth';
import {
  DRIVER_DEPOSIT_GBP,
  DRIVER_HIRE_FEE_GBP,
  DriverHireLog,
  DriverPaymentMethod,
  getLondonDateStrForHire,
  getStoredDriverHires,
  logDriverHire,
  markDriverHireReturned,
  syncDriverHiresFromSupabase,
} from '../driverHireStore';
import { sanitizeCsvCell } from '../utils/securityGuard';

type TimeFilter = 'today' | 'yesterday' | 'past_7' | 'past_30' | 'all' | 'custom';

function shiftIsoDate(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatReadableDate(isoDate: string, todayIso: string, yesterdayIso: string): string {
  if (isoDate === todayIso) return 'Today';
  if (isoDate === yesterdayIso) return 'Yesterday';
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

export function AdminDriverHires() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const todayIso = useMemo(() => getLondonDateStrForHire(new Date()), []);
  const yesterdayIso = useMemo(() => shiftIsoDate(todayIso, -1), [todayIso]);

  const [logs, setLogs] = useState<DriverHireLog[]>(() => getStoredDriverHires());
  const [refreshing, setRefreshing] = useState(false);

  // Quick Add Bar States
  const [guestName, setGuestName] = useState('');
  const [bayNumber, setBayNumber] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<DriverPaymentMethod>('card');
  const [submitting, setSubmitting] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string>('');

  // Filter States
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('past_30');
  const [customFrom, setCustomFrom] = useState<string>(() => shiftIsoDate(getLondonDateStrForHire(new Date()), -14));
  const [customTo, setCustomTo] = useState<string>(() => getLondonDateStrForHire(new Date()));
  const [statusFilter, setStatusFilter] = useState<'all' | 'out' | 'returned'>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | 'card' | 'cash'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const synced = await syncDriverHiresFromSupabase();
      setLogs(synced);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    handleRefresh();
    const onUpdate = () => setLogs(getStoredDriverHires());
    window.addEventListener('playgolf-driver-hires-updated', onUpdate);
    window.addEventListener('storage', onUpdate);
    return () => {
      window.removeEventListener('playgolf-driver-hires-updated', onUpdate);
      window.removeEventListener('storage', onUpdate);
    };
  }, []);

  const handleAddHire = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const created = await logDriverHire({
        guestName,
        bayNumber,
        quantity,
        paymentMethod,
        staffName: user?.name || 'Reception Desk',
      });
      setLogs(getStoredDriverHires());
      setGuestName('');
      setBayNumber('');
      setQuantity(1);
      setBannerMsg(
        `Logged ${created.quantity} driver${created.quantity > 1 ? 's' : ''} for ${created.guest_name} (£${created.hire_fee_gbp} hire + £${created.deposit_gbp} refundable deposit).`
      );
      setTimeout(() => setBannerMsg(''), 4000);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReturnDeposit = async (id: string) => {
    await markDriverHireReturned(id, user?.name || 'Reception Desk');
    setLogs(getStoredDriverHires());
  };

  // Global Headline Stats (Today + Active Out + All-Time)
  const headlineStats = useMemo(() => {
    const todayLogs = logs.filter((l) => l.date_str === todayIso);
    const todayDrivers = todayLogs.reduce((s, l) => s + (l.quantity || 1), 0);
    const todayRevenue = todayLogs.reduce((s, l) => s + (l.hire_fee_gbp || 0), 0);

    const activeOutLogs = logs.filter((l) => l.deposit_status === 'out');
    const activeOutDrivers = activeOutLogs.reduce((s, l) => s + (l.quantity || 1), 0);
    const activeDepositsHeld = activeOutLogs.reduce((s, l) => s + (l.deposit_gbp || 0), 0);

    const allTimeDrivers = logs.reduce((s, l) => s + (l.quantity || 1), 0);
    const allTimeRevenue = logs.reduce((s, l) => s + (l.hire_fee_gbp || 0), 0);

    return {
      todayDrivers,
      todayRevenue,
      todayTransactions: todayLogs.length,
      activeOutDrivers,
      activeDepositsHeld,
      allTimeDrivers,
      allTimeRevenue,
    };
  }, [logs, todayIso]);

  const dateBounds = useMemo<{ from: string | null; to: string | null; label: string }>(() => {
    switch (timeFilter) {
      case 'today':
        return { from: todayIso, to: todayIso, label: `Today (${todayIso})` };
      case 'yesterday':
        return { from: yesterdayIso, to: yesterdayIso, label: `Yesterday (${yesterdayIso})` };
      case 'past_7':
        return { from: shiftIsoDate(todayIso, -6), to: todayIso, label: 'Past 7 Days' };
      case 'past_30':
        return { from: shiftIsoDate(todayIso, -29), to: todayIso, label: 'Past 30 Days' };
      case 'custom': {
        const f = customFrom && customTo && customFrom > customTo ? customTo : customFrom;
        const t = customFrom && customTo && customFrom > customTo ? customFrom : customTo;
        return { from: f || null, to: t || null, label: `${f || '...'} → ${t || '...'}` };
      }
      case 'all':
      default:
        return { from: null, to: null, label: 'All Time' };
    }
  }, [timeFilter, todayIso, yesterdayIso, customFrom, customTo]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (dateBounds.from && l.date_str < dateBounds.from) return false;
      if (dateBounds.to && l.date_str > dateBounds.to) return false;
      if (statusFilter !== 'all' && l.deposit_status !== statusFilter) return false;
      if (methodFilter !== 'all' && l.payment_method !== methodFilter) return false;
      if (q) {
        const hay = `${l.guest_name} ${l.bay_number} ${l.logged_by} ${l.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [logs, dateBounds, statusFilter, methodFilter, searchQuery]);

  const filteredTotals = useMemo(() => {
    const drivers = filteredLogs.reduce((s, l) => s + (l.quantity || 1), 0);
    const hireRevenue = filteredLogs.reduce((s, l) => s + (l.hire_fee_gbp || 0), 0);
    const cardRevenue = filteredLogs
      .filter((l) => l.payment_method === 'card')
      .reduce((s, l) => s + (l.hire_fee_gbp || 0), 0);
    const cashRevenue = filteredLogs
      .filter((l) => l.payment_method === 'cash')
      .reduce((s, l) => s + (l.hire_fee_gbp || 0), 0);
    const depositsStillHeld = filteredLogs
      .filter((l) => l.deposit_status === 'out')
      .reduce((s, l) => s + (l.deposit_gbp || 0), 0);
    const uniqueDays = Math.max(1, new Set(filteredLogs.map((l) => l.date_str)).size);
    return {
      drivers,
      hireRevenue,
      cardRevenue,
      cashRevenue,
      depositsStillHeld,
      avgPerActiveDay: hireRevenue / uniqueDays,
    };
  }, [filteredLogs]);

  // Daily Bar Chart (Last 10 days or filtered window up to 14 days)
  const dailyChart = useMemo(() => {
    const map = new Map<string, { dateStr: string; drivers: number; revenue: number }>();

    const chartStart =
      dateBounds.from && dateBounds.to
        ? dateBounds.from
        : shiftIsoDate(todayIso, -9);
    const chartEnd = dateBounds.to || todayIso;

    const startMs = new Date(`${chartStart}T00:00:00Z`).getTime();
    const endMs = new Date(`${chartEnd}T00:00:00Z`).getTime();
    const span = Math.round((endMs - startMs) / 86400000);
    if (span >= 0 && span <= 14) {
      for (let i = 0; i <= span; i++) {
        const d = shiftIsoDate(chartStart, i);
        map.set(d, { dateStr: d, drivers: 0, revenue: 0 });
      }
    }

    for (const l of filteredLogs) {
      const entry = map.get(l.date_str) || { dateStr: l.date_str, drivers: 0, revenue: 0 };
      entry.drivers += l.quantity || 1;
      entry.revenue += l.hire_fee_gbp || 0;
      map.set(l.date_str, entry);
    }

    return Array.from(map.values())
      .sort((a, b) => a.dateStr.localeCompare(b.dateStr))
      .slice(-14)
      .map((d) => ({
        ...d,
        shortLabel:
          d.dateStr === todayIso
            ? 'Today'
            : new Date(`${d.dateStr}T00:00:00Z`).toLocaleDateString('en-GB', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                timeZone: 'UTC',
              }),
      }));
  }, [filteredLogs, dateBounds, todayIso]);

  const maxDailyDrivers = useMemo(
    () => Math.max(...dailyChart.map((d) => d.drivers), 1),
    [dailyChart]
  );

  const handleExportCsv = () => {
    const rows = [
      ['PLAYGOLF NORTHWICK PARK — DRIVER HIRE REVENUE & DEPOSIT LOG'],
      ['Filter Scope', dateBounds.label],
      ['Generated At', new Date().toLocaleString('en-GB')],
      ['Total Drivers Rented', String(filteredTotals.drivers)],
      ['Total Driver Hire Revenue (£5 each)', `£${filteredTotals.hireRevenue.toFixed(2)}`],
      ['Card Hire Revenue', `£${filteredTotals.cardRevenue.toFixed(2)}`],
      ['Cash Hire Revenue', `£${filteredTotals.cashRevenue.toFixed(2)}`],
      ['Security Deposits Currently Held (£20 each)', `£${filteredTotals.depositsStillHeld.toFixed(2)}`],
      [],
      [
        'Date',
        'Time (UK)',
        'Guest / Member',
        'Bay Number',
        'Drivers Qty',
        'Hire Revenue (£)',
        'Security Deposit (£)',
        'Payment Method',
        'Deposit Status',
        'Logged By Staff',
        'Returned At',
      ],
      ...filteredLogs.map((l) => [
        sanitizeCsvCell(l.date_str),
        sanitizeCsvCell(l.time_str),
        `"${sanitizeCsvCell(l.guest_name).replace(/"/g, '""')}"`,
        `"${sanitizeCsvCell(l.bay_number || '').replace(/"/g, '""')}"`,
        String(l.quantity),
        `£${l.hire_fee_gbp.toFixed(2)}`,
        `£${l.deposit_gbp.toFixed(2)}`,
        l.payment_method.toUpperCase(),
        l.deposit_status === 'returned' ? 'Returned (£20 Refunded)' : 'Out on Range (£20 Held)',
        `"${sanitizeCsvCell(l.logged_by).replace(/"/g, '""')}"`,
        l.returned_at ? new Date(l.returned_at).toLocaleString('en-GB') : '',
      ]),
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((r) => r.join(',')).join('\n');
    const link = document.createElement('a');
    link.setAttribute('href', encodeURI(csvContent));
    link.setAttribute('download', `playgolf_driver_hires_${todayIso}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="admin-page-container" style={{ color: '#0f172a', flex: 1 }}>
      {/* Top Bar */}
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
            onClick={handleRefresh}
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
            <RefreshCw size={15} /> {refreshing ? 'Syncing...' : 'Refresh'}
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
            <Download size={15} /> Export CSV
          </button>
        </div>
      </div>

      {/* Header */}
      <div>
        <h1 style={{ fontSize: '1.6rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.2, marginBottom: '6px' }}>
          Driver Hire Logs &amp; Revenue Analytics
        </h1>
        <p style={{ fontSize: '0.92rem', color: '#475569', lineHeight: 1.45 }}>
          Track daily driver rentals (<strong>£{DRIVER_HIRE_FEE_GBP} hire fee</strong> + <strong>£{DRIVER_DEPOSIT_GBP} refundable security deposit</strong> per driver), total rental income, and active deposits out on the bays.
        </p>
      </div>

      {/* 1. HEADLINE ANALYTICS KPI CARDS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '12px' }}>
        <div
          style={{
            background: 'linear-gradient(135deg, #ecfdf5 0%, #ffffff 100%)',
            border: '1.5px solid #a7f3d0',
            borderRadius: '18px',
            padding: '16px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#047857', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Hired Today
            </span>
            <PoundSterling size={18} color="#047857" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.05 }}>
            £{headlineStats.todayRevenue.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#065f46', fontWeight: 700, marginTop: '6px' }}>
            {headlineStats.todayDrivers} {headlineStats.todayDrivers === 1 ? 'driver' : 'drivers'} rented today (£{DRIVER_HIRE_FEE_GBP} each)
          </div>
        </div>

        <div
          style={{
            background: 'linear-gradient(135deg, #f0f9ff 0%, #ffffff 100%)',
            border: '1.5px solid #bae6fd',
            borderRadius: '18px',
            padding: '16px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#0284c7', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Filtered Period Earnings
            </span>
            <TrendingUp size={18} color="#0284c7" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.05 }}>
            £{filteredTotals.hireRevenue.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#0369a1', fontWeight: 700, marginTop: '6px' }}>
            {filteredTotals.drivers} {filteredTotals.drivers === 1 ? 'driver' : 'drivers'} &bull; Card £{filteredTotals.cardRevenue} / Cash £{filteredTotals.cashRevenue}
          </div>
        </div>

        <div
          style={{
            background: headlineStats.activeOutDrivers > 0 ? 'linear-gradient(135deg, #fffbeb 0%, #ffffff 100%)' : '#ffffff',
            border: headlineStats.activeOutDrivers > 0 ? '1.5px solid #fcd34d' : '1px solid #e2e8f0',
            borderRadius: '18px',
            padding: '16px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#b45309', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Drivers Currently Out
            </span>
            <Clock size={18} color="#d97706" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.05 }}>
            {headlineStats.activeOutDrivers}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#92400e', fontWeight: 700, marginTop: '6px' }}>
            £{headlineStats.activeDepositsHeld.toFixed(2)} in £{DRIVER_DEPOSIT_GBP} deposits currently held
          </div>
        </div>

        <div
          style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '18px',
            padding: '16px',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <span style={{ fontSize: '0.73rem', fontWeight: 800, color: '#7e22ce', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              All-Time Driver Revenue
            </span>
            <ShieldCheck size={18} color="#7e22ce" />
          </div>
          <div style={{ fontSize: '2rem', fontWeight: 900, color: '#0f172a', lineHeight: 1.05 }}>
            £{headlineStats.allTimeRevenue.toFixed(2)}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#6b21a8', fontWeight: 700, marginTop: '6px' }}>
            {headlineStats.allTimeDrivers} total drivers rented all-time
          </div>
        </div>
      </div>

      {/* 2. QUICK ADD BAR ON LOGS PAGE */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #cbd5e1',
          borderRadius: '18px',
          padding: '16px 18px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ fontSize: '0.86rem', fontWeight: 800, color: '#0f172a', marginBottom: '10px' }}>
          + Quick Log New Driver Hire (£{DRIVER_HIRE_FEE_GBP} Hire + £{DRIVER_DEPOSIT_GBP} Deposit)
        </div>
        <form
          onSubmit={handleAddHire}
          style={{
            display: 'flex',
            gap: '8px',
            flexWrap: 'wrap',
            alignItems: 'center',
          }}
        >
          <input
            type="text"
            placeholder="Guest name or PG-ID (optional)"
            value={guestName}
            onChange={(e) => setGuestName(e.target.value)}
            style={{
              flex: '1 1 180px',
              height: '42px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: '#0f172a',
            }}
          />
          <input
            type="text"
            placeholder="Bay # (optional)"
            value={bayNumber}
            onChange={(e) => setBayNumber(e.target.value)}
            style={{
              width: '135px',
              height: '42px',
              padding: '0 12px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: '#0f172a',
            }}
          />
          <select
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            style={{
              height: '42px',
              padding: '0 10px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '0.84rem',
              fontWeight: 800,
              color: '#0f172a',
            }}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'Driver' : 'Drivers'} (£{n * DRIVER_HIRE_FEE_GBP} + £{n * DRIVER_DEPOSIT_GBP} dep)
              </option>
            ))}
          </select>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as DriverPaymentMethod)}
            style={{
              height: '42px',
              padding: '0 10px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '0.84rem',
              fontWeight: 800,
              color: '#0f172a',
            }}
          >
            <option value="card">Card</option>
            <option value="cash">Cash</option>
          </select>
          <button
            type="submit"
            disabled={submitting}
            style={{
              height: '42px',
              padding: '0 18px',
              borderRadius: '10px',
              border: 'none',
              background: '#047857',
              color: '#ffffff',
              fontSize: '0.85rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              cursor: 'pointer',
            }}
          >
            <Plus size={16} /> Log Hire (+£{quantity * DRIVER_HIRE_FEE_GBP})
          </button>
        </form>
        {bannerMsg && (
          <div
            style={{
              marginTop: '10px',
              padding: '9px 12px',
              borderRadius: '10px',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#065f46',
              fontSize: '0.82rem',
              fontWeight: 700,
            }}
          >
            {bannerMsg}
          </div>
        )}
      </div>

      {/* 3. DAILY REVENUE & VOLUME BAR CHART */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '20px',
          padding: '18px 20px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '12px' }}>
          <div>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
              Daily Driver Rentals &amp; Earnings (£{DRIVER_HIRE_FEE_GBP} / Driver)
            </h2>
            <p style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
              Number of drivers hired and net £5 hire revenue earned each day.
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${Math.max(1, dailyChart.length)}, minmax(48px, 1fr))`,
            gap: '8px',
            alignItems: 'end',
            overflowX: 'auto',
            paddingTop: '8px',
          }}
        >
          {dailyChart.map((d) => {
            const barH = Math.round((d.drivers / maxDailyDrivers) * 90);
            const isToday = d.dateStr === todayIso;
            return (
              <div
                key={d.dateStr}
                style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px' }}
              >
                <div style={{ fontSize: '0.72rem', fontWeight: 900, color: '#047857' }}>
                  £{d.revenue}
                </div>
                <div
                  style={{
                    width: '100%',
                    maxWidth: '34px',
                    height: '96px',
                    background: '#f1f5f9',
                    borderRadius: '8px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'flex-end',
                    overflow: 'hidden',
                    border: isToday ? '1.5px solid #047857' : '1px solid #e2e8f0',
                  }}
                  title={`${d.shortLabel}: ${d.drivers} drivers (£${d.revenue} hire revenue)`}
                >
                  {d.drivers > 0 && (
                    <div
                      style={{
                        height: `${Math.max(8, barH)}px`,
                        background: 'linear-gradient(180deg, #10b981 0%, #047857 100%)',
                      }}
                    />
                  )}
                </div>
                <div style={{ fontSize: '0.68rem', fontWeight: isToday ? 900 : 700, color: isToday ? '#047857' : '#475569', textAlign: 'center' }}>
                  {d.shortLabel}
                </div>
                <div style={{ fontSize: '0.62rem', color: '#64748b', fontWeight: 700 }}>
                  {d.drivers} {d.drivers === 1 ? 'drv' : 'drvs'}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4. FILTERS PANEL */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '20px',
          padding: '18px',
          boxShadow: 'var(--shadow-sm)',
          display: 'flex',
          flexDirection: 'column',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '7px', fontSize: '0.9rem', fontWeight: 800, color: '#0f172a' }}>
            <Filter size={16} color="#047857" /> Filter Driver Hire Logs
          </div>
          <span style={{ fontSize: '0.76rem', fontWeight: 800, color: '#047857', background: '#ecfdf5', border: '1px solid #a7f3d0', padding: '4px 10px', borderRadius: '999px' }}>
            {filteredLogs.length} {filteredLogs.length === 1 ? 'Entry' : 'Entries'} &bull; {filteredTotals.drivers} Drivers &bull; £{filteredTotals.hireRevenue.toFixed(2)} Earned
          </span>
        </div>

        <div style={{ display: 'flex', gap: '7px', flexWrap: 'wrap' }}>
          {[
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: 'past_7', label: 'Past 7 Days' },
            { id: 'past_30', label: 'Past 30 Days' },
            { id: 'all', label: 'All Time' },
            { id: 'custom', label: 'Custom Dates...' },
          ].map((p) => {
            const active = timeFilter === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setTimeFilter(p.id as TimeFilter)}
                style={{
                  padding: '7px 13px',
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

        {timeFilter === 'custom' && (
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '12px', padding: '10px 12px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 800 }}>
              From:
              <input
                type="date"
                value={customFrom}
                onChange={(e) => setCustomFrom(e.target.value)}
                style={{ padding: '6px 9px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontWeight: 700 }}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', fontWeight: 800 }}>
              To:
              <input
                type="date"
                value={customTo}
                onChange={(e) => setCustomTo(e.target.value)}
                style={{ padding: '6px 9px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontWeight: 700 }}
              />
            </label>
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            style={{ height: '40px', padding: '0 10px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.82rem', fontWeight: 700 }}
          >
            <option value="all">All Deposit Statuses</option>
            <option value="out">Out on Range (£20 Deposit Held)</option>
            <option value="returned">Returned (£20 Deposit Refunded)</option>
          </select>

          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value as any)}
            style={{ height: '40px', padding: '0 10px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.82rem', fontWeight: 700 }}
          >
            <option value="all">Card &amp; Cash</option>
            <option value="card">Card Only</option>
            <option value="cash">Cash Only</option>
          </select>

          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
            <input
              type="text"
              placeholder="Search guest, bay, or staff..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ width: '100%', height: '40px', padding: '0 10px 0 33px', borderRadius: '10px', border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.82rem', fontWeight: 600 }}
            />
          </div>
        </div>
      </div>

      {/* 5. ITEMIZED DRIVER HIRE LOGS LIST */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '20px',
          padding: '18px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        {filteredLogs.length === 0 ? (
          <div style={{ padding: '32px 16px', textAlign: 'center', color: '#64748b', fontSize: '0.88rem' }}>
            No driver hire logs match this filter yet. Use the quick logger above or on the Reception Dashboard whenever a guest hires a driver!
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {filteredLogs.map((l) => {
              const isOut = l.deposit_status === 'out';
              return (
                <div
                  key={l.id}
                  style={{
                    background: isOut ? '#fffbeb' : '#f8fafc',
                    border: isOut ? '1.5px solid #fcd34d' : '1px solid #e2e8f0',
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
                      <span
                        style={{
                          background: l.date_str === todayIso ? '#047857' : '#e2e8f0',
                          color: l.date_str === todayIso ? '#ffffff' : '#334155',
                          fontSize: '0.72rem',
                          fontWeight: 900,
                          padding: '3px 9px',
                          borderRadius: '7px',
                        }}
                      >
                        {formatReadableDate(l.date_str, todayIso, yesterdayIso)} &bull; {l.time_str}
                      </span>

                      <span
                        style={{
                          background: '#ecfdf5',
                          color: '#047857',
                          border: '1px solid #a7f3d0',
                          fontSize: '0.72rem',
                          fontWeight: 900,
                          padding: '2px 8px',
                          borderRadius: '999px',
                        }}
                      >
                        {l.quantity} {l.quantity === 1 ? 'Driver' : 'Drivers'} &bull; +£{l.hire_fee_gbp} Hire
                      </span>

                      <span
                        style={{
                          background: '#f1f5f9',
                          color: '#334155',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        {l.payment_method === 'cash' ? <Banknote size={12} /> : <CreditCard size={12} />}
                        {l.payment_method === 'cash' ? 'Cash' : 'Card'}
                      </span>

                      <span
                        style={{
                          background: isOut ? '#fef3c7' : '#e0f2fe',
                          color: isOut ? '#b45309' : '#0369a1',
                          border: isOut ? '1px solid #fcd34d' : '1px solid #bae6fd',
                          fontSize: '0.7rem',
                          fontWeight: 800,
                          padding: '2px 8px',
                          borderRadius: '999px',
                        }}
                      >
                        {isOut
                          ? `£${l.deposit_gbp} Deposit Held (Out)`
                          : `✓ £${l.deposit_gbp} Deposit Refunded`}
                      </span>
                    </div>

                    <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#0f172a' }}>
                      {l.guest_name}
                      {l.bay_number ? (
                        <span style={{ color: '#047857', marginLeft: '8px', fontSize: '0.84rem' }}>
                          &bull; {l.bay_number}
                        </span>
                      ) : null}
                    </div>

                    <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '2px', fontWeight: 600 }}>
                      Logged by {l.logged_by}
                      {l.returned_at
                        ? ` • Returned ${new Date(l.returned_at).toLocaleTimeString('en-GB', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}`
                        : ''}
                    </div>
                  </div>

                  {isOut ? (
                    <button
                      type="button"
                      onClick={() => handleReturnDeposit(l.id)}
                      style={{
                        background: '#047857',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '10px',
                        padding: '9px 14px',
                        fontSize: '0.8rem',
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <CheckCircle2 size={15} /> Mark Returned (Refund £{l.deposit_gbp})
                    </button>
                  ) : (
                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#047857', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      <CheckCircle2 size={15} /> Returned
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
