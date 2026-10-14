-- Accept wallet invite / QR bearer join (WAL-2, RLS 42501).
--
-- Masalah: policy INSERT/UPDATE `wallet_members` hanya mengizinkan pemilik
-- atau anggota aktif — sehingga alur gabung via QR (bukan pemilik, belum
-- anggota) SELALU gagal dengan 42501, baik lewat insert langsung maupun
-- aktivasi baris `pending`. Membuat policy longgar ("siapa pun boleh
-- insert") akan membuka penyalahgunaan.
--
-- Solusi: RPC SECURITY DEFINER yang memvalidasi di dalam fungsi — penelepon
-- hanya bisa menambahkan/mengaktifkan DIRINYA SENDIRI (email dari JWT,
-- bukan dari parameter). QR bersifat bearer: siapa pun pemegang link yang
-- login boleh gabung sebagai editor; undangan email yang sudah punya baris
-- `pending` diaktifkan.
CREATE OR REPLACE FUNCTION public.accept_wallet_invite(p_wallet_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email text := lower(auth.jwt() ->> 'email');
    v_now bigint := (EXTRACT(EPOCH FROM NOW()) * 1000)::bigint;
    v_member public.wallet_members%ROWTYPE;
BEGIN
    IF v_email IS NULL THEN
        RAISE EXCEPTION 'not_authenticated';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM public.wallets WHERE id = p_wallet_id) THEN
        RAISE EXCEPTION 'wallet_not_found';
    END IF;

    SELECT * INTO v_member
    FROM public.wallet_members
    WHERE wallet_id = p_wallet_id AND lower(user_email) = v_email;

    IF FOUND THEN
        IF v_member.status = 'active' THEN
            RETURN jsonb_build_object('alreadyMember', true, 'member', row_to_json(v_member));
        END IF;
        UPDATE public.wallet_members
        SET status = 'active', updated_at = v_now
        WHERE id = v_member.id
        RETURNING * INTO v_member;
        RETURN jsonb_build_object('alreadyMember', false, 'member', row_to_json(v_member));
    END IF;

    INSERT INTO public.wallet_members (wallet_id, user_email, role, status, created_at, updated_at)
    VALUES (p_wallet_id, v_email, 'editor', 'active', v_now, v_now)
    RETURNING * INTO v_member;
    RETURN jsonb_build_object('alreadyMember', false, 'member', row_to_json(v_member));
END;
$$;

GRANT EXECUTE ON FUNCTION public.accept_wallet_invite(uuid) TO authenticated;
