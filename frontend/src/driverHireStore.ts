import { supabase } from './supabase';
import { getCachedUser, secureRandomHex } from './supabaseService';

export const DRIVER_HIRE_FEE_GBP = 5;
export const DRIVER_DEPOSIT_GBP = 20;

export type DriverPaymentMethod = 'card' | 'cash';
export type DriverDepositStatus = 'out' | 'returned';

export interface DriverHireLog {
  id: string;
  guest_name: string;
  bay_number: string;
  quantity: number;
  hire_fee_gbp: number; // quantity * £5
  deposit_gbp: number; // quantity * £20
  payment_method: DriverPaymentMethod;
  deposit_status: DriverDepositStatus;
  notes?: string;
  logged_by: string;
  date_str: string; // YYYY-MM-DD (Europe/London)
  time_str: string; // HH:MM (Europe/London)
  created_at: string;
  returned_at?: string;
  returned_by?: string;
}

const STORAGE_KEY = 'playgolf.driver_hires_v1';

export function getLondonDateStrForHire(d: Date | string = new Date()): string {
  try {
    const dt = typeof d === 'string' ? new Date(d) : d;
    if (isNaN(dt.getTime())) return new Date().toISOString().slice(0, 10);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(dt);
  } catch {
    const dt = typeof d === 'string' ? new Date(d) : d;
    return isNaN(dt.getTime()) ? new Date().toISOString().slice(0, 10) : dt.toISOString().slice(0, 10);
  }
}

export function getLondonTimeStrForHire(d: Date | string = new Date()): string {
  try {
    const dt = typeof d === 'string' ? new Date(d) : d;
    if (isNaN(dt.getTime())) return '--:--';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/London',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(dt);
  } catch {
    return '--:--';
  }
}

function emitDriverHiresUpdated() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('playgolf-driver-hires-updated'));
  }
}

export function getStoredDriverHires(): DriverHireLog[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveStoredDriverHires(logs: DriverHireLog[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(logs));
    emitDriverHiresUpdated();
  } catch {
    /* ignore storage errors */
  }
}

export async function logDriverHire(params: {
  guestName?: string;
  bayNumber?: string;
  quantity?: number;
  paymentMethod?: DriverPaymentMethod;
  notes?: string;
  staffName?: string;
}): Promise<DriverHireLog> {
  const now = new Date();
  const nowIso = now.toISOString();
  const qty = Math.max(1, Math.min(20, Math.round(Number(params.quantity) || 1)));
  const cleanGuest = (params.guestName || '').replace(/[<>]/g, '').trim() || 'Walk-In Golfer';
  const cleanBay = (params.bayNumber || '').replace(/[<>]/g, '').trim();
  const cleanNotes = (params.notes || '').replace(/[<>]/g, '').trim();
  const method: DriverPaymentMethod = params.paymentMethod === 'cash' ? 'cash' : 'card';
  const staff =
    (params.staffName || '').trim() ||
    getCachedUser()?.name ||
    'Reception Desk';

  const entry: DriverHireLog = {
    id: `dh_${Date.now()}_${secureRandomHex(3)}`,
    guest_name: cleanGuest,
    bay_number: cleanBay,
    quantity: qty,
    hire_fee_gbp: qty * DRIVER_HIRE_FEE_GBP,
    deposit_gbp: qty * DRIVER_DEPOSIT_GBP,
    payment_method: method,
    deposit_status: 'out',
    notes: cleanNotes || undefined,
    logged_by: staff,
    date_str: getLondonDateStrForHire(now),
    time_str: getLondonTimeStrForHire(now),
    created_at: nowIso,
  };

  const updated = [entry, ...getStoredDriverHires()];
  saveStoredDriverHires(updated);

  // Persist to live Supabase cloud (`security_audit_logs` admin-only RLS table) so all reception/manager devices sync
  try {
    await supabase.from('security_audit_logs').insert({
      event_type: 'DRIVER_HIRE_LOG',
      severity: 'info',
      actor_id: staff,
      target_user_id: cleanGuest,
      details: `Driver hire (${qty}x) — £${entry.hire_fee_gbp} hire + £${entry.deposit_gbp} deposit${cleanBay ? ` • ${cleanBay}` : ''}`,
      metadata: entry,
      created_at: nowIso,
    });
  } catch {
    /* local cache remains intact if offline */
  }

  return entry;
}

export async function markDriverHireReturned(
  hireId: string,
  staffName?: string
): Promise<DriverHireLog | null> {
  const now = new Date();
  const nowIso = now.toISOString();
  const staff = (staffName || '').trim() || getCachedUser()?.name || 'Reception Desk';

  const existing = getStoredDriverHires();
  let updatedItem: DriverHireLog | null = null;
  const nextList = existing.map((item) => {
    if (item.id === hireId) {
      updatedItem = {
        ...item,
        deposit_status: 'returned',
        returned_at: nowIso,
        returned_by: staff,
      };
      return updatedItem;
    }
    return item;
  });

  if (updatedItem) {
    saveStoredDriverHires(nextList);
  }

  try {
    await supabase.from('security_audit_logs').insert({
      event_type: 'DRIVER_HIRE_RETURN',
      severity: 'info',
      actor_id: staff,
      target_user_id: hireId,
      details: `Driver returned & £20 security deposit refunded (${hireId})`,
      metadata: {
        hire_id: hireId,
        returned_at: nowIso,
        returned_by: staff,
      },
      created_at: nowIso,
    });
  } catch {
    /* local cache remains intact if offline */
  }

  return updatedItem;
}

export async function syncDriverHiresFromSupabase(): Promise<DriverHireLog[]> {
  try {
    const { data, error } = await supabase
      .from('security_audit_logs')
      .select('*')
      .in('event_type', ['DRIVER_HIRE_LOG', 'DRIVER_HIRE_RETURN'])
      .order('created_at', { ascending: false })
      .limit(1500);

    if (error || !Array.isArray(data)) {
      return getStoredDriverHires();
    }

    const returnByHireId = new Map<string, { returned_at: string; returned_by: string }>();
    for (const row of data) {
      if (row.event_type === 'DRIVER_HIRE_RETURN') {
        const hid = String(row.metadata?.hire_id || row.target_user_id || '').trim();
        if (hid && !returnByHireId.has(hid)) {
          returnByHireId.set(hid, {
            returned_at: row.metadata?.returned_at || row.created_at,
            returned_by: row.metadata?.returned_by || row.actor_id || 'Reception Desk',
          });
        }
      }
    }

    const mergedById = new Map<string, DriverHireLog>();

    // Keep local entries first so any unsynced offline log isn't lost
    for (const loc of getStoredDriverHires()) {
      const ret = returnByHireId.get(loc.id);
      mergedById.set(
        loc.id,
        ret
          ? {
              ...loc,
              deposit_status: 'returned',
              returned_at: ret.returned_at,
              returned_by: ret.returned_by,
            }
          : loc
      );
    }

    for (const row of data) {
      if (row.event_type !== 'DRIVER_HIRE_LOG') continue;
      const meta = (row.metadata && typeof row.metadata === 'object' ? row.metadata : {}) as Partial<DriverHireLog>;
      const id = String(meta.id || `dh_sb_${row.id}`);
      const qty = Math.max(1, Number(meta.quantity) || 1);
      const createdIso = String(meta.created_at || row.created_at || new Date().toISOString());
      const ret = returnByHireId.get(id);
      const prev = mergedById.get(id);

      const item: DriverHireLog = {
        id,
        guest_name: String(meta.guest_name || row.target_user_id || 'Walk-In Golfer'),
        bay_number: String(meta.bay_number || ''),
        quantity: qty,
        hire_fee_gbp: typeof meta.hire_fee_gbp === 'number' ? meta.hire_fee_gbp : qty * DRIVER_HIRE_FEE_GBP,
        deposit_gbp: typeof meta.deposit_gbp === 'number' ? meta.deposit_gbp : qty * DRIVER_DEPOSIT_GBP,
        payment_method: meta.payment_method === 'cash' ? 'cash' : 'card',
        deposit_status:
          ret || meta.deposit_status === 'returned' || prev?.deposit_status === 'returned'
            ? 'returned'
            : 'out',
        notes: meta.notes ? String(meta.notes) : undefined,
        logged_by: String(meta.logged_by || row.actor_id || 'Reception Desk'),
        date_str: String(meta.date_str || getLondonDateStrForHire(createdIso)),
        time_str: String(meta.time_str || getLondonTimeStrForHire(createdIso)),
        created_at: createdIso,
        returned_at: ret?.returned_at || meta.returned_at || prev?.returned_at,
        returned_by: ret?.returned_by || meta.returned_by || prev?.returned_by,
      };

      mergedById.set(id, item);
    }

    const sorted = Array.from(mergedById.values()).sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    saveStoredDriverHires(sorted);
    return sorted;
  } catch {
    return getStoredDriverHires();
  }
}
