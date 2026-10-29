// Palet warna utama Tabungin
// Berdasarkan UI/UX Revision Plan (Tailwind-like tokens)
export const Colors = {
    // Brand anchor
    primary: '#0EAD69',
    primaryDark: '#0A6E44',
    primaryLight: '#D7F8E9',
    primaryBg: '#F1FFF8',

    // Premium calm neutrals
    neutral950: '#09120E',
    neutral900: '#11211A',
    neutral800: '#21322A',
    neutral700: '#384A41',
    neutral600: '#54675E',
    neutral500: '#72857C',
    neutral400: '#A2B3AB',
    neutral300: '#C6D1CB',
    neutral200: '#DEE8E3',
    neutral100: '#EEF4F0',
    neutral50: '#F7FBF8',

    // Semantic / Status
    success: '#18A957',
    successBg: '#D8F6E2',
    warning: '#FF9F1C',
    warningBg: '#FFF0D3',
    danger: '#E5533D',
    dangerBg: '#FFE1DB',
    info: '#2F80ED',
    infoBg: '#DDEBFF',

    // Background & surface
    background: '#F5FBF7',
    backgroundAlt: '#ECF5EF',
    backgroundCanvas: '#E3F0E8',
    surface: '#FFFFFF',
    surfaceAlt: '#F4F9F5',
    surfaceElevated: '#FFFFFF',
    surfaceCard: '#FBFFFC',
    surfaceGlass: 'rgba(255,255,255,0.86)',
    surfaceInset: '#E7F0EA',
    surfaceMuted: '#DBE7E0',
    /** Overlay gelap di belakang bottom sheet / modal (PRD §8.1 `glassOverlay`). */
    glassOverlay: 'rgba(6,20,14,0.55)',

    // Text hierarchy
    textPrimary: '#0D1813',
    textSecondary: '#4E6359',
    textTertiary: '#72867B',
    textInverse: '#FFFFFF',
    textDisabled: '#9EB1A7',

    // Border & divider
    border: '#D3E0D8',
    borderStrong: '#AFC0B7',
    divider: '#E7F0EA',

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
        textSecondary: '#A2B8AD',
        textTertiary: '#7F9589',
        textDisabled: '#637B70',
        textInverse: '#F3FCF7',
        border: '#214239',
        borderStrong: '#2F5C4F',
        divider: '#163027',
        overlay: 'rgba(2, 6, 4, 0.76)',
        overlayLight: 'rgba(2, 6, 4, 0.32)',
        primaryLight: 'rgba(14, 173, 105, 0.24)',
        primaryBg: 'rgba(14, 173, 105, 0.16)',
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
