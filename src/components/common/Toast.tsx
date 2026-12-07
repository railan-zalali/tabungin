// ToastHost — toast bar global dengan aksi undo (PRD-v3 T5 / CMD-2).
//
// Anatomi visual:
//   ┌──────────────────────────────────────────────┐
//   │ ✓ Tersimpan: Rp 28.000 · Makan & Minum [Urungkan] │
//   └──────────────────────────────────────────────┘
//
// Kontrak PRD:
//   - Toast undo tampil 5 detik setelah simpan transaksi (CMD-2).
//   - Aksi undo menghapus transaksi yang baru dibuat — saldo pulih
//     (deleteTransaction sudah me-revert saldo wallet).
//   - Live region: teks diumumkan ke screen reader saat muncul.
//   - Motion bertoken pusat + varian reduced-motion (presets.toastIn/Out,
//     `ReduceMotion.System` + fade 120 ms).
//
// Pemakaian:
//   showToast({ message: 'Tersimpan: Rp 28.000', actionLabel: 'Urungkan',
//               onAction: () => removeTransaction(id), duration: 5000 })
//   <ToastHost /> dirender sekali per layar (Beranda) — di atas command bar.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, AccessibilityInfo } from 'react-native';
import Animated from 'react-native-reanimated';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { motion } from '../../motion';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

export const TOAST_DEFAULT_DURATION_MS = 5000;

export interface ToastOptions {
    /** Teks utama toast; juga yang diumumkan ke screen reader. */
    message: string;
    /** Label aksi (mis. "Urungkan"); tanpa ini toast bersifat pasif. */
    actionLabel?: string;
    /** Callback aksi — dijalankan lalu toast ditutup. */
    onAction?: () => void | Promise<void>;
    /** Lama toast tampil (default 5000 ms — CMD-2). */
    duration?: number;
}

interface ToastData extends ToastOptions {
    id: number;
}

// Emitter satu-slot: cukup satu toast aktif pada satu waktu. Toast baru
// menggantikan yang lama (dan timer-nya).
let listener: ((data: ToastData | null) => void) | null = null;
let current: ToastData | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let seq = 0;

function notify(data: ToastData | null) {
    current = data;
    listener?.(data);
}

/** Tampilkan toast; menggantikan toast aktif bila ada. */
export function showToast(options: ToastOptions): void {
    if (timer) {
        clearTimeout(timer);
        timer = null;
    }
    seq += 1;
    notify({ id: seq, duration: TOAST_DEFAULT_DURATION_MS, ...options });
    timer = setTimeout(() => {
        timer = null;
        hideToast();
    }, options.duration ?? TOAST_DEFAULT_DURATION_MS);
}

/** Tutup toast aktif tanpa menjalankan aksinya. */
export function hideToast(): void {
    if (timer) {
        clearTimeout(timer);
        timer = null;
    }
    notify(null);
}

/** Reset state modul — khusus test. */
export function resetToastForTests(): void {
    if (timer) clearTimeout(timer);
    timer = null;
    listener = null;
    current = null;
}

function getStyles(colors: ThemeColors, isDark: boolean) {
    return StyleSheet.create({
        wrap: {
            alignSelf: 'center',
            zIndex: 20,
            elevation: 20,
        },
        bar: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: Spacing.sm,
            backgroundColor: colors.textPrimary,
            borderRadius: BorderRadius.full,
            paddingVertical: 10,
            paddingHorizontal: Spacing.base,
            shadowColor: 'transparent',
        },
        message: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.surfaceCard,
            flexShrink: 1,
        },
        action: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            // Bar memakai colors.textPrimary (gelap di light, terang di dark),
            // jadi tombol aksi memakai warna solid berkontras tinggi di kedua mode.
            color: isDark ? colors.primaryDark : colors.primary,
        },
    });
}

/**
 * Host toast — menggambar toast aktif dan menjalankan siklus hidupnya
 * (auto-dismiss, aksi undo). Mount di layar yang memunculkan toast
 * (Beranda, di atas command bar).
 */
export function ToastHost() {
    const { colors, isDark } = useTheme();
    const styles = React.useMemo(() => getStyles(colors, isDark), [colors, isDark]);
    const [toast, setToast] = useState<ToastData | null>(null);
    const toastRef = useRef<ToastData | null>(null);
    // CMD-2: entri/keluar lewat preset motion terpusat (toastIn/toastOut),
    // masing-masing sudah `.reduceMotion(ReduceMotion.System)`.
    const reducedMotion = motion.useReducedMotion();
    const entering = React.useMemo(() => motion.presets.toastIn({ reduced: reducedMotion }), [reducedMotion]);
    const exiting = React.useMemo(() => motion.presets.toastOut({ reduced: reducedMotion }), [reducedMotion]);

    useEffect(() => {
        listener = setToast;
        // Toast dari periode HOST SEBELUMNYA tidak ikut diadopsi — begitu
        // host unmount, toast aktif dianggap hangus (lintas mount tidak jelas
        // posisinya, jadi pilih aman: mulai bersih).
        current = null;
        setToast(null);
        return () => {
            listener = null;
        };
    }, []);

    // Live region untuk screen reader (CMD-2): umumkan setiap toast baru.
    useEffect(() => {
        if (toast?.message) {
            toastRef.current = toast;
            AccessibilityInfo.announceForAccessibility(toast.message);
        }
    }, [toast]);

    const onAction = async () => {
        const active = toastRef.current;
        hideToast();
        toastRef.current = null;
        // Aksi dijalankan setelah toast tertutup; tetap tersinkron supaya
        // kegagalan (DB) tidak menggantung toast.
        try {
            await active?.onAction?.();
        } catch (error) {
            if (__DEV__) console.warn('[Toast] aksi gagal:', error);
        }
    };

    if (!toast) return null;

    return (
        <Animated.View style={styles.wrap} entering={entering} exiting={exiting} pointerEvents="box-none">
            <View style={styles.bar}>
                <Text
                    style={styles.message}
                    accessibilityLiveRegion="polite"
                    accessibilityRole="alert"
                >
                    {toast.message}
                </Text>
                {toast.actionLabel && toast.onAction ? (
                    <Pressable
                        onPress={onAction}
                        accessibilityRole="button"
                        accessibilityLabel={`Urungkan: ${toast.message}`}
                        hitSlop={10}
                        testID="toast-action"
                    >
                        <Text style={styles.action}>{toast.actionLabel}</Text>
                    </Pressable>
                ) : null}
            </View>
        </Animated.View>
    );
}

export default ToastHost;
