import { Reward, getStoredRewards } from './api';
import { getStoredBookings } from './bookingsStore';
import { supabase } from './supabase';
import { adjustMemberPointsInSupabase, getCachedUser } from './supabaseService';

export interface GolfChallenge {
  id: string;
  title: string;
  subtitle: string;
  category: 'consistency' | 'explorer' | 'offpeak' | 'earlywin';
  current: number;
  target: number;
  unit: string;
  rewardPoints: number;
  xpReward: number;
  claimed: boolean;
  howToProgress: string;
}

export interface FriendReferral {
  id: string;
  referrerCode: string;
  referrerMemberId?: string;
  friendName: string;
  friendEmail?: string;
  friendMemberId?: string;
  invitedDate: string;
  status: 'pending_first_visit' | 'first_visit_verified';
  bonusPoints: number;
  verifiedAt?: string;
  referrerCredited?: boolean;
}

export interface LoyaltyJourneyState {
  targetRewardId: string;
  socialPrivateMode: boolean;
  totalVisits: number;
  rangeBallsHit: number;
  activitiesTried: string[];
  rewardsRedeemedCount: number;
  challenges: GolfChallenge[];
  referrals: FriendReferral[];
  teamGoalProgress: number;
  teamGoalTarget: number;
  teamGoalClaimed: boolean;
  // Strict Daily & Anti-Abuse Tracking
  streakDay: number; // 1 to 7
  dailyCheckInClaimedDate: string | null; // YYYY-MM-DD
  dailySwingPlayedDate: string | null; // YYYY-MM-DD
  lastVerifiedVisitDate: string | null; // YYYY-MM-DD anti-passback
  chestXp: number;
  chestTargetXp: number;
  chestsOpened: number;
}

const JOURNEY_STORAGE_KEY = 'playgolf.loyalty_journey_v2';
const REFERRALS_REGISTRY_KEY = 'playgolf.referrals_registry_v1';
const VISIT_ANTI_PASSBACK_KEY = 'playgolf.visit_dates_by_member_v1';
const PENDING_SIGNUP_REFERRAL_KEY = 'playgolf.pending_signup_referral_v1';
const CLAIMED_REFERRAL_PREFIX = 'playgolf.referral_claimed_v1_';
const inFlightReferralClaims = new Set<string>();

export function savePendingSignupReferralCode(code: string): void {
  const cleanCode = (code || '')
    .replace(/[<>]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, 40);
  if (!cleanCode) return;
  try {
    localStorage.setItem(PENDING_SIGNUP_REFERRAL_KEY, cleanCode);
  } catch {
    /* ignore storage errors */
  }
}

export async function claimPendingReferralForSession(
  sessionUser: { id: string; user_metadata?: Record<string, any> } | null | undefined
): Promise<{ ok: boolean; reason?: string }> {
  if (!sessionUser?.id) {
    return { ok: false, reason: 'no_user' };
  }

  const metaCode = String(sessionUser.user_metadata?.referred_by_code || '')
    .replace(/[<>]/g, '')
    .trim()
    .toUpperCase();
  let localCode = '';
  let alreadyClaimed = false;
  try {
    localCode = String(localStorage.getItem(PENDING_SIGNUP_REFERRAL_KEY) || '')
      .replace(/[<>]/g, '')
      .trim()
      .toUpperCase();
    alreadyClaimed = Boolean(localStorage.getItem(CLAIMED_REFERRAL_PREFIX + sessionUser.id));
  } catch {
    /* ignore storage errors */
  }

  if (alreadyClaimed && !localCode) {
    return { ok: true, reason: 'already_claimed' };
  }

  const code = metaCode || localCode;
  if (!code) {
    return { ok: false, reason: 'empty_code' };
  }

  if (inFlightReferralClaims.has(sessionUser.id)) {
    return { ok: false, reason: 'in_flight' };
  }

  inFlightReferralClaims.add(sessionUser.id);
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData?.session?.user) {
      return { ok: false, reason: 'unauthenticated' };
    }

    const { data, error } = await supabase.rpc('rpc_register_referral', {
      p_referral_code: code,
    });
    if (error) {
      return { ok: false, reason: error.message };
    }

    const result = (data && typeof data === 'object' ? data : {}) as {
      ok?: boolean;
      reason?: string;
    };

    if (
      result.ok === true ||
      result.reason === 'invalid_code' ||
      result.reason === 'empty_code'
    ) {
      try {
        localStorage.setItem(CLAIMED_REFERRAL_PREFIX + sessionUser.id, code);
        localStorage.removeItem(PENDING_SIGNUP_REFERRAL_KEY);
      } catch {
        /* ignore storage errors */
      }
    }

    return { ok: Boolean(result.ok), reason: result.reason };
  } catch (err: any) {
    return { ok: false, reason: err?.message || 'rpc_failed' };
  } finally {
    inFlightReferralClaims.delete(sessionUser.id);
  }
}

export function getTodayIsoDate(): string {
  return new Date().toISOString().split('T')[0];
}

export function getYesterdayIsoDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.toISOString().split('T')[0];
}

const DEFAULT_CHALLENGES: GolfChallenge[] = [
  {
    id: 'chal_range_3',
    title: 'Range Habit Builder',
    subtitle: 'Complete 3 Driving Range practice sessions checked in at reception',
    category: 'consistency',
    current: 0,
    target: 3,
    unit: 'sessions',
    rewardPoints: 150,
    xpReward: 120,
    claimed: false,
    howToProgress: 'Book a Driving Range bay and scan your pass at reception.',
  },
  {
    id: 'chal_explorer',
    title: 'Multi-Activity Explorer',
    subtitle: 'Play 2 different club activities (Range, 9 Holes, Putt Crazy, or Darts)',
    category: 'explorer',
    current: 0,
    target: 2,
    unit: 'activities',
    rewardPoints: 150,
    xpReward: 120,
    claimed: false,
    howToProgress: 'Book & check in for Putt Crazy Minigolf, 9 Holes, or Interactive Darts.',
  },
  {
    id: 'chal_quiet_time',
    title: 'Quiet-Time Regular',
    subtitle: 'Check in twice at reception during Off-Peak Hours (Mon–Thu 9am–4pm)',
    category: 'offpeak',
    current: 0,
    target: 2,
    unit: 'off-peak visits',
    rewardPoints: 100,
    xpReward: 100,
    claimed: false,
    howToProgress: 'Visit the club Monday–Thursday between 9:00 AM and 4:00 PM.',
  },
  {
    id: 'chal_early_win',
    title: 'First Reward Experience',
    subtitle: 'Redeem your first reward voucher from the Rewards Catalog',
    category: 'earlywin',
    current: 0,
    target: 1,
    unit: 'redemption',
    rewardPoints: 75,
    xpReward: 80,
    claimed: false,
    howToProgress: 'Redeem any reward from the Rewards catalog.',
  },
];

const DEFAULT_REFERRALS: FriendReferral[] = [];

export function isNaturalQuietTimeWindow(now = new Date()): boolean {
  const day = now.getDay(); // 0 Sun, 1 Mon .. 4 Thu, 5 Fri, 6 Sat
  const hour = now.getHours();
  const isMonToThu = day >= 1 && day <= 4;
  return isMonToThu && hour >= 9 && hour < 16;
}

export function getMemberReferralCode(user?: { name?: string; member_id?: string } | null): string {
  if (!user) return 'PGREF-MEMBER';
  const cleanSuffix = (user.member_id || 'MEMBER').replace(/^PG-?/i, '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
  return `PGREF-${cleanSuffix || 'MEMBER'}`;
}

export function getStoredReferralRegistry(): FriendReferral[] {
  try {
    const raw = localStorage.getItem(REFERRALS_REGISTRY_KEY);
    if (!raw) {
      return DEFAULT_REFERRALS;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_REFERRALS;
    return parsed.filter((r: any) => r?.id !== 'ref_default_1');
  } catch {
    return DEFAULT_REFERRALS;
  }
}

export function saveStoredReferralRegistry(list: FriendReferral[]): void {
  try {
    localStorage.setItem(REFERRALS_REGISTRY_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function getJourneyState(): LoyaltyJourneyState {
  try {
    const raw = localStorage.getItem(JOURNEY_STORAGE_KEY);
    const registry = getStoredReferralRegistry();
    if (!raw) {
      const initial: LoyaltyJourneyState = {
        targetRewardId: 'rew_1',
        socialPrivateMode: false,
        totalVisits: 0,
        rangeBallsHit: 0,
        activitiesTried: [],
        rewardsRedeemedCount: 0,
        challenges: DEFAULT_CHALLENGES,
        referrals: registry,
        teamGoalProgress: 0,
        teamGoalTarget: 10,
        teamGoalClaimed: false,
        streakDay: 1,
        dailyCheckInClaimedDate: null,
        dailySwingPlayedDate: null,
        lastVerifiedVisitDate: null,
        chestXp: 0,
        chestTargetXp: 300,
        chestsOpened: 0,
      };
      localStorage.setItem(JOURNEY_STORAGE_KEY, JSON.stringify(initial));
      return syncJourneyWithRealBookings(initial);
    }
    const parsed = JSON.parse(raw);
    const mergedChallenges =
      Array.isArray(parsed.challenges) && parsed.challenges.length > 0
        ? DEFAULT_CHALLENGES.map((def) => {
            const found = parsed.challenges.find((c: any) => c.id === def.id);
            return found
              ? {
                  ...def,
                  current: Math.min(def.target, Math.max(0, Number(found.current) || 0)),
                  claimed: Boolean(found.claimed),
                }
              : def;
          })
        : DEFAULT_CHALLENGES;

    const state: LoyaltyJourneyState = {
      targetRewardId: parsed.targetRewardId || 'rew_1',
      socialPrivateMode: Boolean(parsed.socialPrivateMode),
      totalVisits: typeof parsed.totalVisits === 'number' ? parsed.totalVisits : 0,
      rangeBallsHit: typeof parsed.rangeBallsHit === 'number' ? parsed.rangeBallsHit : 0,
      activitiesTried: Array.isArray(parsed.activitiesTried) ? parsed.activitiesTried : [],
      rewardsRedeemedCount: typeof parsed.rewardsRedeemedCount === 'number' ? parsed.rewardsRedeemedCount : 0,
      challenges: mergedChallenges,
      referrals: registry,
      teamGoalProgress: typeof parsed.teamGoalProgress === 'number' ? Math.min(10, parsed.teamGoalProgress) : 0,
      teamGoalTarget: 10,
      teamGoalClaimed: Boolean(parsed.teamGoalClaimed),
      streakDay: typeof parsed.streakDay === 'number' && parsed.streakDay >= 1 && parsed.streakDay <= 7 ? parsed.streakDay : 1,
      dailyCheckInClaimedDate: parsed.dailyCheckInClaimedDate || null,
      dailySwingPlayedDate: parsed.dailySwingPlayedDate || null,
      lastVerifiedVisitDate: parsed.lastVerifiedVisitDate || null,
      chestXp: typeof parsed.chestXp === 'number' ? Math.max(0, parsed.chestXp) : 0,
      chestTargetXp: 300,
      chestsOpened: typeof parsed.chestsOpened === 'number' ? parsed.chestsOpened : 0,
    };

    return syncJourneyWithRealBookings(state);
  } catch {
    return {
      targetRewardId: 'rew_1',
      socialPrivateMode: false,
      totalVisits: 0,
      rangeBallsHit: 0,
      activitiesTried: [],
      rewardsRedeemedCount: 0,
      challenges: DEFAULT_CHALLENGES,
      referrals: DEFAULT_REFERRALS,
      teamGoalProgress: 0,
      teamGoalTarget: 10,
      teamGoalClaimed: false,
      streakDay: 1,
      dailyCheckInClaimedDate: null,
      dailySwingPlayedDate: null,
      lastVerifiedVisitDate: null,
      chestXp: 0,
      chestTargetXp: 300,
      chestsOpened: 0,
    };
  }
}

// Automatically sync quest progress with real bookings & completed visits so progress is 100% genuine
function syncJourneyWithRealBookings(state: LoyaltyJourneyState): LoyaltyJourneyState {
  try {
    const bookings = getStoredBookings();
    const activeOrCompleted = bookings.filter((b) => b.status === 'completed' || b.status === 'confirmed');
    if (activeOrCompleted.length === 0) return state;

    const distinctActivities = new Set<string>(state.activitiesTried);
    let rangeCount = 0;
    for (const bk of activeOrCompleted) {
      if (bk.activity_name) distinctActivities.add(bk.activity_name);
      if (bk.activity_id === 'driving-range' && bk.status === 'completed') {
        rangeCount += 1;
      }
    }

    const updatedChallenges = state.challenges.map((c) => {
      if (c.id === 'chal_explorer') {
        return { ...c, current: Math.min(c.target, Math.max(c.current, distinctActivities.size)) };
      }
      if (c.id === 'chal_range_3' && rangeCount > 0) {
        return { ...c, current: Math.min(c.target, Math.max(c.current, rangeCount)) };
      }
      if (c.id === 'chal_early_win' && state.rewardsRedeemedCount > 0) {
        return { ...c, current: 1 };
      }
      return c;
    });

    return {
      ...state,
      activitiesTried: Array.from(distinctActivities),
      challenges: updatedChallenges,
    };
  } catch {
    return state;
  }
}

export function saveJourneyState(next: LoyaltyJourneyState): LoyaltyJourneyState {
  try {
    localStorage.setItem(JOURNEY_STORAGE_KEY, JSON.stringify(next));
    if (Array.isArray(next.referrals)) {
      saveStoredReferralRegistry(next.referrals);
    }
    window.dispatchEvent(new Event('playgolf-journey-updated'));
  } catch {
    /* ignore storage error */
  }
  return next;
}

export function isQuietTimeActive(): boolean {
  return isNaturalQuietTimeWindow();
}

export function getVisitPointsRate(): {
  basePoints: number;
  bonusPoints: number;
  totalPerVisit: number;
  isQuietTime: boolean;
} {
  const quiet = isNaturalQuietTimeWindow();
  const basePoints = 100;
  const bonusPoints = quiet ? 100 : 0;
  return {
    basePoints,
    bonusPoints,
    totalPerVisit: basePoints + bonusPoints,
    isQuietTime: quiet,
  };
}

export function getChosenRewardProgress(userPoints: number, rewardsList?: Reward[]) {
  const state = getJourneyState();
  const catalog = rewardsList && rewardsList.length > 0 ? rewardsList : getStoredRewards();
  const chosen =
    catalog.find((r) => r.id === state.targetRewardId) ||
    catalog.find((r) => r.id === 'rew_1') ||
    catalog[0];

  if (!chosen) {
    return null;
  }

  const cost = chosen.points_cost || 150;
  const pointsRemaining = Math.max(0, cost - userPoints);
  const progressPct = Math.min(100, Math.round((userPoints / cost) * 100));
  const visitsStandard = pointsRemaining === 0 ? 0 : Math.ceil(pointsRemaining / 100);
  const visitsQuietTime = pointsRemaining === 0 ? 0 : Math.ceil(pointsRemaining / 200);

  return {
    reward: chosen,
    cost,
    userPoints,
    pointsRemaining,
    progressPct,
    canRedeemNow: userPoints >= cost,
    visitsStandard,
    visitsQuietTime,
  };
}

export function setChosenRewardId(rewardId: string): LoyaltyJourneyState {
  const current = getJourneyState();
  return saveJourneyState({
    ...current,
    targetRewardId: rewardId,
  });
}

export function toggleSocialPrivateMode(): LoyaltyJourneyState {
  const current = getJourneyState();
  return saveJourneyState({
    ...current,
    socialPrivateMode: !current.socialPrivateMode,
  });
}

export function recordRedemptionInJourney(): LoyaltyJourneyState {
  const current = getJourneyState();
  const updatedChallenges = current.challenges.map((c) =>
    c.id === 'chal_early_win' ? { ...c, current: Math.min(c.target, c.current + 1) } : c
  );
  return saveJourneyState({
    ...current,
    rewardsRedeemedCount: current.rewardsRedeemedCount + 1,
    chestXp: current.chestXp + 50,
    challenges: updatedChallenges,
  });
}

/**
 * Called when Staff scans a Member Card or Booking Pass at Reception (`/admin/scan`).
 * Enforces 1 visit points credit per member per calendar day (anti-passback) and
 * automatically verifies any pending Friend Referral on their 1st paid visit!
 */
export async function recordVerifiedReceptionVisit(
  memberIdentifier: string,
  activityId = 'driving-range'
): Promise<{
  alreadyCheckedInToday: boolean;
  pointsAwarded: number;
  isQuietTime: boolean;
  verifiedReferral: FriendReferral | null;
}> {
  const today = getTodayIsoDate();
  const cleanKey = (memberIdentifier || '').trim().toUpperCase();
  const rate = getVisitPointsRate();

  // 1. Check Anti-Passback (Max 1 points-earning visit check-in per member per day in production; relaxed in Vite DEV)
  const isLocalDev = Boolean((import.meta as any).env?.DEV);
  let visitMap: Record<string, string> = {};
  try {
    const rawMap = localStorage.getItem(VISIT_ANTI_PASSBACK_KEY);
    if (rawMap) visitMap = JSON.parse(rawMap) || {};
  } catch {
    visitMap = {};
  }

  let alreadyCheckedInToday = !isLocalDev && Boolean(cleanKey && visitMap[cleanKey] === today);

  // Also check Supabase profiles.last_checkin_at across reception devices
  if (!alreadyCheckedInToday && !isLocalDev && cleanKey) {
    try {
      const stripped = cleanKey.replace(/^QR_MEMBER_/i, '');
      const { data: prof } = await supabase
        .from('profiles')
        .select('id, email, name, member_id, last_checkin_at')
        .or(`member_id.eq.${stripped},qr_token.eq.${cleanKey}`)
        .maybeSingle();
      if (prof?.last_checkin_at && String(prof.last_checkin_at).slice(0, 10) === today) {
        alreadyCheckedInToday = true;
      } else if (prof?.id) {
        await supabase
          .from('profiles')
          .update({ last_checkin_at: new Date().toISOString() })
          .eq('id', prof.id);
      }
    } catch {
      /* ignore */
    }
  }
  if (cleanKey && !alreadyCheckedInToday) {
    visitMap[cleanKey] = today;
    try {
      localStorage.setItem(VISIT_ANTI_PASSBACK_KEY, JSON.stringify(visitMap));
    } catch {
      /* ignore */
    }
  }

  const pointsAwarded = alreadyCheckedInToday ? 0 : rate.totalPerVisit;

  // 2. Advance Member's Personal Golf Journey Quests on Verified Reception Check-In
  const current = getJourneyState();
  if (!alreadyCheckedInToday) {
    const nextActivities = new Set(current.activitiesTried);
    if (activityId === 'putt-crazy') nextActivities.add('Putt Crazy Minigolf');
    else if (activityId === 'nine-holes') nextActivities.add('9 Holes Golf');
    else if (activityId === 'darts-interactive') nextActivities.add('Interactive Darts');
    else nextActivities.add('Driving Range');

    const updatedChallenges = current.challenges.map((c) => {
      if (c.id === 'chal_range_3' && activityId === 'driving-range') {
        return { ...c, current: Math.min(c.target, c.current + 1) };
      }
      if (c.id === 'chal_explorer') {
        return { ...c, current: Math.min(c.target, nextActivities.size) };
      }
      if (c.id === 'chal_quiet_time' && rate.isQuietTime) {
        return { ...c, current: Math.min(c.target, c.current + 1) };
      }
      return c;
    });

    saveJourneyState({
      ...current,
      totalVisits: current.totalVisits + 1,
      rangeBallsHit: current.rangeBallsHit + (activityId === 'driving-range' ? 100 : 0),
      activitiesTried: Array.from(nextActivities),
      teamGoalProgress: Math.min(current.teamGoalTarget, current.teamGoalProgress + 1),
      lastVerifiedVisitDate: today,
      chestXp: current.chestXp + 75,
      challenges: updatedChallenges,
    });
  }

  // 3. Check & Verify Fair Buddy Referral if this member had a pending referral!
  const verifiedReferral = await verifyReferralOnReceptionScan(cleanKey);

  return {
    alreadyCheckedInToday,
    pointsAwarded,
    isQuietTime: rate.isQuietTime,
    verifiedReferral,
  };
}

/**
 * Register a new friend referral (either when a member invites a friend by name/email/ID,
 * or when a new user enters a friend's referral code during Sign Up).
 * Zero points are awarded at signup; points unlock only when staff scans their 1st visit!
 */
export function registerPendingReferral(params: {
  referrerCode: string;
  referrerMemberId?: string;
  friendName: string;
  friendEmail?: string;
  friendMemberId?: string;
}): { ok: boolean; error?: string; referral?: FriendReferral } {
  const name = (params.friendName || '').replace(/[<>]/g, '').trim().slice(0, 80);
  const email = (params.friendEmail || '').trim().toLowerCase();
  const memberId = (params.friendMemberId || '').trim().toUpperCase();
  const referrerCode = (params.referrerCode || 'PG-MEMBER').trim().toUpperCase();
  const referrerMemberId = (params.referrerMemberId || '').trim().toUpperCase();

  if (!name) {
    return { ok: false, error: 'Please enter your friend’s name.' };
  }
  if (!email && !memberId) {
    return { ok: false, error: 'Please enter your friend’s email address or Member ID.' };
  }

  // SECURITY FIX 1: Block Self-Referral Point Farming
  if (
    (referrerMemberId && memberId && referrerMemberId === memberId) ||
    (memberId && referrerCode.endsWith(memberId.replace(/[^A-Z0-9]/g, '').slice(-4)))
  ) {
    return { ok: false, error: 'Security Guard: You cannot refer your own Member ID.' };
  }

  const registry = getStoredReferralRegistry();

  // SECURITY FIX 2: Cap pending referrals to max 5 per member to prevent referral spam
  const pendingCount = registry.filter((r) => r.status === 'pending_first_visit').length;
  if (pendingCount >= 5) {
    return {
      ok: false,
      error: 'You already have 5 pending friend referrals awaiting their first visit.',
    };
  }

  const duplicate = registry.find(
    (r) =>
      (email && r.friendEmail?.toLowerCase() === email) ||
      (memberId && r.friendMemberId?.toUpperCase() === memberId)
  );
  if (duplicate) {
    return { ok: false, error: 'This friend is already registered in your referral tracker.' };
  }

  const newReferral: FriendReferral = {
    id: 'ref_' + Date.now(),
    referrerCode,
    referrerMemberId: params.referrerMemberId,
    friendName: name,
    friendEmail: email || undefined,
    friendMemberId: memberId || undefined,
    invitedDate: getTodayIsoDate(),
    status: 'pending_first_visit',
    bonusPoints: 200,
    referrerCredited: false,
  };

  const updatedRegistry = [newReferral, ...registry];
  saveStoredReferralRegistry(updatedRegistry);

  const currentJourney = getJourneyState();
  saveJourneyState({
    ...currentJourney,
    referrals: updatedRegistry,
  });

  // Persist to Supabase `referrals` table so reception tablets can verify & credit across devices!
  const currentUser = getCachedUser();
  if (email) {
    if (params.referrerMemberId && currentUser?.id) {
      // Referrer inviting a friend by email from their Golf Journey page
      supabase
        .from('referrals')
        .upsert(
          {
            referrer_user_id: currentUser.id,
            referrer_code: referrerCode,
            referrer_member_id: params.referrerMemberId,
            referred_email: email,
            referred_name: name,
            status: 'pending',
          },
          { onConflict: 'referred_email' }
        )
        .then(() => {});
    } else {
      // New member entering a friend's referral code at Sign Up
      supabase.rpc('rpc_register_referral', { p_referral_code: referrerCode }).then(() => {});
    }
  }

  return { ok: true, referral: newReferral };
}

export async function syncReferralsFromSupabase(): Promise<FriendReferral[]> {
  try {
    const currentUser = getCachedUser();
    if (!currentUser?.id) return getStoredReferralRegistry();
    const { data, error } = await supabase
      .from('referrals')
      .select('*')
      .eq('referrer_user_id', currentUser.id)
      .order('created_at', { ascending: false });
    if (!error && Array.isArray(data) && data.length > 0) {
      const mapped: FriendReferral[] = data.map((row: any) => ({
        id: String(row.id),
        referrerCode: row.referrer_code,
        referrerMemberId: row.referrer_member_id || currentUser.member_id,
        friendName: row.referred_name || row.referred_email || 'Invited Friend',
        friendEmail: row.referred_email,
        friendMemberId: row.referred_user_id || undefined,
        invitedDate: String(row.created_at || '').slice(0, 10) || getTodayIsoDate(),
        status: row.status === 'verified' ? 'first_visit_verified' : 'pending_first_visit',
        bonusPoints: Number(row.points_awarded) || 200,
        verifiedAt: row.verified_at ? `Verified at Reception (${String(row.verified_at).slice(0, 10)})` : undefined,
        referrerCredited: row.status === 'verified',
      }));
      saveStoredReferralRegistry(mapped);
      const currentJourney = getJourneyState();
      saveJourneyState({ ...currentJourney, referrals: mapped });
      return mapped;
    }
  } catch {
    /* ignore */
  }
  return getStoredReferralRegistry();
}

/**
 * Triggered automatically when Reception scans a member's QR pass or Booking Pass on `/admin/scan`.
 * Matches by Member ID, Email, or Name. If a pending referral exists, marks it `first_visit_verified`
 * and credits +200 PTS to both the friend and the referrer!
 */
export async function verifyReferralOnReceptionScan(
  scannedIdentifier: string,
  _scannedName?: string,
  scannedEmail?: string
): Promise<FriendReferral | null> {
  const rawTrimmed = (scannedIdentifier || '').trim();
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawTrimmed);
  const cleanId = rawTrimmed.replace(/^QR_MEMBER_/i, '').trim().toUpperCase();
  let cleanEmail = (scannedEmail || '').trim().toLowerCase();
  let resolvedUserId = '';
  let resolvedName = _scannedName || '';

  // Look up member in Supabase so cross-device referrals entered on phones match on the reception tablet
  try {
    if ((!cleanEmail || !resolvedUserId) && cleanId) {
      const orFilter = isUuid
        ? `id.eq.${rawTrimmed},member_id.eq.${cleanId},qr_token.eq.QR_MEMBER_${cleanId}`
        : `member_id.eq.${cleanId},qr_token.eq.QR_MEMBER_${cleanId}`;
      const { data: prof } = await supabase
        .from('profiles')
        .select('id, email, name, member_id')
        .or(orFilter)
        .maybeSingle();
      if (prof) {
        cleanEmail = (prof.email || '').trim().toLowerCase();
        resolvedUserId = prof.id;
        resolvedName = prof.name || resolvedName;
      }
    }

    if (cleanEmail || resolvedUserId) {
      let query = supabase.from('referrals').select('*').eq('status', 'pending');
      if (cleanEmail && resolvedUserId) {
        query = query.or(`referred_email.eq.${cleanEmail},referred_user_id.eq.${resolvedUserId}`);
      } else if (cleanEmail) {
        query = query.eq('referred_email', cleanEmail);
      } else {
        query = query.eq('referred_user_id', resolvedUserId);
      }

      const { data: dbRef } = await query.maybeSingle();
      if (dbRef) {
        const { data: updatedRefRows, error: refUpdateErr } = await supabase
          .from('referrals')
          .update({
            status: 'verified',
            points_awarded: 200,
            referred_user_id: resolvedUserId || dbRef.referred_user_id,
            verified_at: new Date().toISOString(),
          })
          .eq('id', dbRef.id)
          .eq('status', 'pending')
          .select('id');

        if (refUpdateErr || !updatedRefRows || updatedRefRows.length === 0) {
          return null;
        }

        if (dbRef.referrer_user_id) {
          await adjustMemberPointsInSupabase(
            dbRef.referrer_user_id,
            200,
            `Referral Bonus: ${resolvedName || dbRef.referred_name || cleanEmail} completed 1st paid visit`
          ).catch(() => {});
        }
        if (resolvedUserId) {
          await adjustMemberPointsInSupabase(
            resolvedUserId,
            200,
            'Welcome Referral Bonus: 1st paid visit verified at Reception'
          ).catch(() => {});
        }

        return {
          id: String(dbRef.id),
          referrerCode: dbRef.referrer_code,
          referrerMemberId: dbRef.referrer_member_id || undefined,
          friendName: resolvedName || dbRef.referred_name || cleanEmail,
          friendEmail: dbRef.referred_email,
          friendMemberId: cleanId || undefined,
          invitedDate: String(dbRef.created_at || '').slice(0, 10) || getTodayIsoDate(),
          status: 'first_visit_verified',
          bonusPoints: 200,
          verifiedAt: `Verified at Reception (${getTodayIsoDate()})`,
          referrerCredited: true,
        };
      }
    }
  } catch {
    /* fall through to local registry check */
  }

  const registry = getStoredReferralRegistry();
  // SECURITY FIX: Require exact Member ID or Email match (do not match by common first name alone)
  const pendingMatch = registry.find((r) => {
    if (r.status !== 'pending_first_visit') return false;
    if (cleanId && r.friendMemberId && r.friendMemberId.toUpperCase() === cleanId) return true;
    if (cleanId && r.friendEmail && r.friendEmail.toUpperCase() === cleanId) return true;
    if (cleanEmail && r.friendEmail && r.friendEmail.toLowerCase() === cleanEmail) return true;
    return false;
  });

  if (!pendingMatch) return null;

  const verifiedItem: FriendReferral = {
    ...pendingMatch,
    status: 'first_visit_verified',
    verifiedAt: `Verified at Reception (${getTodayIsoDate()})`,
    referrerCredited: true,
  };

  const updatedRegistry = registry.map((r) => (r.id === pendingMatch.id ? verifiedItem : r));
  saveStoredReferralRegistry(updatedRegistry);

  const currentJourney = getJourneyState();
  saveJourneyState({
    ...currentJourney,
    chestXp: currentJourney.chestXp + 100,
    referrals: updatedRegistry,
  });

  // Credit +200 PTS in Supabase if referrerMemberId or friendMemberId is present
  if (pendingMatch.referrerMemberId) {
    adjustMemberPointsInSupabase(
      pendingMatch.referrerMemberId,
      200,
      `Referral Bonus: ${pendingMatch.friendName} completed 1st paid visit`
    ).catch(() => {});
  }
  if (pendingMatch.friendMemberId) {
    adjustMemberPointsInSupabase(
      pendingMatch.friendMemberId,
      200,
      `Welcome Referral Bonus: 1st paid visit verified`
    ).catch(() => {});
  }

  return verifiedItem;
}
