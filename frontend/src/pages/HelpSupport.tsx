import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Search,
  BookOpen,
  MessageCircle,
  Mail,
  Phone,
  Clock,
  MapPin,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Send,
  Sparkles,
  HelpCircle,
  Award,
  Calendar,
  Ticket,
  QrCode,
  ShieldCheck,
  AlertCircle,
  Tag,
  Gift,
  Users,
  UserPlus,
  Zap,
  Bell,
} from 'lucide-react';
import { useAuth } from '../auth';
import { supabase } from '../supabase';
import { secureRandomHex } from '../supabaseService';
import { sendSupportInquiryEmail } from '../emailService';

interface FaqItem {
  id: string;
  category: 'points' | 'offers' | 'booking' | 'rewards' | 'app';
  question: string;
  answer: string;
  icon: React.ReactNode;
}

export function HelpSupport() {
  const { user } = useAuth();
  const location = useLocation();

  // Search and category filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'all' | 'points' | 'offers' | 'booking' | 'rewards' | 'app'>('all');
  const [expandedFaqId, setExpandedFaqId] = useState<string | null>('faq_1');

  // Contact Form state
  const [formCategory, setFormCategory] = useState('General Question');
  const [formSubject, setFormSubject] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [formSubmitted, setFormSubmitted] = useState(false);
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [ticketRef, setTicketRef] = useState('');

  useEffect(() => {
    if (location.hash === '#contact') {
      const el = document.getElementById('contact');
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
      }
    }
  }, [location.hash]);

  const currentHour = new Date().getHours();
  const isClubOpenNow = currentHour >= 9 && currentHour < 21;

  const faqs: FaqItem[] = [
    {
      id: 'faq_1',
      category: 'points',
      icon: <Award size={16} color="#d97706" />,
      question: 'How do I earn loyalty points on my visits?',
      answer:
        'New members receive a +250 PTS Welcome Bonus when signing up for free. You earn +100 PTS per reception check-in (1 visit per day anti-passback), or +200 PTS during 2× Quiet-Time off-peak hours (Mon–Thu, 09:00–16:00). You can also earn extra points from the Daily Free Spin wheel (plus a 7-day streak bonus), Bring a Mate friend referrals (+200 PTS each on your friend’s first verified visit), and qualifying club spend when staff scan your Member QR Pass.',
    },
    {
      id: 'faq_2',
      category: 'points',
      icon: <Sparkles size={16} color="#059669" />,
      question: 'What are the membership tiers and how do I upgrade?',
      answer:
        'All players start at Club Member (Green). Silver (1,000 PTS or £10/mo) unlocks 10% off bookings, 1.25× points multiplier, and +300 instant bonus PTS. Gold (10,000 PTS or £20/mo) unlocks 15% off bookings, 1.5× points multiplier, a monthly 100-ball range bucket, and +600 instant bonus PTS. Platinum VIP (20,000 PTS or £30/mo) unlocks 25% off bookings, 2× double points, two monthly 100-ball buckets, and +1,500 instant bonus PTS. Tiers upgrade automatically as you earn points, or you can request a Pay-at-Reception upgrade under Profile → Upgrade Tier and show your PG-UPG-... QR pass at the desk.',
    },
    {
      id: 'faq_offers_daily',
      category: 'offers',
      icon: <Tag size={16} color="#047857" />,
      question: 'How does the Offers page & Offer of the Day work?',
      answer:
        'Tap the Offers tab in the bottom navigation bar to view today’s live Offer of the Day (rotating Monday–Sunday), browse the interactive 7-day calendar to preview upcoming deals, and filter Club Specials by Driving Range, Golf & Games, Food & Drink, or Pro Shop. Tap "Claim Today’s Pass" to generate a single-use Reception QR Pass (or copy the promo code) valid until midnight.',
    },
    {
      id: 'faq_daily_spin',
      category: 'offers',
      icon: <Zap size={16} color="#d97706" />,
      question: 'How does the Daily Free Spin wheel work?',
      answer:
        'On the Offers page, tap the floating Free Spin button on the right side of the screen (it shows a live countdown timer to the UK midnight reset at 00:00 Europe/London once you’ve spun). You get 1 free spin per day to win +10, +20, +35, +50, or +100 PTS Jackpot, 10% Off promo codes (SPIN10SHOP for Pro Shop or SPIN10BAY for Range Bays), or an instant 25 Free Range Balls QR voucher scannable at reception. Spinning 7 days in a row awards a +50 PTS streak bonus.',
    },
    {
      id: 'faq_referral_how',
      category: 'offers',
      icon: <Users size={16} color="#059669" />,
      question: 'How does Bring a Mate (Friend Referrals) work?',
      answer:
        'Open Offers → VIP Guest Pass and tap "Share Invite" or "Copy" your personal PGREF-... guest code. Your invite link opens straight to Sign Up with your referral code pre-filled automatically—friends never need to re-enter or re-verify it later, even if they confirm their email on another device (it links automatically on their first sign-in). Zero points are awarded at signup to prevent abuse; as soon as Reception scans your friend’s Member QR Pass or Booking Pass on their first visit, +200 PTS is credited automatically to both accounts.',
    },
    {
      id: 'faq_referral_register',
      category: 'offers',
      icon: <UserPlus size={16} color="#0284c7" />,
      question: 'What is "Register → Save Friend Referral" on the Offers page?',
      answer:
        'This is an optional manual backup if a friend signed up without using your invite link or hasn’t signed up yet. Tap "Register" on your VIP Guest Pass card, enter your friend’s name and email address, and tap "Save Friend Referral" to log a pending referral (max 5 pending per member; self-referrals and duplicates are blocked). When Reception scans their QR pass on their first visit, the app matches their email and automatically credits +200 PTS to both accounts. Tip: always enter your friend’s email address (rather than only a PG-ID) so it syncs reliably to the Reception scanner across devices.',
    },
    {
      id: 'faq_booking_how',
      category: 'booking',
      icon: <Calendar size={16} color="#0284c7" />,
      question: 'How do I book Range Bays, 9-Hole Golf, Putt Crazy, or AR Darts?',
      answer:
        'Open the Book tab to pick your activity, date, time slot, party size, optional equipment hire, and Clubhouse or Blue Zenzer food & drink pre-orders. You’ll receive an instant Booking Pass (PG-BK... QR code) and can choose Pay at Desk where available. Show the QR code at reception on arrival to check in, earn visit points, and trigger any pre-ordered items for the kitchen or desk.',
    },
    {
      id: 'faq_3',
      category: 'booking',
      icon: <Gift size={16} color="#059669" />,
      question: 'Are there any extra booking fees when reserving via the app?',
      answer:
        'None at all! All reservations made through the PlayGolf direct app incur 0% commission and zero booking fees (£0.00). 100% of your ticket price goes towards your session and earns member loyalty points.',
    },
    {
      id: 'faq_4',
      category: 'booking',
      icon: <ShieldCheck size={16} color="#10b981" />,
      question: 'What happens if rain washes out my driving range or golf booking?',
      answer:
        'PlayGolf Northwick Park features covered, floodlit, heated driving range bays. However, if severe weather forces outdoor course closures, staff issue an immediate 100% digital pass credit to your account or reschedule your tee time with zero cancellation fee.',
    },
    {
      id: 'faq_5',
      category: 'booking',
      icon: <Ticket size={16} color="#7c3aed" />,
      question: 'Can I book corporate events, societies, or kids birthday parties?',
      answer:
        'Yes! Navigate to the Booking tab and tap "Private & Corporate Events". We offer turnkey packages combining Range Bays, Putt Crazy, AR Darts, and Clubhouse pizza or BBQ buffets from £35/person. For kids parties, turnkey minigolf & pizza packages can be reserved in-app with payment settled at reception.',
    },
    {
      id: 'faq_6',
      category: 'rewards',
      icon: <Ticket size={16} color="#ea580c" />,
      question: 'How do I redeem my points for free range balls, coffee, or discounts?',
      answer:
        'Head to the Rewards tab at the bottom of the screen and tap "Redeem" on any unlocked perk—for example, the Early Win barista coffee or 30-ball warm-up basket (50 PTS), Clubhouse Coffee & Pastry (120 PTS), 100 Range Balls (150 PTS), plus Pro Shop (PLAYGOLF20) and Putt Crazy (PUTT2FOR1) discount codes. The app generates a single-use QR voucher that reception or Clubhouse bar staff scan in seconds.',
    },
    {
      id: 'faq_7',
      category: 'app',
      icon: <QrCode size={16} color="#047857" />,
      question: 'How does reception scan my Member Pass, Bookings, and Vouchers?',
      answer:
        'Tap "Show QR Pass" on your Dashboard or Profile, or open any Booking Pass (PG-BK...), Offer of the Day pass, Daily Spin 25-ball voucher, Reward QR voucher, or Tier Upgrade pass (PG-UPG-...). Present the high-contrast QR code to the counter barcode scanner or reception tablet—staff log your visit, verify referrals, fulfill vouchers, or activate tier upgrades in seconds.',
    },
    {
      id: 'faq_8',
      category: 'app',
      icon: <HelpCircle size={16} color="#6366f1" />,
      question: 'Can I install this app on my iPhone or Android home screen?',
      answer:
        'Yes! PlayGolf is a progressive web app (PWA). On iPhone Safari, tap the Share icon and select "Add to Home Screen". On Android Chrome, tap the three dots and choose "Install App" or "Add to Home screen" for instant 1-tap access with zero App Store download.',
    },
    {
      id: 'faq_notifications',
      category: 'app',
      icon: <Bell size={16} color="#0f766e" />,
      question: 'How do I manage notifications, email verification, or password resets?',
      answer:
        'Tap the bell icon to open the Notification Center for live points, booking, and 2× offer alerts, and use the Marketing Opt-In toggle in your Profile to manage club email updates. If you forget your password or need a new confirmation link, use the "Forgot Password" or "Resend Verification Email" options directly on the Login screen.',
    },
  ];

  const filteredFaqs = faqs.filter((faq) => {
    const matchesCategory = selectedCategory === 'all' || faq.category === selectedCategory;
    const matchesSearch =
      faq.question.toLowerCase().includes(searchQuery.toLowerCase()) ||
      faq.answer.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formMessage.trim()) return;

    setFormSubmitting(true);
    setFormError('');
    const ref = `PG-${secureRandomHex(3)}`;
    const fullTopic = formSubject.trim() ? `${formCategory}: ${formSubject.trim()}` : formCategory;
    const memberName = user?.name || 'Club Member';
    const memberEmail = user?.email || '';

    try {
      const [{ error: dbErr }, emailSent] = await Promise.all([
        supabase.from('support_tickets').insert({
          reference_code: ref,
          user_id: user?.id || null,
          name: memberName,
          email: memberEmail,
          member_id: user?.member_id || null,
          topic: fullTopic.slice(0, 120),
          message: formMessage.trim().slice(0, 4000),
          status: 'open',
        }),
        sendSupportInquiryEmail({
          reference_code: ref,
          member_name: memberName,
          member_id: user?.member_id,
          sender_email: memberEmail,
          topic: fullTopic,
          message: formMessage.trim(),
        }),
      ]);

      if (dbErr && !emailSent) {
        throw new Error('Could not send support message right now. Please email help@contact.playgolfapp.co.uk directly.');
      }

      setTicketRef(ref);
      setFormSubmitted(true);
      setFormMessage('');
      setFormSubject('');
    } catch (err: any) {
      setFormError(
        err?.message || 'Unable to submit support message right now. Please email help@contact.playgolfapp.co.uk directly.'
      );
    } finally {
      setFormSubmitting(false);
    }
  };

  return (
    <div style={{ padding: '16px 16px 36px 16px', maxWidth: '480px', margin: '0 auto' }}>
      {/* Top Navigation Back Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '16px',
        }}
      >
        <Link
          to="/profile"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            color: 'var(--text-secondary)',
            textDecoration: 'none',
            fontSize: '0.84rem',
            fontWeight: 700,
            padding: '6px 12px 6px 8px',
            borderRadius: 'var(--radius-full)',
            background: '#ffffff',
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <ArrowLeft size={16} /> Back to Profile
        </Link>

        <span
          style={{
            fontSize: '0.68rem',
            fontWeight: 800,
            color: 'var(--brand-green)',
            background: 'var(--brand-green-subtle)',
            padding: '4px 10px',
            borderRadius: '999px',
            border: '1px solid rgba(4, 120, 87, 0.2)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
          }}
        >
          <span
            style={{
              width: '6px',
              height: '6px',
              borderRadius: '50%',
              background: isClubOpenNow ? '#10b981' : '#f59e0b',
              boxShadow: isClubOpenNow ? '0 0 6px #10b981' : 'none',
            }}
          />
          {isClubOpenNow ? 'Club Desk Open' : '9am–9pm Daily'}
        </span>
      </div>

      {/* Hero Card */}
      <div
        style={{
          background: 'linear-gradient(135deg, #090d16 0%, #0f172a 100%)',
          color: '#ffffff',
          borderRadius: '24px',
          padding: '22px 18px',
          marginBottom: '18px',
          boxShadow: '0 12px 28px -8px rgba(15, 23, 42, 0.25)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'rgba(16, 185, 129, 0.2)', color: '#6ee7b7', padding: '4px 10px', borderRadius: '999px', fontSize: '0.68rem', fontWeight: 800, marginBottom: '8px' }}>
          <BookOpen size={13} /> PLAYGOLF HELP CENTER
        </div>
        <h2 style={{ fontSize: '1.4rem', fontWeight: 800, margin: '0 0 6px 0', color: '#ffffff' }}>
          Help & Support
        </h2>
        <p style={{ fontSize: '0.82rem', color: '#94a3b8', margin: 0, lineHeight: 1.45 }}>
          Search our member knowledge base or connect directly with our Northwick Park front-desk team via email, phone, or the support form below.
        </p>

        {/* Search Input */}
        <div
          style={{
            marginTop: '16px',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          <Search
            size={17}
            style={{ position: 'absolute', left: '14px', color: '#94a3b8' }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search offers, daily spin, referrals, points, bookings..."
            style={{
              width: '100%',
              padding: '12px 14px 12px 42px',
              borderRadius: '14px',
              border: '1px solid rgba(255, 255, 255, 0.18)',
              background: 'rgba(255, 255, 255, 0.08)',
              backdropFilter: 'blur(8px)',
              color: '#ffffff',
              fontSize: '0.84rem',
              outline: 'none',
            }}
          />
        </div>
      </div>

      {/* DIRECT CONTACT CHANNELS (WhatsApp & Phone) */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '20px',
          border: '1px solid var(--border-color)',
          padding: '16px',
          marginBottom: '20px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--brand-green)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '4px' }}>
          FASTEST RESOLUTION
        </div>
        <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 12px 0' }}>
          Speak With Front-Desk Staff
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '10px' }}>
          {/* Direct Support Email Card */}
          <a
            href="mailto:help@contact.playgolfapp.co.uk?subject=PlayGolf%20Member%20Support%20Enquiry"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '14px 16px',
              background: 'linear-gradient(135deg, #15803d 0%, #166534 100%)',
              color: '#ffffff',
              borderRadius: '16px',
              textDecoration: 'none',
              boxShadow: '0 4px 14px rgba(22, 101, 52, 0.28)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '12px',
                  background: 'rgba(255, 255, 255, 0.2)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <MessageCircle size={22} color="#ffffff" />
              </div>
              <div>
                <div style={{ fontSize: '0.92rem', fontWeight: 800 }}>
                  Email Member Desk
                </div>
                <div style={{ fontSize: '0.72rem', color: '#bbf7d0', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#4ade80' }} />
                  help@contact.playgolfapp.co.uk
                </div>
              </div>
            </div>
            <span
              style={{
                background: '#ffffff',
                color: '#15803d',
                fontSize: '0.74rem',
                fontWeight: 800,
                padding: '6px 12px',
                borderRadius: '999px',
              }}
            >
              Email Us
            </span>
          </a>

          {/* Telephone Call Card */}
          <a
            href="tel:+442088642020"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 16px',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-color)',
              borderRadius: '14px',
              textDecoration: 'none',
              color: 'var(--text-primary)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <Phone size={18} color="var(--brand-green)" />
              <div>
                <div style={{ fontSize: '0.84rem', fontWeight: 700 }}>
                  Reception Telephone
                </div>
                <div style={{ fontSize: '0.72rem', color: 'var(--slate-grey)' }}>
                  +44 20 8864 2020 (Open 7 Days, 9:00 AM – 9:00 PM)
                </div>
              </div>
            </div>
            <span style={{ fontSize: '0.76rem', fontWeight: 800, color: 'var(--brand-green)' }}>
              Call Desk →
            </span>
          </a>
        </div>
      </div>

      {/* KNOWLEDGE BASE & FAQS ACCORDION */}
      <div style={{ marginBottom: '24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '10px' }}>
          <div>
            <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--slate-grey)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              SELF-SERVICE GUIDES
            </div>
            <h3 style={{ fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)', margin: '2px 0 0 0' }}>
              Knowledge Base & FAQs
            </h3>
          </div>
          <span style={{ fontSize: '0.72rem', color: 'var(--slate-grey)', fontWeight: 700 }}>
            {filteredFaqs.length} Guides
          </span>
        </div>

        {/* Category Filter Pills */}
        <div
          className="hide-scrollbar"
          style={{
            display: 'flex',
            gap: '6px',
            overflowX: 'auto',
            paddingBottom: '10px',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {[
            { id: 'all', label: 'All Topics' },
            { id: 'offers', label: 'Offers & Referrals' },
            { id: 'points', label: 'VIP & Points' },
            { id: 'booking', label: 'Bookings' },
            { id: 'rewards', label: 'Rewards' },
            { id: 'app', label: 'App & Pass' },
          ].map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id as any)}
              style={{
                padding: '6px 12px',
                borderRadius: '999px',
                border: selectedCategory === cat.id ? '1.5px solid var(--brand-green)' : '1px solid var(--border-color)',
                background: selectedCategory === cat.id ? 'var(--brand-green-subtle)' : '#ffffff',
                color: selectedCategory === cat.id ? 'var(--brand-green)' : 'var(--text-secondary)',
                fontSize: '0.74rem',
                fontWeight: 800,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                boxShadow: selectedCategory === cat.id ? 'var(--shadow-sm)' : 'none',
              }}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* FAQ Accordion List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {filteredFaqs.length === 0 ? (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid var(--border-color)',
                borderRadius: '16px',
                padding: '24px 16px',
                textAlign: 'center',
                color: 'var(--slate-grey)',
                fontSize: '0.84rem',
              }}
            >
              No guides match &ldquo;{searchQuery}&rdquo;. Try another search or message us directly below!
            </div>
          ) : (
            filteredFaqs.map((faq) => {
              const isExpanded = expandedFaqId === faq.id;
              return (
                <div
                  key={faq.id}
                  style={{
                    background: '#ffffff',
                    border: isExpanded ? '1.5px solid var(--brand-green)' : '1px solid var(--border-color)',
                    borderRadius: '16px',
                    overflow: 'hidden',
                    boxShadow: 'var(--shadow-sm)',
                    transition: 'border 0.2s ease',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => setExpandedFaqId(isExpanded ? null : faq.id)}
                    style={{
                      width: '100%',
                      padding: '14px 16px',
                      background: isExpanded ? 'var(--brand-green-subtle)' : 'transparent',
                      border: 'none',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '10px',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                      <span
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '8px',
                          background: '#ffffff',
                          border: '1px solid var(--border-color)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {faq.icon}
                      </span>
                      <span
                        style={{
                          fontSize: '0.86rem',
                          fontWeight: 700,
                          color: 'var(--text-primary)',
                          lineHeight: 1.35,
                        }}
                      >
                        {faq.question}
                      </span>
                    </div>

                    <div style={{ color: 'var(--slate-grey)', flexShrink: 0 }}>
                      {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                    </div>
                  </button>

                  {isExpanded && (
                    <div
                      style={{
                        padding: '12px 16px 16px 16px',
                        fontSize: '0.82rem',
                        color: 'var(--text-secondary)',
                        lineHeight: 1.55,
                        borderTop: '1px solid var(--border-color)',
                        background: '#ffffff',
                      }}
                    >
                      {faq.answer}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* INTERACTIVE EMAIL SUPPORT FORM */}
      <div
        id="contact"
        style={{
          background: '#ffffff',
          borderRadius: '20px',
          border: '1px solid var(--border-color)',
          padding: '20px 18px',
          marginBottom: '20px',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
          <Mail size={18} color="var(--brand-green)" />
          <h3 style={{ fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
            Send an Email Inquiry
          </h3>
        </div>
        <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', margin: '0 0 16px 0' }}>
          Our clubhouse concierge team responds within 2–4 hours during operational timings.
        </p>

        {formSubmitted ? (
          <div
            style={{
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: '16px',
              padding: '18px 16px',
              textAlign: 'center',
            }}
          >
            <CheckCircle2 size={32} color="#16a34a" style={{ margin: '0 auto 8px auto' }} />
            <h4 style={{ fontSize: '1.02rem', fontWeight: 800, color: '#166534', margin: '0 0 4px 0' }}>
              Message Sent! Reference: {ticketRef}
            </h4>
            <p style={{ fontSize: '0.78rem', color: '#15803d', margin: '0 0 14px 0', lineHeight: 1.45 }}>
              Thank you, {user?.name}. Your inquiry has been delivered to <strong>help@contact.playgolfapp.co.uk</strong>.
            </p>
            <button
              type="button"
              onClick={() => setFormSubmitted(false)}
              style={{
                background: '#ffffff',
                border: '1px solid #86efac',
                color: '#166534',
                padding: '7px 14px',
                borderRadius: '8px',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Send Another Query
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmitForm} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--slate-grey)', marginBottom: '4px' }}>
                  Member Name
                </label>
                <input
                  type="text"
                  readOnly
                  value={user?.name || ''}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-subtle)',
                    fontSize: '0.8rem',
                    color: 'var(--text-primary)',
                    fontWeight: 600,
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--slate-grey)', marginBottom: '4px' }}>
                  Member ID
                </label>
                <input
                  type="text"
                  readOnly
                  value={user?.member_id || 'PG-0000'}
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-subtle)',
                    fontSize: '0.8rem',
                    fontFamily: 'monospace',
                    fontWeight: 700,
                    color: 'var(--brand-green)',
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--slate-grey)', marginBottom: '4px' }}>
                Your Email Address
              </label>
              <input
                type="email"
                readOnly
                value={user?.email || ''}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-subtle)',
                  fontSize: '0.8rem',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--slate-grey)', marginBottom: '4px' }}>
                Category
              </label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  background: '#ffffff',
                  fontSize: '0.8rem',
                  color: 'var(--text-primary)',
                  fontWeight: 600,
                }}
              >
                <option value="General Question">General Question</option>
                <option value="Offers, Daily Spin & Referrals">Offers, Daily Spin & Referrals</option>
                <option value="Points & Loyalty Balance">Points & Loyalty Balance</option>
                <option value="Booking Modification / Cancellation">Booking Modification / Cancellation</option>
                <option value="Kids Party / Corporate Enquiry">Kids Party / Corporate Enquiry</option>
                <option value="App Feedback / Bug Report">App Feedback / Bug Report</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--slate-grey)', marginBottom: '4px' }}>
                Subject
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Question about my Gold tier booking"
                value={formSubject}
                onChange={(e) => setFormSubject(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  background: '#ffffff',
                  fontSize: '0.82rem',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, color: 'var(--slate-grey)', marginBottom: '4px' }}>
                Your Message
              </label>
              <textarea
                required
                rows={4}
                placeholder="Describe how we can assist you..."
                value={formMessage}
                onChange={(e) => setFormMessage(e.target.value)}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color)',
                  background: '#ffffff',
                  fontSize: '0.82rem',
                  color: 'var(--text-primary)',
                  resize: 'vertical',
                  fontFamily: 'inherit',
                }}
              />
            </div>

            {formError && (
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  borderRadius: '10px',
                  padding: '10px 12px',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{formError}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn-primary"
              disabled={formSubmitting}
              style={{
                height: '44px',
                fontSize: '0.84rem',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                marginTop: '4px',
                cursor: 'pointer',
              }}
            >
              <Send size={15} /> {formSubmitting ? 'Sending to Club Desk...' : 'Submit Support Request'}
            </button>
          </form>
        )}
      </div>

      {/* VENUE LOCATION & TIMINGS CARD */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '20px',
          border: '1px solid var(--border-color)',
          padding: '16px',
          boxShadow: 'var(--shadow-sm)',
          fontSize: '0.78rem',
          color: 'var(--text-secondary)',
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
          <MapPin size={16} color="var(--brand-green)" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong style={{ color: 'var(--text-primary)' }}>PlayGolf Northwick Park</strong>
            <br />
            280 Watford Road, Harrow, Middlesex, HA1 3TZ
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', paddingTop: '6px', borderTop: '1px solid var(--border-color)' }}>
          <Clock size={16} color="#d97706" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>Opening Hours:</strong> 9:00 AM – 9:00 PM (Open 7 Days a Week)
          </div>
        </div>
      </div>
    </div>
  );
}
