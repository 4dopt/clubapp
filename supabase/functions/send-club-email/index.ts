import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const ALLOWED_ORIGINS = new Set([
  "https://playgolfapp.co.uk",
  "https://www.playgolfapp.co.uk",
  "http://localhost:8081",
  "http://localhost:8082",
  "http://localhost:5173",
]);

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://playgolfapp.co.uk";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

const APP_BASE_URL = "https://playgolfapp.co.uk";
const LOGO_URL = `${APP_BASE_URL}/playgolf-logo.png`;
const CLUB_SUPPORT_EMAIL = "help@contact.playgolfapp.co.uk";
const AUTHORIZED_ADMIN_EMAILS = new Set([
  "jaybhoslay@gmail.com",
  "help@contact.playgolfapp.co.uk",
]);

// Sliding-window per-user rate limit (max 10 emails per 5 minutes)
const rateBuckets = new Map<string, number[]>();
function checkUserEmailRateLimit(userId: string): boolean {
  const now = Date.now();
  const windowMs = 5 * 60 * 1000;
  const recent = (rateBuckets.get(userId) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 10) {
    rateBuckets.set(userId, recent);
    return false;
  }
  recent.push(now);
  rateBuckets.set(userId, recent);
  return true;
}

type EmailType =
  | "booking_confirmation"
  | "booking_cancelled"
  | "reward_redemption"
  | "welcome_member"
  | "support_inquiry"
  | "tier_upgrade_request"
  | "app_launch_invite";

interface EmailRequestPayload {
  type: EmailType;
  user_id?: string;
  to_email?: string;
  data?: Record<string, unknown>;
}

function escapeHtml(value: unknown): string {
  const str = String(value ?? "");
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface LayoutOptions {
  preheader: string;
  badgeText: string;
  badgeBg?: string;
  badgeColor?: string;
  heroBg?: string;
  heroGradient?: string;
  heading: string;
  subheading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  ctaBg?: string;
}

function wrapPlayGolfLayout(opts: LayoutOptions): string {
  const heroBg = opts.heroBg || "#064e3b";
  const heroGradient =
    opts.heroGradient || "linear-gradient(135deg,#06281e 0%,#047857 62%,#065f46 100%)";
  const badgeBg = opts.badgeBg || "rgba(16,185,129,0.22)";
  const badgeColor = opts.badgeColor || "#a7f3d0";
  const ctaBg = opts.ctaBg || "#047857";

  const ctaBlock =
    opts.ctaLabel && opts.ctaUrl
      ? `
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:26px 0 6px 0;">
          <tr>
            <td align="center">
              <a href="${escapeHtml(opts.ctaUrl)}" target="_blank" style="display:inline-block;background-color:${ctaBg};color:#ffffff;font-size:15px;font-weight:800;text-decoration:none;padding:15px 30px;border-radius:12px;letter-spacing:0.01em;box-shadow:0 6px 16px rgba(4,120,87,0.24);">
                ${escapeHtml(opts.ctaLabel)} &rarr;
              </a>
            </td>
          </tr>
        </table>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light only" />
  <meta name="supported-color-schemes" content="light only" />
  <title>${escapeHtml(opts.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#eef2f6;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased;">
  <!-- Inbox Preview Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:#eef2f6;">
    ${escapeHtml(opts.preheader)}&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;&#847;&zwnj;&nbsp;
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#eef2f6;padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#ffffff;border-radius:22px;overflow:hidden;border:1px solid #dbe3ec;box-shadow:0 16px 40px rgba(15,23,42,0.08);">

          <!-- Top Crisp White Brand Header (High contrast for PlayGolf logo in Light & Dark Mode) -->
          <tr>
            <td style="background-color:#ffffff;padding:20px 28px;border-bottom:1px solid #f1f5f9;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" valign="middle">
                    <a href="${APP_BASE_URL}" target="_blank" style="text-decoration:none;display:inline-block;">
                      <img src="${LOGO_URL}" alt="PlayGolf Northwick Park" width="142" style="display:block;height:auto;border:0;outline:none;" />
                    </a>
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;background-color:#ecfdf5;border:1px solid #a7f3d0;color:#047857;font-size:10px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;padding:5px 11px;border-radius:999px;">
                      Member Club
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Country-Club Hero Banner -->
          <tr>
            <td bgcolor="${heroBg}" style="background:${heroGradient};padding:30px 28px;color:#ffffff;">
              <div style="display:inline-block;background-color:${badgeBg};color:${badgeColor};font-size:10px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;padding:5px 12px;border-radius:999px;margin-bottom:12px;">
                ${escapeHtml(opts.badgeText)}
              </div>
              <h1 style="margin:0;font-size:24px;font-weight:800;line-height:1.25;color:#ffffff;letter-spacing:-0.01em;">
                ${escapeHtml(opts.heading)}
              </h1>
              <p style="margin:8px 0 0 0;font-size:14px;line-height:1.5;color:#d1fae5;">
                ${escapeHtml(opts.subheading)}
              </p>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:30px 28px 26px 28px;font-size:14px;line-height:1.65;color:#334155;background-color:#ffffff;">
              ${opts.bodyHtml}
              ${ctaBlock}
            </td>
          </tr>

          <!-- Club Perks Strip -->
          <tr>
            <td style="padding:16px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="center" style="font-size:11px;font-weight:700;color:#64748b;letter-spacing:0.03em;">
                    &#9971; TrackMan 4 Range &nbsp;&bull;&nbsp; &#127948; 9-Hole Course &nbsp;&bull;&nbsp; &#127919; Putt Crazy &amp; AR Darts &nbsp;&bull;&nbsp; &#9749; Clubhouse Kitchen
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:22px 28px;background-color:#0f172a;color:#94a3b8;font-size:12px;line-height:1.6;text-align:center;">
              <div style="font-weight:700;color:#f8fafc;margin-bottom:4px;">
                PlayGolf London &bull; Northwick Park
              </div>
              <div>280 Watford Road, Harrow, HA1 3TZ &bull; +44 20 8864 2020</div>
              <div style="font-size:11px;color:#94a3b8;margin-top:2px;">Open 7 Days: 9:00 AM &ndash; 9:00 PM &bull; help@contact.playgolfapp.co.uk</div>
              <div style="margin-top:10px;font-size:11px;color:#64748b;">
                <a href="${APP_BASE_URL}/dashboard" style="color:#6ee7b7;text-decoration:none;font-weight:600;">Digital Pass</a>
                &nbsp;&bull;&nbsp;
                <a href="${APP_BASE_URL}/booking" style="color:#6ee7b7;text-decoration:none;font-weight:600;">Bookings</a>
                &nbsp;&bull;&nbsp;
                <a href="${APP_BASE_URL}/rewards" style="color:#6ee7b7;text-decoration:none;font-weight:600;">Rewards</a>
                &nbsp;&bull;&nbsp;
                <a href="${APP_BASE_URL}/support" style="color:#6ee7b7;text-decoration:none;font-weight:600;">Help &amp; Club Desk</a>
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function buildEmailContent(
  type: EmailType,
  memberName: string,
  memberId: string,
  data: Record<string, unknown>
): { subject: string; html: string } {
  const safeName = escapeHtml(memberName || "Member");
  const safeMemberId = escapeHtml(memberId || data.member_id || "PG-MEMBER");

  if (type === "booking_confirmation") {
    const bookingCode = escapeHtml(data.booking_code || "PG-BK");
    const activityName = escapeHtml(data.activity_name || "Club Session");
    const date = escapeHtml(data.date || "");
    const time = escapeHtml(data.time || "");
    const duration = escapeHtml(data.duration || "60 mins");
    const bay = escapeHtml(data.bay_assignment || "Assigned at Reception");
    const partySize = escapeHtml(data.party_size || 1);
    const price = escapeHtml(data.price || "");
    const paymentStatus =
      data.payment_status === "paid"
        ? "Paid & Confirmed"
        : data.payment_status === "comp"
        ? "Complimentary Member Pass"
        : "Pay on Arrival at Reception";
    const notes = data.notes ? escapeHtml(data.notes) : "";

    const bodyHtml = `
      <p style="margin:0 0 18px 0;font-size:15px;color:#0f172a;">
        Hi <strong>${safeName}</strong>,
      </p>
      <p style="margin:0 0 22px 0;color:#475569;">
        We look forward to welcoming you to Northwick Park. Your reservation is locked in — simply show your <strong>Digital Booking QR Pass</strong> at the reception desk when you arrive.
      </p>

      <!-- Boarding-Pass Style Reservation Card -->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #cbd5e1;border-radius:16px;overflow:hidden;margin-bottom:22px;background-color:#ffffff;">
        <tr>
          <td style="background-color:#f8fafc;padding:14px 18px;border-bottom:1px dashed #cbd5e1;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td align="left">
                  <div style="font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#64748b;">Booking Reference</div>
                  <div style="font-size:20px;font-weight:800;color:#047857;letter-spacing:0.04em;font-family:'Courier New',Courier,monospace;margin-top:2px;">${bookingCode}</div>
                </td>
                <td align="right" valign="middle">
                  <span style="display:inline-block;background-color:#dcfce7;color:#166534;font-size:11px;font-weight:800;padding:5px 12px;border-radius:999px;">
                    &#10003; CONFIRMED
                  </span>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Highlight Grid: Date/Time & Bay -->
        <tr>
          <td style="padding:16px 18px;border-bottom:1px solid #f1f5f9;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td width="50%" valign="top" style="padding-right:10px;">
                  <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.05em;">Date &amp; Tee Time</div>
                  <div style="font-size:15px;font-weight:800;color:#0f172a;margin-top:4px;">${date}</div>
                  <div style="font-size:13px;font-weight:700;color:#047857;margin-top:2px;">${time} (${duration})</div>
                </td>
                <td width="50%" valign="top" style="padding-left:10px;border-left:1px solid #e2e8f0;">
                  <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;letter-spacing:0.05em;">Bay / Tee Location</div>
                  <div style="font-size:15px;font-weight:800;color:#0f172a;margin-top:4px;">${bay}</div>
                  <div style="font-size:13px;font-weight:600;color:#475569;margin-top:2px;">${partySize} ${Number(data.party_size) === 1 ? "Player" : "Players"}</div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- Full Details Rows -->
        <tr>
          <td style="padding:6px 18px 14px 18px;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:13px;">
              <tr>
                <td style="padding:8px 0;color:#64748b;font-weight:600;width:38%;">Experience</td>
                <td style="padding:8px 0;color:#0f172a;font-weight:700;" align="right">${activityName}</td>
              </tr>
              ${
                price
                  ? `<tr>
                <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Total / Status</td>
                <td style="padding:8px 0;color:#0f172a;font-weight:700;border-top:1px solid #f1f5f9;" align="right">${price} &bull; <span style="color:#047857;">${escapeHtml(paymentStatus)}</span></td>
              </tr>`
                  : ""
              }
              <tr>
                <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Member Pass</td>
                <td style="padding:8px 0;color:#0f172a;font-weight:700;border-top:1px solid #f1f5f9;" align="right">${safeMemberId}</td>
              </tr>
              ${
                notes
                  ? `<tr>
                <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;" valign="top">Extras &amp; Pre-Orders</td>
                <td style="padding:8px 0;color:#0f172a;font-weight:600;border-top:1px solid #f1f5f9;" align="right">${notes}</td>
              </tr>`
                  : ""
              }
            </table>
          </td>
        </tr>
      </table>

      <!-- Arrival Tip Box -->
      <div style="background-color:#ecfdf5;border-left:4px solid #10b981;border-radius:10px;padding:12px 16px;font-size:13px;color:#065f46;">
        <strong>Arrival Check-In Tip:</strong> Please arrive 10 minutes before your session and scan your pass at reception to collect your tokens, scorecard, or pre-ordered Clubhouse refreshments.
      </div>
    `;

    return {
      subject: `Confirmed: ${String(data.activity_name || "PlayGolf Reservation")} (${String(data.booking_code || "")})`,
      html: wrapPlayGolfLayout({
        preheader: `${String(data.activity_name || "Booking")} confirmed for ${String(data.date || "")} at ${String(data.time || "")} — Ref ${String(data.booking_code || "")}`,
        badgeText: "Reservation Confirmed",
        heading: "Your Bay / Tee Time is Ready",
        subheading: `${String(data.activity_name || "PlayGolf Northwick Park")} • ${String(data.date || "")} at ${String(data.time || "")}`,
        bodyHtml,
        ctaLabel: "Open My Booking QR Pass",
        ctaUrl: `${APP_BASE_URL}/booking`,
      }),
    };
  }

  if (type === "booking_cancelled") {
    const bookingCode = escapeHtml(data.booking_code || "PG-BK");
    const activityName = escapeHtml(data.activity_name || "Club Session");
    const date = escapeHtml(data.date || "");
    const time = escapeHtml(data.time || "");

    const bodyHtml = `
      <p style="margin:0 0 16px 0;font-size:15px;color:#0f172a;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 20px 0;color:#475569;">
        Your PlayGolf reservation has been cancelled as requested. Here is a summary for your records:
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-bottom:20px;font-size:13px;">
        <tr>
          <td style="padding:6px 0;color:#64748b;font-weight:600;">Reference</td>
          <td style="padding:6px 0;color:#0f172a;font-weight:800;font-family:'Courier New',Courier,monospace;" align="right">${bookingCode}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#64748b;font-weight:600;">Experience</td>
          <td style="padding:6px 0;color:#0f172a;font-weight:700;" align="right">${activityName}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#64748b;font-weight:600;">Original Date &amp; Time</td>
          <td style="padding:6px 0;color:#0f172a;font-weight:700;" align="right">${date} at ${time}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#64748b;font-weight:600;">Status</td>
          <td style="padding:6px 0;color:#b91c1c;font-weight:800;" align="right">Cancelled</td>
        </tr>
      </table>
      <p style="margin:0;color:#64748b;font-size:13px;">
        Ready to get back on the range or course? Book a new TrackMan 4 bay, 9-hole tee time, Putt Crazy lap, or interactive darts lane anytime in the app.
      </p>
    `;

    return {
      subject: `Booking Cancelled: ${String(data.activity_name || "PlayGolf")} (${String(data.booking_code || "")})`,
      html: wrapPlayGolfLayout({
        preheader: `Your reservation ${String(data.booking_code || "")} for ${String(data.date || "")} has been cancelled.`,
        badgeText: "Reservation Update",
        heroBg: "#1e293b",
        heroGradient: "linear-gradient(135deg,#0f172a 0%,#1e293b 65%,#334155 100%)",
        badgeBg: "rgba(248,250,252,0.14)",
        badgeColor: "#e2e8f0",
        heading: "Reservation Cancelled",
        subheading: `Reference ${String(data.booking_code || "")} has been released.`,
        bodyHtml,
        ctaLabel: "Book a New Session",
        ctaUrl: `${APP_BASE_URL}/booking`,
      }),
    };
  }

  if (type === "reward_redemption") {
    const rewardTitle = escapeHtml(data.reward_title || "Club Reward");
    const pointsCost = escapeHtml(data.points_cost ?? 0);
    const remainingPoints = escapeHtml(data.remaining_points ?? 0);
    const code = escapeHtml(data.discount_code || data.qr_code_token || "OPEN IN APP");
    const isDiscount = Boolean(data.discount_code);

    const bodyHtml = `
      <p style="margin:0 0 16px 0;font-size:15px;color:#0f172a;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 22px 0;color:#475569;">
        Congratulations! You've unlocked a club reward using your PlayGolf loyalty points. Your digital voucher is ready to use on your next visit.
      </p>

      <!-- Gold Metallic Voucher Card -->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:linear-gradient(135deg,#fffbeb 0%,#fef3c7 100%);background-color:#fffbeb;border:2px solid #f59e0b;border-radius:18px;overflow:hidden;margin-bottom:22px;">
        <tr>
          <td style="padding:22px 20px;text-align:center;">
            <div style="display:inline-block;background-color:#fef08a;color:#92400e;font-size:10px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;padding:4px 12px;border-radius:999px;margin-bottom:10px;">
              &#9733; Official Club Reward Voucher
            </div>
            <div style="font-size:20px;font-weight:800;color:#78350f;line-height:1.3;margin-bottom:14px;">
              ${rewardTitle}
            </div>
            <div style="background-color:#ffffff;border:1px dashed #d97706;border-radius:12px;padding:12px 16px;display:inline-block;min-width:220px;">
              <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#b45309;">
                ${isDiscount ? "Promo / Discount Code" : "Reception QR Pass Code"}
              </div>
              <div style="font-size:20px;font-weight:800;color:#0f172a;letter-spacing:0.06em;font-family:'Courier New',Courier,monospace;margin-top:4px;">
                ${code}
              </div>
            </div>
          </td>
        </tr>
        <tr>
          <td style="background-color:rgba(217,119,6,0.12);padding:12px 20px;border-top:1px solid #fde68a;">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="font-size:12px;color:#78350f;">
              <tr>
                <td align="left">Redeemed: <strong>-${pointsCost} PTS</strong></td>
                <td align="right">New Balance: <strong>${remainingPoints} PTS</strong></td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      <p style="margin:0;font-size:13px;color:#475569;">
        <strong>How to claim:</strong> Open the <strong>Rewards</strong> tab in the PlayGolf app and present your QR voucher at Reception, the Pro Shop, or the Clubhouse Bar &amp; Kitchen.
      </p>
    `;

    return {
      subject: `Reward Unlocked: ${String(data.reward_title || "PlayGolf Voucher")} ★`,
      html: wrapPlayGolfLayout({
        preheader: `Your voucher for ${String(data.reward_title || "PlayGolf Reward")} is ready — ${String(data.remaining_points ?? 0)} PTS remaining.`,
        badgeText: "Loyalty Reward Unlocked",
        heroBg: "#78350f",
        heroGradient: "linear-gradient(135deg,#451a03 0%,#92400e 58%,#b45309 100%)",
        badgeBg: "rgba(253,230,138,0.2)",
        badgeColor: "#fde68a",
        heading: "Your Club Voucher is Ready",
        subheading: `Member ${String(memberId || "")} • ${String(data.points_cost ?? 0)} Loyalty Points Redeemed`,
        bodyHtml,
        ctaLabel: "View My Reward Voucher",
        ctaUrl: `${APP_BASE_URL}/rewards`,
        ctaBg: "#b45309",
      }),
    };
  }

  if (type === "support_inquiry") {
    const refCode = escapeHtml(data.reference_code || "PG-HELP");
    const topic = escapeHtml(data.topic || "General Club Inquiry");
    const message = escapeHtml(data.message || "");
    const senderEmail = escapeHtml(data.sender_email || "");

    const bodyHtml = `
      <p style="margin:0 0 16px 0;font-size:15px;color:#0f172a;">
        New member inquiry submitted via the <strong>PlayGolf Member Club</strong> app:
      </p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #cbd5e1;border-radius:14px;padding:16px 18px;margin-bottom:18px;font-size:13px;">
        <tr>
          <td style="padding:6px 0;color:#64748b;font-weight:600;">Ticket Ref</td>
          <td style="padding:6px 0;color:#047857;font-weight:800;font-family:'Courier New',Courier,monospace;" align="right">${refCode}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#64748b;font-weight:600;">Member</td>
          <td style="padding:6px 0;color:#0f172a;font-weight:700;" align="right">${safeName} (${safeMemberId})</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#64748b;font-weight:600;">Reply-To Email</td>
          <td style="padding:6px 0;color:#0f172a;font-weight:700;" align="right">${senderEmail}</td>
        </tr>
        <tr>
          <td style="padding:6px 0;color:#64748b;font-weight:600;">Topic</td>
          <td style="padding:6px 0;color:#0f172a;font-weight:700;" align="right">${topic}</td>
        </tr>
      </table>
      <div style="background-color:#ffffff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;font-size:14px;color:#0f172a;white-space:pre-wrap;">${message}</div>
    `;

    return {
      subject: `[Support ${String(data.reference_code || "PG-HELP")}] ${String(data.topic || "Member Inquiry")} — ${memberName}`,
      html: wrapPlayGolfLayout({
        preheader: `Member inquiry ${String(data.reference_code || "")} from ${memberName} (${String(data.sender_email || "")})`,
        badgeText: "Member Support Desk",
        heading: "New Club Support Inquiry",
        subheading: `${String(data.topic || "General Inquiry")} • Ticket ${String(data.reference_code || "")}`,
        bodyHtml,
        ctaLabel: "Open Admin Console",
        ctaUrl: `${APP_BASE_URL}/admin`,
      }),
    };
  }

  if (type === "tier_upgrade_request") {
    const refCode = escapeHtml(data.reference_code || "PG-UPG");
    const requestedTier = escapeHtml(data.requested_tier || "Gold");
    const priceGbp = escapeHtml(data.price_gbp ?? "");

    const bodyHtml = `
      <p style="margin:0 0 16px 0;font-size:15px;color:#0f172a;">Hi <strong>${safeName}</strong>,</p>
      <p style="margin:0 0 20px 0;color:#475569;">
        Your request to upgrade your PlayGolf membership to <strong>${requestedTier} Tier</strong> has been reserved under reference <strong>${refCode}</strong>.
      </p>
      <div style="background-color:#fffbeb;border:1px solid #f59e0b;border-radius:14px;padding:16px 18px;margin-bottom:20px;font-size:13px;color:#78350f;">
        <strong>Next Step — Pay at Reception:</strong> Present your Digital Club Pass (<strong>${safeMemberId}</strong>) or quote reference <strong>${refCode}</strong> at the Northwick Park reception desk (£${priceGbp}/month). Staff will activate your ${requestedTier} perks and welcome bonus points immediately upon payment.
      </div>
    `;

    return {
      subject: `Membership Upgrade Reserved: ${String(data.requested_tier || "PlayGolf")} Tier (${String(data.reference_code || "")})`,
      html: wrapPlayGolfLayout({
        preheader: `Complete your ${String(data.requested_tier || "")} Tier upgrade at Northwick Park Reception — Ref ${String(data.reference_code || "")}`,
        badgeText: "Pay at Reception",
        heading: `${String(data.requested_tier || "Club")} Tier Upgrade Reserved`,
        subheading: `Reference ${String(data.reference_code || "")} • Pay on arrival at Club Reception`,
        bodyHtml,
        ctaLabel: "View My Digital Pass",
        ctaUrl: `${APP_BASE_URL}/dashboard`,
      }),
    };
  }

  if (type === "app_launch_invite") {
    const rawRecipient = String(data.recipient_name || "").trim();
    const fallbackName = memberName && memberName.trim().toLowerCase() !== "member" ? memberName.trim() : "";
    const greetingName = rawRecipient || fallbackName;
    const greetingHtml = greetingName
      ? `Hi <strong>${escapeHtml(greetingName)}</strong>,`
      : "Hi there,";
    const refCode = String(data.referral_code || "").trim();
    const signupUrl = refCode
      ? `${APP_BASE_URL}/login?tab=signup&ref=${encodeURIComponent(refCode)}`
      : `${APP_BASE_URL}/login?tab=signup`;

    const bodyHtml = `
      <p style="margin:0 0 14px 0;font-size:15px;color:#0f172a;">
        ${greetingHtml}
      </p>
      <p style="margin:0 0 22px 0;color:#475569;">
        We&rsquo;ve launched the new <strong>PlayGolf Digital Membership App</strong> &mdash; and it&rsquo;s completely <strong>free to join</strong> with no subscription or card required. Sign up today and we&rsquo;ll treat you to <strong>50 free range balls</strong> on your next visit to Northwick Park.
      </p>

      <!-- Highlighted Voucher Card -->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#fffbeb;border:2px solid #f59e0b;border-radius:16px;overflow:hidden;margin-bottom:24px;">
        <tr>
          <td align="center" style="padding:22px 20px;">
            <div style="font-size:10px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#b45309;margin-bottom:6px;">
              &#9733; New Member Welcome Gift
            </div>
            <div style="font-size:26px;font-weight:900;color:#064e3b;letter-spacing:0.02em;line-height:1.2;">
              50 FREE RANGE BALLS
            </div>
            <div style="font-size:13px;color:#78350f;margin-top:6px;">
              Redeemable on your next visit at PlayGolf Northwick Park Driving Range
            </div>
            <table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:14px;">
              <tr>
                <td style="padding:0 3px 4px 3px;">
                  <span style="display:inline-block;background-color:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;font-size:10px;font-weight:800;padding:4px 9px;border-radius:999px;">
                    100% Free to Join
                  </span>
                </td>
                <td style="padding:0 3px 4px 3px;">
                  <span style="display:inline-block;background-color:#ecfdf5;border:1px solid #a7f3d0;color:#065f46;font-size:10px;font-weight:800;padding:4px 9px;border-radius:999px;">
                    No Card Required
                  </span>
                </td>
                <td style="padding:0 3px 4px 3px;">
                  <span style="display:inline-block;background-color:#fef3c7;border:1px solid #fcd34d;color:#92400e;font-size:10px;font-weight:800;padding:4px 9px;border-radius:999px;">
                    +250 Welcome Bonus Points
                  </span>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>

      <!-- How to Claim 3-Step Card -->
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#0f172a;margin:0 0 10px 0;">
        How to Claim Your 50 Free Balls
      </div>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:14px 18px;font-size:13px;color:#334155;margin-bottom:22px;">
        <tr>
          <td style="padding:7px 0;"><strong>1. Sign up free in 30 seconds:</strong> Tap the button below to create your free PlayGolf Digital Membership (no card needed).</td>
        </tr>
        <tr>
          <td style="padding:7px 0;border-top:1px solid #e2e8f0;"><strong>2. Unlock your Digital Club Pass:</strong> Your personal QR Member Pass appears immediately on your phone.</td>
        </tr>
        <tr>
          <td style="padding:7px 0;border-top:1px solid #e2e8f0;"><strong>3. Scan at Reception on your next visit:</strong> Show your pass at the Northwick Park desk to collect your <strong>50 free range balls</strong> and earn loyalty points.</td>
        </tr>
      </table>

      <!-- What You Get Free in the App -->
      <div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#0f172a;margin:0 0 10px 0;">
        What You Get Free in the App
      </div>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:18px;">
        <tr>
          <td width="50%" valign="top" style="padding:0 6px 8px 0;">
            <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;font-size:12px;line-height:1.5;color:#334155;">
              <strong style="color:#064e3b;display:block;margin-bottom:2px;">&#9971; Quick Booking</strong>
              Book TrackMan 4 bays &amp; 9-hole tee times in seconds.
            </div>
          </td>
          <td width="50%" valign="top" style="padding:0 0 8px 6px;">
            <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;font-size:12px;line-height:1.5;color:#334155;">
              <strong style="color:#064e3b;display:block;margin-bottom:2px;">&#11088; Points Every Visit</strong>
              Scan at reception to build your balance automatically.
            </div>
          </td>
        </tr>
        <tr>
          <td width="50%" valign="top" style="padding:0 6px 0 0;">
            <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;font-size:12px;line-height:1.5;color:#334155;">
              <strong style="color:#064e3b;display:block;margin-bottom:2px;">&#127873; Free Perks &amp; Rewards</strong>
              Redeem points for range buckets, caf&eacute; treats &amp; Pro Shop gear.
            </div>
          </td>
          <td width="50%" valign="top" style="padding:0 0 0 6px;">
            <div style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;font-size:12px;line-height:1.5;color:#334155;">
              <strong style="color:#064e3b;display:block;margin-bottom:2px;">&#128293; Daily Club Offers</strong>
              Unlock member-only deals &amp; quiet-time bonus points.
            </div>
          </td>
        </tr>
      </table>

      <p style="margin:0;font-size:11px;color:#94a3b8;line-height:1.5;">
        Free to join. Valid for new PlayGolf Digital Member App sign-ups &mdash; show your Digital Club Pass at Northwick Park reception on your next visit. One 50-ball welcome gift per new member.
      </p>
    `;

    return {
      subject: "Claim 50 FREE Range Balls — Join the New PlayGolf App Free!",
      html: wrapPlayGolfLayout({
        preheader:
          "Sign up free in 30 seconds to unlock your PlayGolf Digital Club Pass, 50 free range balls on your next visit & +250 welcome bonus points.",
        badgeText: "Free Launch Gift • Limited Offer",
        heading: "Get 50 FREE Range Balls on Your Next Visit",
        subheading:
          "Sign up for the brand-new PlayGolf Northwick Park Member App for free — it takes less than 30 seconds.",
        bodyHtml,
        ctaLabel: "Sign Up Free & Claim 50 Free Balls",
        ctaUrl: signupUrl,
      }),
    };
  }

  // welcome_member
  const points = escapeHtml(data.points ?? 250);
  const tier = escapeHtml(data.tier || "Silver");
  const upperName = escapeHtml(String(memberName || "CLUB MEMBER").toUpperCase());

  const bodyHtml = `
    <p style="margin:0 0 16px 0;font-size:15px;color:#0f172a;">
      Welcome to the club, <strong>${safeName}</strong>!
    </p>
    <p style="margin:0 0 22px 0;color:#475569;">
      Your official <strong>PlayGolf Northwick Park Digital Membership</strong> is now active, and we've credited <strong>+${points} Welcome Bonus Points</strong> straight to your loyalty balance.
    </p>

    <!-- Executive Digital Membership Card Preview -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:linear-gradient(145deg,#06281e 0%,#047857 60%,#10b981 100%);background-color:#064e3b;border-radius:18px;overflow:hidden;margin-bottom:24px;box-shadow:0 12px 28px rgba(4,120,87,0.28);">
      <tr>
        <td style="padding:22px 22px 20px 22px;color:#ffffff;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            <tr>
              <td align="left">
                <span style="display:inline-block;background-color:rgba(255,255,255,0.16);color:#ecfdf5;font-size:10px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;padding:4px 10px;border-radius:999px;">
                  &#9733; ${tier} Member
                </span>
              </td>
              <td align="right" style="font-size:12px;font-weight:800;color:#a7f3d0;font-family:'Courier New',Courier,monospace;">
                ${safeMemberId}
              </td>
            </tr>
          </table>

          <div style="margin-top:20px;font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#a7f3d0;">
            Cardholder
          </div>
          <div style="font-size:18px;font-weight:800;letter-spacing:0.03em;color:#ffffff;margin-top:2px;">
            ${upperName}
          </div>

          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:18px;padding-top:14px;border-top:1px solid rgba(255,255,255,0.18);">
            <tr>
              <td align="left">
                <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#a7f3d0;">Loyalty Balance</div>
                <div style="font-size:20px;font-weight:800;color:#ffffff;margin-top:2px;">${points} PTS</div>
              </td>
              <td align="right" valign="bottom">
                <span style="display:inline-block;background-color:#fef3c7;color:#92400e;font-size:11px;font-weight:800;padding:5px 11px;border-radius:999px;">
                  +${points} Welcome Bonus Added
                </span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>

    <!-- 3 Quick Steps -->
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;font-size:13px;color:#334155;">
      <tr>
        <td style="padding:6px 0;"><strong>1. Scan on every visit:</strong> Present your QR Club Pass at reception to earn points automatically.</td>
      </tr>
      <tr>
        <td style="padding:6px 0;border-top:1px solid #e2e8f0;"><strong>2. Book in seconds:</strong> Reserve TrackMan 4 range bays, 9-hole tee times, Putt Crazy &amp; AR Darts.</td>
      </tr>
      <tr>
        <td style="padding:6px 0;border-top:1px solid #e2e8f0;"><strong>3. Unlock free golf &amp; perks:</strong> Redeem points for range buckets, barista coffee &amp; Pro Shop gear.</td>
      </tr>
    </table>
  `;

  return {
    subject: `Welcome to PlayGolf Member Club — +${String(data.points ?? 250)} Bonus Points Ready!`,
    html: wrapPlayGolfLayout({
      preheader: `Your Digital Club Pass (${String(memberId || "")}) is active with +${String(data.points ?? 250)} Welcome Bonus Points.`,
      badgeText: "Official Digital Membership",
      heading: "Welcome to PlayGolf Club",
      subheading: "Your Digital Club Pass & +250 Welcome Bonus Points are ready to use.",
      bodyHtml,
      ctaLabel: "Open My Digital Club Pass",
      ctaUrl: `${APP_BASE_URL}/dashboard`,
    }),
  };
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail =
    Deno.env.get("RESEND_FROM_EMAIL") || "PlayGolf Member Club <noreply@contact.playgolfapp.co.uk>";

  if (!resendApiKey) {
    return new Response(
      JSON.stringify({
        ok: false,
        configured: false,
        error: "RESEND_API_KEY is not set in Supabase Edge Function Secrets yet.",
      }),
      {
        status: 503,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }

  let body: EmailRequestPayload;
  try {
    body = (await req.json()) as EmailRequestPayload;
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "Invalid JSON body" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const allowedTypes: EmailType[] = [
    "booking_confirmation",
    "booking_cancelled",
    "reward_redemption",
    "welcome_member",
    "support_inquiry",
    "tier_upgrade_request",
    "app_launch_invite",
  ];
  if (!body?.type || !allowedTypes.includes(body.type)) {
    return new Response(JSON.stringify({ ok: false, error: "Invalid email template type" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const authHeader = req.headers.get("Authorization") ?? "";

  if (!authHeader) {
    return new Response(
      JSON.stringify({ ok: false, error: "Authentication required" }),
      {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }

  const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const serviceClient = createClient(supabaseUrl, supabaseServiceKey);

  const { data: authData, error: authErr } = await anonClient.auth.getUser();
  const authUser = authData?.user ?? null;

  if (authErr || !authUser) {
    return new Response(
      JSON.stringify({ ok: false, error: "Invalid or expired authentication token" }),
      {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }

  if (!checkUserEmailRateLimit(authUser.id)) {
    return new Response(
      JSON.stringify({ ok: false, error: "Email rate limit exceeded. Please try again shortly." }),
      {
        status: 429,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }

  const { data: callerProfile } = await serviceClient
    .from("profiles")
    .select("role, email, name, member_id, suspended")
    .eq("id", authUser.id)
    .maybeSingle();

  if (callerProfile?.suspended) {
    return new Response(JSON.stringify({ ok: false, error: "Account suspended" }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const callerEmail = (authUser.email || callerProfile?.email || "").trim().toLowerCase();
  const callerIsAdmin =
    callerProfile?.role === "admin" ||
    callerProfile?.role === "staff" ||
    AUTHORIZED_ADMIN_EMAILS.has(callerEmail);

  let recipientEmail = "";
  let replyToEmail: string | undefined = undefined;
  let memberName = String(body.data?.member_name || callerProfile?.name || authUser.user_metadata?.name || "Member");
  let memberId = String(body.data?.member_id || callerProfile?.member_id || authUser.user_metadata?.member_id || "PG-MEMBER");

  if (body.type === "support_inquiry") {
    recipientEmail = CLUB_SUPPORT_EMAIL;
    replyToEmail = String(body.data?.sender_email || callerEmail || "").trim().toLowerCase() || undefined;
  } else if (callerIsAdmin && body.type === "app_launch_invite" && body.to_email) {
    const candidate = body.to_email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)) {
      return new Response(JSON.stringify({ ok: false, error: "Invalid recipient email address" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    recipientEmail = candidate;
    memberName = String(body.data?.recipient_name || body.data?.member_name || "");
  } else if (callerIsAdmin && body.user_id && body.user_id !== authUser.id) {
    const { data: targetProfile } = await serviceClient
      .from("profiles")
      .select("id, email, name, member_id, suspended")
      .eq("id", body.user_id.trim())
      .maybeSingle();

    if (!targetProfile || !targetProfile.email) {
      return new Response(JSON.stringify({ ok: false, error: "Target member email not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    recipientEmail = targetProfile.email.trim().toLowerCase();
    memberName = String(body.data?.member_name || targetProfile.name || "Member");
    memberId = String(body.data?.member_id || targetProfile.member_id || "PG-MEMBER");
  } else {
    // Non-admin users can ONLY send transactional emails to their own verified email address
    recipientEmail = callerEmail;
  }

  if (!recipientEmail) {
    return new Response(JSON.stringify({ ok: false, error: "Unable to resolve recipient email" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { subject, html } = buildEmailContent(
    body.type,
    memberName,
    memberId,
    { ...(body.data ?? {}), sender_email: replyToEmail || callerEmail }
  );

  try {
    const resendPayload: Record<string, unknown> = {
      from: fromEmail,
      to: [recipientEmail],
      subject,
      html,
    };
    if (replyToEmail) {
      resendPayload.reply_to = replyToEmail;
    }

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify(resendPayload),
    });

    const resendData = await resendRes.json().catch(() => ({}));
    if (!resendRes.ok) {
      return new Response(
        JSON.stringify({
          ok: false,
          error: (resendData as Record<string, unknown>)?.message || "Resend API error",
          status: resendRes.status,
        }),
        {
          status: 502,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        id: (resendData as Record<string, unknown>)?.id,
        to: recipientEmail,
        type: body.type,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : "Failed to dispatch email",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
