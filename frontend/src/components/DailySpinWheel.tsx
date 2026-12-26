import React, { useEffect, useMemo, useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Sparkles,
  Clock,
  Copy,
  Check,
  QrCode,
  X,
  ChevronDown,
  ChevronUp,
  Flame,
  ShieldCheck,
  AlertCircle,
  Trophy,
  Gift,
} from 'lucide-react';
import { useAuth } from '../auth';
import {
  DailySpinRecord,
  SPIN_PRIZES,
  claimDailySpin,
  fetchDailySpinStatus,
  getCountdownHMSLondon,
  getPrizeByKey,
  getPrizeIndexByKey,
} from '../dailySpinStore';

const WHEEL_SIZE = 276;
const CENTER = WHEEL_SIZE / 2;
const OUTER_R = 132;
const INNER_BEZEL_R = 118;
const SLICE_R = 114;
const LABEL_R = 76;

const SLICE_GRADIENTS = [
  { id: 'pgSlice0', c1: '#059669', c2: '#064e3b' }, // +10 PTS
  { id: 'pgSlice1', c1: '#1e293b', c2: '#090d16' }, // +20 PTS
  { id: 'pgSlice2', c1: '#0d9488', c2: '#065f46' }, // +35 PTS
  { id: 'pgSlice3', c1: '#0c4a6e', c2: '#0f172a' }, // 10% SHOP
  { id: 'pgSlice4', c1: '#10b981', c2: '#047857' }, // +50 PTS
  { id: 'pgSlice5', c1: '#312e81', c2: '#0f172a' }, // 10% BAY
  { id: 'pgSlice6', c1: '#047857', c2: '#022c22' }, // 25 BALLS
  { id: 'pgSlice7', c1: '#f59e0b', c2: '#b45309' }, // 100 PTS JACKPOT
];

const SLICE_DISPLAY = [
  { top: '+10', sub: 'PTS', color: '#ecfdf5' },
  { top: '+20', sub: 'PTS', color: '#f8fafc' },
  { top: '+35', sub: 'PTS', color: '#ffffff' },
  { top: '10%', sub: 'SHOP', color: '#bae6fd' },
  { top: '+50', sub: 'PTS', color: '#d1fae5' },
  { top: '10%', sub: 'BAY', color: '#fde68a' },
  { top: '25', sub: 'BALLS', color: '#ffffff' },
  { top: '100★', sub: 'JACKPOT', color: '#fffbeb' },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function buildSlicePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)} Z`;
}

function playPegTick(freq = 640, gainLevel = 0.055) {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, ctx.currentTime + 0.035);
    gain.gain.setValueAtTime(gainLevel, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.042);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.045);
    setTimeout(() => ctx.close().catch(() => {}), 140);
  } catch {
    /* Web Audio optional */
  }
}

function playWinFanfare(isJackpot = false) {
  const notes = isJackpot
    ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
    : [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, idx) => {
    window.setTimeout(() => playPegTick(f, isJackpot ? 0.11 : 0.085), idx * 95);
  });
}

const CONFETTI_PIECES = Array.from({ length: 24 }).map((_, i) => {
  const colors = ['#fbbf24', '#34d399', '#ffffff', '#f59e0b', '#10b981', '#fde68a', '#38bdf8'];
  return {
    left: `${4 + (i * 4.05) % 92}%`,
    color: colors[i % colors.length],
    delay: `${(i % 8) * 55}ms`,
    duration: `${1.5 + (i % 4) * 0.25}s`,
    size: i % 3 === 0 ? 10 : 7,
    rotate: `${(i % 2 === 0 ? 1 : -1) * (15 + (i * 11) % 35)}deg`,
    isCircle: i % 4 === 0,
  };
});

// Exact decelerating peg tick schedule over 4.6s
const PEG_TICK_TIMES_MS = [
  80, 170, 265, 365, 475, 595, 725, 865, 1020, 1190,
  1380, 1590, 1830, 2100, 2400, 2740, 3120, 3540, 3960, 4300,
];

function MiniWheelIcon({ spinning }: { spinning: boolean }) {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 40 40"
      style={{
        display: 'block',
        flexShrink: 0,
        animation: spinning ? 'pgMiniWheelSpin 6.5s linear infinite' : 'none',
        filter: 'drop-shadow(0 2px 5px rgba(0,0,0,0.4))',
      }}
    >
      <circle cx="20" cy="20" r="19" fill="#fbbf24" />
      <circle cx="20" cy="20" r="16.5" fill="#090d16" />
      {[
        '#10b981', '#0f172a', '#047857', '#0284c7',
        '#10b981', '#312e81', '#059669', '#f59e0b',
      ].map((fill, i) => (
        <path
          key={i}
          d={buildSlicePath(20, 20, 15.5, i * 45 - 90, i * 45 - 45)}
          fill={fill}
          stroke="#fde68a"
          strokeWidth="0.6"
        />
      ))}
      <circle cx="20" cy="20" r="4.5" fill="#fde047" stroke="#090d16" strokeWidth="1" />
    </svg>
  );
}

export function DailySpinWheel() {
  const { user, setUser, refresh } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [todaySpin, setTodaySpin] = useState<DailySpinRecord | null>(null);
  const [streakCount, setStreakCount] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [rotation, setRotation] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [winFlash, setWinFlash] = useState(false);
  const [justWon, setJustWon] = useState(false);
  const [bulbPhase, setBulbPhase] = useState(0);
  const [showOdds, setShowOdds] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [now, setNow] = useState<Date>(() => new Date());
  const spinTimerRef = useRef<number | null>(null);
  const tickTimersRef = useRef<number[]>([]);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    fetchDailySpinStatus(user.id)
      .then((status) => {
        if (!active) return;
        setTodaySpin(status.todaySpin);
        setStreakCount(status.streakCount);
        if (status.todaySpin) {
          const idx = getPrizeIndexByKey(status.todaySpin.prize_key);
          setRotation((360 - idx * 45) % 360);
        }
      })
      .catch(() => {});

    // Tick every second so the floating HH:MM:SS countdown stays live
    const clockInterval = window.setInterval(() => setNow(new Date()), 1000);
    return () => {
      active = false;
      window.clearInterval(clockInterval);
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      tickTimersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, [user?.id]);

  // Animate chasing marquee bulbs around the bezel when modal is open
  useEffect(() => {
    if (!isOpen) return;
    const ms = spinning ? 85 : winFlash ? 120 : 520;
    const id = window.setInterval(() => setBulbPhase((p) => (p + 1) % 16), ms);
    return () => window.clearInterval(id);
  }, [isOpen, spinning, winFlash]);

  const countdownHMS = useMemo(() => getCountdownHMSLondon(now), [now]);

  if (!user) return null;

  const hasSpunToday = Boolean(todaySpin);
  const activeDayInCycle = streakCount > 0 ? ((streakCount - 1) % 7) + 1 : 0;
  const activePrizeDef = todaySpin ? getPrizeByKey(todaySpin.prize_key) : null;
  const isJackpotWin = todaySpin?.prize_key === 'pts_100_jackpot';

  const handleCloseModal = () => {
    if (spinning) return;
    setIsOpen(false);
  };

  const handleSpin = async () => {
    if (spinning || hasSpunToday) return;
    setErrorMsg('');
    setSpinning(true);
    setShowConfetti(false);
    setWinFlash(false);
    setJustWon(false);

    tickTimersRef.current.forEach((t) => window.clearTimeout(t));
    tickTimersRef.current = [];

    try {
      const result = await claimDailySpin(user);
      const prizeIdx = getPrizeIndexByKey(result.spin.prize_key);
      const jitter = Math.floor(Math.random() * 11) - 5; // -5..+5 deg inside slice
      const landingMod = (360 - prizeIdx * 45) % 360;
      const baseTurns = 360 * 7;
      const currentMod = ((rotation % 360) + 360) % 360;
      const delta = baseTurns + ((landingMod - currentMod + 360) % 360) + jitter;

      setRotation((prev) => prev + delta);
      playPegTick(520, 0.08);

      if (!result.already_spun) {
        PEG_TICK_TIMES_MS.forEach((ms, i) => {
          const id = window.setTimeout(
            () => playPegTick(420 + (i % 4) * 55, Math.max(0.03, 0.065 - i * 0.0015)),
            ms
          );
          tickTimersRef.current.push(id);
        });
      }

      const animMs = result.already_spun ? 650 : 4650;
      spinTimerRef.current = window.setTimeout(() => {
        setSpinning(false);
        setTodaySpin(result.spin);
        setStreakCount(result.spin.streak_count || 1);

        if (!result.already_spun) {
          setJustWon(true);
          setWinFlash(true);
          setShowConfetti(true);
          playWinFanfare(result.spin.prize_key === 'pts_100_jackpot');

          window.setTimeout(() => setWinFlash(false), 1800);
          window.setTimeout(() => setShowConfetti(false), 2900);

          if (result.new_points !== (user.points ?? 0) || result.tier !== user.tier) {
            setUser({
              ...user,
              points: result.new_points,
              points_balance: result.new_points,
              tier: result.tier,
            });
          }
          refresh().catch(() => {});
        }
      }, animMs);
    } catch (err: any) {
      setSpinning(false);
      setErrorMsg(err?.message || 'Could not spin right now. Please try again.');
    }
  };

  const handleCopyCode = (code: string) => {
    try {
      navigator.clipboard?.writeText(code);
    } catch {
      /* ignore */
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  return (
    <>
      <style>{`
        @keyframes pgMiniWheelSpin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes pgHaloPulse {
          0%, 100% { box-shadow: 0 8px 24px rgba(6, 40, 30, 0.42), 0 0 0 0 rgba(251, 191, 36, 0.55); }
          50% { box-shadow: 0 10px 28px rgba(6, 40, 30, 0.5), 0 0 0 8px rgba(251, 191, 36, 0); }
        }
        @keyframes pgPointerWobble {
          0%, 100% { transform: translateX(-50%) rotate(0deg); }
          35% { transform: translateX(-50%) rotate(-18deg); }
          70% { transform: translateX(-50%) rotate(8deg); }
        }
        @keyframes pgConfettiBurst {
          0% { transform: translateY(-14px) rotate(0deg) scale(1); opacity: 1; }
          85% { opacity: 1; }
          100% { transform: translateY(340px) rotate(320deg) scale(0.7); opacity: 0; }
        }
        @keyframes pgWinPop {
          0% { transform: scale(0.84); opacity: 0; }
          60% { transform: scale(1.04); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes pgCenterPulse {
          0%, 100% { box-shadow: 0 4px 16px rgba(0,0,0,0.55), 0 0 0 0 rgba(253, 224, 71, 0.55); }
          50% { box-shadow: 0 4px 16px rgba(0,0,0,0.55), 0 0 0 9px rgba(253, 224, 71, 0); }
        }
        @keyframes pgGoldFlash {
          0% { opacity: 0.75; transform: scale(0.88); }
          100% { opacity: 0; transform: scale(1.3); }
        }
      `}</style>

      {/* FLOATING RIGHT-SIDE LAUNCHER PILL */}
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={hasSpunToday ? `Daily Spin cooldown ${countdownHMS}` : 'Open Daily Free Spin Wheel'}
        style={{
          position: 'fixed',
          bottom: 'calc(88px + env(safe-area-inset-bottom, 0px))',
          right: 'max(12px, calc(50vw - 228px))',
          zIndex: 950,
          display: 'inline-flex',
          alignItems: 'center',
          gap: '8px',
          padding: '6px 12px 6px 6px',
          borderRadius: '999px',
          border: hasSpunToday
            ? '1px solid rgba(16, 185, 129, 0.5)'
            : '1.5px solid #fbbf24',
          background: hasSpunToday
            ? 'linear-gradient(135deg, rgba(6, 24, 18, 0.94) 0%, rgba(15, 23, 42, 0.94) 100%)'
            : 'linear-gradient(135deg, #064e3b 0%, #090d16 100%)',
          backdropFilter: 'blur(10px)',
          color: '#ffffff',
          cursor: 'pointer',
          animation: hasSpunToday ? 'none' : 'pgHaloPulse 2.3s ease-in-out infinite',
          boxShadow: '0 8px 22px rgba(6, 24, 18, 0.38)',
          transition: 'transform 0.16s ease',
        }}
      >
        {/* Notification Dot Badge */}
        {!hasSpunToday && (
          <span
            style={{
              position: 'absolute',
              top: '-4px',
              left: '-2px',
              width: '18px',
              height: '18px',
              borderRadius: '50%',
              background: '#ef4444',
              border: '2px solid #ffffff',
              color: '#ffffff',
              fontSize: '0.62rem',
              fontWeight: 900,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 6px rgba(239,68,68,0.5)',
            }}
          >
            1
          </span>
        )}

        <MiniWheelIcon spinning={!hasSpunToday} />

        <div style={{ textAlign: 'left', lineHeight: 1.15 }}>
          {hasSpunToday ? (
            <>
              <div
                style={{
                  fontSize: '0.54rem',
                  fontWeight: 800,
                  letterSpacing: '0.07em',
                  color: '#6ee7b7',
                  textTransform: 'uppercase',
                }}
              >
                Next Spin
              </div>
              <div
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  color: '#ffffff',
                  letterSpacing: '0.03em',
                }}
              >
                {countdownHMS}
              </div>
            </>
          ) : (
            <>
              <div
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 900,
                  color: '#fde047',
                  letterSpacing: '0.03em',
                  whiteSpace: 'nowrap',
                }}
              >
                FREE SPIN
              </div>
              <div
                style={{
                  fontSize: '0.58rem',
                  fontWeight: 700,
                  color: '#d1fae5',
                  whiteSpace: 'nowrap',
                }}
              >
                Tap to Win
              </div>
            </>
          )}
        </div>
      </button>

      {/* GAMIFIED SPIN WHEEL POPUP MODAL */}
      {isOpen && (
        <div
          onClick={handleCloseModal}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(6, 12, 18, 0.8)',
            backdropFilter: 'blur(7px)',
            zIndex: 1300,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '14px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: '400px',
              maxHeight: '92dvh',
              overflowY: 'auto',
              borderRadius: '26px',
              padding: '18px 16px 16px 16px',
              background: 'radial-gradient(circle at 50% 18%, #0d6e4f 0%, #064e3b 38%, #061310 100%)',
              border: '1.5px solid rgba(251, 191, 36, 0.5)',
              color: '#ffffff',
              boxShadow: '0 28px 70px rgba(0, 0, 0, 0.6)',
              overflowX: 'hidden',
            }}
          >
            {/* Confetti Burst */}
            {showConfetti && (
              <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 30, overflow: 'hidden' }}>
                {CONFETTI_PIECES.map((c, idx) => (
                  <span
                    key={idx}
                    style={{
                      position: 'absolute',
                      top: '48px',
                      left: c.left,
                      width: `${c.size}px`,
                      height: c.isCircle ? `${c.size}px` : `${c.size + 4}px`,
                      borderRadius: c.isCircle ? '50%' : '2px',
                      background: c.color,
                      transform: `rotate(${c.rotate})`,
                      animation: `pgConfettiBurst ${c.duration} ease-out ${c.delay} forwards`,
                    }}
                  />
                ))}
              </div>
            )}

            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px', marginBottom: '10px' }}>
              <div>
                <div
                  style={{
                    fontSize: '0.62rem',
                    fontWeight: 900,
                    letterSpacing: '0.1em',
                    color: '#fde68a',
                    textTransform: 'uppercase',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Sparkles size={12} color="#fbbf24" />
                  PlayGolf Daily Club Wheel
                </div>
                <h3
                  style={{
                    fontFamily: 'var(--font-heading)',
                    fontSize: '1.3rem',
                    fontWeight: 800,
                    color: '#ffffff',
                    margin: '2px 0 0 0',
                    lineHeight: 1.15,
                  }}
                >
                  {hasSpunToday ? 'Come Back Tomorrow!' : 'Spin to Win Free Perks'}
                </h3>
              </div>

              <button
                type="button"
                onClick={handleCloseModal}
                disabled={spinning}
                aria-label="Close Spin Wheel"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.22)',
                  background: 'rgba(9,13,22,0.45)',
                  color: spinning ? '#64748b' : '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: spinning ? 'default' : 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={17} />
              </button>
            </div>

            {/* Live Status / Countdown Bar */}
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 12px',
                borderRadius: '999px',
                fontSize: '0.68rem',
                fontWeight: 800,
                marginBottom: '12px',
                background: hasSpunToday ? 'rgba(9,13,22,0.52)' : 'rgba(251, 191, 36, 0.2)',
                border: hasSpunToday
                  ? '1px solid rgba(110, 231, 183, 0.35)'
                  : '1px solid rgba(251, 191, 36, 0.55)',
                color: hasSpunToday ? '#a7f3d0' : '#fde68a',
              }}
            >
              {hasSpunToday ? (
                <>
                  <Clock size={12} />
                  Next free spin in{' '}
                  <span style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#ffffff' }}>
                    {countdownHMS}
                  </span>
                </>
              ) : (
                <>
                  <Flame size={12} color="#fbbf24" />
                  1 Free Daily Spin Ready &bull; Win up to +100 PTS or 25 Balls
                </>
              )}
            </div>

            {/* Wheel Stage */}
            <div
              style={{
                position: 'relative',
                width: `${WHEEL_SIZE}px`,
                height: `${WHEEL_SIZE}px`,
                margin: '4px auto 14px auto',
              }}
            >
              {/* Win Flash Halo */}
              {winFlash && (
                <div
                  style={{
                    position: 'absolute',
                    inset: '-10px',
                    borderRadius: '50%',
                    background: 'radial-gradient(circle, rgba(251,191,36,0.55) 0%, rgba(251,191,36,0) 70%)',
                    pointerEvents: 'none',
                    zIndex: 2,
                    animation: 'pgGoldFlash 1.4s ease-out forwards',
                  }}
                />
              )}

              {/* Springy Gold Flapper Pointer at 12 O'Clock */}
              <div
                style={{
                  position: 'absolute',
                  top: '-10px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  transformOrigin: '50% 6px',
                  zIndex: 14,
                  animation: spinning ? 'pgPointerWobble 0.16s ease-in-out infinite' : 'none',
                  filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.55))',
                }}
              >
                <svg width="28" height="32" viewBox="0 0 28 32">
                  <defs>
                    <linearGradient id="pgPointerGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#fef08a" />
                      <stop offset="55%" stopColor="#f59e0b" />
                      <stop offset="100%" stopColor="#b45309" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M 4 5 Q 14 -1 24 5 L 14 30 Z"
                    fill="url(#pgPointerGrad)"
                    stroke="#fffbeb"
                    strokeWidth="1.5"
                  />
                  <circle cx="14" cy="9" r="3.2" fill="#090d16" stroke="#fef3c7" strokeWidth="1" />
                </svg>
              </div>

              {/* Stationary Outer Metallic Bezel + 16 Chasing Marquee Lights */}
              <svg
                width={WHEEL_SIZE}
                height={WHEEL_SIZE}
                viewBox={`0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`}
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 3,
                  pointerEvents: 'none',
                  filter: 'drop-shadow(0 14px 28px rgba(0, 0, 0, 0.55))',
                }}
              >
                <defs>
                  <linearGradient id="pgOuterRimGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#fef3c7" />
                    <stop offset="30%" stopColor="#d97706" />
                    <stop offset="65%" stopColor="#fde047" />
                    <stop offset="100%" stopColor="#92400e" />
                  </linearGradient>
                </defs>
                <circle cx={CENTER} cy={CENTER} r={OUTER_R} fill="url(#pgOuterRimGrad)" />
                <circle cx={CENTER} cy={CENTER} r={OUTER_R - 4} fill="none" stroke="#78350f" strokeWidth="1.5" />
                <circle cx={CENTER} cy={CENTER} r={INNER_BEZEL_R} fill="#090d16" />

                {/* 16 Chasing Marquee Lights */}
                {Array.from({ length: 16 }).map((_, i) => {
                  const pt = polarToCartesian(CENTER, CENTER, (OUTER_R + INNER_BEZEL_R) / 2, i * 22.5 - 90);
                  const lit = winFlash
                    ? true
                    : spinning
                      ? i % 4 === bulbPhase % 4 || (i + 2) % 4 === bulbPhase % 4
                      : (i + bulbPhase) % 2 === 0;
                  return (
                    <g key={i}>
                      {lit && (
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={5.2}
                          fill={i % 2 === 0 ? 'rgba(254, 240, 138, 0.45)' : 'rgba(110, 231, 183, 0.45)'}
                        />
                      )}
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={2.9}
                        fill={lit ? (i % 2 === 0 ? '#fef08a' : '#ffffff') : '#52340b'}
                        stroke="#78350f"
                        strokeWidth="0.6"
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Rotating Prize Wheel Disc */}
              <svg
                width={WHEEL_SIZE}
                height={WHEEL_SIZE}
                viewBox={`0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`}
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 5,
                  transform: `rotate(${rotation}deg)`,
                  transition: spinning
                    ? 'transform 4.6s cubic-bezier(0.11, 0.88, 0.16, 1)'
                    : 'none',
                }}
              >
                <defs>
                  {SLICE_GRADIENTS.map((g) => (
                    <radialGradient key={g.id} id={g.id} cx="50%" cy="50%" r="55%">
                      <stop offset="28%" stopColor={g.c2} />
                      <stop offset="100%" stopColor={g.c1} />
                    </radialGradient>
                  ))}
                  <radialGradient id="pgGlossOverlay" cx="35%" cy="28%" r="65%">
                    <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
                    <stop offset="55%" stopColor="rgba(255,255,255,0.03)" />
                    <stop offset="100%" stopColor="rgba(0,0,0,0.22)" />
                  </radialGradient>
                </defs>

                {SPIN_PRIZES.map((prize, idx) => {
                  const startDeg = idx * 45 - 90 - 22.5;
                  const endDeg = idx * 45 - 90 + 22.5;
                  const midDeg = idx * 45 - 90;
                  const labelPos = polarToCartesian(CENTER, CENTER, LABEL_R, midDeg);
                  const disp = SLICE_DISPLAY[idx];
                  const pegPos = polarToCartesian(CENTER, CENTER, SLICE_R - 2, startDeg);

                  return (
                    <g key={prize.key}>
                      <path
                        d={buildSlicePath(CENTER, CENTER, SLICE_R, startDeg, endDeg)}
                        fill={`url(#${SLICE_GRADIENTS[idx].id})`}
                        stroke="rgba(253, 224, 71, 0.55)"
                        strokeWidth="1.2"
                      />
                      {/* Glossy segment divider peg */}
                      <circle cx={pegPos.x} cy={pegPos.y} r="2.2" fill="#fef3c7" stroke="#78350f" strokeWidth="0.6" />
                      {/* Stacked Crisp Slice Label */}
                      <g transform={`translate(${labelPos.x.toFixed(1)}, ${labelPos.y.toFixed(1)}) rotate(${midDeg + 90})`}>
                        <text
                          y="-4"
                          fill={disp.color}
                          fontSize="12.5"
                          fontWeight="900"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          style={{ fontFamily: 'var(--font-heading)', letterSpacing: '0.01em' }}
                        >
                          {disp.top}
                        </text>
                        <text
                          y="9"
                          fill={disp.color}
                          fontSize="7.4"
                          fontWeight="800"
                          textAnchor="middle"
                          dominantBaseline="middle"
                          opacity="0.92"
                          style={{ fontFamily: 'var(--font-main)', letterSpacing: '0.08em' }}
                        >
                          {disp.sub}
                        </text>
                      </g>
                    </g>
                  );
                })}

                {/* Glossy Dome Sheen Overlay */}
                <circle cx={CENTER} cy={CENTER} r={SLICE_R} fill="url(#pgGlossOverlay)" pointerEvents="none" />
                {/* Inner Hub Ring */}
                <circle cx={CENTER} cy={CENTER} r={34} fill="#090d16" stroke="#fbbf24" strokeWidth="2.5" />
              </svg>

              {/* 3D Embossed Gold Center SPIN Medallion */}
              <button
                type="button"
                onClick={handleSpin}
                disabled={spinning || hasSpunToday}
                style={{
                  position: 'absolute',
                  top: '50%',
                  left: '50%',
                  transform: 'translate(-50%, -50%)',
                  width: '62px',
                  height: '62px',
                  borderRadius: '50%',
                  border: '2.5px solid #fef3c7',
                  background: hasSpunToday
                    ? 'radial-gradient(circle at 35% 30%, #475569 0%, #0f172a 100%)'
                    : 'radial-gradient(circle at 35% 30%, #fef08a 0%, #f59e0b 55%, #b45309 100%)',
                  color: hasSpunToday ? '#94a3b8' : '#090d16',
                  fontSize: hasSpunToday ? '0.68rem' : '0.82rem',
                  fontWeight: 900,
                  letterSpacing: '0.05em',
                  cursor: spinning || hasSpunToday ? 'default' : 'pointer',
                  zIndex: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  animation: !hasSpunToday && !spinning ? 'pgCenterPulse 2.1s ease-in-out infinite' : 'none',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.55)',
                }}
              >
                {spinning ? '...' : hasSpunToday ? 'DONE' : 'SPIN'}
              </button>
            </div>

            {/* Error Alert */}
            {errorMsg && (
              <div
                style={{
                  marginBottom: '10px',
                  padding: '8px 10px',
                  borderRadius: '10px',
                  background: 'rgba(239, 68, 68, 0.2)',
                  border: '1px solid rgba(248, 113, 113, 0.45)',
                  color: '#fecaca',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <AlertCircle size={14} /> {errorMsg}
              </div>
            )}

            {/* Primary Action Button OR Celebratory Win Card */}
            {!hasSpunToday ? (
              <button
                type="button"
                onClick={handleSpin}
                disabled={spinning}
                style={{
                  width: '100%',
                  height: '46px',
                  borderRadius: '14px',
                  border: '1px solid rgba(254, 243, 199, 0.65)',
                  background: spinning
                    ? 'rgba(255,255,255,0.14)'
                    : 'linear-gradient(135deg, #fde047 0%, #f59e0b 60%, #d97706 100%)',
                  color: spinning ? '#e2e8f0' : '#090d16',
                  fontSize: '0.92rem',
                  fontWeight: 900,
                  letterSpacing: '0.02em',
                  cursor: spinning ? 'default' : 'pointer',
                  boxShadow: spinning ? 'none' : '0 8px 20px rgba(245, 158, 11, 0.38)',
                  marginBottom: '12px',
                }}
              >
                {spinning ? 'Good Luck — Spinning...' : 'Spin Free Now'}
              </button>
            ) : (
              todaySpin && (
                <div
                  style={{
                    background: isJackpotWin
                      ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.26) 0%, rgba(16, 185, 129, 0.22) 100%)'
                      : 'rgba(16, 185, 129, 0.16)',
                    border: isJackpotWin
                      ? '1.5px solid #fbbf24'
                      : '1px solid rgba(52, 211, 153, 0.45)',
                    borderRadius: '16px',
                    padding: '13px',
                    marginBottom: '12px',
                    animation: justWon ? 'pgWinPop 0.45s cubic-bezier(0.2, 0.9, 0.25, 1.2)' : 'none',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
                    <div style={{ minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: '0.62rem',
                          fontWeight: 900,
                          color: isJackpotWin ? '#fde047' : '#a7f3d0',
                          textTransform: 'uppercase',
                          letterSpacing: '0.08em',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        {isJackpotWin ? <Trophy size={12} /> : <Gift size={12} />}
                        {isJackpotWin ? 'JACKPOT WINNER!' : "Today's Prize Won"}
                      </div>
                      <div style={{ fontSize: '1.08rem', fontWeight: 900, color: '#ffffff', marginTop: '2px' }}>
                        {todaySpin.prize_label}
                      </div>
                      {todaySpin.streak_bonus_points > 0 && (
                        <div style={{ fontSize: '0.72rem', color: '#fde047', fontWeight: 800, marginTop: '2px' }}>
                          +{todaySpin.streak_bonus_points} PTS 7-Day Streak Bonus added!
                        </div>
                      )}
                      {activePrizeDef && (
                        <div style={{ fontSize: '0.7rem', color: '#d1fae5', marginTop: '2px' }}>
                          {activePrizeDef.note}
                        </div>
                      )}
                    </div>

                    {todaySpin.prize_type === 'discount' && todaySpin.discount_code && (
                      <button
                        type="button"
                        onClick={() => handleCopyCode(todaySpin.discount_code!)}
                        style={{
                          background: '#ffffff',
                          color: '#090d16',
                          border: 'none',
                          borderRadius: '10px',
                          padding: '9px 11px',
                          fontSize: '0.74rem',
                          fontWeight: 900,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {copiedCode ? <Check size={13} color="#047857" /> : <Copy size={12} />}
                        {copiedCode ? 'Copied' : todaySpin.discount_code}
                      </button>
                    )}
                  </div>

                  {/* Inline Reception QR Voucher when 25 Free Range Balls is won */}
                  {todaySpin.prize_type === 'voucher' && todaySpin.voucher_code && (
                    <div
                      style={{
                        marginTop: '12px',
                        background: '#ffffff',
                        borderRadius: '14px',
                        padding: '14px',
                        textAlign: 'center',
                        color: '#0f172a',
                      }}
                    >
                      <div style={{ display: 'inline-flex', padding: '6px', background: '#fff', borderRadius: '10px' }}>
                        <QRCodeSVG value={todaySpin.voucher_code} size={156} level="M" />
                      </div>
                      <div
                        style={{
                          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                          fontSize: '0.82rem',
                          fontWeight: 900,
                          color: '#047857',
                          marginTop: '6px',
                        }}
                      >
                        {todaySpin.voucher_code}
                      </div>
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          color: '#065f46',
                          marginTop: '4px',
                        }}
                      >
                        <ShieldCheck size={13} /> Single-use voucher &bull; Scan at Reception
                      </div>
                    </div>
                  )}
                </div>
              )
            )}

            {/* 7-Day Streak Milestone Bar */}
            <div
              style={{
                background: 'rgba(9, 13, 22, 0.5)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '14px',
                padding: '10px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '7px' }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#e2e8f0' }}>
                  7-Day Streak &bull; Day {activeDayInCycle || 0} / 7
                </span>
                <span style={{ fontSize: '0.64rem', fontWeight: 800, color: '#fde68a' }}>
                  Day 7: +50 PTS ★
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '5px' }}>
                {Array.from({ length: 7 }).map((_, i) => {
                  const dayNum = i + 1;
                  const filled = dayNum <= activeDayInCycle;
                  const isBonusDay = dayNum === 7;
                  return (
                    <div
                      key={dayNum}
                      style={{
                        height: '28px',
                        borderRadius: '8px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.64rem',
                        fontWeight: 900,
                        background: filled
                          ? isBonusDay
                            ? 'linear-gradient(135deg, #fde047 0%, #d97706 100%)'
                            : 'linear-gradient(135deg, #34d399 0%, #059669 100%)'
                          : isBonusDay
                            ? 'rgba(251, 191, 36, 0.14)'
                            : 'rgba(255,255,255,0.07)',
                        border: isBonusDay
                          ? '1px solid rgba(251, 191, 36, 0.55)'
                          : filled
                            ? '1px solid #6ee7b7'
                            : '1px solid rgba(255,255,255,0.1)',
                        color: filled ? '#06281e' : isBonusDay ? '#fde68a' : '#94a3b8',
                      }}
                    >
                      {isBonusDay ? '★' : `D${dayNum}`}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Collapsible Prizes & Odds */}
            <div style={{ marginTop: '10px', textAlign: 'center' }}>
              <button
                type="button"
                onClick={() => setShowOdds((v) => !v)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#a7f3d0',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <QrCode size={12} />
                {showOdds ? 'Hide Prizes & Odds' : 'View Prizes & Odds'}
                {showOdds ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>

              {showOdds && (
                <div
                  style={{
                    marginTop: '8px',
                    background: 'rgba(9, 13, 22, 0.58)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '12px',
                    padding: '8px',
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr',
                    gap: '6px',
                    textAlign: 'left',
                  }}
                >
                  {SPIN_PRIZES.map((p) => (
                    <div
                      key={p.key}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: '0.65rem',
                        padding: '4px 6px',
                        borderRadius: '6px',
                        background: 'rgba(255,255,255,0.05)',
                      }}
                    >
                      <span style={{ color: '#f8fafc', fontWeight: 700 }}>{p.label}</span>
                      <span style={{ color: '#fde68a', fontWeight: 800, marginLeft: '4px' }}>{p.odds}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
