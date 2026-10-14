// Transisi warna aksen saat ganti profil (Konsep C §C.1.4).
//
// Warna primary di theme adalah string biasa, jadi tidak bisa dianimasikan
// langsung. Yang bisa: shared value di level modul yang menginterpolasi
// dari warna profil lama ke warna profil baru; komponen yang mau ikut bergerak
// membacanya lewat useAnimatedStyle + interpolateAccent().
//
// Dipakai di ScreenShell (aura latar) supaya transisi terasa di seluruh layar
// tanpa harus menganimasikan tiap style yang memuat colors.primary.
//
// PENTING (regresi crash Android, Okt 2026): warna asal/tujuan WAJIB shared
// value (`makeMutable`), BUKAN `let` modul biasa. Worklet
// `interpolateAccent()` dieksekusi di UI thread, dan variabel `let` biasa
// tidak tersinkron ke sana — UI selalu melihat nilai awal `''` sehingga
// `interpolateColor` melempar `[Reanimated] Invalid color value: ""` di
// layar pertama (Onboarding). Shared value tersinkron otomatis.
import { interpolateColor, makeMutable, withTiming } from 'react-native-reanimated';
import { Colors } from '../constants/colors';

/** Warna valid sebelum drive pertama — menjamin interpolateColor tak pernah dapat string kosong. */
const FALLBACK: string = Colors.primary;

const progress = makeMutable(1);
/** Warna asal & tujuan transisi yang sedang berjalan (shared → live di UI thread). */
const fromColor = makeMutable(FALLBACK);
const toColor = makeMutable(FALLBACK);

/** True setelah drive pertama (seed instan, tanpa animasi). Hanya dibaca di JS thread. */
let seeded = false;

/** Dipanggil dari useTheme() setiap render; memicu transisi hanya saat warna berubah. */
export function driveAccentTransition(color: string, duration = 420): void {
    if (!color) return;
    if (!seeded) {
        // Render pertama belum ada warna sebelumnya — tidak ada yang perlu
        // dianimasikan, langsung seed nilai awal.
        seeded = true;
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
    return interpolateColor(progress.value, [0, 1], [fromColor.value, toColor.value]);
}

/** Introspeksi untuk test (JS thread saja). */
export function getAccentState(): { from: string; to: string; progress: number; seeded: boolean } {
    return { from: fromColor.value, to: toColor.value, progress: progress.value, seeded };
}

/** Reset untuk test agar tiap case mulai dari kondisi awal. */
export function resetAccentState(): void {
    seeded = false;
    fromColor.value = FALLBACK;
    toColor.value = FALLBACK;
    progress.value = 1;
}
