-- Tabungin v4.0 Schema Parity & Hardening Migration (Fase 0 / P0-DAT-01)
--
-- Seluruh perubahan bersifat additive (nullable / ber-default) dan idempotent
-- sehingga aman dijalankan berulang dan backward-compatible dengan klien v3.

-- ============================================================================
-- 1. ADDITIVE COLUMNS ON CORE TABLES
-- ============================================================================

-- 1a. public.transactions: receipt_id, source, to_wallet_id
ALTER TABLE IF EXISTS public.transactions
  ADD COLUMN IF NOT EXISTS receipt_id TEXT;

ALTER TABLE IF EXISTS public.transactions
  ADD COLUMN IF NOT EXISTS source TEXT DEFAULT 'manual';

ALTER TABLE IF EXISTS public.transactions
  ADD COLUMN IF NOT EXISTS to_wallet_id UUID REFERENCES public.wallets(id) ON DELETE SET NULL;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'transactions'
  ) AND NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.transactions'::regclass
      AND contype = 'c'
      AND conname = 'transactions_source_check'
  ) THEN
    ALTER TABLE public.transactions
      ADD CONSTRAINT transactions_source_check
      CHECK (source IS NULL OR source IN ('manual', 'ocr', 'recurring', 'import'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_transactions_source ON public.transactions(source);
CREATE INDEX IF NOT EXISTS idx_transactions_receipt_id ON public.transactions(receipt_id);
CREATE INDEX IF NOT EXISTS idx_transactions_to_wallet_id ON public.transactions(to_wallet_id);

-- 1b. public.budgets: wallet_id (untuk Shared Budget)
ALTER TABLE IF EXISTS public.budgets
  ADD COLUMN IF NOT EXISTS wallet_id UUID REFERENCES public.wallets(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_budgets_wallet_id ON public.budgets(wallet_id);

-- 1c. public.saving_logs: actor_name (untuk kolaborasi Shared Goal)
ALTER TABLE IF EXISTS public.saving_logs
  ADD COLUMN IF NOT EXISTS actor_name TEXT;

-- ============================================================================
-- 2. SOFT-DELETE TOMBSTONE (deleted_at BIGINT) ON ALL SYNCED TABLES
-- ============================================================================

ALTER TABLE IF EXISTS public.profiles              ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.wallets               ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.transactions          ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.wallet_members        ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.saving_goals          ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.saving_logs           ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.wallet_goals_shared   ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.sharing_activity_log  ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.budgets               ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.debts                 ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.debt_payments         ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.receipts              ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.recurring_transactions ADD COLUMN IF NOT EXISTS deleted_at BIGINT;
ALTER TABLE IF EXISTS public.transaction_categories ADD COLUMN IF NOT EXISTS deleted_at BIGINT;

-- ============================================================================
-- 3. WALLET INVITES TABLE (MENUTUP CELAH SELF-JOIN UUID)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.wallet_invites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token TEXT NOT NULL UNIQUE,
  wallet_id UUID NOT NULL REFERENCES public.wallets(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'editor' CHECK (role IN ('editor', 'viewer')),
  expires_at BIGINT NOT NULL,
  max_uses INTEGER NOT NULL DEFAULT 1 CHECK (max_uses > 0),
  used_count INTEGER NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL DEFAULT (FLOOR(EXTRACT(EPOCH FROM NOW()) * 1000))::BIGINT,
  revoked_at BIGINT
);

CREATE INDEX IF NOT EXISTS idx_wallet_invites_wallet ON public.wallet_invites(wallet_id);
CREATE INDEX IF NOT EXISTS idx_wallet_invites_token ON public.wallet_invites(token);

ALTER TABLE public.wallet_invites ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "wallet_owners_manage_invites" ON public.wallet_invites;
CREATE POLICY "wallet_owners_manage_invites" ON public.wallet_invites
  FOR ALL
  USING (
    created_by = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.wallets w
      JOIN public.profiles p ON p.id = w.profile_id
      WHERE w.id = wallet_invites.wallet_id
        AND p.user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.wallet_members wm
      WHERE wm.wallet_id = wallet_invites.wallet_id
        AND lower(wm.user_email) = lower(auth.email())
        AND wm.role = 'owner'
        AND wm.status = 'active'
    )
  )
  WITH CHECK (
    created_by = auth.uid()
    AND (
      EXISTS (
        SELECT 1
        FROM public.wallets w
        JOIN public.profiles p ON p.id = w.profile_id
        WHERE w.id = wallet_invites.wallet_id
          AND p.user_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1
        FROM public.wallet_members wm
        WHERE wm.wallet_id = wallet_invites.wallet_id
          AND lower(wm.user_email) = lower(auth.email())
          AND wm.role = 'owner'
          AND wm.status = 'active'
      )
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.wallet_invites TO authenticated;

-- ============================================================================
-- 4. RPC: redeem_wallet_invite(p_token TEXT)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.redeem_wallet_invite(p_token TEXT)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT := lower(trim(COALESCE(auth.email(), '')));
  v_now BIGINT := (FLOOR(EXTRACT(EPOCH FROM NOW()) * 1000))::BIGINT;
  v_invite public.wallet_invites%ROWTYPE;
  v_existing_member RECORD;
  v_member_id UUID;
BEGIN
  IF v_uid IS NULL OR v_email = '' THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk menukar undangan dompet.';
  END IF;

  IF p_token IS NULL OR trim(p_token) = '' THEN
    RAISE EXCEPTION 'Token undangan tidak valid.';
  END IF;

  SELECT *
  INTO v_invite
  FROM public.wallet_invites
  WHERE token = trim(p_token)
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Undangan dompet tidak ditemukan.';
  END IF;

  IF v_invite.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'Undangan dompet telah dicabut.';
  END IF;

  IF v_invite.expires_at <= v_now THEN
    RAISE EXCEPTION 'Undangan dompet telah kedaluwarsa.';
  END IF;

  -- Cek apakah user sudah tergabung di dompet ini
  SELECT id, status, role
  INTO v_existing_member
  FROM public.wallet_members
  WHERE wallet_id = v_invite.wallet_id
    AND lower(user_email) = v_email
  LIMIT 1;

  IF FOUND AND v_existing_member.status = 'active' THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_member', true,
      'wallet_id', v_invite.wallet_id,
      'member_id', v_existing_member.id,
      'role', v_existing_member.role
    )::JSON;
  END IF;

  IF v_invite.used_count >= v_invite.max_uses THEN
    RAISE EXCEPTION 'Batas penggunaan undangan dompet telah tercapai.';
  END IF;

  IF FOUND THEN
    UPDATE public.wallet_members
    SET
      status = 'active',
      role = v_invite.role,
      updated_at = v_now
    WHERE id = v_existing_member.id
    RETURNING id INTO v_member_id;
  ELSE
    v_member_id := gen_random_uuid();
    INSERT INTO public.wallet_members (
      id,
      wallet_id,
      user_email,
      role,
      status,
      created_at,
      updated_at,
      sync_status
    )
    VALUES (
      v_member_id,
      v_invite.wallet_id,
      v_email,
      v_invite.role,
      'active',
      v_now,
      v_now,
      'synced'
    );
  END IF;

  UPDATE public.wallet_invites
  SET used_count = used_count + 1
  WHERE id = v_invite.id;

  RETURN jsonb_build_object(
    'success', true,
    'already_member', false,
    'wallet_id', v_invite.wallet_id,
    'member_id', v_member_id,
    'role', v_invite.role
  )::JSON;
END;
$$;

REVOKE ALL ON FUNCTION public.redeem_wallet_invite(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_wallet_invite(TEXT) TO authenticated;
