// Util kontras WCAG untuk warna dinamis (profil bisa mengganti primary).
//
// `pickOnColor(bg)`: pilih putih atau teks-gelap — mana yang mencapai
// kontras WCAG AA (≥ 4.5) di atas `bg`. Dipakai theme untuk `onPrimary`
// sehingga tombol primer tetap terbaca apa pun warna profilnya.
function hexToRgbLocal(hex: string): { r: number; g: number; b: number } {
    const normalized = hex.replace('#', '');
    const safeHex =
        normalized.length === 3
            ? normalized
                  .split('')
                  .map((char) => char + char)
                  .join('')
            : normalized;
    const value = parseInt(safeHex, 16);
    return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

function luminance(hex: string): number {
    const { r, g, b } = hexToRgbLocal(hex);
    const channel = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** Rasio kontras WCAG 2.1 antara dua hex (1..21). */
export function contrastRatio(hexA: string, hexB: string): number {
    const l1 = luminance(hexA);
    const l2 = luminance(hexB);
    const hi = Math.max(l1, l2);
    const lo = Math.min(l1, l2);
    return (hi + 0.05) / (lo + 0.05);
}

/** Putih untuk kontras, teks-gelap untuk kontras — konsisten dua mode. */
export const ON_DARK_TEXT = '#0D1813';
export const ON_LIGHT_TEXT = '#FFFFFF';

/**
 * Pilih warna konten yang terbaca di atas `bg`. Ambang AA 4.5; bila putih
 * gagal, pakai teks gelap (selalu ≥ 4.5 untuk hijau brand & palet profil).
 */
export function pickOnColor(bg: string): string {
    return contrastRatio(bg, ON_LIGHT_TEXT) >= 4.5 ? ON_LIGHT_TEXT : ON_DARK_TEXT;
}
