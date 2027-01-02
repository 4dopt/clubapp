import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  Clock,
  Copy,
  Check,
  QrCode,
  Tag,
  ChevronLeft,
  ChevronRight,
  Zap,
  Gift,
  Sparkles,
  Share2,
  UserPlus,
  X,
  Ticket,
  Utensils,
  ShoppingBag,
  Target,
  Flame,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Scissors,
} from 'lucide-react';
import { useAuth } from '../auth';
import { DailySpinWheel } from '../components/DailySpinWheel';
import {
  DailyOffer,
  DailyOfferClaim,
  DayOfWeekKey,
  getDailyOffers,
  getCurrentDayOffer,
  getUserClaimForToday,
  claimDailyOfferPass,
  buildDailyOfferQrPayload,
  syncDailyOffersFromSupabase,
  syncDailyClaimsFromSupabase,
} from '../dailyOffersStore';
import {
  FriendReferral,
  getMemberReferralCode,
  getStoredReferralRegistry,
  getVisitPointsRate,
  registerPendingReferral,
  syncReferralsFromSupabase,
} from '../loyaltyJourneyStore';

type OfferCategory = 'All' | 'Driving Range' | 'Golf & Games' | 'Food & Drink' | 'Pro Shop';

const OFFER_CATEGORIES: OfferCategory[] = [
  'All',
  'Driving Range',
  'Golf & Games',
  'Food & Drink',
  'Pro Shop',
];

const DAY_COUPON_THEMES: Record<
  DayOfWeekKey,
  {
    bgGradient: string;
    glowColor: string;
    accentSoft: string;
    serial: string;
  }
> = {
  monday: {
    bgGradient: 'linear-gradient(135deg, #042f2e 0%, #065f46 58%, #059669 100%)',
    glowColor: 'rgba(16, 185, 129, 0.32)',
    accentSoft: '#a7f3d0',
    serial: 'PG-MON-01',
  },
  tuesday: {
    bgGradient: 'linear-gradient(135deg, #451a03 0%, #b45309 58%, #f59e0b 100%)',
    glowColor: 'rgba(245, 158, 11, 0.34)',
    accentSoft: '#fde68a',
    serial: 'PG-TUE-02',
  },
  wednesday: {
    bgGradient: 'linear-gradient(135deg, #431407 0%, #c2410c 58%, #ea580c 100%)',
    glowColor: 'rgba(234, 88, 12, 0.32)',
    accentSoft: '#fed7aa',
    serial: 'PG-WED-03',
  },
  thursday: {
    bgGradient: 'linear-gradient(135deg, #0c2240 0%, #0369a1 58%, #0284c7 100%)',
    glowColor: 'rgba(2, 132, 199, 0.34)',
    accentSoft: '#bae6fd',
    serial: 'PG-THU-04',
  },
  friday: {
    bgGradient: 'linear-gradient(135deg, #2e1065 0%, #6d28d9 58%, #8b5cf6 100%)',
    glowColor: 'rgba(139, 92, 246, 0.35)',
    accentSoft: '#ddd6fe',
    serial: 'PG-FRI-05',
  },
  saturday: {
    bgGradient: 'linear-gradient(135deg, #090d16 0%, #064e3b 55%, #047857 100%)',
    glowColor: 'rgba(5, 150, 105, 0.34)',
    accentSoft: '#fde68a',
    serial: 'PG-SAT-06',
  },
  sunday: {
    bgGradient: 'linear-gradient(135deg, #042f2e 0%, #0f766e 58%, #14b8a6 100%)',
    glowColor: 'rgba(20, 184, 166, 0.32)',
    accentSoft: '#99f6e4',
    serial: 'PG-SUN-07',
  },
};

const COUPON_BARCODE_WIDTHS = [2, 1, 2, 1, 1, 3, 1, 2, 1, 2, 1, 3, 1, 2];

function getCountdownToMidnight(now = new Date()): string {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const diffMs = Math.max(0, end.getTime() - now.getTime());
  const totalMins = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hours}h ${mins}m`;
}

export function Offers() {
  const { user } = useAuth();
  const [offers, setOffers] = useState<DailyOffer[]>(() => getDailyOffers());
  const [referrals, setReferrals] = useState<FriendReferral[]>(() => getStoredReferralRegistry());
  const [activeCategory, setActiveCategory] = useState<OfferCategory>('All');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [activeClaimModal, setActiveClaimModal] = useState<{
    claim: DailyOfferClaim;
    offer: DailyOffer;
  } | null>(null);
  const [now, setNow] = useState<Date>(() => new Date());
  const [, setRefreshTick] = useState(0);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [sliderPausedUntil, setSliderPausedUntil] = useState(0);
  const slideTouchStartX = React.useRef<number | null>(null);

  // Selected day in the 7-day calendar strip (defaults to today)
  const todayOffer = getCurrentDayOffer(offers);
  const [selectedDayKey, setSelectedDayKey] = useState<string>(() => getCurrentDayOffer(getDailyOffers()).dayKey);

  // Referral invite drawer state
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [friendName, setFriendName] = useState('');
  const [friendContact, setFriendContact] = useState('');
  const [referralMsg, setReferralMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    syncDailyOffersFromSupabase()
      .then((synced) => {
        if (synced?.length) setOffers(synced);
      })
      .catch(() => {});
    syncDailyClaimsFromSupabase()
      .then(() => setRefreshTick((t) => t + 1))
      .catch(() => {});
    syncReferralsFromSupabase()
      .then((syncedRefs) => setReferrals(syncedRefs))
      .catch(() => {});

    const onOffersUpdate = () => {
      setOffers(getDailyOffers());
      setRefreshTick((t) => t + 1);
    };
    const onJourneyUpdate = () => {
      setReferrals(getStoredReferralRegistry());
    };
    window.addEventListener('playgolf-daily-offers-updated', onOffersUpdate);
    window.addEventListener('playgolf-journey-updated', onJourneyUpdate);
    window.addEventListener('storage', onOffersUpdate);

    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => {
      window.removeEventListener('playgolf-daily-offers-updated', onOffersUpdate);
      window.removeEventListener('playgolf-journey-updated', onJourneyUpdate);
      window.removeEventListener('storage', onOffersUpdate);
      clearInterval(timer);
    };
  }, []);

  const visitRate = useMemo(() => {
    void now;
    return getVisitPointsRate();
  }, [now]);

  const countdown = useMemo(() => getCountdownToMidnight(now), [now]);

  useEffect(() => {
    const id = setInterval(() => {
      if (activeClaimModal) return;
      if (Date.now() < sliderPausedUntil) return;
      setActiveSlideIdx((prev) => (prev + 1) % 4);
    }, 6000);
    return () => clearInterval(id);
  }, [activeClaimModal, sliderPausedUntil]);

  if (!user) return null;

  const selectedDayOffer = offers.find((o) => o.dayKey === selectedDayKey) || todayOffer;
  const selectedDayTheme = DAY_COUPON_THEMES[selectedDayOffer.dayKey] || DAY_COUPON_THEMES.monday;
  const isSelectedDayToday = selectedDayOffer.dayKey === todayOffer.dayKey;
  const todayClaim = getUserClaimForToday(user.id, todayOffer.dayKey);

  const referralCode = getMemberReferralCode(user);
  const referralUrl = `https://playgolfapp.co.uk/login?tab=signup&ref=${encodeURIComponent(referralCode)}`;
  const myReferrals = referrals.filter(
    (r) => r.referrerCode === referralCode || r.referrerMemberId === user.member_id
  );
  const verifiedRefCount = myReferrals.filter((r) => r.status === 'first_visit_verified').length;

  const handleCopy = (value: string, key: string) => {
    try {
      navigator.clipboard?.writeText(value);
    } catch {
      /* ignore clipboard fallback */
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const handleClaimToday = (offer: DailyOffer) => {
    const claim = claimDailyOfferPass(offer, user);
    setRefreshTick((t) => t + 1);
    setActiveClaimModal({ claim, offer });
  };

  const handleShareInvite = async () => {
    const text = `Join me at PlayGolf Northwick Park! Sign up free for the new Member App using my invite link and get bonus points on your first visit: ${referralUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'PlayGolf Northwick Park VIP Guest Invite',
          text,
          url: referralUrl,
        });
        return;
      } catch {
        /* user cancelled or fallback */
      }
    }
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleInviteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setReferralMsg(null);
    const contact = friendContact.trim();
    const isMemberId = contact.toUpperCase().startsWith('PG-');
    const res = registerPendingReferral({
      referrerCode: referralCode,
      referrerMemberId: user.member_id,
      friendName,
      friendEmail: isMemberId ? undefined : contact,
      friendMemberId: isMemberId ? contact.toUpperCase() : undefined,
    });

    if (!res.ok) {
      setReferralMsg({ type: 'err', text: res.error || 'Please check your friend’s details.' });
      return;
    }

    setReferrals(getStoredReferralRegistry());
    setFriendName('');
    setFriendContact('');
    setReferralMsg({
      type: 'ok',
      text: `${res.referral?.friendName} registered. You both receive +200 PTS once staff scans their first visit at reception.`,
    });
  };

  const clubSpecials: Array<{
    id: string;
    category: Exclude<OfferCategory, 'All'>;
    tag: string;
    badge: string;
    title: string;
    description: string;
    imageUrl?: string;
    gradient: string;
    icon: React.ReactNode;
    promoCode?: string;
    actionLabel: string;
    actionTo: string;
    isLive?: boolean;
  }> = [
    {
      id: 'spec_quiet_time',
      category: 'Driving Range',
      tag: visitRate.isQuietTime ? 'LIVE RIGHT NOW' : 'MON–THU • 09:00–16:00',
      badge: visitRate.isQuietTime ? '2× POINTS ACTIVE' : 'DOUBLE POINTS',
      title: '2× Quiet-Time Points Boost',
      description: visitRate.isQuietTime
        ? 'Off-peak window is open right now — scan your Member Pass at reception for +200 PTS per visit instead of +100 PTS.'
        : 'Visit Monday to Thursday between 09:00 and 16:00 and automatically collect +200 PTS on every reception scan.',
      gradient: visitRate.isQuietTime
        ? 'linear-gradient(135deg, #064e3b 0%, #059669 100%)'
        : 'linear-gradient(135deg, #0f172a 0%, #064e3b 100%)',
      icon: <Zap size={16} color={visitRate.isQuietTime ? '#fbbf24' : '#6ee7b7'} />,
      actionLabel: 'Book Range Bay',
      actionTo: '/booking/driving-range',
      isLive: visitRate.isQuietTime,
    },
    {
      id: 'spec_trackman',
      category: 'Driving Range',
      tag: 'INCLUDED IN BAYS',
      badge: 'TRACKMAN 4',
      title: 'TrackMan 4 Virtual Golf Included',
      description:
        'Play world-famous virtual courses, Bullseye & Capture the Flag with full ball-speed and carry radar on every bay session.',
      imageUrl: '/promos/promo_trackman.jpg',
      gradient: 'linear-gradient(135deg, #0c4a6e 0%, #0284c7 100%)',
      icon: <Target size={16} color="#7dd3fc" />,
      actionLabel: 'Reserve TrackMan Bay',
      actionTo: '/booking/driving-range',
    },
    {
      id: 'spec_proshop',
      category: 'Pro Shop',
      tag: 'MEMBER EXCLUSIVE',
      badge: '20% OFF',
      title: '20% Off Pro Shop Apparel & Gear',
      description:
        'Save on seasonal polo shirts, caps, gloves, and golf footwear in the PlayGolf Northwick Park Pro Shop.',
      imageUrl: '/promos/promo_proshop.jpg',
      gradient: 'linear-gradient(135deg, #1e293b 0%, #0369a1 100%)',
      icon: <ShoppingBag size={16} color="#bae6fd" />,
      promoCode: 'PLAYGOLF20',
      actionLabel: 'View in Rewards',
      actionTo: '/rewards',
    },
    {
      id: 'spec_clubhouse',
      category: 'Food & Drink',
      tag: 'CLUBHOUSE & BLUE ZENZER',
      badge: 'DRINKS & DINING',
      title: 'Blue Zenzer Drinks, Pizza & Wings',
      description:
        'Redeem your loyalty points for 10% off drinks or 1+1 beer pints, and enjoy stone-baked pizza & wings after your session.',
      imageUrl: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?crop=entropy&cs=srgb&fm=jpg&q=80',
      gradient: 'linear-gradient(135deg, #7c2d12 0%, #ea580c 100%)',
      icon: <Utensils size={16} color="#fed7aa" />,
      actionLabel: 'View Drink Perks',
      actionTo: '/rewards',
    },
    {
      id: 'spec_putt_darts',
      category: 'Golf & Games',
      tag: 'SOCIAL & GROUP NIGHTS',
      badge: '2-FOR-1 MINIGOLF',
      title: 'Putt Crazy 2-for-1 Socials',
      description:
        'Bring mates or family for 18-hole Putt Crazy adventure minigolf — perfect for midweek socials (Interactive AR Darts coming soon!).',
      imageUrl: 'https://images.unsplash.com/photo-1587174486073-ae5e5cff23aa?crop=entropy&cs=srgb&fm=jpg&q=80',
      gradient: 'linear-gradient(135deg, #4c1d95 0%, #7c3aed 100%)',
      icon: <Sparkles size={16} color="#ddd6fe" />,
      promoCode: 'PUTT2FOR1',
      actionLabel: 'Book Putt Crazy',
      actionTo: '/booking/putt-crazy',
    },
    {
      id: 'spec_weekend_boost',
      category: 'Driving Range',
      tag: 'SAT & SUN SPECIAL',
      badge: 'WEEKEND 2×',
      title: 'Weekend 2× Range Bucket Boost',
      description:
        'Stack double loyalty points on 100-ball range buckets reserved for Saturday or Sunday at Northwick Park.',
      imageUrl: '/promos/promo_range.jpg',
      gradient: 'linear-gradient(135deg, #065f46 0%, #10b981 100%)',
      icon: <Flame size={16} color="#fde047" />,
      actionLabel: 'Book Weekend Bay',
      actionTo: '/booking/driving-range',
    },
  ];

  const filteredSpecials =
    activeCategory === 'All'
      ? clubSpecials
      : clubSpecials.filter((item) => item.category === activeCategory);

  const exclusiveSlides: Array<{
    id: string;
    tag: string;
    metaPill?: string;
    priceBadge: string;
    priceBadgeBg: string;
    priceBadgeColor?: string;
    title: string;
    description: string;
    imageUrl: string;
    overlay: string;
    promoCode?: string;
    ctaLabel: string;
    ctaTo?: string;
    isTodayClaimSlide?: boolean;
  }> = [
    {
      id: 'slide_pizza_golf',
      tag: 'EXCLUSIVE BUNDLE',
      priceBadge: 'ONLY £20',
      priceBadgeBg: 'linear-gradient(135deg, #f97316 0%, #ea580c 100%)',
      title: 'Pizza + Golf for £20',
      description:
        'Freshly stone-baked Clubhouse pizza paired with a 60-min TrackMan driving range bay or 18-hole Putt Crazy session.',
      imageUrl:
        'https://images.unsplash.com/photo-1513104890138-7c749659a591?crop=entropy&cs=srgb&fm=jpg&q=80',
      overlay:
        'linear-gradient(135deg, rgba(15,23,42,0.88) 0%, rgba(154,52,18,0.68) 58%, rgba(9,13,22,0.94) 100%)',
      promoCode: 'PIZZAGOLF20',
      ctaLabel: 'Book Pizza + Golf',
      ctaTo: '/booking/driving-range',
    },
    {
      id: 'slide_groupon_60',
      tag: 'GROUP & SOCIAL DEALS',
      priceBadge: 'FROM £60',
      priceBadgeBg: 'linear-gradient(135deg, #fbbf24 0%, #d97706 100%)',
      priceBadgeColor: '#090d16',
      title: 'Group Offers from £60',
      description:
        'Groupon-style group packages for 4+ players across TrackMan Range Bays, 9-Hole Golf & Putt Crazy Minigolf with sharing platters and drinks.',
      imageUrl: '/promos/promo_trackman.jpg',
      overlay:
        'linear-gradient(135deg, rgba(9,13,22,0.9) 0%, rgba(6,78,59,0.72) 55%, rgba(4,47,46,0.95) 100%)',
      promoCode: 'GROUP60',
      ctaLabel: 'Explore Group Deals',
      ctaTo: '/booking/events',
    },
    {
      id: 'slide_today_live',
      tag: `LIVE TODAY • ${todayOffer.dayName.toUpperCase()}`,
      metaPill: `Ends in ${countdown}`,
      priceBadge: todayOffer.dealBadge,
      priceBadgeBg: todayOffer.badgeGradient,
      title: todayOffer.title,
      description: todayOffer.description,
      imageUrl: todayOffer.imageUrl,
      overlay:
        'linear-gradient(180deg, rgba(9,13,22,0.34) 0%, rgba(9,13,22,0.82) 55%, #090d16 100%)',
      promoCode: todayOffer.promoCode,
      ctaLabel: todayClaim ? 'Show Active QR Pass' : "Claim Today's QR Pass",
      isTodayClaimSlide: true,
    },
    {
      id: 'slide_trackman_range',
      tag: 'RANGE SPECIAL',
      priceBadge: 'TRACKMAN 4 • 2× PTS',
      priceBadgeBg: 'linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)',
      title: '100 Balls + TrackMan Radar',
      description:
        'Play virtual courses & Bullseye with full shot radar and stack double loyalty points during off-peak & weekend boosts.',
      imageUrl: '/promos/promo_range.jpg',
      overlay:
        'linear-gradient(135deg, rgba(12,34,64,0.88) 0%, rgba(3,105,161,0.68) 55%, rgba(9,13,22,0.94) 100%)',
      promoCode: 'TRACKMAN100',
      ctaLabel: 'Reserve Range Bay',
      ctaTo: '/booking/driving-range',
    },
  ];

  const totalSlides = exclusiveSlides.length;
  const activeSlide = exclusiveSlides[activeSlideIdx % totalSlides] || exclusiveSlides[0];
  const goToSlide = (nextIdx: number) => {
    const normalized = ((nextIdx % totalSlides) + totalSlides) % totalSlides;
    setActiveSlideIdx(normalized);
    setSliderPausedUntil(Date.now() + 10000);
  };

  return (
    <div style={{ padding: '14px 16px 96px 16px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
      {/* Editorial Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: '10px' }}>
        <div>
          <div
            style={{
              fontSize: '0.66rem',
              fontWeight: 800,
              letterSpacing: '0.09em',
              textTransform: 'uppercase',
              color: 'var(--brand-green)',
              marginBottom: '2px',
            }}
          >
            Northwick Park &bull; Member Club
          </div>
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.55rem',
              fontWeight: 800,
              color: 'var(--text-primary)',
              lineHeight: 1.12,
              margin: 0,
            }}
          >
            Club Offers
          </h2>
        </div>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            padding: '6px 11px',
            borderRadius: '999px',
            fontSize: '0.68rem',
            fontWeight: 800,
            background: visitRate.isQuietTime ? '#fef3c7' : '#ecfdf5',
            color: visitRate.isQuietTime ? '#92400e' : '#047857',
            border: visitRate.isQuietTime ? '1px solid #fcd34d' : '1px solid #a7f3d0',
            whiteSpace: 'nowrap',
            flexShrink: 0,
          }}
        >
          <Zap size={12} />
          {visitRate.isQuietTime ? '2× Points Live' : `${(user.points ?? user.points_balance ?? 0).toLocaleString()} PTS`}
        </span>
      </div>

      {/* 1. EXCLUSIVE OFFERS HERO SLIDER */}
      <div
        onTouchStart={(e) => {
          slideTouchStartX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          if (slideTouchStartX.current === null) return;
          const endX = e.changedTouches[0]?.clientX ?? slideTouchStartX.current;
          const deltaX = endX - slideTouchStartX.current;
          slideTouchStartX.current = null;
          if (Math.abs(deltaX) > 36) {
            goToSlide(deltaX < 0 ? activeSlideIdx + 1 : activeSlideIdx - 1);
          }
        }}
        style={{
          position: 'relative',
          borderRadius: '22px',
          overflow: 'hidden',
          minHeight: '295px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#090d16',
          boxShadow: '0 16px 36px rgba(9, 13, 22, 0.28)',
          userSelect: 'none',
        }}
      >
        <img
          key={activeSlide.id}
          src={activeSlide.imageUrl}
          alt={activeSlide.title}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            opacity: 0.85,
            transition: 'opacity 0.35s ease',
          }}
        />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: activeSlide.overlay,
          }}
        />

        {/* Top Row: Tag Pill + Counter & Prev/Next Controls */}
        <div
          style={{
            position: 'relative',
            zIndex: 1,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            padding: '15px 15px 0 15px',
            flexWrap: 'wrap',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'rgba(9, 13, 22, 0.62)',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(251, 191, 36, 0.48)',
              color: '#fde68a',
              padding: '5px 10px',
              borderRadius: '999px',
              fontSize: '0.63rem',
              fontWeight: 900,
              letterSpacing: '0.07em',
              textTransform: 'uppercase',
            }}
          >
            <span
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                background: activeSlide.isTodayClaimSlide ? '#10b981' : '#fbbf24',
                boxShadow: activeSlide.isTodayClaimSlide ? '0 0 8px #10b981' : '0 0 8px #fbbf24',
              }}
            />
            {activeSlide.tag}
          </span>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            {activeSlide.metaPill && (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: 'rgba(9, 13, 22, 0.62)',
                  backdropFilter: 'blur(8px)',
                  border: '1px solid rgba(255,255,255,0.18)',
                  color: '#e2e8f0',
                  padding: '4px 9px',
                  borderRadius: '999px',
                  fontSize: '0.62rem',
                  fontWeight: 700,
                }}
              >
                <Clock size={10} /> {activeSlide.metaPill}
              </span>
            )}
            <span
              style={{
                fontSize: '0.64rem',
                fontWeight: 800,
                color: 'rgba(255,255,255,0.82)',
                padding: '0 2px',
              }}
            >
              {(activeSlideIdx % totalSlides) + 1}/{totalSlides}
            </span>
            <button
              type="button"
              aria-label="Previous exclusive offer"
              onClick={() => goToSlide(activeSlideIdx - 1)}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                border: '1px solid rgba(255,255,255,0.28)',
                background: 'rgba(9, 13, 22, 0.55)',
                backdropFilter: 'blur(6px)',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              aria-label="Next exclusive offer"
              onClick={() => goToSlide(activeSlideIdx + 1)}
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                border: '1px solid rgba(255,255,255,0.28)',
                background: 'rgba(9, 13, 22, 0.55)',
                backdropFilter: 'blur(6px)',
                color: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                padding: 0,
              }}
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* Main Slide Content */}
        <div style={{ position: 'relative', zIndex: 1, padding: '34px 18px 14px 18px', color: '#ffffff' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '9px' }}>
            <span
              style={{
                background: activeSlide.priceBadgeBg,
                color: activeSlide.priceBadgeColor || '#ffffff',
                padding: '4px 11px',
                borderRadius: '999px',
                fontSize: '0.68rem',
                fontWeight: 900,
                letterSpacing: '0.05em',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.28)',
              }}
            >
              {activeSlide.priceBadge}
            </span>
          </div>

          <h3
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.48rem',
              fontWeight: 900,
              lineHeight: 1.15,
              letterSpacing: '-0.015em',
              color: '#ffffff',
              margin: '0 0 7px 0',
              textShadow: '0 2px 12px rgba(0, 0, 0, 0.35)',
            }}
          >
            {activeSlide.title}
          </h3>
          <p
            style={{
              fontSize: '0.8rem',
              lineHeight: 1.46,
              color: 'rgba(241, 245, 249, 0.92)',
              margin: '0 0 15px 0',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {activeSlide.description}
          </p>

          {/* Action Row: Primary CTA + Compact Promo Code Copy */}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {activeSlide.isTodayClaimSlide ? (
              <button
                type="button"
                onClick={() => handleClaimToday(todayOffer)}
                style={{
                  flex: 1,
                  minWidth: '170px',
                  height: '44px',
                  borderRadius: '13px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #10b981 0%, #047857 100%)',
                  color: '#ffffff',
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '7px',
                  cursor: 'pointer',
                  boxShadow: '0 6px 18px rgba(16, 185, 129, 0.36)',
                }}
              >
                <QrCode size={16} />
                {activeSlide.ctaLabel}
              </button>
            ) : (
              <Link
                to={activeSlide.ctaTo || '/booking'}
                style={{
                  flex: 1,
                  minWidth: '170px',
                  height: '44px',
                  borderRadius: '13px',
                  background: 'linear-gradient(135deg, #10b981 0%, #047857 100%)',
                  color: '#ffffff',
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  boxShadow: '0 6px 18px rgba(16, 185, 129, 0.36)',
                }}
              >
                {activeSlide.ctaLabel} <ChevronRight size={15} />
              </Link>
            )}

            {activeSlide.promoCode && (
              <button
                type="button"
                onClick={() =>
                  handleCopy(activeSlide.promoCode!, `slider_${activeSlide.id}`)
                }
                style={{
                  height: '44px',
                  padding: '0 13px',
                  borderRadius: '13px',
                  border: '1px dashed rgba(255,255,255,0.38)',
                  background: 'rgba(255,255,255,0.1)',
                  backdropFilter: 'blur(6px)',
                  color: '#f8fafc',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  letterSpacing: '0.04em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {copiedKey === `slider_${activeSlide.id}` ? (
                  <>
                    <Check size={14} color="#6ee7b7" /> Copied
                  </>
                ) : (
                  <>
                    <Copy size={12} /> {activeSlide.promoCode}
                  </>
                )}
              </button>
            )}
          </div>

          {/* Clickable Pagination Pills */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              marginTop: '14px',
            }}
          >
            {exclusiveSlides.map((slide, idx) => {
              const isActive = idx === activeSlideIdx % totalSlides;
              return (
                <button
                  key={slide.id}
                  type="button"
                  aria-label={`Go to slide ${idx + 1}: ${slide.title}`}
                  onClick={() => goToSlide(idx)}
                  style={{
                    width: isActive ? '22px' : '7px',
                    height: '7px',
                    borderRadius: '999px',
                    border: 'none',
                    padding: 0,
                    background: isActive ? '#fbbf24' : 'rgba(255, 255, 255, 0.35)',
                    cursor: 'pointer',
                    transition: 'all 0.22s ease',
                  }}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* 2. ACTIVE PASS STRIP (ONLY IF CLAIMED TODAY) */}
      {todayClaim && (
        <button
          type="button"
          onClick={() => setActiveClaimModal({ claim: todayClaim, offer: todayOffer })}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '13px 15px',
            borderRadius: '16px',
            border: todayClaim.fulfilled ? '1px solid #cbd5e1' : '1.5px solid #10b981',
            background: todayClaim.fulfilled ? '#f8fafc' : '#ecfdf5',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '11px',
                background: todayClaim.fulfilled ? '#e2e8f0' : '#047857',
                color: todayClaim.fulfilled ? '#64748b' : '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Ticket size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                {todayClaim.fulfilled ? "Today's Offer Redeemed" : "Today's Offer Pass Ready"}
              </div>
              <div
                style={{
                  fontSize: '0.72rem',
                  color: todayClaim.fulfilled ? 'var(--slate-grey)' : '#065f46',
                  fontWeight: 600,
                }}
              >
                {todayClaim.fulfilled
                  ? `Used on ${todayClaim.day_name} • ${todayClaim.pass_code}`
                  : 'Tap to show QR code at Reception'}
              </div>
            </div>
          </div>

          <span
            style={{
              fontSize: '0.66rem',
              fontWeight: 900,
              textTransform: 'uppercase',
              padding: '4px 9px',
              borderRadius: '999px',
              background: todayClaim.fulfilled ? '#e2e8f0' : '#047857',
              color: todayClaim.fulfilled ? '#475569' : '#ffffff',
              flexShrink: 0,
            }}
          >
            {todayClaim.fulfilled ? 'Redeemed' : 'Active'}
          </span>
        </button>
      )}

      {/* 3. INTERACTIVE 7-DAY CLUB CALENDAR */}
      <div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '12px',
          }}
        >
          <h3
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.08rem',
              fontWeight: 800,
              color: 'var(--text-primary)',
              margin: 0,
            }}
          >
            This Week at PlayGolf
          </h3>
          <span
            style={{
              fontSize: '0.62rem',
              color: '#047857',
              background: '#ecfdf5',
              border: '1px solid #a7f3d0',
              fontWeight: 900,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              padding: '4px 9px',
              borderRadius: '999px',
              whiteSpace: 'nowrap',
            }}
          >
            7 Daily Coupons
          </span>
        </div>

        {/* Horizontal Day Mini-Pass Selector Strip */}
        <div
          className="hide-scrollbar"
          style={{
            display: 'flex',
            gap: '7px',
            overflowX: 'auto',
            paddingTop: '2px',
            paddingBottom: '6px',
            marginBottom: '10px',
          }}
        >
          {offers.map((offer) => {
            const isSelected = offer.dayKey === selectedDayOffer.dayKey;
            const isToday = offer.dayKey === todayOffer.dayKey;
            const tabTheme = DAY_COUPON_THEMES[offer.dayKey] || DAY_COUPON_THEMES.monday;
            return (
              <button
                key={offer.dayKey}
                type="button"
                onClick={() => setSelectedDayKey(offer.dayKey)}
                style={{
                  position: 'relative',
                  minWidth: '54px',
                  padding: '9px 10px 8px 10px',
                  borderRadius: '14px',
                  border: isSelected
                    ? '1px solid rgba(255, 255, 255, 0.25)'
                    : '1px solid rgba(15, 23, 42, 0.1)',
                  borderBottom: isSelected
                    ? '1px solid rgba(255, 255, 255, 0.25)'
                    : `3px solid ${offer.accentColor}`,
                  background: isSelected ? tabTheme.bgGradient : '#ffffff',
                  color: isSelected ? '#ffffff' : 'var(--slate-dark)',
                  fontSize: '0.73rem',
                  fontWeight: 900,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '3px',
                  flexShrink: 0,
                  transform: isSelected ? 'translateY(-1px)' : 'none',
                  boxShadow: isSelected
                    ? `0 8px 16px -6px ${tabTheme.glowColor}`
                    : 'var(--shadow-sm)',
                  transition: 'all 0.18s ease',
                }}
              >
                <span>{offer.shortDay}</span>
                {isToday ? (
                  <span
                    style={{
                      fontSize: '0.5rem',
                      fontWeight: 900,
                      letterSpacing: '0.06em',
                      color: isSelected ? '#fde047' : '#047857',
                      lineHeight: 1,
                    }}
                  >
                    NOW
                  </span>
                ) : (
                  <span
                    style={{
                      width: '5px',
                      height: '5px',
                      borderRadius: '50%',
                      background: isSelected ? tabTheme.accentSoft : 'transparent',
                      opacity: isSelected ? 0.9 : 0,
                    }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Day Luxury Gift Card / Tear-Off Coupon */}
        <div
          style={{
            background: '#ffffff',
            border: '1px solid rgba(15, 23, 42, 0.08)',
            borderRadius: '22px',
            overflow: 'hidden',
            position: 'relative',
            boxShadow: `0 18px 36px -14px ${selectedDayTheme.glowColor}, 0 6px 16px -6px rgba(15, 23, 42, 0.14)`,
          }}
        >
          {/* Part A: Gift-Card Foil Header */}
          <div
            style={{
              position: 'relative',
              background: selectedDayTheme.bgGradient,
              padding: '16px 18px 18px 18px',
              color: '#ffffff',
              overflow: 'hidden',
            }}
          >
            {/* Soft cropped photo layer */}
            <img
              src={selectedDayOffer.imageUrl}
              alt=""
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                opacity: 0.24,
                pointerEvents: 'none',
              }}
            />
            {/* Metallic foil diagonal micro-stripe + top-right sheen */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: 0,
                backgroundImage:
                  'radial-gradient(circle at 92% 10%, rgba(255,255,255,0.26) 0%, rgba(255,255,255,0) 48%), repeating-linear-gradient(125deg, rgba(255,255,255,0.04) 0px, rgba(255,255,255,0.04) 2px, transparent 2px, transparent 10px)',
                pointerEvents: 'none',
              }}
            />

            <div style={{ position: 'relative', zIndex: 1 }}>
              {/* Top Row: Brand Label + Live/Drop Pill */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  flexWrap: 'wrap',
                  marginBottom: '12px',
                }}
              >
                <span
                  style={{
                    fontSize: '0.6rem',
                    fontWeight: 900,
                    letterSpacing: '0.11em',
                    textTransform: 'uppercase',
                    color: selectedDayTheme.accentSoft,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Ticket size={11} /> PlayGolf Gift Coupon
                </span>

                {isSelectedDayToday ? (
                  <span
                    style={{
                      fontSize: '0.6rem',
                      fontWeight: 900,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                      color: '#06281e',
                      background: 'linear-gradient(135deg, #fde047 0%, #fbbf24 100%)',
                      padding: '3px 9px',
                      borderRadius: '999px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      boxShadow: '0 2px 10px rgba(251, 191, 36, 0.45)',
                    }}
                  >
                    <span
                      style={{
                        width: '6px',
                        height: '6px',
                        borderRadius: '50%',
                        background: '#059669',
                      }}
                    />
                    Live Today
                  </span>
                ) : (
                  <span
                    style={{
                      fontSize: '0.6rem',
                      fontWeight: 800,
                      letterSpacing: '0.07em',
                      textTransform: 'uppercase',
                      color: '#ffffff',
                      background: 'rgba(255, 255, 255, 0.16)',
                      border: '1px solid rgba(255, 255, 255, 0.28)',
                      backdropFilter: 'blur(6px)',
                      padding: '3px 9px',
                      borderRadius: '999px',
                    }}
                  >
                    {selectedDayOffer.dayName.toUpperCase()} DROP
                  </span>
                )}
              </div>

              {/* Centerpiece Gift-Card Value Headline */}
              <div
                style={{
                  fontFamily: 'var(--font-heading)',
                  fontSize: '1.42rem',
                  fontWeight: 900,
                  lineHeight: 1.12,
                  letterSpacing: '-0.02em',
                  color: '#ffffff',
                  textShadow: '0 2px 12px rgba(0, 0, 0, 0.32)',
                  marginBottom: '5px',
                  overflowWrap: 'anywhere',
                }}
              >
                {selectedDayOffer.dealBadge}
              </div>

              <div
                style={{
                  fontSize: '0.88rem',
                  fontWeight: 700,
                  color: 'rgba(255, 255, 255, 0.92)',
                  lineHeight: 1.28,
                  marginBottom: '14px',
                }}
              >
                {selectedDayOffer.title}
              </div>

              {/* Bottom Row: Time Window Chip + Voucher Serial */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '8px',
                  flexWrap: 'wrap',
                }}
              >
                <span
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    color: '#ffffff',
                    background: 'rgba(9, 13, 22, 0.32)',
                    border: '1px solid rgba(255, 255, 255, 0.22)',
                    backdropFilter: 'blur(6px)',
                    padding: '4px 9px',
                    borderRadius: '999px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  <Clock size={11} /> {selectedDayOffer.dayName} &bull; {selectedDayOffer.timeWindow}
                </span>

                <span
                  style={{
                    fontFamily: 'monospace',
                    fontSize: '0.64rem',
                    fontWeight: 800,
                    letterSpacing: '0.09em',
                    color: 'rgba(255, 255, 255, 0.78)',
                  }}
                >
                  {selectedDayTheme.serial}
                </span>
              </div>
            </div>
          </div>

          {/* Part B: Tactile Perforated Tear-Off Seam */}
          <div
            style={{
              position: 'relative',
              height: '24px',
              background: 'linear-gradient(180deg, #f8fafc 0%, #ffffff 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* Left punched notch */}
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: '-11px',
                width: '22px',
                height: '22px',
                borderRadius: '50%',
                background: 'var(--bg-primary)',
                borderRight: '1px solid rgba(15, 23, 42, 0.12)',
                boxShadow: 'inset -2px 0 4px rgba(15, 23, 42, 0.06)',
              }}
            />
            {/* Dashed tear line */}
            <div
              style={{
                width: '100%',
                margin: '0 16px',
                borderTop: '1.5px dashed rgba(15, 23, 42, 0.18)',
              }}
            />
            {/* Centered scissor voucher label */}
            <span
              style={{
                position: 'absolute',
                fontSize: '0.56rem',
                fontWeight: 900,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: '#64748b',
                background: '#f8fafc',
                border: '1px solid rgba(15, 23, 42, 0.1)',
                borderRadius: '999px',
                padding: '2px 8px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
            >
              <Scissors size={10} /> Member Voucher
            </span>
            {/* Right punched notch */}
            <span
              aria-hidden="true"
              style={{
                position: 'absolute',
                right: '-11px',
                width: '22px',
                height: '22px',
                borderRadius: '50%',
                background: 'var(--bg-primary)',
                borderLeft: '1px solid rgba(15, 23, 42, 0.12)',
                boxShadow: 'inset 2px 0 4px rgba(15, 23, 42, 0.06)',
              }}
            />
          </div>

          {/* Part C: Clean Coupon Stub */}
          <div
            style={{
              background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
              padding: '8px 16px 16px 16px',
            }}
          >
            <p style={{ fontSize: '0.79rem', color: 'var(--text-secondary)', lineHeight: 1.48, margin: '0 0 8px 0' }}>
              {selectedDayOffer.description}
            </p>
            <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', marginBottom: '12px', lineHeight: 1.4 }}>
              {selectedDayOffer.terms}
            </div>

            {/* Clip-Out Coupon Code Strip */}
            {selectedDayOffer.promoCode && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  flexWrap: 'wrap',
                  border: '1.5px dashed rgba(15, 23, 42, 0.22)',
                  background: '#f8fafc',
                  borderRadius: '13px',
                  padding: '8px 10px 8px 12px',
                  marginBottom: '10px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  {/* Decorative mini barcode */}
                  <div
                    aria-hidden="true"
                    style={{
                      display: 'flex',
                      alignItems: 'stretch',
                      gap: '1.5px',
                      height: '24px',
                      opacity: 0.72,
                      flexShrink: 0,
                    }}
                  >
                    {COUPON_BARCODE_WIDTHS.map((w, idx) => (
                      <span
                        key={idx}
                        style={{
                          width: `${w}px`,
                          background: '#0f172a',
                          borderRadius: '1px',
                        }}
                      />
                    ))}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: '0.54rem',
                        fontWeight: 900,
                        letterSpacing: '0.1em',
                        color: '#64748b',
                        textTransform: 'uppercase',
                      }}
                    >
                      Coupon Code
                    </div>
                    <div
                      style={{
                        fontFamily: 'monospace',
                        fontSize: '0.88rem',
                        fontWeight: 900,
                        color: '#0f172a',
                        letterSpacing: '0.06em',
                      }}
                    >
                      {selectedDayOffer.promoCode}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopy(selectedDayOffer.promoCode, `day_${selectedDayOffer.dayKey}`)}
                  style={{
                    height: '32px',
                    padding: '0 11px',
                    borderRadius: '9px',
                    border:
                      copiedKey === `day_${selectedDayOffer.dayKey}`
                        ? '1px solid #6ee7b7'
                        : '1px solid rgba(15, 23, 42, 0.14)',
                    background:
                      copiedKey === `day_${selectedDayOffer.dayKey}` ? '#ecfdf5' : '#ffffff',
                    color:
                      copiedKey === `day_${selectedDayOffer.dayKey}` ? '#047857' : '#0f172a',
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.05)',
                  }}
                >
                  {copiedKey === `day_${selectedDayOffer.dayKey}` ? (
                    <>
                      <Check size={13} color="#047857" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy size={12} /> Copy
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Full-Width Primary CTA */}
            {isSelectedDayToday ? (
              <button
                type="button"
                onClick={() => handleClaimToday(selectedDayOffer)}
                style={{
                  width: '100%',
                  height: '44px',
                  borderRadius: '13px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #064e3b 0%, #047857 100%)',
                  color: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 900,
                  letterSpacing: '0.01em',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '7px',
                  cursor: 'pointer',
                  boxShadow: '0 8px 18px -6px rgba(4, 120, 87, 0.5)',
                }}
              >
                <QrCode size={15} color="#fde047" />
                {todayClaim ? 'Show Active Reception Pass' : "Claim Today's Gift Pass"}
              </button>
            ) : (
              <Link
                to={selectedDayOffer.bookingPath}
                style={{
                  width: '100%',
                  height: '44px',
                  borderRadius: '13px',
                  background: '#090d16',
                  color: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  textDecoration: 'none',
                  boxShadow: '0 8px 18px -8px rgba(9, 13, 22, 0.5)',
                }}
              >
                Book for {selectedDayOffer.dayName} <ChevronRight size={15} />
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* 4. FILTERABLE CLUB SPECIALS & MEMBER PERKS */}
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '10px' }}>
          <h3
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.08rem',
              fontWeight: 800,
              color: 'var(--text-primary)',
              margin: 0,
            }}
          >
            Club Specials &amp; Perks
          </h3>
          <span style={{ fontSize: '0.7rem', color: 'var(--slate-grey)', fontWeight: 700 }}>
            {filteredSpecials.length} {filteredSpecials.length === 1 ? 'Offer' : 'Offers'}
          </span>
        </div>

        {/* Category Filter Chips */}
        <div
          className="hide-scrollbar"
          style={{
            display: 'flex',
            gap: '7px',
            overflowX: 'auto',
            paddingBottom: '4px',
            marginBottom: '12px',
          }}
        >
          {OFFER_CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                style={{
                  padding: '7px 13px',
                  borderRadius: '999px',
                  border: active ? '1px solid #090d16' : '1px solid var(--border-color)',
                  background: active ? '#090d16' : '#ffffff',
                  color: active ? '#ffffff' : 'var(--slate-dark)',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        {/* Filtered Offer Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredSpecials.map((item) => (
            <div
              key={item.id}
              style={{
                background: '#ffffff',
                border: '1px solid var(--border-color)',
                borderRadius: '18px',
                overflow: 'hidden',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              {/* Card Visual Top Strip */}
              <div
                style={{
                  position: 'relative',
                  height: item.imageUrl ? '106px' : '64px',
                  background: item.gradient,
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  padding: '12px',
                  overflow: 'hidden',
                }}
              >
                {item.imageUrl && (
                  <>
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      style={{
                        position: 'absolute',
                        inset: 0,
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        opacity: 0.7,
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'linear-gradient(180deg, rgba(9,13,22,0.52) 0%, rgba(9,13,22,0.28) 100%)',
                      }}
                    />
                  </>
                )}
                <span
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    background: 'rgba(9,13,22,0.62)',
                    backdropFilter: 'blur(6px)',
                    color: item.isLive ? '#fde047' : '#f8fafc',
                    padding: '4px 9px',
                    borderRadius: '999px',
                    fontSize: '0.62rem',
                    fontWeight: 800,
                    letterSpacing: '0.05em',
                  }}
                >
                  {item.icon} {item.tag}
                </span>

                <span
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    background: item.isLive ? '#fbbf24' : '#ffffff',
                    color: '#090d16',
                    padding: '4px 9px',
                    borderRadius: '999px',
                    fontSize: '0.64rem',
                    fontWeight: 900,
                    letterSpacing: '0.03em',
                  }}
                >
                  {item.badge}
                </span>
              </div>

              {/* Card Details */}
              <div style={{ padding: '14px' }}>
                <div style={{ fontSize: '0.96rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '4px' }}>
                  {item.title}
                </div>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.45, margin: '0 0 12px 0' }}>
                  {item.description}
                </p>

                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {item.promoCode && (
                    <button
                      type="button"
                      onClick={() => handleCopy(item.promoCode!, `spec_${item.id}`)}
                      style={{
                        height: '36px',
                        padding: '0 11px',
                        borderRadius: '10px',
                        border: '1px dashed var(--border-hover)',
                        background: 'var(--bg-subtle)',
                        color: 'var(--slate-dark)',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        cursor: 'pointer',
                      }}
                    >
                      {copiedKey === `spec_${item.id}` ? (
                        <>
                          <Check size={12} color="#047857" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy size={12} /> {item.promoCode}
                        </>
                      )}
                    </button>
                  )}

                  <Link
                    to={item.actionTo}
                    style={{
                      flex: 1,
                      height: '36px',
                      borderRadius: '10px',
                      background: 'var(--brand-green-subtle)',
                      border: '1px solid rgba(4, 120, 87, 0.22)',
                      color: 'var(--brand-green)',
                      fontSize: '0.76rem',
                      fontWeight: 800,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '4px',
                    }}
                  >
                    {item.actionLabel} <ChevronRight size={14} />
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. GOLD & EMERALD TEAR-OFF VIP GUEST PASS (REFERRAL) */}
      <div
        style={{
          position: 'relative',
          borderRadius: '22px',
          background: 'linear-gradient(145deg, #06281e 0%, #064e3b 55%, #0f172a 100%)',
          border: '1px solid rgba(251, 191, 36, 0.42)',
          color: '#ffffff',
          overflow: 'hidden',
          boxShadow: '0 14px 30px rgba(6, 40, 30, 0.28)',
        }}
      >
        {/* Top Ticket Stub */}
        <div style={{ padding: '18px 18px 16px 18px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <span
              style={{
                fontSize: '0.62rem',
                fontWeight: 900,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                color: '#fcd34d',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
              }}
            >
              <Gift size={13} /> VIP Guest Pass
            </span>
            <span
              style={{
                fontSize: '0.66rem',
                fontWeight: 800,
                background: 'rgba(251, 191, 36, 0.16)',
                border: '1px solid rgba(251, 191, 36, 0.4)',
                color: '#fde68a',
                padding: '3px 9px',
                borderRadius: '999px',
              }}
            >
              {myReferrals.length} Invited &bull; {verifiedRefCount} Verified
            </span>
          </div>

          <h3
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: '1.22rem',
              fontWeight: 800,
              color: '#ffffff',
              margin: '0 0 5px 0',
            }}
          >
            Bring a Mate, Both Get +200 PTS
          </h3>
          <p style={{ fontSize: '0.78rem', color: '#d1fae5', lineHeight: 1.45, margin: 0 }}>
            Share your personal Northwick Park guest invite. When your friend signs up free and checks in for their first visit, you both unlock <strong>+200 bonus points</strong>.
          </p>
        </div>

        {/* Perforation Divider with Ticket Notches */}
        <div style={{ position: 'relative', height: '18px', display: 'flex', alignItems: 'center' }}>
          <span
            style={{
              position: 'absolute',
              left: '-9px',
              width: '18px',
              height: '18px',
              borderRadius: '50%',
              background: 'var(--bg-primary)',
            }}
          />
          <div
            style={{
              width: '100%',
              borderTop: '1.5px dashed rgba(251, 191, 36, 0.42)',
              margin: '0 14px',
            }}
          />
          <span
            style={{
              position: 'absolute',
              right: '-9px',
              width: '18px',
              height: '18px',
              borderRadius: '50%',
              background: 'var(--bg-primary)',
            }}
          />
        </div>

        {/* Bottom Stub: Code + Share + Register */}
        <div style={{ padding: '10px 18px 18px 18px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.16)',
              borderRadius: '12px',
              padding: '10px 12px',
              marginBottom: '10px',
            }}
          >
            <div>
              <div style={{ fontSize: '0.58rem', color: '#a7f3d0', fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                Your Guest Code
              </div>
              <div
                style={{
                  fontSize: '0.95rem',
                  fontWeight: 900,
                  color: '#fde68a',
                  letterSpacing: '0.05em',
                  fontFamily: 'monospace',
                }}
              >
                {referralCode}
              </div>
            </div>
            <button
              type="button"
              onClick={() => handleCopy(referralCode, 'ref_code')}
              style={{
                background: 'rgba(255,255,255,0.14)',
                border: '1px solid rgba(255,255,255,0.22)',
                color: '#ffffff',
                padding: '6px 11px',
                borderRadius: '9px',
                fontSize: '0.72rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer',
              }}
            >
              {copiedKey === 'ref_code' ? (
                <>
                  <Check size={13} color="#6ee7b7" /> Copied
                </>
              ) : (
                <>
                  <Copy size={13} /> Copy
                </>
              )}
            </button>
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              onClick={handleShareInvite}
              style={{
                flex: 1,
                height: '40px',
                borderRadius: '11px',
                border: 'none',
                background: 'linear-gradient(135deg, #fbbf24 0%, #d97706 100%)',
                color: '#090d16',
                fontSize: '0.8rem',
                fontWeight: 900,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                cursor: 'pointer',
              }}
            >
              <Share2 size={15} /> Share Invite
            </button>

            <button
              type="button"
              onClick={() => {
                setShowInviteForm((v) => !v);
                setReferralMsg(null);
              }}
              style={{
                height: '40px',
                padding: '0 13px',
                borderRadius: '11px',
                border: '1px solid rgba(255,255,255,0.26)',
                background: 'rgba(255,255,255,0.08)',
                color: '#ffffff',
                fontSize: '0.76rem',
                fontWeight: 800,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <UserPlus size={14} /> {showInviteForm ? 'Close' : 'Register'}
            </button>
          </div>

          {showInviteForm && (
            <form
              onSubmit={handleInviteSubmit}
              style={{
                marginTop: '12px',
                paddingTop: '12px',
                borderTop: '1px solid rgba(255,255,255,0.14)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <input
                type="text"
                placeholder="Friend's name"
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                required
                style={{
                  height: '38px',
                  borderRadius: '10px',
                  border: '1px solid rgba(255,255,255,0.22)',
                  background: 'rgba(9,13,22,0.55)',
                  color: '#ffffff',
                  padding: '0 12px',
                  fontSize: '0.8rem',
                  outline: 'none',
                }}
              />
              <input
                type="text"
                placeholder="Friend's email or PG-ID"
                value={friendContact}
                onChange={(e) => setFriendContact(e.target.value)}
                required
                style={{
                  height: '38px',
                  borderRadius: '10px',
                  border: '1px solid rgba(255,255,255,0.22)',
                  background: 'rgba(9,13,22,0.55)',
                  color: '#ffffff',
                  padding: '0 12px',
                  fontSize: '0.8rem',
                  outline: 'none',
                }}
              />
              <button
                type="submit"
                style={{
                  height: '38px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#10b981',
                  color: '#06281e',
                  fontSize: '0.78rem',
                  fontWeight: 900,
                  cursor: 'pointer',
                }}
              >
                Save Friend Referral
              </button>

              {referralMsg && (
                <div
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    color: referralMsg.type === 'ok' ? '#a7f3d0' : '#fecaca',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    marginTop: '2px',
                  }}
                >
                  {referralMsg.type === 'ok' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  <span>{referralMsg.text}</span>
                </div>
              )}
            </form>
          )}
        </div>
      </div>

      {/* Quick Footer Link to Points Rewards */}
      <Link
        to="/rewards"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '14px 16px',
          borderRadius: '16px',
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          textDecoration: 'none',
          color: 'var(--text-primary)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <div
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              background: '#fef3c7',
              color: '#b45309',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Tag size={17} />
          </div>
          <div>
            <div style={{ fontSize: '0.86rem', fontWeight: 800 }}>Spend Your Points</div>
            <div style={{ fontSize: '0.72rem', color: 'var(--slate-grey)', fontWeight: 600 }}>
              Browse free range buckets, 9-hole rounds &amp; drinks vouchers
            </div>
          </div>
        </div>
        <ChevronRight size={18} color="var(--slate-grey)" />
      </Link>

      {/* 6. RECEPTION QR OFFER PASS MODAL */}
      {activeClaimModal && (
        <div
          onClick={() => setActiveClaimModal(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(9, 13, 22, 0.72)',
            backdropFilter: 'blur(6px)',
            zIndex: 1200,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '18px',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '380px',
              background: '#ffffff',
              borderRadius: '24px',
              overflow: 'hidden',
              boxShadow: '0 24px 60px rgba(0,0,0,0.35)',
            }}
          >
            <div
              style={{
                background: 'linear-gradient(135deg, #06281e 0%, #047857 100%)',
                color: '#ffffff',
                padding: '18px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: '12px',
              }}
            >
              <div>
                <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#a7f3d0', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                  {activeClaimModal.offer.dayName} Offer Pass
                </div>
                <div style={{ fontSize: '1.05rem', fontWeight: 800, marginTop: '2px', lineHeight: 1.25 }}>
                  {activeClaimModal.offer.title}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#fde68a', fontWeight: 800, marginTop: '4px' }}>
                  {activeClaimModal.offer.dealBadge}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveClaimModal(null)}
                aria-label="Close pass modal"
                style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.22)',
                  background: 'rgba(255,255,255,0.1)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0,
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '22px 20px 20px 20px', textAlign: 'center' }}>
              <div
                style={{
                  display: 'inline-flex',
                  padding: '14px',
                  borderRadius: '18px',
                  border: '1px solid var(--border-color)',
                  background: '#ffffff',
                  boxShadow: 'var(--shadow-sm)',
                  marginBottom: '12px',
                }}
              >
                <QRCodeSVG
                  value={buildDailyOfferQrPayload(activeClaimModal.claim)}
                  size={196}
                  level="M"
                />
              </div>

              <div
                style={{
                  fontFamily: 'monospace',
                  fontSize: '0.88rem',
                  fontWeight: 900,
                  color: 'var(--brand-green)',
                  letterSpacing: '0.05em',
                  marginBottom: '10px',
                }}
              >
                {activeClaimModal.claim.pass_code}
              </div>

              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid var(--border-color)',
                  borderRadius: '12px',
                  padding: '10px 12px',
                  fontSize: '0.74rem',
                  color: 'var(--text-secondary)',
                  textAlign: 'left',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                  marginBottom: '14px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Member</span>
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {activeClaimModal.claim.user_name} ({activeClaimModal.claim.user_member_id})
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>Valid Window</span>
                  <strong style={{ color: 'var(--text-primary)' }}>{activeClaimModal.offer.timeWindow}</strong>
                </div>
                {activeClaimModal.claim.promo_code && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Promo Code</span>
                    <button
                      type="button"
                      onClick={() => handleCopy(activeClaimModal.claim.promo_code, 'modal_promo')}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--brand-green)',
                        fontWeight: 800,
                        fontSize: '0.74rem',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                      }}
                    >
                      {activeClaimModal.claim.promo_code}
                      {copiedKey === 'modal_promo' ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  </div>
                )}
              </div>

              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '0.7rem',
                  color: '#065f46',
                  fontWeight: 700,
                  marginBottom: '14px',
                }}
              >
                <ShieldCheck size={14} /> Valid today only &bull; Scan at Northwick Park Reception
              </div>

              <button
                type="button"
                onClick={() => setActiveClaimModal(null)}
                className="btn-primary"
                style={{ width: '100%', height: '42px', fontSize: '0.84rem', fontWeight: 800 }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Floating Right-Side Daily Spin Wheel Launcher & Popup Modal */}
      <DailySpinWheel />
    </div>
  );
}
