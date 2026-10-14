// Bahasa haptic terpusat (Konsep C §C.1.2).
//
// Selain menyederhanakan call site, ini adalah satu-satunya tempat yang
// menghormati setelan "Getar" di tema. Sebelumnya 11 dari 14 pemanggilan
// Haptics.* mengabaikan hapticEnabled, jadi user yang mematikan getar tetap
// mendapat getaran.
import * as Haptics from 'expo-haptics';
import { useThemeStore } from '../store/useThemeStore';

function enabled(): boolean {
    return useThemeStore.getState().hapticEnabled;
}

export const HapticPattern = {
    /** Aksi berhasil: simpan transaksi, target tercapai. */
    success: () => {
        if (enabled()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    },
    /** Perhatian tanpa konfirmasi: data destruktif, mendekati batas anggaran. */
    warning: () => {
        if (enabled()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    },
    /** Validasi gagal. */
    error: () => {
        if (enabled()) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    },
    /** Tap biasa: tombol, tab. */
    tap: () => {
        if (enabled()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    },
    /** Perubahan nilai: slider nominal, pilih chip. */
    selection: () => {
        if (enabled()) Haptics.selectionAsync();
    },
    /** Aksi destruktif: swipe-to-delete, hapus. */
    heavyTap: () => {
        if (enabled()) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    },
};