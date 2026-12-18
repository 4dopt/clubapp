import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CircleDot,
  Calendar as CalendarIcon,
  Clock,
  Users,
  Gamepad2,
  CheckCircle2,
  QrCode,
  Award,
  Sparkles,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '../auth';
import { resolveCardVisualTier } from '../components/MembershipCard';
import { BookingItem, createBooking, getTierBookingDiscountRate } from '../bookingsStore';
import { fetchBookedSlotCountsFromSupabase } from '../supabaseService';
import { BookingPassModal } from '../components/BookingPassModal';
import { FoodUpsellStep, SelectedUpsellOrder } from '../components/FoodUpsellStep';

const AR_GAME_MODES = [
  { id: 'killer', name: 'Killer AR', tag: 'Party Mode', desc: 'Knock out rivals in interactive target play' },
  { id: '501-pro', name: '501 Pro Tour', tag: 'Classic', desc: 'Auto-scored double-out with instant replay' },
  { id: 'shanghai', name: 'Shanghai Blitz', tag: 'Arcade', desc: 'Fast-paced target race around the board' },
  { id: 'halve-it', name: 'Halve-It', tag: 'Competitive', desc: 'Hit the lit target or halve your score' },
];

const DARTS_LANES = [
  { id: 'AR Darts Lane 1', name: 'AR Darts Lane 1', capacity: '2–6 Players • Main Social Lounge' },
  { id: 'AR Darts Lane 2', name: 'AR Darts Lane 2', capacity: '2–6 Players • Bar-Side High Table' },
  { id: 'AR Darts Lane 3', name: 'AR Darts Lane 3', capacity: '2–6 Players • Panoramic Screen' },
  { id: 'AR Darts VIP Booth', name: 'AR Darts VIP Booth', capacity: 'Up to 8 Players • Private Sofa & Table Service' },
];

const DURATIONS = [
  { label: '60 mins', price: 20 },
  { label: '90 mins', price: 28 },
  { label: '120 mins', price: 35 },
];

const TIME_SLOTS = ['09:30', '11:00', '12:30', '14:00', '15:30', '17:00', '18:30', '20:00'];

export function BookingDarts() {
  const navigate = useNavigate();
  const { user } = useAuth();

  // Royal Purple Subtle Theme Accents
  const accent = '#7c3aed';
  const accentDark = '#6d28d9';
  const accentSoft = '#f5f3ff';
  const accentBorder = '#ddd6fe';

  const todayIso = new Date().toISOString().split('T')[0];
  const [selectedLane, setSelectedLane] = useState<string>(DARTS_LANES[1].id);
  const [selectedGame, setSelectedGame] = useState<string>('killer');
  const [selectedDuration, setSelectedDuration] = useState<string>('60 mins');
  const [players, setPlayers] = useState<number>(4);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [selectedTime, setSelectedTime] = useState<string>('18:30');
  const [bookingError, setBookingError] = useState<string>('');
  const [slotCounts, setSlotCounts] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState<string>('');
  const [showUpsellStep, setShowUpsellStep] = useState<boolean>(false);
  const [upsellSummary, setUpsellSummary] = useState<string>('');
  const [createdBooking, setCreatedBooking] = useState<BookingItem | null>(null);
  const [passModalBooking, setPassModalBooking] = useState<BookingItem | null>(null);

  useEffect(() => {
    fetchBookedSlotCountsFromSupabase('darts-interactive', selectedDate)
      .then(setSlotCounts)
      .catch(() => setSlotCounts({}));
  }, [selectedDate]);

  useEffect(() => {
    if (selectedLane !== 'AR Darts VIP Booth' && players > 6) {
      setPlayers(6);
    }
  }, [selectedLane, players]);

  const activeDur = DURATIONS.find((d) => d.label === selectedDuration) || DURATIONS[0];
  const vipSurcharge = selectedLane === 'AR Darts VIP Booth' ? 10 : 0;
  const rawSubtotal = activeDur.price + vipSurcharge;
  const visualTier = user ? resolveCardVisualTier(user) : 'Green';
  const discountRate = getTierBookingDiscountRate(visualTier);
  const discountPct = Math.round(discountRate * 100);
  const totalPrice = Number((rawSubtotal * (1 - discountRate)).toFixed(2));

  const isPastTimeToday = (val: string, dateStr: string) => {
    if (dateStr !== todayIso) return false;
    const now = new Date();
    const nowHm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return val <= nowHm;
  };

  const handleBookSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError('');
    if (selectedDate < todayIso) {
      setBookingError('Bookings cannot be made in the past.');
      return;
    }
    if (isPastTimeToday(selectedTime, selectedDate)) {
      setBookingError('Selected time slot has already passed today. Please choose a later slot or future date.');
      return;
    }
    if ((slotCounts[selectedTime] || 0) >= 4) {
      setBookingError('All AR Darts lanes are booked for this time slot. Please select another time.');
      return;
    }
    setShowUpsellStep(true);
  };

  const handleFinalizeBooking = (upsellOrder: SelectedUpsellOrder) => {
    if (!user) {
      setBookingError('Please sign in to complete your reservation.');
      setShowUpsellStep(false);
      return;
    }

    const gameObj = AR_GAME_MODES.find((g) => g.id === selectedGame);
    const combinedNotes = [
      `Starting Mode: ${gameObj?.name || 'Killer AR'}`,
      discountPct > 0 ? `${visualTier} Tier Discount: -${discountPct}% Applied` : '',
      upsellOrder.summaryText,
      notes.trim(),
    ]
      .filter(Boolean)
      .join(' • ');

    const finalAmount = totalPrice + upsellOrder.upsellTotal;
    setUpsellSummary(upsellOrder.summaryText);

    try {
      const newBk = createBooking({
        user_id: user.id,
        user_name: user.name,
        user_member_id: user.member_id,
        member_tier: user.tier || 'Silver',
        activity_id: 'darts-interactive',
        activity_name: 'Darts Interactive Lane',
        date: selectedDate,
        time: selectedTime,
        duration: selectedDuration,
        party_size: players,
        bay_assignment: selectedLane,
        payment_status: 'pay_at_desk',
        price: `£${finalAmount.toFixed(2)}`,
        notes: combinedNotes,
      });

      setShowUpsellStep(false);
      setCreatedBooking(newBk);
    } catch (err: any) {
      setShowUpsellStep(false);
      setBookingError(err?.message || 'Unable to create booking. Please check your active booking limits.');
    }
  };

  return (
    <div style={{ padding: '16px 16px 32px 16px', width: '100%' }}>
      {/* Top Bar */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
        <button
          type="button"
          onClick={() => (showUpsellStep ? setShowUpsellStep(false) : navigate('/booking'))}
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
          <ArrowLeft size={15} /> {showUpsellStep ? 'Back to Details' : 'Back to Booking'}
        </button>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            background: accentSoft,
            border: `1px solid ${accentBorder}`,
            color: accent,
            fontSize: '0.68rem',
            fontWeight: 800,
            padding: '4px 10px',
            borderRadius: '999px',
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
          }}
        >
          <CircleDot size={12} /> Smart AR Lanes
        </span>
      </div>

      {/* Subtle Purple Tinted Header Card */}
      <div
        style={{
          background: 'linear-gradient(135deg, #f5f3ff 0%, #ede9fe 100%)',
          border: `1px solid ${accentBorder}`,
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
              color: accent,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 3px 10px rgba(124, 58, 237, 0.12)',
              flexShrink: 0,
            }}
          >
            <CircleDot size={24} />
          </div>
          <div>
            <div style={{ fontSize: '0.66rem', fontWeight: 800, color: accent, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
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

        {/* Quick Info Strip */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
          <div style={{ background: 'rgba(255,255,255,0.85)', borderRadius: '12px', padding: '8px', textAlign: 'center', border: `1px solid ${accentBorder}` }}>
            <div style={{ fontSize: '0.62rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Scoring</div>
            <div style={{ fontSize: '0.86rem', fontWeight: 800, color: accent, marginTop: '2px' }}>Optical AR</div>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.85)', borderRadius: '12px', padding: '8px', textAlign: 'center', border: `1px solid ${accentBorder}` }}>
            <div style={{ fontSize: '0.62rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Capacity</div>
            <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px' }}>2–8 Players</div>
          </div>
          <div style={{ background: 'rgba(255,255,255,0.85)', borderRadius: '12px', padding: '8px', textAlign: 'center', border: `1px solid ${accentBorder}` }}>
            <div style={{ fontSize: '0.62rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Service</div>
            <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '2px' }}>Lane Bar</div>
          </div>
        </div>
      </div>

      {createdBooking ? (
        <div
          style={{
            background: '#ffffff',
            border: `1.5px solid ${accentBorder}`,
            borderRadius: '20px',
            padding: '24px 18px',
            textAlign: 'center',
            boxShadow: 'var(--shadow-md)',
          }}
        >
          <div
            style={{
              width: '58px',
              height: '58px',
              borderRadius: '50%',
              background: accentSoft,
              color: accent,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '12px',
              border: `1px solid ${accentBorder}`,
            }}
          >
            <CheckCircle2 size={30} />
          </div>

          <h2 style={{ fontSize: '1.22rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '4px' }}>
            Darts Lane Reserved!
          </h2>
          <p style={{ fontSize: '0.8rem', color: 'var(--slate-grey)', fontWeight: 600, marginBottom: '16px' }}>
            Booking Ref: <span style={{ fontFamily: 'monospace', color: accent, fontWeight: 800 }}>{createdBooking.booking_code}</span>
          </p>

          <div
            style={{
              background: accentSoft,
              border: `1px solid ${accentBorder}`,
              borderRadius: '14px',
              padding: '14px',
              textAlign: 'left',
              marginBottom: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              fontSize: '0.8rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Assigned Lane:</span>
              <span style={{ color: 'var(--text-primary)', fontWeight: 800 }}>{createdBooking.bay_assignment}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Date & Time:</span>
              <span style={{ color: accent, fontWeight: 800 }}>{createdBooking.date} at {createdBooking.time}</span>
            </div>
            {upsellSummary && (
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Pre-Order:</span>
                <span style={{ color: '#b45309', fontWeight: 800, textAlign: 'right' }}>
                  {upsellSummary.replace('Pre-Order Food/Drinks: ', '')}
                </span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Pay at Reception:</span>
              <span style={{ color: 'var(--text-primary)', fontWeight: 800 }}>{createdBooking.duration} • {createdBooking.party_size} Players ({createdBooking.price})</span>
            </div>
          </div>

          <div
            style={{
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#047857',
              padding: '10px 12px',
              borderRadius: '12px',
              fontSize: '0.76rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              marginBottom: '16px',
            }}
          >
            <Award size={16} /> +100 Loyalty Points earned on reception check-in!
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <button
              type="button"
              onClick={() => setPassModalBooking(createdBooking)}
              className="btn-primary"
              style={{
                height: '48px',
                background: `linear-gradient(135deg, ${accent} 0%, ${accentDark} 100%)`,
                borderRadius: '14px',
              }}
            >
              <QrCode size={17} /> Show Reception Pass
            </button>
            <button
              type="button"
              onClick={() => navigate('/booking?tab=my-bookings')}
              className="btn-secondary"
              style={{ height: '44px', borderRadius: '14px' }}
            >
              View All My Bookings
            </button>
          </div>
        </div>
      ) : showUpsellStep ? (
        <FoodUpsellStep
          activityTitle={`Darts Lane (${selectedDuration})`}
          basePrice={totalPrice}
          accentColor={accent}
          onComplete={handleFinalizeBooking}
          onBack={() => setShowUpsellStep(false)}
        />
      ) : (
        <form onSubmit={handleBookSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {/* 1. AR Game Mode */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid var(--border-color)',
              borderRadius: '20px',
              padding: '16px',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
              <Gamepad2 size={16} color={accent} /> 1. Choose Starting AR Game Mode
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              {AR_GAME_MODES.map((g) => {
                const active = selectedGame === g.id;
                return (
                  <div
                    key={g.id}
                    onClick={() => setSelectedGame(g.id)}
                    style={{
                      padding: '11px',
                      borderRadius: '14px',
                      border: active ? `2px solid ${accent}` : '1px solid var(--border-color)',
                      background: active ? accentSoft : '#ffffff',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      gap: '5px',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                      <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>{g.name}</span>
                      <span
                        style={{
                          fontSize: '0.56rem',
                          fontWeight: 800,
                          padding: '2px 6px',
                          borderRadius: '999px',
                          background: active ? accent : 'var(--bg-subtle)',
                          color: active ? '#ffffff' : 'var(--text-secondary)',
                        }}
                      >
                        {g.tag}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--text-secondary)', lineHeight: 1.3 }}>{g.desc}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. Lane, Duration & Group Size */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid var(--border-color)',
              borderRadius: '20px',
              padding: '16px',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '10px' }}>
              <Sparkles size={16} color={accent} /> 2. Select Duration & Lane
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '14px' }}>
              {DURATIONS.map((d) => {
                const active = selectedDuration === d.label;
                return (
                  <button
                    key={d.label}
                    type="button"
                    onClick={() => setSelectedDuration(d.label)}
                    style={{
                      padding: '10px 6px',
                      borderRadius: '12px',
                      border: active ? `2px solid ${accent}` : '1px solid var(--border-color)',
                      background: active ? accentSoft : '#ffffff',
                      cursor: 'pointer',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)' }}>{d.label}</div>
                    <div style={{ fontSize: '0.72rem', color: accent, fontWeight: 800 }}>£{d.price} / Lane</div>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
              {DARTS_LANES.map((lane) => {
                const active = selectedLane === lane.id;
                return (
                  <div
                    key={lane.id}
                    onClick={() => setSelectedLane(lane.id)}
                    style={{
                      padding: '11px 12px',
                      borderRadius: '13px',
                      border: active ? `1.5px solid ${accent}` : '1px solid var(--border-color)',
                      background: active ? accentSoft : '#ffffff',
                      cursor: 'pointer',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>{lane.name}</div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>{lane.capacity}</div>
                    </div>
                    <span style={{ fontSize: '0.68rem', fontWeight: 800, color: active ? accent : 'var(--slate-grey)' }}>
                      {lane.id === 'AR Darts VIP Booth' ? '+£10 VIP' : 'Standard'}
                    </span>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Users size={15} color={accent} /> Players in Lane:
              </span>
              <div style={{ display: 'flex', gap: '6px' }}>
                {[2, 4, 6, 8].map((n) => {
                  const maxAllowed = selectedLane === 'AR Darts VIP Booth' ? 8 : 6;
                  const disabled = n > maxAllowed;
                  return (
                    <button
                      key={n}
                      type="button"
                      disabled={disabled}
                      title={disabled ? 'Select AR Darts VIP Booth for 8 players' : undefined}
                      onClick={() => setPlayers(n)}
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '10px',
                        border: players === n ? `2px solid ${accent}` : '1px solid var(--border-color)',
                        background: disabled ? '#f1f5f9' : players === n ? accentSoft : '#ffffff',
                        color: disabled ? '#94a3b8' : players === n ? accent : 'var(--text-secondary)',
                        fontWeight: 800,
                        fontSize: '0.82rem',
                        cursor: disabled ? 'not-allowed' : 'pointer',
                        opacity: disabled ? 0.55 : 1,
                      }}
                    >
                      {n}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. Date & Time */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid var(--border-color)',
              borderRadius: '20px',
              padding: '16px',
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <div className="form-group">
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <CalendarIcon size={15} color={accent} /> 3. Select Date
              </label>
              <input
                type="date"
                className="form-input"
                min={todayIso}
                value={selectedDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value);
                  setBookingError('');
                }}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Clock size={15} color={accent} /> 4. Select Time Slot
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
                {TIME_SLOTS.map((t) => {
                  const active = selectedTime === t;
                  const isFull = (slotCounts[t] || 0) >= 4;
                  const isPast = isPastTimeToday(t, selectedDate);
                  const disabled = isFull || isPast;
                  return (
                    <button
                      type="button"
                      key={t}
                      disabled={disabled}
                      onClick={() => {
                        setSelectedTime(t);
                        setBookingError('');
                      }}
                      style={{
                        minHeight: '42px',
                        borderRadius: '11px',
                        border: active ? `2px solid ${accent}` : '1px solid var(--border-color)',
                        background: disabled ? '#f1f5f9' : active ? accentSoft : '#ffffff',
                        color: disabled ? '#94a3b8' : active ? accent : 'var(--text-secondary)',
                        fontWeight: 700,
                        fontSize: '0.8rem',
                        cursor: disabled ? 'not-allowed' : 'pointer',
                        opacity: disabled ? 0.6 : 1,
                      }}
                    >
                      {t}{isFull ? ' Full' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-group" style={{ marginBottom: '16px' }}>
              <label className="form-label">Notes (Optional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Team names or table requests"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {discountPct > 0 && (
              <div
                style={{
                  marginBottom: '12px',
                  padding: '8px 12px',
                  borderRadius: '10px',
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  color: '#047857',
                  fontSize: '0.76rem',
                  fontWeight: 800,
                }}
              >
                ★ {visualTier} Tier Perk: {discountPct}% member discount applied (£{rawSubtotal.toFixed(2)} → £{totalPrice.toFixed(2)})
              </div>
            )}

            {bookingError && (
              <div
                style={{
                  marginBottom: '12px',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontWeight: 600,
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{bookingError}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn-primary"
              style={{
                height: '48px',
                background: `linear-gradient(135deg, ${accent} 0%, ${accentDark} 100%)`,
                borderRadius: '14px',
                fontSize: '0.92rem',
                fontWeight: 800,
                boxShadow: '0 4px 14px rgba(124, 58, 237, 0.25)',
              }}
            >
              Reserve Darts Lane — Pay at Reception (£{totalPrice.toFixed(2)})
            </button>
          </div>
        </form>
      )}

      {passModalBooking && (
        <BookingPassModal booking={passModalBooking} onClose={() => setPassModalBooking(null)} />
      )}
    </div>
  );
}
