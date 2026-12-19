import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2.49.1";

const ALLOWED_ORIGINS = new Set([
  "https://playgolfapp.co.uk",
  "https://www.playgolfapp.co.uk",
  "http://localhost:8081",
  "http://localhost:8082",
  "http://localhost:5173",
]);

const OWNER_ALERT_EMAIL = "jaybhoslay@gmail.com";

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://playgolfapp.co.uk";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-webhook-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// In-memory rate limit for client error emails (max 15/hour across isolates + DB 15-min fingerprint dedup)
const errorEmailTimestamps: number[] = [];
function allowClientErrorEmail(): boolean {
  const now = Date.now();
  const cutoff = now - 60 * 60 * 1000;
  while (errorEmailTimestamps.length > 0 && errorEmailTimestamps[0] < cutoff) {
    errorEmailTimestamps.shift();
  }
  if (errorEmailTimestamps.length >= 15) return false;
  errorEmailTimestamps.push(now);
  return true;
}

function buildAlertLayout(badge: string, heading: string, accent: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:24px 14px;background:#eef2f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #dbe3ec;">
    <tr>
      <td style="background:${accent};padding:22px 24px;color:#ffffff;">
        <div style="display:inline-block;background:rgba(255,255,255,0.2);font-size:10px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;padding:4px 10px;border-radius:999px;margin-bottom:8px;">
          ${escapeHtml(badge)}
        </div>
        <h1 style="margin:0;font-size:20px;font-weight:800;color:#ffffff;">${escapeHtml(heading)}</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:22px 24px;font-size:14px;line-height:1.6;color:#334155;">
        ${bodyHtml}
        <div style="margin-top:20px;padding-top:14px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
          <a href="https://playgolfapp.co.uk/admin" style="color:#047857;font-weight:700;text-decoration:none;">Open PlayGolf Admin Console &rarr;</a>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const resendApiKey = Deno.env.get("RESEND_API_KEY");
  const fromEmail =
    Deno.env.get("RESEND_FROM_EMAIL") || "PlayGolf Member Club <noreply@contact.playgolfapp.co.uk>";
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  if (!resendApiKey || !supabaseUrl || !supabaseServiceKey) {
    return new Response(JSON.stringify({ ok: false, error: "Server not configured" }), {
      status: 503,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let body: Record<string, any>;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ ok: false, error: "Invalid JSON" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const serviceClient = createClient(supabaseUrl, supabaseServiceKey);
  const type = String(body?.type || "");

  // 1. Internal DB Webhook Events (require verified webhook secret)
  if (type === "new_signup" || type === "critical_security") {
    const secret = req.headers.get("x-webhook-secret") || "";
    const { data: validSecret } = await serviceClient.rpc("verify_internal_webhook_secret", {
      p_secret: secret,
    });
    if (!validSecret) {
      return new Response(JSON.stringify({ ok: false, error: "Unauthorized webhook" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let subject = "";
    let html = "";

    if (type === "new_signup") {
      const name = escapeHtml(body.name || "New Member");
      const email = escapeHtml(body.email || "");
      const memberId = escapeHtml(body.member_id || "PG-NEW");
      const phone = escapeHtml(body.phone || "Not provided");
      const marketingOptIn = body.marketing_opt_in ? "Yes (Opted In)" : "No";
      const createdAt = escapeHtml(body.created_at || new Date().toISOString());

      subject = `New PlayGolf Member: ${String(body.name || "Member")} (${String(body.member_id || "")})`;
      html = buildAlertLayout(
        "New Member Sign-Up",
        "A New Member Joined PlayGolf",
        "#047857",
        `<p style="margin:0 0 14px 0;">A new member just registered on <strong>playgolfapp.co.uk</strong>:</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;font-size:13px;">
          <tr><td style="padding:5px 0;color:#64748b;font-weight:600;">Name</td><td style="padding:5px 0;font-weight:800;color:#0f172a;" align="right">${name}</td></tr>
          <tr><td style="padding:5px 0;color:#64748b;font-weight:600;border-top:1px solid #e2e8f0;">Email</td><td style="padding:5px 0;font-weight:700;color:#0f172a;" align="right">${email}</td></tr>
          <tr><td style="padding:5px 0;color:#64748b;font-weight:600;border-top:1px solid #e2e8f0;">Member ID</td><td style="padding:5px 0;font-weight:800;color:#047857;font-family:monospace;" align="right">${memberId}</td></tr>
          <tr><td style="padding:5px 0;color:#64748b;font-weight:600;border-top:1px solid #e2e8f0;">Phone</td><td style="padding:5px 0;font-weight:700;color:#0f172a;" align="right">${phone}</td></tr>
          <tr><td style="padding:5px 0;color:#64748b;font-weight:600;border-top:1px solid #e2e8f0;">Marketing Emails</td><td style="padding:5px 0;font-weight:700;color:#0f172a;" align="right">${marketingOptIn}</td></tr>
          <tr><td style="padding:5px 0;color:#64748b;font-weight:600;border-top:1px solid #e2e8f0;">Signed Up</td><td style="padding:5px 0;color:#475569;" align="right">${createdAt}</td></tr>
        </table>`
      );
    } else {
      const eventType = escapeHtml(body.event_type || "SECURITY_ALERT");
      const actor = escapeHtml(body.actor_id || "unknown");
      const details = escapeHtml(body.details || "");
      subject = `[PlayGolf Security Alert] ${String(body.event_type || "Critical Event")}`;
      html = buildAlertLayout(
        "Critical Security Alert",
        "Suspicious Activity Blocked",
        "#b91c1c",
        `<p style="margin:0 0 12px 0;">A critical security guardrail fired in Supabase:</p>
        <div style="background:#fef2f2;border:1px solid #fecaca;border-radius:12px;padding:14px;font-size:13px;color:#7f1d1d;">
          <div><strong>Event:</strong> ${eventType}</div>
          <div style="margin-top:4px;"><strong>Actor:</strong> ${actor}</div>
          <div style="margin-top:6px;"><strong>Details:</strong> ${details}</div>
        </div>`
      );
    }

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [OWNER_ALERT_EMAIL],
        subject,
        html,
      }),
    });

    const data = await resendRes.json().catch(() => ({}));
    return new Response(JSON.stringify({ ok: resendRes.ok, data }), {
      status: resendRes.ok ? 200 : 502,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // 2. Client App Crash / Unhandled Error Reports (deduplicated per fingerprint every 15 mins)
  if (type === "client_error") {
    const rawMsg = String(body.message || "Unknown app error").slice(0, 900);
    const fingerprint = String(body.fingerprint || rawMsg).slice(0, 120);
    const stack = String(body.stack || "").slice(0, 2500);
    const pageUrl = String(body.page_url || "").slice(0, 300);
    const userAgent = String(body.user_agent || req.headers.get("User-Agent") || "").slice(0, 300);
    const userId = body.user_id ? String(body.user_id).slice(0, 80) : null;
    const userEmail = body.user_email ? String(body.user_email).slice(0, 160) : null;

    // Check if this same error fingerprint already triggered an email in the last 15 minutes
    const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { data: recentSame } = await serviceClient
      .from("client_error_logs")
      .select("id")
      .eq("fingerprint", fingerprint)
      .gte("created_at", cutoffIso)
      .limit(1);

    await serviceClient.from("client_error_logs").insert({
      fingerprint,
      message: rawMsg,
      stack,
      page_url: pageUrl,
      user_agent: userAgent,
      user_id: userId,
      user_email: userEmail,
    });

    if ((recentSame && recentSame.length > 0) || !allowClientErrorEmail()) {
      return new Response(JSON.stringify({ ok: true, emailed: false, deduplicated: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const html = buildAlertLayout(
      "App Error Monitor",
      "App Crash / Error Detected",
      "#b91c1c",
      `<p style="margin:0 0 12px 0;">A user hit an unhandled error in the PlayGolf app:</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 14px;font-size:13px;margin-bottom:14px;">
        <tr><td style="padding:4px 0;color:#64748b;font-weight:600;">Error</td><td style="padding:4px 0;font-weight:800;color:#b91c1c;" align="right">${escapeHtml(rawMsg)}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;font-weight:600;border-top:1px solid #e2e8f0;">Page URL</td><td style="padding:4px 0;color:#0f172a;" align="right">${escapeHtml(pageUrl || "Unknown")}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;font-weight:600;border-top:1px solid #e2e8f0;">Member</td><td style="padding:4px 0;color:#0f172a;" align="right">${escapeHtml(userEmail || userId || "Guest")}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;font-weight:600;border-top:1px solid #e2e8f0;">Device</td><td style="padding:4px 0;color:#475569;font-size:11px;" align="right">${escapeHtml(userAgent)}</td></tr>
      </table>
      ${
        stack
          ? `<pre style="background:#0f172a;color:#e2e8f0;padding:12px;border-radius:10px;font-size:11px;overflow:auto;white-space:pre-wrap;margin:0;">${escapeHtml(stack)}</pre>`
          : ""
      }`
    );

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${resendApiKey}`,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [OWNER_ALERT_EMAIL],
        subject: `[PlayGolf App Error] ${rawMsg.slice(0, 70)}`,
        html,
      }),
    });

    return new Response(JSON.stringify({ ok: resendRes.ok, emailed: resendRes.ok }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  return new Response(JSON.stringify({ ok: false, error: "Unsupported alert type" }), {
    status: 400,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
