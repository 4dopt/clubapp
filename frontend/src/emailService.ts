import { supabase } from './supabase';
import { getCachedUser } from './supabaseService';
import type { BookingItem } from './bookingsStore';

export type ClubEmailType =
  | 'booking_confirmation'
  | 'booking_cancelled'
  | 'reward_redemption'
  | 'welcome_member'
  | 'support_inquiry'
  | 'tier_upgrade_request';

interface InvokeEmailParams {
  type: ClubEmailType;
  user_id?: string;
  to_email?: string;
  data: Record<string, unknown>;
}

/**
 * Dispatches a transactional PlayGolf email via the `send-club-email` Supabase Edge Function (powered by Resend).
 * Non-blocking and fail-safe so UI actions (bookings, redemptions, signup) never stall if offline.
 */
async function invokeClubEmail(params: InvokeEmailParams): Promise<boolean> {
  try {
    const cached = getCachedUser();
    const resolvedUserId = params.user_id || cached?.id;
    const resolvedEmail = params.to_email || cached?.email;

    const { data, error } = await supabase.functions.invoke('send-club-email', {
      body: {
        type: params.type,
        user_id: resolvedUserId,
        to_email: resolvedEmail,
        data: {
          member_name: cached?.name,
          member_id: cached?.member_id,
          ...params.data,
        },
      },
    });

    if (error) {
      console.warn(`[PlayGolf Email] ${params.type} skipped or pending setup:`, error.message || error);
      return false;
    }

    return Boolean(data?.ok);
  } catch (err) {
    console.warn(`[PlayGolf Email] ${params.type} network warning:`, err);
    return false;
  }
}

export function sendBookingConfirmationEmail(booking: BookingItem, toEmail?: string): Promise<boolean> {
  return invokeClubEmail({
    type: 'booking_confirmation',
    user_id: booking.user_id,
    to_email: toEmail,
    data: {
      member_name: booking.user_name,
      member_id: booking.user_member_id,
      booking_code: booking.booking_code,
      activity_name: booking.activity_name,
      date: booking.date,
      time: booking.time,
      duration: booking.duration,
      party_size: booking.party_size,
      bay_assignment: booking.bay_assignment,
      payment_status: booking.payment_status,
      price: booking.price,
      notes: booking.notes,
    },
  });
}

export function sendBookingCancelledEmail(booking: BookingItem, toEmail?: string): Promise<boolean> {
  return invokeClubEmail({
    type: 'booking_cancelled',
    user_id: booking.user_id,
    to_email: toEmail,
    data: {
      member_name: booking.user_name,
      member_id: booking.user_member_id,
      booking_code: booking.booking_code,
      activity_name: booking.activity_name,
      date: booking.date,
      time: booking.time,
    },
  });
}

export function sendRewardRedemptionEmail(params: {
  user_id?: string;
  to_email?: string;
  member_name?: string;
  member_id?: string;
  reward_title: string;
  points_cost: number;
  remaining_points: number;
  discount_code?: string;
  qr_code_token?: string;
}): Promise<boolean> {
  return invokeClubEmail({
    type: 'reward_redemption',
    user_id: params.user_id,
    to_email: params.to_email,
    data: {
      member_name: params.member_name,
      member_id: params.member_id,
      reward_title: params.reward_title,
      points_cost: params.points_cost,
      remaining_points: params.remaining_points,
      discount_code: params.discount_code,
      qr_code_token: params.qr_code_token,
    },
  });
}

export function sendWelcomeMemberEmail(params: {
  user_id: string;
  to_email: string;
  member_name: string;
  member_id: string;
  tier?: string;
  points?: number;
}): Promise<boolean> {
  return invokeClubEmail({
    type: 'welcome_member',
    user_id: params.user_id,
    to_email: params.to_email,
    data: {
      member_name: params.member_name,
      member_id: params.member_id,
      tier: params.tier || 'Silver',
      points: params.points ?? 250,
    },
  });
}

export function sendSupportInquiryEmail(params: {
  reference_code: string;
  member_name: string;
  member_id?: string;
  sender_email: string;
  topic: string;
  message: string;
}): Promise<boolean> {
  return invokeClubEmail({
    type: 'support_inquiry',
    to_email: 'help@contact.playgolfapp.co.uk',
    data: {
      reference_code: params.reference_code,
      member_name: params.member_name,
      member_id: params.member_id,
      sender_email: params.sender_email,
      topic: params.topic,
      message: params.message,
    },
  });
}

export function sendTierUpgradeRequestEmail(params: {
  user_id: string;
  to_email: string;
  member_name: string;
  member_id: string;
  reference_code: string;
  requested_tier: string;
  price_gbp: number;
}): Promise<boolean> {
  return invokeClubEmail({
    type: 'tier_upgrade_request',
    user_id: params.user_id,
    to_email: params.to_email,
    data: {
      member_name: params.member_name,
      member_id: params.member_id,
      reference_code: params.reference_code,
      requested_tier: params.requested_tier,
      price_gbp: params.price_gbp,
    },
  });
}

const REPORTED_ERROR_FINGERPRINTS = new Set<string>();

export function reportClientErrorToAdmin(params: {
  message: string;
  stack?: string;
  fingerprint?: string;
}): void {
  try {
    const msg = (params.message || '').trim();
    if (!msg) return;
    // Ignore benign browser noise
    if (
      msg.includes('ResizeObserver loop') ||
      msg.includes('AbortError') ||
      msg.includes('The user aborted a request')
    ) {
      return;
    }
    const fingerprint = (params.fingerprint || msg.slice(0, 100)).trim();
    if (REPORTED_ERROR_FINGERPRINTS.has(fingerprint)) return;
    REPORTED_ERROR_FINGERPRINTS.add(fingerprint);

    const cached = getCachedUser();
    supabase.functions
      .invoke('notify-admin', {
        body: {
          type: 'client_error',
          fingerprint,
          message: msg.slice(0, 900),
          stack: (params.stack || '').slice(0, 2500),
          page_url: typeof window !== 'undefined' ? window.location.href : '',
          user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
          user_id: cached?.id || null,
          user_email: cached?.email || null,
        },
      })
      .catch(() => {});
  } catch {
    /* never throw from error reporter */
  }
}
