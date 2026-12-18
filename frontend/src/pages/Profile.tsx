import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  User as UserIcon,
  Mail,
  Calendar,
  ShieldCheck,
  Award,
  History,
  QrCode,
  LogOut,
  ArrowDownLeft,
  ArrowUpRight,
  HelpCircle,
  BookOpen,
  Phone,
  Sparkles,
  Percent,
  Zap,
  ChevronRight,
  Download,
  Trash2,
  FileText,
  Lock,
} from 'lucide-react';
import { useAuth } from '../auth';
import { api, Transaction } from '../api';
import { getStoredBookings } from '../bookingsStore';
import { deleteOwnAccountInSupabase, updateMarketingConsentInSupabase } from '../supabaseService';
import { QrModal } from '../components/QrModal';
import { resolveCardVisualTier } from '../components/MembershipCard';

export function Profile() {
  const { user, token, signOut, refresh, setUser } = useAuth();
  const navigate = useNavigate();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [showQrModal, setShowQrModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [savingMarketing, setSavingMarketing] = useState(false);

  const handleToggleMarketingOptIn = async () => {
    if (!user || savingMarketing) return;
    const nextVal = !Boolean(user.marketing_opt_in);
    setSavingMarketing(true);
    setUser({ ...user, marketing_opt_in: nextVal });
    await updateMarketingConsentInSupabase(user.id, nextVal);
    setSavingMarketing(false);
  };

  const handleExportMyData = () => {
    if (!user) return;
    const myBookings = getStoredBookings().filter(
      (b) => b.user_id === user.id || b.user_member_id === user.member_id
    );
    const payload = {
      exported_at: new Date().toISOString(),
      club: 'PlayGolf London — Northwick Park',
      profile: {
        id: user.id,
        member_id: user.member_id,
        name: user.name,
        email: user.email,
        tier: user.tier,
        points: user.points,
        points_ytd: user.points_ytd,
        marketing_opt_in: Boolean(user.marketing_opt_in),
        created_at: user.created_at,
      },
      bookings: myBookings,
      transactions,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `playgolf-member-data-${user.member_id || 'export'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeletingAccount(true);
    setDeleteError('');
    try {
      await deleteOwnAccountInSupabase();
      await signOut();
      navigate('/login', { replace: true });
    } catch (err: any) {
      setDeleteError(
        err?.message || 'Unable to delete account automatically. Please email help@contact.playgolfapp.co.uk.'
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  useEffect(() => {
    refresh().catch(() => {});
    if (token) {
      api.history(token)
        .then(setTransactions)
        .catch(() => setTransactions([]))
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }

    const onProfileUpdate = () => {
      if (token) {
        api.history(token).then(setTransactions).catch(() => {});
      }
    };
    window.addEventListener('playgolf-profile-synced', onProfileUpdate);
    return () => window.removeEventListener('playgolf-profile-synced', onProfileUpdate);
  }, [token, refresh]);

  if (!user) return null;

  const currentPoints = user.points ?? user.points_balance ?? 0;
  const visualTier = resolveCardVisualTier(user);
  const nextTierName =
    visualTier === 'Green' ? 'Silver' : visualTier === 'Silver' ? 'Gold' : visualTier === 'Gold' ? 'Platinum' : 'Max';
  const nextTierPoints =
    visualTier === 'Green' ? 1000 : visualTier === 'Silver' ? 10000 : visualTier === 'Gold' ? 20000 : currentPoints;
  const progressPercent =
    visualTier === 'Platinum' ? 100 : Math.min(100, Math.round((currentPoints / nextTierPoints) * 100));

  const currentDiscountPct =
    visualTier === 'Platinum' ? 25 : visualTier === 'Gold' ? 15 : visualTier === 'Silver' ? 10 : 0;
  const currentMultiplier =
    visualTier === 'Platinum' ? '2.0×' : visualTier === 'Gold' ? '1.5×' : visualTier === 'Silver' ? '1.25×' : '1.0×';

  return (
    <div style={{ padding: '16px 16px 28px 16px' }}>
      {/* Profile Header Card */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-lg)',
          padding: '22px 18px',
          boxShadow: 'var(--shadow-sm)',
          marginBottom: '16px',
          textAlign: 'center',
          position: 'relative',
        }}
      >
        {/* Avatar */}
        <div
          style={{
            width: '68px',
            height: '68px',
            borderRadius: '50%',
            background: 'var(--brand-green-subtle)',
            color: 'var(--brand-green)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.7rem',
            fontWeight: 800,
            border: '2px solid var(--brand-green-light)',
            boxShadow: 'var(--shadow-sm)',
            marginBottom: '10px',
          }}
        >
          {(user.name || 'M').charAt(0).toUpperCase()}
        </div>

        <h2
          style={{
            fontSize: '1.3rem',
            fontWeight: 800,
            color: 'var(--text-primary)',
            marginBottom: '6px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {user.name}
        </h2>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '8px',
            marginBottom: '16px',
            flexWrap: 'wrap',
          }}
        >
          <span className="tier-pill" style={{ background: 'var(--slate-dark)', color: '#fff', fontSize: '0.66rem' }}>
            {visualTier === 'Green' ? 'CLUB MEMBER' : `${visualTier} TIER`}
          </span>
          <span style={{ fontSize: '0.78rem', color: 'var(--slate-grey)', fontFamily: 'monospace', fontWeight: 700 }}>
            ID: {user.member_id}
          </span>
        </div>

        {/* Action Row */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          <button
            onClick={() => setShowQrModal(true)}
            className="btn-secondary"
            style={{
              fontSize: '0.8rem',
              padding: '10px 12px',
              background: 'var(--brand-green-subtle)',
              color: 'var(--brand-green)',
              borderColor: 'rgba(4, 120, 87, 0.3)',
              fontWeight: 700,
            }}
          >
            <QrCode size={16} /> Show QR Pass
          </button>
          <button
            onClick={() => signOut()}
            className="btn-secondary"
            style={{ fontSize: '0.8rem', padding: '10px 12px', color: '#dc2626', borderColor: '#fecaca', fontWeight: 700 }}
          >
            <LogOut size={16} /> Sign Out
          </button>
        </div>
      </div>

      {/* Membership Loyalty & Tier Card */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-lg)',
          padding: '18px 16px',
          boxShadow: 'var(--shadow-sm)',
          marginBottom: '16px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '12px',
          }}
        >
          <h3
            style={{
              fontSize: '0.98rem',
              fontWeight: 800,
              color: 'var(--text-primary)',
              margin: 0,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <Award size={18} style={{ color: '#d97706' }} /> Loyalty &amp; Tier Status
          </h3>
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 800,
              padding: '3px 9px',
              borderRadius: '9999px',
              background: currentDiscountPct > 0 ? 'var(--brand-green-subtle)' : 'var(--bg-subtle)',
              color: currentDiscountPct > 0 ? 'var(--brand-green)' : 'var(--slate-grey)',
              border: currentDiscountPct > 0 ? '1px solid rgba(4, 120, 87, 0.25)' : '1px solid var(--border-color)',
            }}
          >
            {currentDiscountPct > 0 ? `${currentDiscountPct}% Booking Discount Active` : 'Base Tier (0% Discount)'}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginBottom: '12px' }}>
          <div style={{ background: 'var(--bg-subtle)', padding: '12px 14px', borderRadius: '12px' }}>
            <div style={{ fontSize: '0.68rem', color: 'var(--slate-grey)', textTransform: 'uppercase', fontWeight: 700 }}>
              Points Balance
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--brand-green)', marginTop: '2px' }}>
              {currentPoints.toLocaleString()} <span style={{ fontSize: '0.72rem' }}>PTS</span>
            </div>
          </div>

          <div style={{ background: 'var(--bg-subtle)', padding: '12px 14px', borderRadius: '12px' }}>
            <div style={{ fontSize: '0.68rem', color: 'var(--slate-grey)', textTransform: 'uppercase', fontWeight: 700 }}>
              Lifetime YTD
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--slate-dark)', marginTop: '2px' }}>
              {(user.points_ytd || currentPoints).toLocaleString()} <span style={{ fontSize: '0.72rem' }}>PTS</span>
            </div>
          </div>
        </div>

        {/* Active Tier Perks Summary Strip */}
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '10px 12px',
            marginBottom: '14px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            <Percent size={14} style={{ color: 'var(--brand-green)' }} />
            <span>
              Booking Discount: <strong style={{ color: 'var(--brand-green)' }}>{currentDiscountPct}% OFF</strong>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            <Zap size={14} style={{ color: '#d97706' }} />
            <span>
              Earn Rate: <strong>{currentMultiplier} PTS</strong>
            </span>
          </div>
        </div>

        {/* Tier Progress Bar */}
        {visualTier !== 'Platinum' && (
          <div style={{ marginBottom: '14px' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.74rem',
                color: 'var(--slate-grey)',
                marginBottom: '6px',
                fontWeight: 700,
              }}
            >
              <span>Tier Progress to {nextTierName}</span>
              <span style={{ color: 'var(--brand-green)', fontWeight: 800 }}>
                {currentPoints.toLocaleString()} / {nextTierPoints.toLocaleString()} PTS
              </span>
            </div>
            <div style={{ width: '100%', height: '8px', background: 'var(--bg-subtle)', borderRadius: '4px', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${progressPercent}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, var(--brand-green), var(--brand-green-light))',
                  borderRadius: '4px',
                }}
              />
            </div>
          </div>
        )}

        {/* Button to Open Dedicated Upgrade & Tier Benefits Page */}
        <Link
          to="/profile/upgrade"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
            width: '100%',
            padding: '12px 14px',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, #090d16 0%, #0f172a 60%, #047857 100%)',
            color: '#ffffff',
            textDecoration: 'none',
            boxShadow: '0 4px 14px rgba(15, 23, 42, 0.16)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                background: 'rgba(255, 255, 255, 0.14)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Sparkles size={17} style={{ color: '#fbbf24' }} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#ffffff', lineHeight: 1.25 }}>
                Upgrade Membership &amp; Tier Perks
              </div>
              <div style={{ fontSize: '0.7rem', color: '#cbd5e1', fontWeight: 600, marginTop: '2px' }}>
                Plans from £10, £20 &amp; £30/mo &bull; Up to 25% off bookings
              </div>
            </div>
          </div>
          <ChevronRight size={18} style={{ color: '#34d399', flexShrink: 0 }} />
        </Link>
      </div>

      {/* Account Info Details */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-lg)',
          padding: '18px 16px',
          boxShadow: 'var(--shadow-sm)',
          marginBottom: '16px',
        }}
      >
        <h3
          style={{
            fontSize: '0.98rem',
            fontWeight: 800,
            color: 'var(--text-primary)',
            marginBottom: '14px',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <UserIcon size={18} style={{ color: 'var(--brand-green)' }} /> Account Details
        </h3>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', fontSize: '0.84rem' }}>
            <span style={{ color: 'var(--slate-grey)', display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, fontWeight: 600 }}>
              <Mail size={15} /> Email
            </span>
            <span
              style={{
                fontWeight: 700,
                color: 'var(--text-primary)',
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                textAlign: 'right',
              }}
            >
              {user.email}
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', fontSize: '0.84rem' }}>
            <span style={{ color: 'var(--slate-grey)', display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, fontWeight: 600 }}>
              <ShieldCheck size={15} /> Member Status
            </span>
            <span
              style={{
                fontWeight: 800,
                color: 'var(--brand-green)',
                background: 'var(--brand-green-subtle)',
                padding: '3px 10px',
                borderRadius: 'var(--radius-full)',
                fontSize: '0.72rem',
                whiteSpace: 'nowrap',
              }}
            >
              Active Member
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', fontSize: '0.84rem' }}>
            <span style={{ color: 'var(--slate-grey)', display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0, fontWeight: 600 }}>
              <Calendar size={15} /> Joined Club
            </span>
            <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
              {user.created_at
                ? new Date(user.created_at).toLocaleDateString('en-GB', {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : 'Active Member'}
            </span>
          </div>
        </div>
      </div>

      {/* Help and Support Section */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-lg)',
          padding: '18px 16px',
          boxShadow: 'var(--shadow-sm)',
          marginBottom: '16px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
          <h3 style={{ fontSize: '0.98rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
            <HelpCircle size={18} style={{ color: 'var(--brand-green)' }} /> Help & Support
          </h3>
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 800,
              color: '#059669',
              background: '#ecfdf5',
              padding: '2px 8px',
              borderRadius: '999px',
              border: '1px solid #a7f3d0',
            }}
          >
            9am–9pm Daily
          </span>
        </div>

        <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', margin: '0 0 14px 0', lineHeight: 1.45 }}>
          Have questions about your loyalty tier, bookings, or vouchers? Access our app knowledge base or reach our front-desk team directly.
        </p>

        {/* Quick Knowledge Base Link Card */}
        <Link
          to="/support"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 14px',
            background: 'var(--bg-subtle)',
            borderRadius: '14px',
            textDecoration: 'none',
            border: '1px solid var(--border-color)',
            marginBottom: '10px',
            transition: 'all 0.15s ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'var(--brand-green-subtle)',
                color: 'var(--brand-green)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <BookOpen size={18} />
            </div>
            <div>
              <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Knowledge Base & FAQs
              </div>
              <div style={{ fontSize: '0.72rem', color: 'var(--slate-grey)', marginTop: '1px' }}>
                Guides on points, tiers, booking & QR vouchers
              </div>
            </div>
          </div>
          <ChevronRight size={18} color="var(--slate-grey)" />
        </Link>

        {/* Telephone & Email Quick Contacts */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <a
            href="tel:+442088642020"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 8px',
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: '12px',
              color: '#15803d',
              fontSize: '0.76rem',
              fontWeight: 800,
              textDecoration: 'none',
              boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
            }}
          >
            <Phone size={15} /> Call Club Desk
          </a>

          <Link
            to="/support#contact"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 8px',
              background: '#f8fafc',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              color: 'var(--text-primary)',
              fontSize: '0.76rem',
              fontWeight: 800,
              textDecoration: 'none',
            }}
          >
            <Mail size={15} /> Email Support
          </Link>
        </div>
      </div>

      {/* Integrated Points & Visit History Section */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div
          style={{
            padding: '15px 16px',
            borderBottom: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <h3
            style={{
              fontSize: '0.98rem',
              fontWeight: 800,
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              margin: 0,
            }}
          >
            <History size={18} style={{ color: 'var(--brand-green)' }} /> Activity &amp; History Log
          </h3>
          <span style={{ fontSize: '0.74rem', color: 'var(--slate-grey)', fontWeight: 700, whiteSpace: 'nowrap' }}>
            {transactions.length} Records
          </span>
        </div>

        {loading ? (
          <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--slate-grey)', fontSize: '0.84rem' }}>
            Loading activity history...
          </div>
        ) : transactions.length === 0 ? (
          <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--slate-grey)', fontSize: '0.84rem' }}>
            No activity history found.
          </div>
        ) : (
          transactions.map((t, idx, arr) => (
            <div
              key={t.id}
              style={{
                padding: '14px 16px',
                borderBottom: idx === arr.length - 1 ? 'none' : '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '50%',
                    background: t.type === 'earn' ? 'var(--brand-green-subtle)' : '#fef2f2',
                    color: t.type === 'earn' ? 'var(--brand-green)' : '#dc2626',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {t.type === 'earn' ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: '0.86rem',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {t.title}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--slate-grey)', marginTop: '2px' }}>
                    {new Date(t.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </div>
                </div>
              </div>
              <span
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 800,
                  color: t.type === 'earn' ? 'var(--brand-green)' : '#dc2626',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {t.type === 'earn' ? `+${t.points}` : `-${t.points}`} PTS
              </span>
            </div>
          ))
        )}
      </div>

      {/* UK GDPR Privacy, Legal & Self-Service Account Controls */}
      <div
        style={{
          marginTop: '16px',
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          borderRadius: 'var(--radius-lg)',
          padding: '18px 16px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <h3
          style={{
            fontSize: '0.95rem',
            fontWeight: 800,
            color: 'var(--text-primary)',
            margin: '0 0 10px 0',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          <Lock size={16} style={{ color: 'var(--brand-green)' }} /> Privacy, Legal &amp; Data Rights
        </h3>

        {/* UK PECR Marketing Email Preference Toggle */}
        <label
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '11px 12px',
            marginBottom: '12px',
            borderRadius: '12px',
            background: Boolean(user.marketing_opt_in) ? 'var(--brand-green-subtle)' : 'var(--bg-subtle)',
            border: Boolean(user.marketing_opt_in) ? '1px solid rgba(4, 120, 87, 0.25)' : '1px solid var(--border-color)',
            cursor: savingMarketing ? 'wait' : 'pointer',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Promotional Offers &amp; Club News Emails
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.4 }}>
              {Boolean(user.marketing_opt_in)
                ? 'Subscribed to Quiet-Time 2× point deals & club news. Uncheck anytime to opt out.'
                : 'Opted out of marketing emails (you still receive essential booking & voucher emails).'}
            </div>
          </div>
          <input
            type="checkbox"
            checked={Boolean(user.marketing_opt_in)}
            disabled={savingMarketing}
            onChange={handleToggleMarketingOptIn}
            style={{ marginTop: '3px', accentColor: 'var(--brand-green)', width: '18px', height: '18px', flexShrink: 0 }}
          />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '10px' }}>
          <Link
            to="/privacy"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 8px',
              borderRadius: '10px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: '0.76rem',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            <ShieldCheck size={14} color="var(--brand-green)" /> Privacy Policy
          </Link>
          <Link
            to="/terms"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 8px',
              borderRadius: '10px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              fontSize: '0.76rem',
              fontWeight: 700,
              textDecoration: 'none',
            }}
          >
            <FileText size={14} color="var(--brand-green)" /> Terms of Service
          </Link>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          <button
            type="button"
            onClick={handleExportMyData}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 8px',
              borderRadius: '10px',
              background: '#ffffff',
              border: '1px solid var(--border-color)',
              color: 'var(--text-secondary)',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Download size={14} /> Export My Data
          </button>
          <button
            type="button"
            onClick={() => {
              setShowDeleteConfirm((v) => !v);
              setDeleteConfirmText('');
              setDeleteError('');
            }}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              padding: '10px 8px',
              borderRadius: '10px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#dc2626',
              fontSize: '0.75rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Trash2 size={14} /> Delete Account
          </button>
        </div>

        {showDeleteConfirm && (
          <div
            style={{
              marginTop: '12px',
              padding: '14px',
              borderRadius: '12px',
              background: '#fef2f2',
              border: '1px solid #fca5a5',
            }}
          >
            <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#991b1b', marginBottom: '4px' }}>
              Permanently Delete Your PlayGolf Account?
            </div>
            <p style={{ fontSize: '0.74rem', color: '#7f1d1d', margin: '0 0 10px 0', lineHeight: 1.45 }}>
              This permanently erases your member profile ({user.member_id}), loyalty points balance ({currentPoints.toLocaleString()} PTS), bookings, and vouchers. Type <strong>DELETE</strong> below to confirm:
            </p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="Type DELETE to confirm"
              className="form-input"
              style={{ marginBottom: '10px', background: '#ffffff', fontSize: '0.82rem' }}
            />
            {deleteError && (
              <div style={{ fontSize: '0.74rem', color: '#b91c1c', fontWeight: 700, marginBottom: '8px' }}>
                {deleteError}
              </div>
            )}
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                disabled={deletingAccount || deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={handleDeleteAccount}
                style={{
                  flex: 1,
                  height: '40px',
                  borderRadius: '10px',
                  border: 'none',
                  background: deleteConfirmText.trim().toUpperCase() === 'DELETE' ? '#dc2626' : '#fca5a5',
                  color: '#ffffff',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: deleteConfirmText.trim().toUpperCase() === 'DELETE' ? 'pointer' : 'not-allowed',
                }}
              >
                {deletingAccount ? 'Deleting Account...' : 'Permanently Erase Account'}
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                style={{
                  height: '40px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  background: '#ffffff',
                  color: 'var(--text-secondary)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {showQrModal && <QrModal user={user} onClose={() => setShowQrModal(false)} />}
    </div>
  );
}
