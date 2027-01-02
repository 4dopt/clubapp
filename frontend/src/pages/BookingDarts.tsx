import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CircleDot,
  Clock,
  Gamepad2,
  Sparkles,
  Target,
  Wrench,
  ChevronRight,
} from 'lucide-react';

const AR_GAME_MODES = [
  { id: 'killer', name: 'Killer AR', tag: 'Party Mode', desc: 'Knock out rivals in interactive target play' },
  { id: '501-pro', name: '501 Pro Tour', tag: 'Classic', desc: 'Auto-scored double-out with instant replay' },
  { id: 'shanghai', name: 'Shanghai Blitz', tag: 'Arcade', desc: 'Fast-paced target race around the board' },
  { id: 'halve-it', name: 'Halve-It', tag: 'Competitive', desc: 'Hit the lit target or halve your score' },
];

export function BookingDarts() {
  const navigate = useNavigate();

  const accent = '#7c3aed';
  const accentSoft = '#f5f3ff';
  const accentBorder = '#ddd6fe';

  return (
    <div style={{ padding: '16px 16px 32px 16px', width: '100%' }}>
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
        <button
          type="button"
          onClick={() => navigate('/booking')}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: '#ffffff',
            border: '1px solid var(--border-color)',
            color: 'var(--text-secondary)',
            padding: '7px 12px',
            borderRadius: '999px',
            fontSize: '0.78rem',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <ArrowLeft size={15} /> Back to Booking
        </button>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            color: '#b45309',
            fontSize: '0.68rem',
            fontWeight: 900,
            padding: '4px 10px',
            borderRadius: '999px',
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
          }}
        >
          <Clock size={12} /> Coming Soon
        </span>
      </div>

      {/* Header Card */}
      <div
        style={{
          background: 'linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%)',
          border: '1px solid #cbd5e1',
          borderRadius: '20px',
          padding: '18px 16px',
          marginBottom: '16px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '10px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '13px',
              background: '#ffffff',
              color: '#64748b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid #cbd5e1',
              flexShrink: 0,
            }}
          >
            <CircleDot size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.66rem', fontWeight: 800, color: '#64748b', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              SMART AR DIGITAL TARGET DARTS
            </div>
            <h1 style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--text-primary)', margin: '1px 0 0 0', lineHeight: 1.2 }}>
              Darts Interactive
            </h1>
          </div>
        </div>

        <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.45, marginBottom: '14px' }}>
          Real steel-tip darts with optical laser tracking, projection-mapped targets, and automatic scoring.
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
          <div style={{ background: '#ffffff', borderRadius: '12px', padding: '8px', textAlign: 'center', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.62rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Status</div>
            <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#b45309', marginTop: '2px' }}>Coming Soon</div>
          </div>
          <div style={{ background: '#ffffff', borderRadius: '12px', padding: '8px', textAlign: 'center', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.62rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Capacity</div>
            <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px' }}>2–8 Players</div>
          </div>
          <div style={{ background: '#ffffff', borderRadius: '12px', padding: '8px', textAlign: 'center', border: '1px solid #e2e8f0' }}>
            <div style={{ fontSize: '0.62rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Scoring</div>
            <div style={{ fontSize: '0.82rem', fontWeight: 800, color: accent, marginTop: '2px' }}>Optical AR</div>
          </div>
        </div>
      </div>

      {/* Coming Soon / Under Maintenance Notice Card */}
      <div
        style={{
          background: '#fffbeb',
          border: '1.5px solid #fcd34d',
          borderRadius: '20px',
          padding: '20px 18px',
          marginBottom: '16px',
          textAlign: 'center',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div
          style={{
            width: '52px',
            height: '52px',
            borderRadius: '16px',
            background: '#fef3c7',
            border: '1px solid #fde68a',
            color: '#d97706',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '10px',
          }}
        >
          <Wrench size={24} />
        </div>

        <div
          style={{
            fontSize: '0.66rem',
            fontWeight: 900,
            color: '#b45309',
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            marginBottom: '4px',
          }}
        >
          TEMPORARILY UNAVAILABLE &bull; UNDER MAINTENANCE
        </div>
        <h2 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', margin: '0 0 8px 0' }}>
          Interactive AR Darts Is Coming Soon
        </h2>
        <p style={{ fontSize: '0.8rem', color: '#475569', lineHeight: 1.5, margin: '0 0 16px 0' }}>
          Our smart AR digital darts lanes are currently undergoing setup &amp; maintenance and are not yet open for reservations. We&rsquo;ll notify members in the app as soon as lanes go live!
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '9px' }}>
          <button
            type="button"
            onClick={() => navigate('/booking/driving-range')}
            className="btn-primary"
            style={{
              height: '44px',
              borderRadius: '12px',
              fontSize: '0.84rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
            }}
          >
            <Target size={16} /> Book TrackMan Driving Range <ChevronRight size={15} />
          </button>

          <button
            type="button"
            onClick={() => navigate('/booking/putt-crazy')}
            className="btn-secondary"
            style={{
              height: '42px',
              borderRadius: '12px',
              fontSize: '0.82rem',
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '7px',
              background: '#ffffff',
            }}
          >
            <Sparkles size={15} color="#d97706" /> Book Putt Crazy Minigolf
          </button>
        </div>
      </div>

      {/* Preview of Upcoming Game Modes */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          borderRadius: '20px',
          padding: '16px',
          boxShadow: 'var(--shadow-sm)',
          opacity: 0.88,
        }}
      >
        <div
          style={{
            fontSize: '0.82rem',
            fontWeight: 800,
            color: 'var(--text-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '6px',
            marginBottom: '10px',
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            <Gamepad2 size={16} color={accent} /> Upcoming AR Game Modes Preview
          </span>
          <span
            style={{
              fontSize: '0.6rem',
              fontWeight: 800,
              padding: '2px 7px',
              borderRadius: '999px',
              background: accentSoft,
              border: `1px solid ${accentBorder}`,
              color: accent,
              textTransform: 'uppercase',
            }}
          >
            Preview
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          {AR_GAME_MODES.map((g) => (
            <div
              key={g.id}
              style={{
                padding: '11px',
                borderRadius: '14px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-subtle)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '5px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)' }}>{g.name}</span>
                <span
                  style={{
                    fontSize: '0.55rem',
                    fontWeight: 800,
                    padding: '2px 6px',
                    borderRadius: '999px',
                    background: '#ffffff',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border-color)',
                  }}
                >
                  {g.tag}
                </span>
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', lineHeight: 1.3 }}>{g.desc}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
