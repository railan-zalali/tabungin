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
import { Colors as BaseColors } from '../constants/colors';

const FALLBACK_ACCENT = BaseColors.primary;

const progress = makeMutable(1);
/** Warna asal & tujuan transisi sebagai SharedValue agar aman dibaca di worklet UI thread. */
const fromColor = makeMutable('');
const toColor = makeMutable('');

/** Dipanggil saat warna aksen tema berubah; memicu transisi hanya saat warna berganti. */
export function driveAccentTransition(color: string, duration = 420): void {
    if (!color) return;

    if (toColor.value === '') {
        // Render pertama belum ada warna sebelumnya — seed nilai awal tanpa animasi.
        fromColor.value = color;
        toColor.value = color;
        progress.value = 1;
        return;
    }

    if (toColor.value === color) return;

    fromColor.value = toColor.value;
    toColor.value = color;
    progress.value = 0;
    progress.value = withTiming(1, { duration });
}

/**
 * Warna aksen yang sedang bertransisi. Hanya panggil dari dalam
 * useAnimatedStyle/worklet.
 */
export function interpolateAccent(): string {
    'worklet';
    const start = fromColor.value || FALLBACK_ACCENT;
    const end = toColor.value || FALLBACK_ACCENT;
    return interpolateColor(progress.value, [0, 1], [start, end]);
}