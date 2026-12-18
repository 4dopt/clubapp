import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ShieldCheck, FileText, Lock, Mail, Phone, MapPin } from 'lucide-react';

function LegalShell({
  badge,
  title,
  updatedDate,
  icon,
  children,
}: {
  badge: string;
  title: string;
  updatedDate: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  const navigate = useNavigate();

  return (
    <div style={{ padding: '16px 16px 36px 16px', maxWidth: '540px', margin: '0 auto', width: '100%' }}>
      <div style={{ marginBottom: '14px' }}>
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/login'))}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: '#ffffff',
            border: '1px solid var(--border-color)',
            color: 'var(--text-secondary)',
            padding: '7px 13px',
            borderRadius: '999px',
            fontSize: '0.8rem',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: 'var(--shadow-sm)',
          }}
        >
          <ArrowLeft size={15} /> Back
        </button>
      </div>

      <div
        style={{
          background: 'linear-gradient(135deg, #06281e 0%, #047857 65%, #065f46 100%)',
          color: '#ffffff',
          borderRadius: '20px',
          padding: '22px 18px',
          marginBottom: '16px',
          boxShadow: 'var(--shadow-md)',
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: 'rgba(255,255,255,0.16)',
            color: '#d1fae5',
            padding: '4px 10px',
            borderRadius: '999px',
            fontSize: '0.68rem',
            fontWeight: 800,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            marginBottom: '8px',
          }}
        >
          {icon} {badge}
        </div>
        <h1 style={{ fontSize: '1.35rem', fontWeight: 800, margin: '0 0 6px 0', color: '#ffffff' }}>
          {title}
        </h1>
        <div style={{ fontSize: '0.76rem', color: '#a7f3d0', fontWeight: 600 }}>
          PlayGolf London &bull; Northwick Park &bull; Last Updated: {updatedDate}
        </div>
      </div>

      <div
        style={{
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          borderRadius: '20px',
          padding: '20px 18px',
          boxShadow: 'var(--shadow-sm)',
          fontSize: '0.83rem',
          lineHeight: 1.6,
          color: 'var(--text-secondary)',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
        }}
      >
        {children}
      </div>

      <div
        style={{
          marginTop: '16px',
          background: '#ffffff',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          padding: '14px 16px',
          fontSize: '0.76rem',
          color: 'var(--slate-grey)',
          display: 'flex',
          flexDirection: 'column',
          gap: '6px',
        }}
      >
        <div style={{ fontWeight: 800, color: 'var(--text-primary)' }}>PlayGolf London — Northwick Park</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <MapPin size={13} color="var(--brand-green)" /> 280 Watford Road, Harrow, Middlesex, HA1 3TZ
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Phone size={13} color="var(--brand-green)" /> +44 20 8864 2020 (Open 7 Days: 9:00 AM – 9:00 PM)
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Mail size={13} color="var(--brand-green)" />{' '}
          <a href="mailto:help@contact.playgolfapp.co.uk" style={{ color: 'var(--brand-green)', fontWeight: 700 }}>
            help@contact.playgolfapp.co.uk
          </a>
        </div>
      </div>
    </div>
  );
}

export function PrivacyPolicy() {
  return (
    <LegalShell
      badge="UK GDPR & Data Privacy"
      title="Privacy & Storage Policy"
      updatedDate="16 December 2026"
      icon={<Lock size={13} />}
    >
      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          1. Data Controller
        </h2>
        <p style={{ margin: 0 }}>
          PlayGolf London (Northwick Park), located at 280 Watford Road, Harrow, Middlesex, HA1 3TZ, United Kingdom, is the data controller for personal information collected through the PlayGolf Member Club Progressive Web App (<strong>playgolfapp.co.uk</strong>).
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          2. Personal Data We Collect
        </h2>
        <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <li><strong>Account Identity:</strong> Full name, email address, optional UK phone number, and generated Member ID (e.g. PG-XXXXXX).</li>
          <li><strong>Club Activity &amp; Loyalty Data:</strong> Points balance, membership tier, reward redemptions, visit check-in timestamps, daily offer claims, and friend referral records.</li>
          <li><strong>Reservations &amp; Support:</strong> Activity bookings (date, time, party size, optional equipment/food notes) and messages submitted to our Member Support Desk.</li>
        </ul>
      </section>

      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          3. How &amp; Why We Process Your Data (Lawful Basis)
        </h2>
        <p style={{ margin: 0 }}>
          Under the UK General Data Protection Regulation (UK GDPR), Data Protection Act 2018, and Privacy and Electronic Communications Regulations (PECR): (a) we process your account, booking, and loyalty data under <strong>Contractual Necessity</strong> to provide your Digital QR Club Pass, manage reservations, award/redeem points, and send essential service emails (account verification, password resets, booking confirmations, and reward vouchers); and (b) we only send promotional club offers or newsletter emails if you explicitly tick our separate optional marketing opt-in box (<strong>Consent</strong>), which you can withdraw at any time with one tap in your <strong>Profile</strong> tab. We never sell your personal data to third parties.
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          4. Local Browser Storage &amp; PWA Caching (No Ad Trackers)
        </h2>
        <p style={{ margin: 0 }}>
          We do not use third-party advertising cookies or cross-site tracking pixels. The app uses essential browser <code>localStorage</code> and Service Worker caching solely to keep you signed in, allow offline viewing of your Digital QR Club Pass at reception, and cache static app assets for fast mobile loading.
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          5. Trusted Infrastructure Sub-Processors
        </h2>
        <p style={{ margin: 0 }}>
          Your data is encrypted in transit (HTTPS/TLS) and stored via Supabase (authentication and PostgreSQL database), Resend (transactional email delivery from <code>contact.playgolfapp.co.uk</code>), and Netlify (static web hosting and security headers).
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          6. Your UK GDPR Rights &amp; Self-Service Account Deletion
        </h2>
        <p style={{ margin: 0 }}>
          You have the right to access, rectify, export, or erase your personal data at any time. Signed-in members can download a full JSON copy of their data or permanently delete their account and all associated records directly from the <strong>Profile</strong> tab, or by emailing{' '}
          <a href="mailto:help@contact.playgolfapp.co.uk" style={{ color: 'var(--brand-green)', fontWeight: 700 }}>
            help@contact.playgolfapp.co.uk
          </a>. You also have the right to lodge a complaint with the UK Information Commissioner&rsquo;s Office (ICO) at ico.org.uk.
        </p>
      </section>

      <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', fontSize: '0.78rem' }}>
        See also our{' '}
        <Link to="/terms" style={{ color: 'var(--brand-green)', fontWeight: 800 }}>
          Terms of Service →
        </Link>
      </div>
    </LegalShell>
  );
}

export function TermsOfService() {
  return (
    <LegalShell
      badge="Membership & Booking Rules"
      title="Terms of Service"
      updatedDate="16 December 2026"
      icon={<FileText size={13} />}
    >
      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          1. Membership Eligibility &amp; Digital Club Pass
        </h2>
        <p style={{ margin: 0 }}>
          PlayGolf Member Club accounts are personal, non-transferable, and limited to one account per individual using a verified email address. Automated, duplicate, or disposable-email registrations created to farm welcome bonuses are prohibited and subject to suspension.
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          2. Loyalty Points &amp; Reward Vouchers
        </h2>
        <p style={{ margin: 0 }}>
          Members earn <strong>100 loyalty points per verified visit</strong> checked in at Northwick Park reception (200 points during designated Quiet-Time windows), plus <strong>5 points per £1 spent</strong> on eligible club purchases. Loyalty points have no cash value, cannot be exchanged for currency, and may be adjusted or revoked in cases of refund, error, or misuse. Single-use QR reward vouchers expire according to their stated validity period once redeemed.
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          3. Reservations &amp; Pay at Reception
        </h2>
        <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          <li><strong>Driving Range Bays:</strong> Booked directly via our official external booking portal linked in the app.</li>
          <li><strong>9-Hole Course, Putt Crazy, Interactive Darts &amp; Tier Upgrades:</strong> Reserved in-app with payment settled on arrival at Northwick Park Reception. Please arrive at least 10 minutes prior to your reserved slot and present your QR Booking Pass.</li>
          <li><strong>Fair Use &amp; Cancellations:</strong> Members may hold up to 3 active bookings per day and 6 upcoming bookings total. Please cancel via the <em>My Bookings</em> tab if you can no longer attend so other members may play.Repeated no-shows may result in temporary booking restrictions.</li>
        </ul>
      </section>

      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          4. Venue Conduct &amp; Safety
        </h2>
        <p style={{ margin: 0 }}>
          All players and guests must observe PlayGolf Northwick Park safety instructions, dress guidelines, and etiquette across the Driving Range, 9-Hole Championship Course, Putt Crazy course, AR Darts lanes, and Clubhouse Bar &amp; Kitchen. Opening hours are <strong>9:00 AM – 9:00 PM, 7 days a week</strong> (subject to seasonal or weather notices).
        </p>
      </section>

      <section>
        <h2 style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
          5. Governing Law
        </h2>
        <p style={{ margin: 0 }}>
          These Terms are governed by the laws of England and Wales. For any queries, contact our Club Desk at{' '}
          <a href="mailto:help@contact.playgolfapp.co.uk" style={{ color: 'var(--brand-green)', fontWeight: 700 }}>
            help@contact.playgolfapp.co.uk
          </a>{' '}
          or call <strong>+44 20 8864 2020</strong>.
        </p>
      </section>

      <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: '12px', fontSize: '0.78rem' }}>
        See also our{' '}
        <Link to="/privacy" style={{ color: 'var(--brand-green)', fontWeight: 800 }}>
          Privacy &amp; Storage Policy →
        </Link>
      </div>
    </LegalShell>
  );
}
