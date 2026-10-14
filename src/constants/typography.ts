// Sistem tipografi Tabungin
import type { TextSize } from '../store/useThemeStore';

export const FontFamily = {
    heading: 'PlusJakartaSans_700Bold',
    headingMedium: 'PlusJakartaSans_600SemiBold',
    headingRegular: 'PlusJakartaSans_400Regular',
    body: 'DMSans_400Regular',
    bodyMedium: 'DMSans_500Medium',
    bodyBold: 'DMSans_700Bold',
} as const;

const TEXT_SCALE_MAP: Record<TextSize, number> = {
    normal: 1,
    large: 1.08,
    xlarge: 1.16,
};

export function getTextScale(textSize: TextSize = 'normal'): number {
    return TEXT_SCALE_MAP[textSize] ?? 1;
}

/**
 * Skala aktif dari setelan "Ukuran teks". Diset di useTheme() setiap render,
 * lalu dibaca lewat getter di FontSize/LineHeight/Typography — supaya seluruh
 * teks di app ikut skala tanpa tiap komponen harus memanggil scaleFontSize.
 * Nilai default 1 (normal) jadi tidak mengubah apa pun sampai user memilih.
 */
let activeTextScale = 1;

export function setActiveTextScale(textSize: TextSize): void {
    activeTextScale = getTextScale(textSize);
}

const scale = (value: number): number => Math.round(value * activeTextScale);

const FONT_SIZE_BASE = {
    display: 28,
    h1: 22,
    h2: 18,
    h3: 16,
    h4: 16, // Legacy support (mapped to new H3)
    body: 14,
    caption: 12,
    label: 11,
} as const;

export const FontSize = {
    get display() {
        return scale(FONT_SIZE_BASE.display);
    },
    get h1() {
        return scale(FONT_SIZE_BASE.h1);
    },
    get h2() {
        return scale(FONT_SIZE_BASE.h2);
    },
    get h3() {
        return scale(FONT_SIZE_BASE.h3);
    },
    get h4() {
        return scale(FONT_SIZE_BASE.h4);
    },
    get body() {
        return scale(FONT_SIZE_BASE.body);
    },
    get caption() {
        return scale(FONT_SIZE_BASE.caption);
    },
    get label() {
        return scale(FONT_SIZE_BASE.label);
    },
};

const LINE_HEIGHT_BASE = {
    display: 36,
    h1: 28,
    h2: 24,
    h3: 24,
    h4: 24, // Legacy support
    body: 20,
    caption: 16,
    label: 16,
} as const;

export const LineHeight = {
    get display() {
        return scale(LINE_HEIGHT_BASE.display);
    },
    get h1() {
        return scale(LINE_HEIGHT_BASE.h1);
    },
    get h2() {
        return scale(LINE_HEIGHT_BASE.h2);
    },
    get h3() {
        return scale(LINE_HEIGHT_BASE.h3);
    },
    get h4() {
        return scale(LINE_HEIGHT_BASE.h4);
    },
    get body() {
        return scale(LINE_HEIGHT_BASE.body);
    },
    get caption() {
        return scale(LINE_HEIGHT_BASE.caption);
    },
    get label() {
        return scale(LINE_HEIGHT_BASE.label);
    },
};

export const LetterSpacing = {
    tight: -0.5,
    normal: 0,
    wide: 0.5,
    wider: 1,
} as const;

// Getter, bukan StyleSheet.create di module scope: StyleSheet.create mengabadikan
// nilai saat modul di-import (skala masih 1), sehingga komponen yang hanya
// spread `...Typography.h3` tidak akan ikut mengikuti setelan ukuran teks.
export const Typography = {
    get display() {
        return {
            fontFamily: FontFamily.heading,
            fontSize: FontSize.display,
            lineHeight: LineHeight.display,
            letterSpacing: LetterSpacing.tight,
        };
    },
    get h1() {
        return {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h1,
            lineHeight: LineHeight.h1,
            letterSpacing: LetterSpacing.tight,
        };
    },
    get h2() {
        return {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h2,
            lineHeight: LineHeight.h2,
        };
    },
    get h3() {
        return {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h3,
            lineHeight: LineHeight.h3,
        };
    },
    get h4() {
        return {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h4,
            lineHeight: LineHeight.h4,
        };
    },
    get body() {
        return {
            fontFamily: FontFamily.body,
            fontSize: FontSize.body,
            lineHeight: LineHeight.body,
        };
    },
    get bodyMedium() {
        return {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.body,
            lineHeight: LineHeight.body,
        };
    },
    get bodyBold() {
        return {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            lineHeight: LineHeight.body,
        };
    },
    get caption() {
        return {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: LineHeight.caption,
        };
    },
    get label() {
        return {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.label,
            lineHeight: LineHeight.label,
            letterSpacing: LetterSpacing.wide,
        };
    },
};

export function scaleFontSize(size: number, textSize: TextSize = 'normal'): number {
    return Math.round(size * getTextScale(textSize));
}

export function scaleLineHeight(lineHeight: number, textSize: TextSize = 'normal'): number {
    return Math.round(lineHeight * getTextScale(textSize));
}
