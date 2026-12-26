-- ===============================================================
-- PlayGolf Club App — Production Hardened Supabase Schema & Security Script
-- Paste and run this script in your Supabase SQL Editor:
-- https://supabase.com/dashboard/project/_/sql/new
-- ===============================================================

-- 0. Cost & DoS Protection: Statement Timeouts for Client Roles
ALTER ROLE anon SET statement_timeout = '5s';
ALTER ROLE authenticated SET statement_timeout = '8s';

-- 1. Create Profiles Table (Members & Admins) with Strict Constraints
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL CHECK (char_length(name) <= 120),
  phone TEXT,
  role TEXT DEFAULT 'member' CHECK (role IN ('member', 'staff', 'admin')),
  member_id TEXT UNIQUE NOT NULL,
  tier TEXT DEFAULT 'Silver' CHECK (tier IN ('Silver', 'Gold', 'Platinum')),
  points INT DEFAULT 250 CHECK (points >= 0 AND points <= 500000),
  points_ytd INT DEFAULT 250 CHECK (points_ytd >= 0 AND points_ytd <= 1000000),
  qr_token TEXT,
  suspended BOOLEAN DEFAULT false,
  last_checkin_at TIMESTAMPTZ,
  terms_accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS suspended BOOLEAN DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_checkin_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS marketing_opt_in_at TIMESTAMPTZ;

-- 2. Security Audit Logs Table (Immutable Anomaly & Abuse Tracking)
CREATE TABLE IF NOT EXISTS public.security_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'warning' CHECK (severity IN ('info', 'warning', 'critical')),
  actor_id TEXT,
  target_user_id TEXT,
  details TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.security_audit_logs ENABLE ROW LEVEL SECURITY;

-- 3. Helper Function: Check if Current Caller is Verified Admin/Staff
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
DECLARE
  v_role TEXT;
  v_email TEXT;
  v_jwt_email TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN FALSE;
  END IF;

  v_jwt_email := LOWER(COALESCE(auth.jwt()->>'email', ''));
  IF v_jwt_email IN ('jaybhoslay@gmail.com', 'help@contact.playgolfapp.co.uk') THEN
    RETURN TRUE;
  END IF;

  SELECT role, LOWER(email) INTO v_role, v_email
  FROM public.profiles
  WHERE id::text = auth.uid()::text;

  RETURN (
    v_role IN ('admin', 'staff')
    OR v_email IN ('jaybhoslay@gmail.com', 'help@contact.playgolfapp.co.uk')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

-- 4. Helper Function: Block Disposable / Bot Email Domains (Sybil Protection)
CREATE OR REPLACE FUNCTION public.is_disposable_email(p_email TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  v_domain TEXT;
BEGIN
  v_domain := LOWER(trim(split_part(COALESCE(p_email, ''), '@', 2)));
  RETURN v_domain IN (
    'mailinator.com', '10minutemail.com', 'tempmail.com', 'guerrillamail.com',
    'yopmail.com', 'trashmail.com', 'sharklasers.com', 'fakeinbox.com',
    'getnada.com', 'maildrop.cc', 'temp-mail.org', 'throwawaymail.com',
    'dispostable.com', 'mailnesia.com', 'mohmal.com', 'tempail.com'
  );
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- 5. Anti-Tampering Trigger on Profiles (Blocks DevTools Point/Role/Tier Escalation)
CREATE OR REPLACE FUNCTION public.enforce_profile_security_guardrails()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF public.is_disposable_email(NEW.email) THEN
      RAISE EXCEPTION 'Registration with temporary or disposable email domains is not permitted.';
    END IF;

    IF current_setting('app.trusted_rpc', true) IS DISTINCT FROM 'true' AND NOT public.is_admin() THEN
      IF LOWER(NEW.email) IN ('jaybhoslay@gmail.com', 'help@contact.playgolfapp.co.uk') THEN
        NEW.role := 'admin';
      ELSE
        NEW.role := 'member';
      END IF;
      NEW.points := LEAST(GREATEST(COALESCE(NEW.points, 250), 0), 250);
      NEW.points_ytd := LEAST(GREATEST(COALESCE(NEW.points_ytd, 250), 0), 250);
      NEW.tier := 'Silver';
      NEW.suspended := false;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF current_setting('app.trusted_rpc', true) IS DISTINCT FROM 'true' AND NOT public.is_admin() THEN
      -- 1. Never allow role, suspension, tier, or member_id tampering via client UPDATE
      IF NEW.role IS DISTINCT FROM OLD.role THEN
        INSERT INTO public.security_audit_logs (event_type, severity, actor_id, target_user_id, details)
        VALUES (
          'CLIENT_TAMPER_BLOCKED',
          'critical',
          COALESCE(auth.uid()::text, 'anon'),
          OLD.id::text,
          format('Blocked unauthorized role modification (%s -> %s)', OLD.role, NEW.role)
        );
        NEW.role := OLD.role;
      END IF;

      IF NEW.tier IS DISTINCT FROM OLD.tier THEN
        INSERT INTO public.security_audit_logs (event_type, severity, actor_id, target_user_id, details)
        VALUES (
          'CLIENT_TAMPER_BLOCKED',
          'warning',
          COALESCE(auth.uid()::text, 'anon'),
          OLD.id::text,
          format('Blocked unauthorized client tier modification (%s -> %s)', OLD.tier, NEW.tier)
        );
        NEW.tier := OLD.tier;
      END IF;

      -- 2. Never allow non-admin clients to mint points on their own profile
      IF COALESCE(NEW.points, 0) > COALESCE(OLD.points, 0) OR COALESCE(NEW.points_ytd, 0) > COALESCE(OLD.points_ytd, 0) THEN
        INSERT INTO public.security_audit_logs (event_type, severity, actor_id, target_user_id, details)
        VALUES (
          'CLIENT_TAMPER_BLOCKED',
          'critical',
          COALESCE(auth.uid()::text, 'anon'),
          OLD.id::text,
          format('Blocked unauthorized client point increase (%s -> %s)', OLD.points, NEW.points)
        );
        RAISE EXCEPTION 'Security guardrail: Loyalty points can only be credited by Club Reception or verified club check-in.';
      END IF;

      NEW.suspended := OLD.suspended;
      NEW.member_id := OLD.member_id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_enforce_profile_security ON public.profiles;
CREATE TRIGGER trg_enforce_profile_security
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_security_guardrails();

-- Strict Scoped RLS on Profiles (No public/anon PII dump!)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public profiles read access" ON public.profiles;
DROP POLICY IF EXISTS "Scoped profiles read access" ON public.profiles;
CREATE POLICY "Scoped profiles read access" ON public.profiles
  FOR SELECT USING (auth.uid()::text = id::text OR public.is_admin());

DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;
CREATE POLICY "Users can insert their own profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND (auth.uid()::text = id::text OR public.is_admin()));

DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;
CREATE POLICY "Users can update their own profile" ON public.profiles
  FOR UPDATE USING (auth.uid()::text = id::text OR public.is_admin())
  WITH CHECK (auth.uid()::text = id::text OR public.is_admin());


-- 6. Create Bookings Table (Course, Minigolf, Darts, Coaching) with Capacity & Anti-Squatting Trigger
CREATE TABLE IF NOT EXISTS public.bookings (
  id TEXT PRIMARY KEY,
  booking_code TEXT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_member_id TEXT NOT NULL,
  member_tier TEXT DEFAULT 'Silver',
  activity_id TEXT NOT NULL,
  activity_name TEXT NOT NULL,
  date DATE NOT NULL,
  time TEXT NOT NULL,
  duration TEXT,
  party_size INT DEFAULT 1,
  bay_assignment TEXT,
  payment_status TEXT DEFAULT 'pay_at_desk' CHECK (payment_status IN ('paid', 'pay_at_desk', 'comp')),
  price TEXT,
  status TEXT DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'completed', 'cancelled', 'no-show')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  checked_in_at TIMESTAMPTZ
);

ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS member_tier TEXT DEFAULT 'Silver';
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS duration TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS party_size INT DEFAULT 1;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS bay_assignment TEXT;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'pay_at_desk';
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS price TEXT;

CREATE OR REPLACE FUNCTION public.enforce_booking_rate_limit()
RETURNS TRIGGER AS $$
DECLARE
  v_same_day_count INT;
  v_upcoming_count INT;
  v_slot_count INT;
  v_slot_capacity INT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Force Pay at Reception for all member self-bookings
    IF NOT public.is_admin() THEN
      NEW.payment_status := 'pay_at_desk';
      NEW.status := 'confirmed';
    END IF;

    -- Past date guard
    IF NOT public.is_admin() AND NEW.date < CURRENT_DATE THEN
      RAISE EXCEPTION 'Bookings cannot be created for past dates.';
    END IF;

    -- Slot capacity check across all members
    v_slot_capacity := CASE
      WHEN NEW.activity_id = 'darts-interactive' THEN 4
      WHEN NEW.activity_id = 'nine-holes' THEN 4
      WHEN NEW.activity_id = 'putt-crazy' THEN 6
      ELSE 8
    END;

    SELECT COUNT(*) INTO v_slot_count
    FROM public.bookings
    WHERE activity_id = NEW.activity_id
      AND date = NEW.date
      AND time = NEW.time
      AND status = 'confirmed'
      AND id::text <> NEW.id::text;

    IF v_slot_count >= v_slot_capacity THEN
      RAISE EXCEPTION 'Sorry, the % slot on % is now fully booked. Please select another time.', NEW.time, NEW.date;
    END IF;

    IF public.is_admin() THEN
      RETURN NEW;
    END IF;

    SELECT COUNT(*) INTO v_same_day_count
    FROM public.bookings
    WHERE user_id::text = NEW.user_id::text
      AND date = NEW.date
      AND status = 'confirmed'
      AND id::text <> NEW.id::text;

    IF v_same_day_count >= 3 THEN
      INSERT INTO public.security_audit_logs (event_type, severity, actor_id, target_user_id, details)
      VALUES ('BOOKING_RATE_LIMIT_HIT', 'warning', NEW.user_id::text, NEW.user_id::text,
              format('Member exceeded max 3 active bookings on date %s', NEW.date));
      RAISE EXCEPTION 'Booking limit reached: Maximum 3 active bookings allowed per day per member.';
    END IF;

    SELECT COUNT(*) INTO v_upcoming_count
    FROM public.bookings
    WHERE user_id::text = NEW.user_id::text
      AND date >= CURRENT_DATE
      AND status = 'confirmed'
      AND id::text <> NEW.id::text;

    IF v_upcoming_count >= 6 THEN
      RAISE EXCEPTION 'Booking limit reached: Maximum 6 active upcoming bookings allowed at a time.';
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Non-admin members can only cancel their own booking, never forge payment_status='paid' or status='completed'
    IF NOT public.is_admin() THEN
      NEW.payment_status := OLD.payment_status;
      NEW.price := OLD.price;
      NEW.user_id := OLD.user_id;
      IF NEW.status IS DISTINCT FROM OLD.status AND NEW.status <> 'cancelled' THEN
        RAISE EXCEPTION 'Only club reception staff can mark bookings completed or checked in.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_booking_rate_limit ON public.bookings;
CREATE TRIGGER trg_booking_rate_limit
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_rate_limit();

-- Privacy-safe RPC to fetch slot counts without exposing other members' booking rows
CREATE OR REPLACE FUNCTION public.rpc_get_slot_availability(p_activity_id TEXT, p_date DATE)
RETURNS TABLE(slot_time TEXT, booked_count INT) AS $$
BEGIN
  RETURN QUERY
  SELECT b.time AS slot_time, COUNT(*)::INT AS booked_count
  FROM public.bookings b
  WHERE b.activity_id = p_activity_id
    AND b.date = p_date
    AND b.status = 'confirmed'
  GROUP BY b.time;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER STABLE;

ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to bookings" ON public.bookings;
DROP POLICY IF EXISTS "Scoped read access to bookings" ON public.bookings;
CREATE POLICY "Scoped read access to bookings" ON public.bookings
  FOR SELECT USING (auth.uid()::text = user_id::text OR public.is_admin());

DROP POLICY IF EXISTS "Allow insert bookings" ON public.bookings;
CREATE POLICY "Allow insert bookings" ON public.bookings
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND (auth.uid()::text = user_id::text OR public.is_admin()));

DROP POLICY IF EXISTS "Allow update bookings" ON public.bookings;
CREATE POLICY "Allow update bookings" ON public.bookings
  FOR UPDATE USING (auth.uid()::text = user_id::text OR public.is_admin())
  WITH CHECK (auth.uid()::text = user_id::text OR public.is_admin());


-- 7. Create Rewards Table (With Full Extended Metadata Columns)
CREATE TABLE IF NOT EXISTS public.rewards (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  points_cost INT NOT NULL CHECK (points_cost > 0 AND points_cost <= 100000),
  category TEXT NOT NULL,
  image_url TEXT NOT NULL,
  active BOOLEAN DEFAULT true,
  redemption_type TEXT DEFAULT 'qr',
  discount_code TEXT,
  min_tier TEXT DEFAULT 'Silver',
  featured BOOLEAN DEFAULT false,
  stock_limit INT,
  redeemed_count INT DEFAULT 0,
  retail_value TEXT,
  validity_days INT DEFAULT 30,
  terms TEXT,
  is_early_win BOOLEAN DEFAULT false
);

ALTER TABLE public.rewards ADD COLUMN IF NOT EXISTS min_tier TEXT DEFAULT 'Silver';
ALTER TABLE public.rewards ADD COLUMN IF NOT EXISTS featured BOOLEAN DEFAULT false;
ALTER TABLE public.rewards ADD COLUMN IF NOT EXISTS stock_limit INT;
ALTER TABLE public.rewards ADD COLUMN IF NOT EXISTS redeemed_count INT DEFAULT 0;
ALTER TABLE public.rewards ADD COLUMN IF NOT EXISTS retail_value TEXT;
ALTER TABLE public.rewards ADD COLUMN IF NOT EXISTS validity_days INT DEFAULT 30;
ALTER TABLE public.rewards ADD COLUMN IF NOT EXISTS terms TEXT;
ALTER TABLE public.rewards ADD COLUMN IF NOT EXISTS is_early_win BOOLEAN DEFAULT false;

ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to rewards" ON public.rewards;
CREATE POLICY "Allow public read access to rewards" ON public.rewards
  FOR SELECT USING (active = true OR public.is_admin());

DROP POLICY IF EXISTS "Allow all management for rewards" ON public.rewards;
DROP POLICY IF EXISTS "Allow admin management for rewards" ON public.rewards;
CREATE POLICY "Allow admin management for rewards" ON public.rewards
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());


-- 8. Create Transactions Table with Strict Admin/RPC-Only Mutation
CREATE TABLE IF NOT EXISTS public.transactions (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id TEXT NOT NULL,
  type TEXT CHECK (type IN ('earn', 'redeem', 'adjust')),
  title TEXT NOT NULL,
  points INT NOT NULL CHECK (points >= 0 AND points <= 50000),
  category TEXT,
  reward_id TEXT,
  redemption_code TEXT,
  used BOOLEAN DEFAULT false,
  used_at TIMESTAMPTZ,
  by_admin BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS reward_id TEXT;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS redemption_code TEXT;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS used BOOLEAN DEFAULT false;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS used_at TIMESTAMPTZ;
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS by_admin BOOLEAN DEFAULT false;

ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read access to transactions" ON public.transactions;
CREATE POLICY "Allow read access to transactions" ON public.transactions
  FOR SELECT USING (auth.uid()::text = user_id::text OR public.is_admin());

DROP POLICY IF EXISTS "Allow insert transactions" ON public.transactions;
CREATE POLICY "Allow insert transactions" ON public.transactions
  FOR INSERT WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Allow update transactions" ON public.transactions;
CREATE POLICY "Allow update transactions" ON public.transactions
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Strict Policies for security_audit_logs
DROP POLICY IF EXISTS "Allow read security logs for admins" ON public.security_audit_logs;
CREATE POLICY "Allow read security logs for admins" ON public.security_audit_logs
  FOR SELECT USING (public.is_admin());

DROP POLICY IF EXISTS "Allow insert security logs" ON public.security_audit_logs;
CREATE POLICY "Allow insert security logs" ON public.security_audit_logs
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);


-- 9. Atomic Reward Redemption RPC (Prevents Race-Condition Double-Spend)
CREATE OR REPLACE FUNCTION public.rpc_redeem_reward(p_reward_id TEXT)
RETURNS JSONB AS $$
DECLARE
  v_user_id UUID;
  v_profile RECORD;
  v_reward RECORD;
  v_new_points INT;
  v_code TEXT;
  v_txn_id TEXT;
  v_recent_redeem TIMESTAMPTZ;
  v_tier_rank INT;
  v_req_rank INT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to redeem rewards.';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id::text = v_user_id::text
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member profile not found.';
  END IF;

  IF COALESCE(v_profile.suspended, false) THEN
    RAISE EXCEPTION 'Account is suspended. Please contact club reception.';
  END IF;

  SELECT MAX(created_at) INTO v_recent_redeem
  FROM public.transactions
  WHERE user_id::text = v_user_id::text AND type = 'redeem';

  IF v_recent_redeem IS NOT NULL AND (NOW() - v_recent_redeem) < INTERVAL '5 seconds' THEN
    RAISE EXCEPTION 'Please wait a few seconds before redeeming another reward.';
  END IF;

  SELECT * INTO v_reward
  FROM public.rewards
  WHERE id::text = p_reward_id::text AND active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected reward is no longer active or available.';
  END IF;

  -- Tier requirement check
  v_tier_rank := CASE v_profile.tier WHEN 'Platinum' THEN 3 WHEN 'Gold' THEN 2 ELSE 1 END;
  v_req_rank := CASE COALESCE(v_reward.min_tier, 'Silver') WHEN 'Platinum' THEN 3 WHEN 'Gold' THEN 2 ELSE 1 END;
  IF v_tier_rank < v_req_rank THEN
    RAISE EXCEPTION 'This reward requires % Tier membership.', v_reward.min_tier;
  END IF;

  -- Stock limit check
  IF v_reward.stock_limit IS NOT NULL AND COALESCE(v_reward.redeemed_count, 0) >= v_reward.stock_limit THEN
    RAISE EXCEPTION 'Sorry, this reward is currently out of stock.';
  END IF;

  IF COALESCE(v_profile.points, 0) < v_reward.points_cost THEN
    RAISE EXCEPTION 'Insufficient points. You need % PTS.', v_reward.points_cost;
  END IF;

  v_new_points := v_profile.points - v_reward.points_cost;
  v_code := CASE
    WHEN COALESCE(v_reward.redemption_type, 'qr') = 'qr'
      THEN 'QR_REDEEM_' || UPPER(encode(gen_random_bytes(5), 'hex'))
    ELSE COALESCE(v_reward.discount_code, 'PLAYGOLF20')
  END;

  UPDATE public.profiles
  SET points = v_new_points
  WHERE id::text = v_user_id::text;

  UPDATE public.rewards
  SET redeemed_count = COALESCE(redeemed_count, 0) + 1
  WHERE id::text = v_reward.id::text;

  INSERT INTO public.transactions (
    user_id, type, title, points, reward_id, redemption_code, used, created_at
  ) VALUES (
    v_user_id::text,
    'redeem',
    'Redeemed: ' || v_reward.title,
    v_reward.points_cost,
    v_reward.id::text,
    v_code,
    COALESCE(v_reward.redemption_type, 'qr') = 'discount',
    NOW()
  ) RETURNING id::text INTO v_txn_id;

  RETURN jsonb_build_object(
    'redemption_id', v_txn_id,
    'redemption_type', COALESCE(v_reward.redemption_type, 'qr'),
    'discount_code', v_reward.discount_code,
    'qr_code_token', CASE WHEN COALESCE(v_reward.redemption_type, 'qr') = 'qr' THEN v_code ELSE NULL END,
    'remaining_points', v_new_points
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- 10. Hardened Automatic User Profile Trigger Function
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_clean_email TEXT;
  v_member_id TEXT;
BEGIN
  v_clean_email := LOWER(trim(new.email));
  IF public.is_disposable_email(v_clean_email) THEN
    RAISE EXCEPTION 'Registration with disposable email addresses is blocked.';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);
  v_member_id := COALESCE(new.raw_user_meta_data->>'member_id', 'PG-' || floor(100000 + random() * 900000)::text);

  INSERT INTO public.profiles (id, email, name, phone, member_id, role, tier, points, points_ytd, qr_token, terms_accepted_at)
  VALUES (
    new.id,
    v_clean_email,
    COALESCE(new.raw_user_meta_data->>'name', split_part(v_clean_email, '@', 1)),
    NULLIF(trim(COALESCE(new.raw_user_meta_data->>'phone', '')), ''),
    v_member_id,
    CASE WHEN v_clean_email IN ('jaybhoslay@gmail.com', 'help@contact.playgolfapp.co.uk') THEN 'admin' ELSE 'member' END,
    'Silver',
    250,
    250,
    'QR_MEMBER_' || UPPER(encode(gen_random_bytes(5), 'hex')),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    role = CASE
      WHEN EXCLUDED.email IN ('jaybhoslay@gmail.com', 'help@contact.playgolfapp.co.uk') THEN 'admin'
      ELSE public.profiles.role
    END;

  INSERT INTO public.transactions (user_id, type, title, points, created_at)
  SELECT new.id::text, 'earn', 'Welcome Bonus — Joined PlayGolf Club', 250, NOW()
  WHERE NOT EXISTS (
    SELECT 1 FROM public.transactions t
    WHERE t.user_id::text = new.id::text AND t.title LIKE 'Welcome Bonus%'
  );

  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- 11. Lock Down Legacy 'users' and 'reward_redemptions' Tables (Scoped RLS Only)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users') THEN
    EXECUTE 'ALTER TABLE public.users ENABLE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS "Allow read access to users" ON public.users';
    EXECUTE 'CREATE POLICY "Allow read access to users" ON public.users FOR SELECT USING (auth.uid()::text = id::text OR public.is_admin())';

    EXECUTE 'DROP POLICY IF EXISTS "Allow insert own user" ON public.users';
    EXECUTE 'CREATE POLICY "Allow insert own user" ON public.users FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND (auth.uid()::text = id::text OR public.is_admin()))';

    EXECUTE 'DROP POLICY IF EXISTS "Allow update own user" ON public.users';
    EXECUTE 'CREATE POLICY "Allow update own user" ON public.users FOR UPDATE USING (auth.uid()::text = id::text OR public.is_admin()) WITH CHECK (auth.uid()::text = id::text OR public.is_admin())';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'reward_redemptions') THEN
    EXECUTE 'ALTER TABLE public.reward_redemptions ENABLE ROW LEVEL SECURITY';

    EXECUTE 'DROP POLICY IF EXISTS "Allow read reward_redemptions" ON public.reward_redemptions';
    EXECUTE 'CREATE POLICY "Allow read reward_redemptions" ON public.reward_redemptions FOR SELECT USING (auth.uid()::text = user_id::text OR public.is_admin())';

    EXECUTE 'DROP POLICY IF EXISTS "Allow insert reward_redemptions" ON public.reward_redemptions';
    EXECUTE 'CREATE POLICY "Allow insert reward_redemptions" ON public.reward_redemptions FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND (auth.uid()::text = user_id::text OR public.is_admin()))';

    EXECUTE 'DROP POLICY IF EXISTS "Allow update reward_redemptions" ON public.reward_redemptions';
    EXECUTE 'CREATE POLICY "Allow update reward_redemptions" ON public.reward_redemptions FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin())';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.enforce_users_table_security_guardrails()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF current_setting('app.trusted_rpc', true) IS DISTINCT FROM 'true' AND NOT public.is_admin() THEN
      IF LOWER(COALESCE(NEW.email, '')) IN ('jaybhoslay@gmail.com', 'help@contact.playgolfapp.co.uk') THEN
        NEW.role := 'admin';
      ELSE
        NEW.role := 'user';
      END IF;
      NEW.points_balance := LEAST(GREATEST(COALESCE(NEW.points_balance, 250), 0), 250);
      NEW.lifetime_points := LEAST(GREATEST(COALESCE(NEW.lifetime_points, 250), 0), 250);
      NEW.tier := 'Silver';
      NEW.suspended := false;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF current_setting('app.trusted_rpc', true) IS DISTINCT FROM 'true' AND NOT public.is_admin() THEN
      NEW.role := OLD.role;
      NEW.tier := OLD.tier;
      NEW.suspended := OLD.suspended;
      NEW.member_id := OLD.member_id;
      IF COALESCE(NEW.points_balance, 0) > COALESCE(OLD.points_balance, 0) THEN
        RAISE EXCEPTION 'Security guardrail: Loyalty points can only be credited by Club Reception.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users') THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_enforce_users_security ON public.users';
    EXECUTE 'CREATE TRIGGER trg_enforce_users_security BEFORE INSERT OR UPDATE ON public.users FOR EACH ROW EXECUTE FUNCTION public.enforce_users_table_security_guardrails()';
  END IF;
END $$;


-- 12. Push Notifications & Subscriptions Tables (Strictly Scoped RLS)
CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  category TEXT DEFAULT 'offer' CHECK (category IN ('points', 'booking', 'reward', 'offer', 'security')),
  title TEXT NOT NULL CHECK (char_length(title) <= 140),
  body TEXT NOT NULL CHECK (char_length(body) <= 500),
  action_url TEXT DEFAULT '/dashboard',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read notifications for target user or broadcast" ON public.notifications;
CREATE POLICY "Allow read notifications for target user or broadcast" ON public.notifications
  FOR SELECT USING (
    auth.uid() IS NOT NULL AND (
      user_id IS NULL
      OR user_id IN ('ALL', 'TIER_VIP')
      OR auth.uid()::text = user_id::text
      OR public.is_admin()
    )
  );

DROP POLICY IF EXISTS "Allow insert notifications" ON public.notifications;
CREATE POLICY "Allow insert notifications" ON public.notifications
  FOR INSERT WITH CHECK (
    public.is_admin()
    OR (auth.uid() IS NOT NULL AND auth.uid()::text = user_id::text)
  );

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  user_id TEXT PRIMARY KEY,
  endpoint TEXT NOT NULL,
  user_agent TEXT,
  prefs JSONB DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow user manage own push subscription" ON public.push_subscriptions;
CREATE POLICY "Allow user manage own push subscription" ON public.push_subscriptions
  FOR ALL USING (auth.uid()::text = user_id::text OR public.is_admin())
  WITH CHECK (auth.uid()::text = user_id::text OR public.is_admin());


-- 13. Daily Offers & Claims Tables (Multi-Device Sync Between Admin Studio, Members & Reception)
CREATE TABLE IF NOT EXISTS public.daily_offers (
  id TEXT PRIMARY KEY,
  day_of_week INT UNIQUE NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  day_label TEXT NOT NULL,
  badge TEXT NOT NULL,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL,
  description TEXT NOT NULL,
  perk_highlight TEXT NOT NULL,
  discount_code TEXT,
  redemption_type TEXT DEFAULT 'qr' CHECK (redemption_type IN ('qr', 'code')),
  bonus_points INT DEFAULT 0,
  valid_hours TEXT NOT NULL,
  image_url TEXT NOT NULL,
  accent_color TEXT DEFAULT '#047857',
  active BOOLEAN DEFAULT true,
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.daily_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read daily_offers" ON public.daily_offers;
CREATE POLICY "Allow read daily_offers" ON public.daily_offers
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow admin manage daily_offers" ON public.daily_offers;
CREATE POLICY "Allow admin manage daily_offers" ON public.daily_offers
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE TABLE IF NOT EXISTS public.daily_offer_claims (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  offer_id TEXT NOT NULL,
  offer_title TEXT NOT NULL,
  day_of_week INT NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_member_id TEXT NOT NULL,
  claim_date DATE NOT NULL DEFAULT CURRENT_DATE,
  pass_code TEXT NOT NULL,
  fulfilled BOOLEAN DEFAULT false,
  fulfilled_at TIMESTAMPTZ,
  claimed_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE (user_id, offer_id, claim_date)
);

ALTER TABLE public.daily_offer_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read own or admin daily_offer_claims" ON public.daily_offer_claims;
CREATE POLICY "Allow read own or admin daily_offer_claims" ON public.daily_offer_claims
  FOR SELECT USING (auth.uid()::text = user_id::text OR public.is_admin());

DROP POLICY IF EXISTS "Allow member insert own daily_offer_claims" ON public.daily_offer_claims;
CREATE POLICY "Allow member insert own daily_offer_claims" ON public.daily_offer_claims
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND auth.uid()::text = user_id::text);

DROP POLICY IF EXISTS "Allow admin update daily_offer_claims" ON public.daily_offer_claims;
CREATE POLICY "Allow admin update daily_offer_claims" ON public.daily_offer_claims
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());


-- 14. Cross-Device Member Referrals Table & RPC
CREATE TABLE IF NOT EXISTS public.referrals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_user_id TEXT NOT NULL,
  referrer_code TEXT NOT NULL,
  referrer_member_id TEXT,
  referred_email TEXT UNIQUE NOT NULL,
  referred_user_id TEXT,
  referred_name TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'verified')),
  points_awarded INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  verified_at TIMESTAMPTZ
);

ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read referrals for participant or admin" ON public.referrals;
CREATE POLICY "Allow read referrals for participant or admin" ON public.referrals
  FOR SELECT USING (
    auth.uid()::text = referrer_user_id::text
    OR auth.uid()::text = referred_user_id::text
    OR public.is_admin()
  );

DROP POLICY IF EXISTS "Allow insert referrals for authenticated" ON public.referrals;
CREATE POLICY "Allow insert referrals for authenticated" ON public.referrals
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Allow admin update referrals" ON public.referrals;
CREATE POLICY "Allow admin update referrals" ON public.referrals
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

-- Privacy-safe RPC to register a referral code at signup without exposing profiles table
CREATE OR REPLACE FUNCTION public.rpc_register_referral(p_referral_code TEXT)
RETURNS JSONB AS $$
DECLARE
  v_caller_id UUID;
  v_caller_profile RECORD;
  v_clean_code TEXT;
  v_suffix TEXT;
  v_referrer RECORD;
BEGIN
  v_caller_id := auth.uid();
  IF v_caller_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  END IF;

  v_clean_code := UPPER(trim(COALESCE(p_referral_code, '')));
  IF v_clean_code = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'empty_code');
  END IF;

  SELECT * INTO v_caller_profile FROM public.profiles WHERE id = v_caller_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'caller_not_found');
  END IF;

  v_suffix := regexp_replace(v_clean_code, '^PGREF-', '');

  SELECT * INTO v_referrer
  FROM public.profiles
  WHERE id <> v_caller_id
    AND (
      UPPER(replace(member_id, 'PG-', '')) = v_suffix
      OR UPPER(member_id) = v_clean_code
      OR UPPER(substr(replace(id::text, '-', ''), 1, 6)) = v_suffix
    )
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_code');
  END IF;

  INSERT INTO public.referrals (
    referrer_user_id, referrer_code, referrer_member_id, referred_email, referred_user_id, referred_name, status
  ) VALUES (
    v_referrer.id::text,
    'PGREF-' || UPPER(replace(v_referrer.member_id, 'PG-', '')),
    v_referrer.member_id,
    LOWER(v_caller_profile.email),
    v_caller_id::text,
    v_caller_profile.name,
    'pending'
  )
  ON CONFLICT (referred_email) DO NOTHING;

  RETURN jsonb_build_object('ok', true, 'referrer_member_id', v_referrer.member_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- 15. Membership Tier Upgrade Requests ("Pay at Reception" Workflow)
CREATE TABLE IF NOT EXISTS public.tier_upgrade_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL,
  user_name TEXT NOT NULL,
  user_email TEXT NOT NULL,
  user_member_id TEXT NOT NULL,
  current_tier TEXT NOT NULL,
  requested_tier TEXT NOT NULL CHECK (requested_tier IN ('Silver', 'Gold', 'Platinum')),
  price_gbp NUMERIC(10, 2) NOT NULL CHECK (price_gbp >= 0),
  bonus_points INT NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'pending_reception' CHECK (status IN ('pending_reception', 'approved', 'cancelled')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  approved_at TIMESTAMPTZ
);

ALTER TABLE public.tier_upgrade_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read own or admin tier_upgrade_requests" ON public.tier_upgrade_requests;
CREATE POLICY "Allow read own or admin tier_upgrade_requests" ON public.tier_upgrade_requests
  FOR SELECT USING (auth.uid()::text = user_id::text OR public.is_admin());

DROP POLICY IF EXISTS "Allow member insert tier_upgrade_requests" ON public.tier_upgrade_requests;
CREATE POLICY "Allow member insert tier_upgrade_requests" ON public.tier_upgrade_requests
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND auth.uid()::text = user_id::text
    AND status = 'pending_reception'
  );

DROP POLICY IF EXISTS "Allow update tier_upgrade_requests" ON public.tier_upgrade_requests;
CREATE POLICY "Allow update tier_upgrade_requests" ON public.tier_upgrade_requests
  FOR UPDATE USING (
    public.is_admin()
    OR (auth.uid()::text = user_id::text AND status = 'pending_reception')
  )
  WITH CHECK (
    public.is_admin()
    OR (auth.uid()::text = user_id::text AND status = 'cancelled')
  );


-- 16. Help & Support Inquiries Table
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT UNIQUE NOT NULL,
  user_id TEXT,
  name TEXT NOT NULL CHECK (char_length(name) <= 120),
  email TEXT NOT NULL CHECK (char_length(email) <= 180),
  member_id TEXT,
  topic TEXT NOT NULL CHECK (char_length(topic) <= 120),
  message TEXT NOT NULL CHECK (char_length(message) <= 4000),
  status TEXT DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow read own or admin support_tickets" ON public.support_tickets;
CREATE POLICY "Allow read own or admin support_tickets" ON public.support_tickets
  FOR SELECT USING (auth.uid()::text = user_id::text OR public.is_admin());

DROP POLICY IF EXISTS "Allow insert support_tickets" ON public.support_tickets;
CREATE POLICY "Allow insert support_tickets" ON public.support_tickets
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "Allow admin update support_tickets" ON public.support_tickets;
CREATE POLICY "Allow admin update support_tickets" ON public.support_tickets
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());


-- 17. UK GDPR Self-Service Account Deletion RPC
CREATE OR REPLACE FUNCTION public.rpc_delete_own_account()
RETURNS JSONB AS $$
DECLARE
  v_uid UUID;
  v_email TEXT;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required to delete your account.';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);

  SELECT LOWER(email) INTO v_email FROM public.profiles WHERE id = v_uid;

  DELETE FROM public.daily_offer_claims WHERE user_id::text = v_uid::text;
  DELETE FROM public.tier_upgrade_requests WHERE user_id::text = v_uid::text;
  DELETE FROM public.support_tickets WHERE user_id::text = v_uid::text;
  DELETE FROM public.referrals WHERE referrer_user_id::text = v_uid::text OR referred_user_id::text = v_uid::text OR LOWER(referred_email) = COALESCE(v_email, '');
  DELETE FROM public.push_subscriptions WHERE user_id::text = v_uid::text;
  DELETE FROM public.notifications WHERE user_id::text = v_uid::text;
  DELETE FROM public.bookings WHERE user_id::text = v_uid::text;
  DELETE FROM public.transactions WHERE user_id::text = v_uid::text;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'reward_redemptions') THEN
    EXECUTE 'DELETE FROM public.reward_redemptions WHERE user_id::text = $1' USING v_uid::text;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'users') THEN
    EXECUTE 'DELETE FROM public.users WHERE id::text = $1' USING v_uid::text;
  END IF;

  DELETE FROM public.profiles WHERE id = v_uid;
  DELETE FROM auth.users WHERE id = v_uid;

  RETURN jsonb_build_object('ok', true);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- 18. Backfill & Ensure Admin Roles for Official Owner & Staff Accounts
INSERT INTO public.profiles (id, email, name, member_id, role, tier, points, points_ytd, qr_token, created_at)
SELECT
  au.id,
  LOWER(trim(au.email)),
  COALESCE(au.raw_user_meta_data->>'name', split_part(au.email, '@', 1)),
  COALESCE(au.raw_user_meta_data->>'member_id', 'PG-' || UPPER(substr(replace(au.id::text, '-', ''), 1, 6))),
  CASE WHEN LOWER(trim(au.email)) IN ('jaybhoslay@gmail.com', 'help@contact.playgolfapp.co.uk') THEN 'admin' ELSE 'member' END,
  'Silver',
  250,
  250,
  'QR_MEMBER_' || UPPER(substr(md5(au.id::text), 1, 8)),
  COALESCE(au.created_at, NOW())
FROM auth.users au
WHERE au.email IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id::text = au.id::text OR LOWER(p.email) = LOWER(trim(au.email))
  )
ON CONFLICT DO NOTHING;

-- Promote official owner & reception emails to admin role & demote deprecated jay@gmail.com if present
DO $$
BEGIN
  PERFORM set_config('app.trusted_rpc', 'true', true);
  UPDATE public.profiles
  SET role = 'admin'
  WHERE LOWER(email) IN ('jaybhoslay@gmail.com', 'help@contact.playgolfapp.co.uk');

  UPDATE public.profiles
  SET role = 'member'
  WHERE LOWER(email) = 'jay@gmail.com';
END $$;


-- 18b. Public Storage Bucket for Fast CDN-Cached Reward Images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('reward-images', 'reward-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
ON CONFLICT (id) DO UPDATE SET public = true;

DROP POLICY IF EXISTS "Public read reward-images" ON storage.objects;
CREATE POLICY "Public read reward-images" ON storage.objects
  FOR SELECT TO anon, authenticated USING (bucket_id = 'reward-images');

DROP POLICY IF EXISTS "Admins insert reward-images" ON storage.objects;
CREATE POLICY "Admins insert reward-images" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'reward-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins update reward-images" ON storage.objects;
CREATE POLICY "Admins update reward-images" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'reward-images' AND public.is_admin())
  WITH CHECK (bucket_id = 'reward-images' AND public.is_admin());

DROP POLICY IF EXISTS "Admins delete reward-images" ON storage.objects;
CREATE POLICY "Admins delete reward-images" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'reward-images' AND public.is_admin());

-- Enforce NOT NULL & UNIQUE constraints across all QR token / pass columns
ALTER TABLE public.profiles ALTER COLUMN qr_token SET DEFAULT ('QR_MEMBER_' || UPPER(encode(gen_random_bytes(5), 'hex')));
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_qr_token_unique ON public.profiles(qr_token);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_booking_code_unique ON public.bookings(booking_code);
CREATE UNIQUE INDEX IF NOT EXISTS idx_daily_offer_claims_pass_code_unique ON public.daily_offer_claims(pass_code);
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_qr_redemption_unique ON public.transactions(redemption_code) WHERE redemption_code LIKE 'QR_REDEEM_%';

-- 19. Performance & Cost Optimization Indexes
CREATE INDEX IF NOT EXISTS idx_notifications_created ON public.notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_member_id ON public.profiles(member_id);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_bookings_date_status ON public.bookings(date, status);
CREATE INDEX IF NOT EXISTS idx_bookings_activity_date_time ON public.bookings(activity_id, date, time, status);
CREATE INDEX IF NOT EXISTS idx_bookings_user_date ON public.bookings(user_id, date);
CREATE INDEX IF NOT EXISTS idx_transactions_user_created ON public.transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_type_created ON public.transactions(type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_redemption_code ON public.transactions(redemption_code);
CREATE INDEX IF NOT EXISTS idx_security_logs_created ON public.security_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_daily_offer_claims_date ON public.daily_offer_claims(claim_date, user_id);
CREATE INDEX IF NOT EXISTS idx_tier_upgrade_requests_status ON public.tier_upgrade_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_tickets_created ON public.support_tickets(created_at DESC);

-- 20. Admin Email Alerts (pg_net Webhooks for New Sign-Ups & Critical Security + Client Error Logs)
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

CREATE TABLE IF NOT EXISTS public.client_error_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint TEXT NOT NULL,
  message TEXT NOT NULL CHECK (char_length(message) <= 1000),
  stack TEXT,
  page_url TEXT,
  user_agent TEXT,
  user_id TEXT,
  user_email TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.client_error_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read client_error_logs" ON public.client_error_logs;
CREATE POLICY "Admins read client_error_logs" ON public.client_error_logs
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Anyone can insert client_error_logs" ON public.client_error_logs;
CREATE POLICY "Anyone can insert client_error_logs" ON public.client_error_logs
  FOR INSERT TO anon, authenticated WITH CHECK (char_length(message) > 0);

CREATE INDEX IF NOT EXISTS idx_client_error_logs_created ON public.client_error_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_error_logs_fingerprint ON public.client_error_logs(fingerprint, created_at DESC);

-- 21. Daily Spin Wheel (1 Free Spin / Day UK Time + 7-Day Streak Bonus)
CREATE TABLE IF NOT EXISTS public.daily_spins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  spin_date DATE NOT NULL,
  prize_key TEXT NOT NULL,
  prize_label TEXT NOT NULL,
  prize_type TEXT NOT NULL CHECK (prize_type IN ('points', 'voucher', 'discount')),
  points_awarded INT NOT NULL DEFAULT 0,
  streak_bonus_points INT NOT NULL DEFAULT 0,
  voucher_code TEXT,
  discount_code TEXT,
  streak_count INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT daily_spins_user_day_unique UNIQUE (user_id, spin_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_spins_user_date
  ON public.daily_spins (user_id, spin_date DESC);

ALTER TABLE public.daily_spins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Members read own daily spins" ON public.daily_spins;
CREATE POLICY "Members read own daily spins" ON public.daily_spins
  FOR SELECT USING ((SELECT auth.uid())::text = user_id OR public.is_admin());

CREATE OR REPLACE FUNCTION public.rpc_claim_daily_spin()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_user_id UUID;
  v_profile RECORD;
  v_today DATE;
  v_existing RECORD;
  v_prev_streak INT;
  v_streak INT;
  v_roll DOUBLE PRECISION;
  v_prize_key TEXT;
  v_prize_label TEXT;
  v_prize_type TEXT;
  v_points INT := 0;
  v_voucher_code TEXT := NULL;
  v_discount_code TEXT := NULL;
  v_streak_bonus INT := 0;
  v_total_pts INT := 0;
  v_new_points INT;
  v_new_ytd INT;
  v_new_tier TEXT;
  v_inserted RECORD;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to spin the Daily Wheel.';
  END IF;

  PERFORM set_config('app.trusted_rpc', 'true', true);

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id::text = v_user_id::text
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member profile not found.';
  END IF;

  IF COALESCE(v_profile.suspended, false) THEN
    RAISE EXCEPTION 'Account is suspended. Please contact club reception.';
  END IF;

  v_today := (NOW() AT TIME ZONE 'Europe/London')::date;

  SELECT * INTO v_existing
  FROM public.daily_spins
  WHERE user_id = v_user_id::text AND spin_date = v_today;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'already_spun', true,
      'spin', to_jsonb(v_existing),
      'new_points', COALESCE(v_profile.points, 0),
      'tier', COALESCE(v_profile.tier, 'Silver')
    );
  END IF;

  SELECT streak_count INTO v_prev_streak
  FROM public.daily_spins
  WHERE user_id = v_user_id::text AND spin_date = (v_today - 1);

  IF v_prev_streak IS NOT NULL THEN
    v_streak := v_prev_streak + 1;
  ELSE
    v_streak := 1;
  END IF;

  v_roll := random() * 100.0;
  IF v_roll < 32.0 THEN
    v_prize_key := 'pts_10';
    v_prize_label := '+10 PTS';
    v_prize_type := 'points';
    v_points := 10;
  ELSIF v_roll < 58.0 THEN
    v_prize_key := 'pts_20';
    v_prize_label := '+20 PTS';
    v_prize_type := 'points';
    v_points := 20;
  ELSIF v_roll < 74.0 THEN
    v_prize_key := 'pts_35';
    v_prize_label := '+35 PTS';
    v_prize_type := 'points';
    v_points := 35;
  ELSIF v_roll < 84.0 THEN
    v_prize_key := 'disc_10_proshop';
    v_prize_label := '10% Off Pro Shop';
    v_prize_type := 'discount';
    v_discount_code := 'SPIN10SHOP';
  ELSIF v_roll < 92.0 THEN
    v_prize_key := 'pts_50';
    v_prize_label := '+50 PTS';
    v_prize_type := 'points';
    v_points := 50;
  ELSIF v_roll < 96.0 THEN
    v_prize_key := 'disc_10_range';
    v_prize_label := '10% Off Range Bay';
    v_prize_type := 'discount';
    v_discount_code := 'SPIN10BAY';
  ELSIF v_roll < 98.5 THEN
    v_prize_key := 'balls_25';
    v_prize_label := '25 Free Range Balls';
    v_prize_type := 'voucher';
    v_voucher_code := 'QR_REDEEM_' || UPPER(encode(gen_random_bytes(5), 'hex'));
  ELSE
    v_prize_key := 'pts_100_jackpot';
    v_prize_label := 'JACKPOT +100 PTS';
    v_prize_type := 'points';
    v_points := 100;
  END IF;

  v_streak_bonus := CASE WHEN (v_streak % 7) = 0 THEN 50 ELSE 0 END;
  v_total_pts := v_points + v_streak_bonus;

  INSERT INTO public.daily_spins (
    user_id,
    spin_date,
    prize_key,
    prize_label,
    prize_type,
    points_awarded,
    streak_bonus_points,
    voucher_code,
    discount_code,
    streak_count,
    created_at
  ) VALUES (
    v_user_id::text,
    v_today,
    v_prize_key,
    v_prize_label,
    v_prize_type,
    v_points,
    v_streak_bonus,
    v_voucher_code,
    v_discount_code,
    v_streak,
    NOW()
  )
  RETURNING * INTO v_inserted;

  v_new_points := COALESCE(v_profile.points, 0);
  v_new_ytd := COALESCE(v_profile.points_ytd, 0);
  v_new_tier := COALESCE(v_profile.tier, 'Silver');

  IF v_total_pts > 0 THEN
    v_new_points := v_new_points + v_total_pts;
    v_new_ytd := v_new_ytd + v_total_pts;
    IF v_new_points >= 20000 THEN
      v_new_tier := 'Platinum';
    ELSIF v_new_points >= 10000 AND v_new_tier <> 'Platinum' THEN
      v_new_tier := 'Gold';
    END IF;

    UPDATE public.profiles
    SET
      points = v_new_points,
      points_ytd = v_new_ytd,
      tier = v_new_tier
    WHERE id::text = v_user_id::text;

    INSERT INTO public.transactions (
      user_id, type, title, points, created_at
    ) VALUES (
      v_user_id::text,
      'earn',
      'Daily Spin: ' || v_prize_label || CASE WHEN v_streak_bonus > 0 THEN ' (+50 7-Day Streak Bonus)' ELSE '' END,
      v_total_pts,
      NOW()
    );
  END IF;

  IF v_prize_type = 'voucher' AND v_voucher_code IS NOT NULL THEN
    INSERT INTO public.transactions (
      user_id, type, title, points, reward_id, redemption_code, used, created_at
    ) VALUES (
      v_user_id::text,
      'redeem',
      'Daily Spin Win: 25 Free Range Balls',
      0,
      'spin_balls_25',
      v_voucher_code,
      false,
      NOW()
    );
  END IF;

  RETURN jsonb_build_object(
    'already_spun', false,
    'spin', to_jsonb(v_inserted),
    'new_points', v_new_points,
    'tier', v_new_tier
  );
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_claim_daily_spin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.rpc_claim_daily_spin() TO authenticated;
