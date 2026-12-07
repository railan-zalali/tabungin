// Query database untuk autentikasi pengguna — auth via Supabase Auth (aman)
// Catatan: Password hashing lokal (SHA-256 + static salt) dan session cache
// custom telah dihapus. Sesi JWT ditangani langsung oleh Supabase Auth di SecureStore,
// dan penghapusan akun dijalankan oleh Edge Function `delete-account` (P0-SEC-03).
import * as SecureStore from 'expo-secure-store';
import {
    getSupabaseUnavailableMessage,
    isSupabaseConfigured,
    supabase,
} from '../lib/supabase';
import { clearAllData } from './schema';

const LEGACY_SECURE_SESSION_KEY = 'tabungin_session_v2';

/**
 * Hapus Akun User secara aman via Edge Function `delete-account`.
 * - Tidak pernah menjalankan `.delete().neq(...)` langsung pada tabel bersama.
 * - Melempar error bila offline / server gagal sehingga pemanggil dapat
 *   memberi tahu user tanpa mengosongkan state lokal secara diam-diam.
 */
export async function deleteUserAccount(): Promise<void> {
    if (!isSupabaseConfigured) {
        throw new Error(getSupabaseUnavailableMessage('Hapus akun'));
    }

    const { error } = await supabase.functions.invoke('delete-account');
    if (error) {
        throw new Error(
            error.message || 'Gagal menghapus akun di server. Pastikan perangkat terhubung ke internet.',
        );
    }

    await clearAllData();
    await clearSession();
    await supabase.auth.signOut().catch(() => undefined);
}

export async function clearSession(): Promise<void> {
    await SecureStore.deleteItemAsync(LEGACY_SECURE_SESSION_KEY).catch(() => undefined);
}
