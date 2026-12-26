import { supabase } from './supabase';
import { User } from './api';
import { secureRandomHex } from './supabaseService';

export type SpinPrizeType = 'points' | 'voucher' | 'discount';

export interface SpinPrizeDef {
  key: string;
  shortLabel: string;
  label: string;
  type: SpinPrizeType;
  points: number;
  odds: string;
  weight: number;
  fill: string;
  text: string;
  discountCode?: string;
  note: string;
}

export interface DailySpinRecord {
  id: string;
  user_id: string;
  spin_date: string; // YYYY-MM-DD (Europe/London)
  prize_key: string;
  prize_label: string;
  prize_type: SpinPrizeType;
  points_awarded: number;
  streak_bonus_points: number;
  voucher_code?: string | null;
  discount_code?: string | null;
  streak_count: number;
  created_at: string;
}

export interface DailySpinStatus {
  todaySpin: DailySpinRecord | null;
  streakCount: number;
  hasSpunToday: boolean;
}

export interface DailySpinClaimResult {
  already_spun: boolean;
  spin: DailySpinRecord;
  new_points: number;
  tier: 'Silver' | 'Gold' | 'Platinum';
  local_fallback?: boolean;
}

export const SPIN_PRIZES: SpinPrizeDef[] = [
  {
    key: 'pts_10',
    shortLabel: '+10 PTS',
    label: '+10 PTS',
    type: 'points',
    points: 10,
    odds: '32%',
    weight: 32.0,
    fill: '#065f46',
    text: '#ecfdf5',
    note: 'Added straight to your loyalty balance',
  },
  {
    key: 'pts_20',
    shortLabel: '+20 PTS',
    label: '+20 PTS',
    type: 'points',
    points: 20,
    odds: '26%',
    weight: 26.0,
    fill: '#0f172a',
    text: '#f8fafc',
    note: 'Added straight to your loyalty balance',
  },
  {
    key: 'pts_35',
    shortLabel: '+35 PTS',
    label: '+35 PTS',
    type: 'points',
    points: 35,
    odds: '16%',
    weight: 16.0,
    fill: '#047857',
    text: '#ffffff',
    note: 'Added straight to your loyalty balance',
  },
  {
    key: 'disc_10_proshop',
    shortLabel: '10% SHOP',
    label: '10% Off Pro Shop',
    type: 'discount',
    points: 0,
    odds: '10%',
    weight: 10.0,
    fill: '#1e293b',
    text: '#bae6fd',
    discountCode: 'SPIN10SHOP',
    note: 'Show code SPIN10SHOP in the Pro Shop today',
  },
  {
    key: 'pts_50',
    shortLabel: '+50 PTS',
    label: '+50 PTS',
    type: 'points',
    points: 50,
    odds: '8%',
    weight: 8.0,
    fill: '#065f46',
    text: '#a7f3d0',
    note: 'Enough for an Early Win barista coffee!',
  },
  {
    key: 'disc_10_range',
    shortLabel: '10% BAY',
    label: '10% Off Range Bay',
    type: 'discount',
    points: 0,
    odds: '4%',
    weight: 4.0,
    fill: '#0f172a',
    text: '#fde68a',
    discountCode: 'SPIN10BAY',
    note: 'Show code SPIN10BAY at Northwick Park reception',
  },
  {
    key: 'balls_25',
    shortLabel: '25 BALLS',
    label: '25 Free Range Balls',
    type: 'voucher',
    points: 0,
    odds: '2.5%',
    weight: 2.5,
    fill: '#059669',
    text: '#ffffff',
    note: 'Instant QR voucher scannable at reception',
  },
  {
    key: 'pts_100_jackpot',
    shortLabel: '100 PTS ★',
    label: 'JACKPOT +100 PTS',
    type: 'points',
    points: 100,
    odds: '1.5%',
    weight: 1.5,
    fill: '#d97706',
    text: '#fffbeb',
    note: 'Jackpot loyalty boost added straight to your balance!',
  },
];

export function getLondonDateStr(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function getLondonYesterdayDateStr(): string {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return getLondonDateStr(d);
}

function getCacheKey(userId: string): string {
  return `playgolf.daily_spin_v1_${userId}`;
}

function readCachedSpin(userId: string): DailySpinRecord | null {
  try {
    const raw = localStorage.getItem(getCacheKey(userId));
    if (!raw) return null;
    return JSON.parse(raw) as DailySpinRecord;
  } catch {
    return null;
  }
}

function writeCachedSpin(userId: string, record: DailySpinRecord): void {
  try {
    localStorage.setItem(getCacheKey(userId), JSON.stringify(record));
    window.dispatchEvent(new Event('playgolf-daily-spin-updated'));
  } catch {
    /* ignore storage errors */
  }
}

export function hasSpunTodayLocally(userId: string): boolean {
  const cached = readCachedSpin(userId);
  if (!cached) return false;
  return cached.spin_date === getLondonDateStr();
}

export function getPrizeIndexByKey(key: string): number {
  const idx = SPIN_PRIZES.findIndex((p) => p.key === key);
  return idx >= 0 ? idx : 0;
}

export function getPrizeByKey(key: string): SpinPrizeDef {
  return SPIN_PRIZES[getPrizeIndexByKey(key)];
}

export function getCountdownHMSLondon(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? now.getHours());
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? now.getMinutes());
    const second = Number(parts.find((p) => p.type === 'second')?.value ?? now.getSeconds());
    const secsLeft = Math.max(0, 24 * 60 * 60 - (hour * 3600 + minute * 60 + second));
    const h = Math.floor(secsLeft / 3600);
    const m = Math.floor((secsLeft % 3600) / 60);
    const s = secsLeft % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  } catch {
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    const secsLeft = Math.max(0, Math.floor((end.getTime() - now.getTime()) / 1000));
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(Math.floor(secsLeft / 3600))}:${pad(Math.floor((secsLeft % 3600) / 60))}:${pad(secsLeft % 60)}`;
  }
}

export function getCountdownToLondonMidnight(now: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? now.getHours());
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? now.getMinutes());
    const minsLeft = Math.max(0, 24 * 60 - (hour * 60 + minute));
    const h = Math.floor(minsLeft / 60);
    const m = minsLeft % 60;
    return `${h}h ${m}m`;
  } catch {
    const end = new Date(now);
    end.setHours(23, 59, 59, 999);
    const minsLeft = Math.max(0, Math.floor((end.getTime() - now.getTime()) / 60000));
    return `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m`;
  }
}

export async function fetchDailySpinStatus(userId: string): Promise<DailySpinStatus> {
  const today = getLondonDateStr();
  const yesterday = getLondonYesterdayDateStr();

  try {
    const { data, error } = await supabase
      .from('daily_spins')
      .select('*')
      .eq('user_id', userId)
      .order('spin_date', { ascending: false })
      .limit(1);

    if (!error && Array.isArray(data)) {
      const latest = (data[0] || null) as DailySpinRecord | null;
      if (latest) {
        writeCachedSpin(userId, latest);
        const latestDate = String(latest.spin_date).slice(0, 10);
        if (latestDate === today) {
          return {
            todaySpin: { ...latest, spin_date: latestDate },
            streakCount: Number(latest.streak_count) || 1,
            hasSpunToday: true,
          };
        }
        return {
          todaySpin: null,
          streakCount: latestDate === yesterday ? Number(latest.streak_count) || 1 : 0,
          hasSpunToday: false,
        };
      }
      return { todaySpin: null, streakCount: 0, hasSpunToday: false };
    }
  } catch {
    /* fallback to local cache below */
  }

  const cached = readCachedSpin(userId);
  if (!cached) {
    return { todaySpin: null, streakCount: 0, hasSpunToday: false };
  }
  const cachedDate = String(cached.spin_date).slice(0, 10);
  if (cachedDate === today) {
    return {
      todaySpin: { ...cached, spin_date: cachedDate },
      streakCount: Number(cached.streak_count) || 1,
      hasSpunToday: true,
    };
  }
  return {
    todaySpin: null,
    streakCount: cachedDate === yesterday ? Number(cached.streak_count) || 1 : 0,
    hasSpunToday: false,
  };
}

function drawLocalFallbackPrize(): SpinPrizeDef {
  const r = Math.random() * 100;
  let acc = 0;
  for (const p of SPIN_PRIZES) {
    acc += p.weight;
    if (r < acc) return p;
  }
  return SPIN_PRIZES[0];
}

export async function claimDailySpin(user: User): Promise<DailySpinClaimResult> {
  const today = getLondonDateStr();
  const yesterday = getLondonYesterdayDateStr();

  try {
    const { data, error } = await supabase.rpc('rpc_claim_daily_spin');
    if (!error && data && (data as any).spin) {
      const res = data as DailySpinClaimResult;
      const spin: DailySpinRecord = {
        ...res.spin,
        spin_date: String(res.spin.spin_date || today).slice(0, 10),
      };
      writeCachedSpin(user.id, spin);
      return {
        already_spun: Boolean(res.already_spun),
        spin,
        new_points: typeof res.new_points === 'number' ? res.new_points : user.points ?? 0,
        tier: res.tier || user.tier,
      };
    }
    // Surface explicit auth/suspension messages
    if (error?.message && /suspended|authentication required/i.test(error.message)) {
      throw new Error(error.message);
    }
  } catch (err: any) {
    if (err?.message && /suspended|authentication required/i.test(err.message)) {
      throw err;
    }
    /* offline / RPC unavailable fallback below */
  }

  // Graceful local fallback (1 spin per day) so demo mode & offline preview never break
  const cached = readCachedSpin(user.id);
  const currentPts = user.points ?? user.points_balance ?? 0;
  if (cached && String(cached.spin_date).slice(0, 10) === today) {
    return {
      already_spun: true,
      spin: cached,
      new_points: currentPts,
      tier: user.tier,
      local_fallback: true,
    };
  }

  const prevStreak =
    cached && String(cached.spin_date).slice(0, 10) === yesterday
      ? Number(cached.streak_count) || 1
      : 0;
  const nextStreak = prevStreak + 1;
  const prize = drawLocalFallbackPrize();
  const streakBonus = nextStreak % 7 === 0 ? 50 : 0;
  const totalPts = prize.points + streakBonus;
  const newPts = currentPts + totalPts;
  const newTier: 'Silver' | 'Gold' | 'Platinum' =
    newPts >= 20000 ? 'Platinum' : newPts >= 10000 ? 'Gold' : user.tier;

  const localSpin: DailySpinRecord = {
    id: `local_spin_${Date.now()}`,
    user_id: user.id,
    spin_date: today,
    prize_key: prize.key,
    prize_label: prize.label,
    prize_type: prize.type,
    points_awarded: prize.points,
    streak_bonus_points: streakBonus,
    voucher_code: prize.type === 'voucher' ? `QR_REDEEM_${secureRandomHex(5)}` : null,
    discount_code: prize.discountCode || null,
    streak_count: nextStreak,
    created_at: new Date().toISOString(),
  };
  writeCachedSpin(user.id, localSpin);

  return {
    already_spun: false,
    spin: localSpin,
    new_points: newPts,
    tier: newTier,
    local_fallback: true,
  };
}
