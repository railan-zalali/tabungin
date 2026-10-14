// Test parser hasil RPC accept_wallet_invite (WAL-2).
//
// Alasan dipisah murni: join via QR gagal 42501 bila insert/update langsung
// (RLS hanya untuk pemilik/anggota aktif), sehingga client memakai RPC.
// Logika respons-nya harus teruji tanpa memanggil Supabase.
import { parseAcceptInviteResult } from '../../src/database/walletSharingService';

const member = {
    id: 'm1',
    wallet_id: 'w1',
    user_email: 'budi@mail.com',
    role: 'editor',
    status: 'active',
    created_at: 1,
    updated_at: 1,
};

describe('parseAcceptInviteResult', () => {
    it('menerima join baru', () => {
        expect(parseAcceptInviteResult({ alreadyMember: false, member })).toEqual({
            alreadyMember: false,
            member,
        });
    });

    it('menerima status sudah-anggota', () => {
        expect(parseAcceptInviteResult({ alreadyMember: true, member }).alreadyMember).toBe(true);
    });

    it('menolak payload kosong/rusak dengan pesan Indonesia', () => {
        expect(() => parseAcceptInviteResult(null)).toThrow('Gagal memuat status anggota dompet.');
        expect(() => parseAcceptInviteResult({})).toThrow('Gagal memuat status anggota dompet.');
        expect(() => parseAcceptInviteResult({ alreadyMember: false })).toThrow(
            'Gagal memuat status anggota dompet.'
        );
    });
});
