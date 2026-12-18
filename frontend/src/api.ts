import {
  logVisitInSupabaseOrStore,
  adjustMemberPointsInSupabase,
  fetchCurrentUserFromSupabase,
  fetchProfileFromSupabase,
  fetchRewardsFromSupabase,
  saveRewardToSupabase,
  deleteRewardFromSupabase,
  fetchAllRedemptionsFromSupabase,
  fulfillRedemptionByIdInSupabase,
  redeemRewardInSupabase,
  fetchTransactionsFromSupabase,
  fetchAllMembersFromSupabase,
  fetchAdminStatsFromSupabase,
  fulfillRewardQrInSupabase,
  syncProfileAndUsersTables,
} from './supabaseService';
import { sendRewardRedemptionEmail } from './emailService';

export interface User {
  id: string;
  email: string;
  name: string;
  role: 'member' | 'staff' | 'admin';
  member_id: string;
  tier: 'Silver' | 'Gold' | 'Platinum';
  points: number;
  points_ytd: number;
  qr_token: string;
  created_at: string;
  suspended?: boolean;
  points_balance?: number;
  marketing_opt_in?: boolean;
}

export interface Reward {
  id: string;
  title: string;
  description: string;
  points_cost: number;
  category: string;
  image_url: string;
  active: boolean;
  redemption_type: 'qr' | 'discount';
  discount_code?: string;
  min_tier?: 'All' | 'Silver' | 'Gold' | 'Platinum';
  featured?: boolean;
  stock_limit?: number | null;
  redeemed_count?: number;
  retail_value?: string;
  validity_days?: number;
  terms?: string;
  is_early_win?: boolean;
  club_unit_cost?: string;
}

export interface RewardRedemption {
  id: string;
  user_id: string;
  user_name?: string;
  user_member_id?: string;
  reward_id: string;
  reward_title: string;
  points_cost: number;
  redemption_type: string;
  discount_code?: string;
  qr_code_token?: string;
  fulfilled: boolean;
  created_at: string;
  fulfilled_at?: string;
}

export interface Transaction {
  id: string;
  user_id: string;
  type: 'earn' | 'redeem';
  title: string;
  points: number;
  category?: string;
  created_at: string;
}

export interface AdminStats {
  points_issued_today: number;
  visits_today: number;
  redemptions_today: number;
  total_members: number;
  tiers: { Silver: number; Gold: number; Platinum: number };
  week_earn_total: number;
  week_redeem_total: number;
  points_outstanding?: number;
  retention_rate?: number;
  avg_visits_per_member?: number;
  daily_trends?: Array<{
    day: string;
    date: string;
    visits: number;
    points_earned: number;
    points_redeemed: number;
    bookings: number;
  }>;
  hourly_traffic?: Array<{
    hour: string;
    load: number;
    visits: number;
  }>;
  top_members?: Array<{
    id: string;
    name: string;
    member_id: string;
    tier: string;
    points: number;
    points_ytd: number;
    visits_count: number;
    last_visit: string;
  }>;
  recent: Array<{
    id: string;
    type: 'earn' | 'redeem';
    title: string;
    points: number;
    member_name?: string;
    member_id?: string;
    created_at: string;
  }>;
}

const EMPTY_ADMIN_STATS: AdminStats = {
  points_issued_today: 0,
  visits_today: 0,
  redemptions_today: 0,
  total_members: 0,
  tiers: { Silver: 0, Gold: 0, Platinum: 0 },
  week_earn_total: 0,
  week_redeem_total: 0,
  points_outstanding: 0,
  daily_trends: [],
  hourly_traffic: [],
  top_members: [],
  recent: [],
};

const REWARDS_STORAGE_KEY = 'playgolf.rewards_catalog';
const REDEMPTIONS_STORAGE_KEY = 'playgolf.reward_redemptions';

const DEFAULT_REWARDS: Reward[] = [
  {
    id: 'rew_early_1',
    title: 'Early Win: Welcome Barista Coffee or 30-Ball Warm-Up Basket',
    description: 'Experience your first instant club reward! Redeem after your very first visit for a freshly brewed barista coffee/tea or a 30-ball warm-up basket.',
    points_cost: 50,
    category: 'Early Win Starter',
    image_url: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?crop=entropy&cs=srgb&fm=jpg&q=80',
    active: true,
    redemption_type: 'qr',
    min_tier: 'All',
    featured: true,
    stock_limit: null,
    redeemed_count: 14,
    retail_value: '£4.50',
    validity_days: 30,
    terms: 'Designed as your instant Early Win reward. One-tap QR redemption at Reception or Clubhouse Café.',
    is_early_win: true,
    club_unit_cost: '~£0.35 cost to club',
  },
  {
    id: 'rew_1',
    title: 'Complimentary Bucket of 100 Range Balls',
    description: 'Enjoy a free range session with 100 premium Srixon range balls & TrackMan tracking.',
    points_cost: 150,
    category: 'Driving Range',
    image_url: 'https://images.unsplash.com/photo-1535131749006-b7f58c99034b?crop=entropy&cs=srgb&fm=jpg&q=80',
    active: true,
    redemption_type: 'qr',
    min_tier: 'All',
    featured: true,
    stock_limit: null,
    redeemed_count: 0,
    retail_value: '£14.00',
    validity_days: 30,
    terms: 'Valid any day at Northwick Park Driving Range. Present QR pass at reception.',
    club_unit_cost: '~£0.40 marginal cost',
  },
  {
    id: 'rew_2',
    title: '20% Off Pro Shop Apparel & Gear',
    description: 'Get 20% off polo shirts, caps, gloves, and golf footwear in the PlayGolf Pro Shop.',
    points_cost: 300,
    category: 'Pro Shop',
    image_url: 'https://images.unsplash.com/photo-1593111774601-dfbce324a35f?crop=entropy&cs=srgb&fm=jpg&q=80',
    active: true,
    redemption_type: 'discount',
    discount_code: 'PLAYGOLF20',
    min_tier: 'Silver',
    featured: false,
    stock_limit: 100,
    redeemed_count: 0,
    retail_value: 'Up to £35',
    validity_days: 14,
    terms: 'Applies to full-price apparel and footwear. Cannot be combined with clearance items.',
  },
  {
    id: 'rew_3',
    title: '1-Hour VIP TrackMan 4 Range Bay Session',
    description: '60-minute reserved VIP Driving Range bay session with full TrackMan 4 shot radar and virtual golf courses.',
    points_cost: 600,
    category: 'Driving Range',
    image_url: 'https://images.unsplash.com/photo-1592919505780-303950717480?crop=entropy&cs=srgb&fm=jpg&q=80',
    active: true,
    redemption_type: 'qr',
    min_tier: 'Gold',
    featured: true,
    stock_limit: 25,
    redeemed_count: 0,
    retail_value: '£25.00',
    validity_days: 60,
    terms: 'Valid any day at Northwick Park Driving Range. Present QR pass at reception.',
  },
  {
    id: 'rew_4',
    title: 'Complimentary Clubhouse Coffee & Pastry',
    description: 'Freshly brewed barista coffee or tea paired with a warm bakery croissant at the Clubhouse Café.',
    points_cost: 120,
    category: 'Food & Beverage',
    image_url: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?crop=entropy&cs=srgb&fm=jpg&q=80',
    active: true,
    redemption_type: 'qr',
    min_tier: 'All',
    featured: false,
    stock_limit: null,
    redeemed_count: 0,
    retail_value: '£7.50',
    validity_days: 14,
    terms: 'Redeemable daily before 2:00 PM at the Clubhouse Bar & Kitchen.',
  },
  {
    id: 'rew_5',
    title: 'Putt Crazy Minigolf 2-for-1 Guest Pass',
    description: 'Bring a friend or family member for free on our 18-hole adventure minigolf course.',
    points_cost: 250,
    category: 'Course & Games',
    image_url: 'https://images.unsplash.com/photo-1587174486073-ae5e5cff23aa?crop=entropy&cs=srgb&fm=jpg&q=80',
    active: true,
    redemption_type: 'discount',
    discount_code: 'PUTT2FOR1',
    min_tier: 'All',
    featured: true,
    stock_limit: 50,
    redeemed_count: 0,
    retail_value: '£12.00',
    validity_days: 30,
    terms: 'Valid Monday–Sunday. Lowest priced ticket is complimentary.',
  },
];

export function getStoredRewards(): Reward[] {
  try {
    const raw = localStorage.getItem(REWARDS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(REWARDS_STORAGE_KEY, JSON.stringify(DEFAULT_REWARDS));
      return DEFAULT_REWARDS;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_REWARDS;

    // Migrate out any legacy PGA / Coaching cached rewards
    let migratedChanged = false;
    const cleaned = parsed.map((r: Reward) => {
      if (
        r.id === 'rew_3' ||
        /pga|coaching/i.test(r.title || '') ||
        /pga|coaching/i.test(r.category || '')
      ) {
        migratedChanged = true;
        return DEFAULT_REWARDS.find((d) => d.id === 'rew_3') || r;
      }
      return r;
    });

    const hasEarlyWin = cleaned.some((r: Reward) => r.id === 'rew_early_1');
    if (!hasEarlyWin) {
      const merged = [DEFAULT_REWARDS[0], ...cleaned];
      localStorage.setItem(REWARDS_STORAGE_KEY, JSON.stringify(merged));
      return merged;
    }
    if (migratedChanged) {
      localStorage.setItem(REWARDS_STORAGE_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return DEFAULT_REWARDS;
  }
}

export function saveStoredRewards(rewards: Reward[]): void {
  try {
    localStorage.setItem(REWARDS_STORAGE_KEY, JSON.stringify(rewards));
    window.dispatchEvent(new Event('playgolf-rewards-updated'));
  } catch {
    /* ignore */
  }
}

export function getStoredRedemptions(): RewardRedemption[] {
  try {
    const raw = localStorage.getItem(REDEMPTIONS_STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const realOnly = parsed.filter((r: any) => !String(r?.id || '').startsWith('red_demo_'));
    if (realOnly.length !== parsed.length) {
      localStorage.setItem(REDEMPTIONS_STORAGE_KEY, JSON.stringify(realOnly));
    }
    return realOnly;
  } catch {
    return [];
  }
}

export function saveStoredRedemptions(redemptions: RewardRedemption[]): void {
  try {
    const realOnly = redemptions.filter((r) => !String(r?.id || '').startsWith('red_demo_'));
    localStorage.setItem(REDEMPTIONS_STORAGE_KEY, JSON.stringify(realOnly));
  } catch {
    /* ignore */
  }
}

export const api = {
  async me(_token: string) {
    const sbUser = await fetchCurrentUserFromSupabase();
    if (sbUser) return sbUser;
    throw new Error('Authentication required. Please sign in.');
  },

  async rewards(_token: string) {
    const localRewards = getStoredRewards().filter((r) => r.active);
    const sbPromise = fetchRewardsFromSupabase(true).then((sbRewards) => {
      if (sbRewards && sbRewards.length > 0) {
        const allLocal = getStoredRewards();
        const localMap = new Map(allLocal.map((r) => [r.id, r]));
        const merged = sbRewards.map((r) => ({ ...localMap.get(r.id), ...r }));
        saveStoredRewards(merged);
        return merged.filter((r) => r.active);
      }
      return null;
    });

    if (localRewards.length > 0) {
      const fastTimeout = new Promise<Reward[] | null>((resolve) =>
        setTimeout(() => resolve(null), 1500)
      );
      const fastResult = await Promise.race([sbPromise, fastTimeout]);
      return fastResult || localRewards;
    }

    const sbRewards = await sbPromise;
    return sbRewards && sbRewards.length > 0 ? sbRewards : localRewards;
  },

  async redeemReward(_token: string, rewardId: string) {
    const sbRedeem = await redeemRewardInSupabase(rewardId);
    if (!sbRedeem) {
      throw new Error('Unable to redeem reward right now. Please check your connection and try again.');
    }
    const storedRewards = getStoredRewards();
    const reward = storedRewards.find((r) => r.id === rewardId);
    const sbUser = await fetchCurrentUserFromSupabase();
    const newRedemption: RewardRedemption = {
      id: sbRedeem.redemption_id,
      user_id: sbUser?.id || '',
      user_name: sbUser?.name || 'Club Member',
      user_member_id: sbUser?.member_id || 'PG-MEMBER',
      reward_id: rewardId,
      reward_title: reward?.title || 'Reward Item',
      points_cost: reward?.points_cost || 150,
      redemption_type: sbRedeem.redemption_type,
      discount_code: sbRedeem.discount_code,
      qr_code_token: sbRedeem.qr_code_token,
      fulfilled: sbRedeem.redemption_type === 'discount',
      created_at: new Date().toISOString(),
    };
    saveStoredRedemptions([newRedemption, ...getStoredRedemptions()]);
    if (reward) {
      saveStoredRewards(
        storedRewards.map((r) =>
          r.id === reward.id ? { ...r, redeemed_count: (r.redeemed_count || 0) + 1 } : r
        )
      );
    }
    sendRewardRedemptionEmail({
      user_id: sbUser?.id,
      to_email: sbUser?.email,
      member_name: sbUser?.name,
      member_id: sbUser?.member_id,
      reward_title: reward?.title || 'Reward Item',
      points_cost: reward?.points_cost || 150,
      remaining_points: sbRedeem.remaining_points,
      discount_code: sbRedeem.discount_code,
      qr_code_token: sbRedeem.qr_code_token,
    }).catch(() => {});
    return sbRedeem;
  },

  async history(_token: string) {
    const sbPromise = fetchTransactionsFromSupabase().then((sbTxns) => {
      if (sbTxns !== null) {
        window.dispatchEvent(new CustomEvent('playgolf-transactions-updated', { detail: sbTxns }));
      }
      return sbTxns;
    });
    const fastTimeout = new Promise<Transaction[] | null>((resolve) =>
      setTimeout(() => resolve(null), 2500)
    );
    const sbTxns = await Promise.race([sbPromise, fastTimeout]);
    return sbTxns !== null ? sbTxns : [];
  },

  async transactions(token: string) {
    return this.history(token);
  },
};

export const adminApi = {
  async me(_adminToken: string) {
    const sbUser = await fetchCurrentUserFromSupabase();
    if (!sbUser || sbUser.role !== 'admin') {
      throw new Error('Administrator authentication required.');
    }
    return { ok: true, role: sbUser.role, email: sbUser.email };
  },

  async logout(_adminToken: string) {
    return { ok: true };
  },

  async stats(_adminToken: string) {
    const fastTimeout = new Promise<AdminStats | null>((resolve) =>
      setTimeout(() => resolve(null), 2500)
    );
    const sbStats = await Promise.race([fetchAdminStatsFromSupabase(), fastTimeout]);
    return sbStats || EMPTY_ADMIN_STATS;
  },

  async listMembers(_adminToken: string, query?: string) {
    const fastTimeout = new Promise<User[] | null>((resolve) =>
      setTimeout(() => resolve(null), 2500)
    );
    const sbMembers = await Promise.race([fetchAllMembersFromSupabase(query), fastTimeout]);
    return sbMembers || [];
  },

  async getMember(_adminToken: string, userId: string) {
    const profile = await fetchProfileFromSupabase(userId);
    if (!profile) throw new Error('Member not found.');
    return profile;
  },

  async getMemberDetail(_adminToken: string, userId: string) {
    const [profile, allRedemptions] = await Promise.all([
      fetchProfileFromSupabase(userId),
      fetchAllRedemptionsFromSupabase(),
    ]);
    if (!profile) throw new Error('Member not found.');
    const redemptions = (allRedemptions || []).filter((r) => r.user_id === userId);
    return { user: profile, redemptions };
  },

  async updateMember(_adminToken: string, userId: string, updates: Partial<User>) {
    const existing = await fetchProfileFromSupabase(userId);
    if (!existing) throw new Error('Member not found.');
    const merged: User = { ...existing, ...updates };
    await syncProfileAndUsersTables(merged);
    return merged;
  },

  async logVisit(_adminToken: string, memberId: string, pointsToAward = 100) {
    const sbRes = await logVisitInSupabaseOrStore(memberId, pointsToAward);
    if (sbRes && sbRes.ok) {
      return { ...sbRes, points_awarded: pointsToAward };
    }
    throw new Error(`Member "${memberId}" could not be found. Please verify the member QR pass or Member ID.`);
  },

  async creditPoints(adminToken: string, memberId: string, points: number) {
    return this.adjustPoints(adminToken, memberId, points, 'Manual staff credit');
  },

  async adjustPoints(_adminToken: string, userId: string, pointsDelta: number, reason: string) {
    const sbRes = await adjustMemberPointsInSupabase(userId, pointsDelta, reason);
    if (sbRes && sbRes.ok) {
      return { message: 'Points adjusted in database', new_points: sbRes.new_points, tier: sbRes.tier };
    }
    throw new Error('Failed to update member points in database. Please verify admin permissions and try again.');
  },

  async verifyRedemption(adminToken: string, qrToken: string) {
    const res = await this.fulfillRewardQr(adminToken, qrToken);
    return { ok: true, message: res.message };
  },

  async listRewards(_adminToken: string) {
    const localRewards = getStoredRewards();
    const sbPromise = fetchRewardsFromSupabase(false).then((sbRewards) => {
      if (sbRewards && sbRewards.length > 0) {
        const localMap = new Map(localRewards.map((r) => [r.id, r]));
        const merged = sbRewards.map((r) => ({ ...localMap.get(r.id), ...r }));
        saveStoredRewards(merged);
        return merged;
      }
      return null;
    });

    const fastTimeout = new Promise<Reward[] | null>((resolve) =>
      setTimeout(() => resolve(null), 2000)
    );
    const fastResult = await Promise.race([sbPromise, fastTimeout]);
    return fastResult || localRewards;
  },

  async createReward(_adminToken: string, reward: Omit<Reward, 'id'>) {
    const tempReward: Reward = {
      ...reward,
      id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'rew_' + Date.now(),
      redeemed_count: reward.redeemed_count ?? 0,
    };
    const savedRemote = await saveRewardToSupabase(tempReward);
    const finalReward = savedRemote || tempReward;
    const current = getStoredRewards();
    saveStoredRewards([finalReward, ...current]);
    return finalReward;
  },

  async updateReward(_adminToken: string, rewardId: string, updates: Partial<Reward>) {
    const current = getStoredRewards();
    let updatedItem: Reward | null = null;
    const updatedList = current.map((r) => {
      if (r.id === rewardId) {
        updatedItem = { ...r, ...updates };
        return updatedItem;
      }
      return r;
    });
    if (updatedItem) {
      await saveRewardToSupabase(updatedItem);
    }
    saveStoredRewards(updatedList);
    return updatedItem || ({ id: rewardId, ...updates } as Reward);
  },

  async deleteReward(_adminToken: string, rewardId: string) {
    await deleteRewardFromSupabase(rewardId);
    const current = getStoredRewards();
    const updatedList = current.filter((r) => r.id !== rewardId);
    saveStoredRewards(updatedList);
    return { ok: true };
  },

  async listRedemptions(_adminToken: string) {
    const localList = getStoredRedemptions();
    const fastTimeout = new Promise<any[] | null>((resolve) =>
      setTimeout(() => resolve(null), 2000)
    );
    const remoteList = await Promise.race([fetchAllRedemptionsFromSupabase(), fastTimeout]);
    if (remoteList && remoteList.length > 0) {
      const byId = new Map<string, RewardRedemption>();
      for (const loc of localList) {
        byId.set(loc.id, loc);
      }
      for (const rem of remoteList) {
        const existing = byId.get(rem.id);
        byId.set(rem.id, {
          ...existing,
          ...rem,
          fulfilled: Boolean(existing?.fulfilled || rem.fulfilled),
        });
      }
      const merged = Array.from(byId.values()).sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
      saveStoredRedemptions(merged);
      return merged;
    }
    return localList;
  },

  async fulfillRewardQr(_adminToken: string, qrToken: string) {
    const sbRes = await fulfillRewardQrInSupabase(qrToken);
    if (sbRes) {
      const localRedemptions = getStoredRedemptions();
      saveStoredRedemptions(
        localRedemptions.map((r) =>
          r.id === sbRes.redemption.id || (r.qr_code_token || '').toUpperCase() === qrToken.trim().toUpperCase()
            ? { ...r, fulfilled: true, fulfilled_at: new Date().toISOString() }
            : r
        )
      );
      return sbRes;
    }

    const cleanToken = (qrToken || '').trim().toUpperCase();
    const localRedemptions = getStoredRedemptions();
    const localMatch = localRedemptions.find(
      (r) =>
        (r.qr_code_token || '').toUpperCase() === cleanToken ||
        (r.discount_code || '').toUpperCase() === cleanToken ||
        r.id.toUpperCase() === cleanToken
    );

    if (localMatch) {
      if (localMatch.fulfilled && localMatch.redemption_type === 'qr') {
        throw new Error('This reward QR pass has already been fulfilled and used.');
      }
      await fulfillRedemptionByIdInSupabase(localMatch.id);
      const updatedMatch: RewardRedemption = {
        ...localMatch,
        fulfilled: true,
        fulfilled_at: new Date().toISOString(),
      };
      saveStoredRedemptions(
        localRedemptions.map((r) => (r.id === localMatch.id ? updatedMatch : r))
      );
      const member = await fetchProfileFromSupabase(localMatch.user_id);
      return {
        message: 'Redemption fulfilled',
        redemption: updatedMatch,
        member: member || {
          id: localMatch.user_id,
          email: '',
          name: localMatch.user_name || 'Club Member',
          role: 'member' as const,
          member_id: localMatch.user_member_id || 'PG-MEMBER',
          tier: 'Silver' as const,
          points: 0,
          points_ytd: 0,
          qr_token: '',
          created_at: new Date().toISOString(),
        },
      };
    }

    throw new Error(`Voucher code "${cleanToken}" was not found or is invalid.`);
  },

  async fulfillRedemption(_adminToken: string, redemptionId: string) {
    const ok = await fulfillRedemptionByIdInSupabase(redemptionId);
    const localRedemptions = getStoredRedemptions();
    let updatedItem: RewardRedemption | null = null;
    const updated = localRedemptions.map((r) => {
      if (r.id === redemptionId) {
        updatedItem = { ...r, fulfilled: true, fulfilled_at: new Date().toISOString() };
        return updatedItem;
      }
      return r;
    });
    if (updatedItem) {
      saveStoredRedemptions(updated);
      return { message: 'Redemption fulfilled', redemption: updatedItem };
    }
    if (ok) {
      return {
        message: 'Redemption fulfilled',
        redemption: {
          id: redemptionId,
          user_id: '',
          reward_id: '',
          reward_title: 'Reward Voucher',
          points_cost: 0,
          redemption_type: 'qr',
          fulfilled: true,
          created_at: new Date().toISOString(),
          fulfilled_at: new Date().toISOString(),
        },
      };
    }
    throw new Error('Redemption voucher not found.');
  },
};
