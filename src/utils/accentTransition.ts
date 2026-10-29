// Transisi warna aksen saat ganti profil (Konsep C §C.1.4).
//
// Warna primary di theme adalah string biasa, jadi tidak bisa dianimasikan
// langsung. Yang bisa: satu shared value di level modul yang menginterpolasi
// dari warna profil lama ke warna profil baru; komponen yang mau ikut bergerak
// membacanya lewat useAnimatedStyle + interpolateAccent().
//
// Dipakai di ScreenShell (aura latar) supaya transisi terasa di seluruh layar
// tanpa harus menganimasikan tiap style yang memuat colors.primary.
import { interpolateColor, makeMutable, withTiming } from 'react-native-reanimated';

const progress = makeMutable(1);

/** Warna asal & tujuan transisi yang sedang berjalan. */
let fromColor = '#0EAD69';
let toColor = '#0EAD69';

/** Dipanggil dari useTheme() setiap render; memicu transisi hanya saat warna berubah. */
export function driveAccentTransition(color: string, duration = 420): void {
    if (toColor === '') {
        // Render pertama belum ada warna sebelumnya — tidak ada yang perlu
        // dianimasikan, basta seed nilai awal.
        fromColor = color;
        toColor = color;
        progress.value = 1;
        return;
    }

    if (toColor === color) return;

    fromColor = toColor;
    toColor = color;
    progress.value = 0;
    progress.value = withTiming(1, { duration });
}

/**
 * Warna aksen yang sedang bertransisi. Hanya panggil dari dalam
 * useAnimatedStyle/worklet.
 */
export function interpolateAccent(): string {
    'worklet';
    return interpolateColor(progress.value, [0, 1], [fromColor, toColor]);
}