// Palet warna utama Tabungin
// Berdasarkan UI/UX Revision Plan (Tailwind-like tokens)
export const Colors = {
    // Brand anchor — Verdant Editorial (WCAG 2.1 AA+ ≥ 5.4:1)
    primary: '#047857',
    primaryDark: '#064E3B',
    primaryLight: '#D1FAE5',
    primaryBg: '#ECFDF5',

    // Premium calm neutrals
    neutral950: '#09120E',
    neutral900: '#102018',
    neutral800: '#21322A',
    neutral700: '#384A41',
    neutral600: '#4E6157',
    neutral500: '#54695E',
    neutral400: '#899B92',
    neutral300: '#C4CEC8',
    neutral200: '#DCE2DD',
    neutral100: '#F3F1EA',
    neutral50: '#FAF9F5',

    // Semantic / Status (WCAG 2.1 AA ≥ 5.0:1 on white)
    success: '#047857',
    successBg: '#D1FAE5',
    warning: '#B45309',
    warningBg: '#FEF3C7',
    danger: '#B91C1C',
    dangerBg: '#FEE2E2',
    info: '#1D4ED8',
    infoBg: '#DBEAFE',

    // Background & surface (Warm Alabaster editorial canvas)
    background: '#FAF9F5',
    backgroundAlt: '#F3F1EA',
    backgroundCanvas: '#EAE7DD',
    surface: '#FFFFFF',
    surfaceAlt: '#F8F7F2',
    surfaceElevated: '#FFFFFF',
    surfaceCard: '#FFFFFF',
    surfaceGlass: 'rgba(255,255,255,0.92)',
    surfaceInset: '#EFECE4',
    surfaceMuted: '#E5E1D8',
    /** Overlay gelap di belakang bottom sheet / modal (PRD §8.1 `glassOverlay`). */
    glassOverlay: 'rgba(6,20,14,0.55)',

    // Text hierarchy (WCAG 2.1 AA/AAA)
    textPrimary: '#102018',
    textSecondary: '#3E5248',
    textTertiary: '#54695E',
    textInverse: '#FFFFFF',
    textDisabled: '#6B7D74',

    // Border & divider
    border: '#DCE2DD',
    borderStrong: '#B8C4BC',
    divider: '#ECEAE2',

    // Overlay & transparency
    overlay: 'rgba(9, 18, 14, 0.52)',
    overlayLight: 'rgba(9, 18, 14, 0.14)',

    transparent: 'transparent',

    // Semantic surfaces
    dangerLight: '#FFD5CC',
    successLight: '#BFF0D1',
    warningLight: '#FFE0A6',
    infoLight: '#D0E2FF',

    // Legacy compatibility
    secondary: '#FF9F1C',
    secondaryLight: '#FFE8BF',

    // Dark mode tokens
    dark: {
        background: '#07110C',
        backgroundAlt: '#0C1914',
        backgroundCanvas: '#10211A',
        surface: '#10201A',
        surfaceAlt: '#152720',
        surfaceElevated: '#193028',
        surfaceCard: '#13251E',
        surfaceGlass: 'rgba(16,32,26,0.88)',
        surfaceInset: '#0A1611',
        surfaceMuted: '#173028',
        glassOverlay: 'rgba(2,10,7,0.72)',
        textPrimary: '#F3FCF7',
        textSecondary: '#A8BDB3',
        textTertiary: '#8AA397',
        textDisabled: '#6D857A',
        textInverse: '#F3FCF7',
        border: '#214239',
        borderStrong: '#2F5C4F',
        divider: '#163027',
        overlay: 'rgba(2, 6, 4, 0.76)',
        overlayLight: 'rgba(2, 6, 4, 0.32)',
        primaryLight: 'rgba(16, 185, 129, 0.24)',
        primaryBg: 'rgba(16, 185, 129, 0.16)',
        successBg: 'rgba(24, 169, 87, 0.2)',
        warningBg: 'rgba(255, 159, 28, 0.18)',
        dangerBg: 'rgba(229, 83, 61, 0.18)',
        infoBg: 'rgba(47, 128, 237, 0.18)',
    },
} as const;

// Palet pilihan warna yang disediakan ke pengguna (color picker).
// Bukan token tema — nilainya tetap di kedua mode.
export const WalletColorChoices = [
    '#16A34A',
    '#F59E0B',
    '#2563EB',
    '#7C3AED',
    '#DB2777',
    '#DC2626',
    '#4B5563',
    '#0891B2',
];

export const ProfileColorChoices = ['#16A34A', '#2563EB', '#F59E0B', '#DC2626', '#9333EA', '#0891B2'];

export const CategoryColorChoices = [
    '#FF6B6B',
    '#4ECDC4',
    '#45B7D1',
    '#96CEB4',
    '#FFEAA7',
    '#DDA0DD',
    '#98D8C8',
    '#2ECC71',
    '#F39C12',
    '#3498DB',
    '#E91E63',
    '#9B59B6',
];

// Kromatik kamera (QR scanner): scrim gelap 3-stop di atas live preview.
// Independen tema — kamera selalu butuh latar gelap agar QR kontras.
export const CameraScrim = [
    'rgba(6, 12, 20, 0.10)',
    'rgba(6, 12, 20, 0.68)',
    'rgba(6, 12, 20, 0.92)',
] as const;

// Kromatik kamera struk: juga independen tema karena selalu dirender di atas
// live preview kamera. Teks di sini sengaja putih agar tetap terbaca.
export const ReceiptCameraOverlay = {
    background: '#050807',
    scrim: 'rgba(3, 8, 6, 0.55)',
    chip: 'rgba(12, 20, 17, 0.62)',
    chipBorder: 'rgba(255, 255, 255, 0.14)',
    text: 'rgba(255, 255, 255, 0.86)',
    textMuted: 'rgba(255, 255, 255, 0.78)',
    label: 'rgba(255, 255, 255, 0.84)',
    shutterFill: 'rgba(255, 255, 255, 0.16)',
} as const;

// Warna kategori transaksi
export const CategoryColors: Record<string, string> = {
    'Makan & Minum': '#F59E0B',
    Transport: '#3B82F6',
    Belanja: '#8B5CF6',
    Hiburan: '#EC4899',
    Kesehatan: '#10B981',
    Pendidikan: '#06B6D4',
    Tagihan: '#EF4444',
    Lainnya: '#6B7280',
    Gaji: '#16A34A',
    Freelance: '#F5A623',
    Bisnis: '#0EA5E9',
    Investasi: '#7C3AED',
    Hadiah: '#F472B6',
};
