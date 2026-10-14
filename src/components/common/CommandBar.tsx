// CommandBar — input teks selalu terlihat di Beranda (PRD §10.3).
//
// Anatomi visual:
//   ┌─────────────────────────────────────┐
//   │ 🔍  28rb kopi            [ ➤ ]      │  ← input
//   │ Pengeluaran · Makan · Rp 28.000    │  ← hint baris
//   └─────────────────────────────────────┘
//
// State (PRD §8.5):
//   - Idle: placeholder abu
//   - Aktif: border highlight + hint preview
//   - Parse berhasil: hint preview
//   - Parse gagal: shake (atau border color flip pada reduced-motion)
//   - Tersimpan: input bersih, hint singkat 2 detik (TODO phase lanjut)
import React, { useCallback } from 'react';
import {
    Pressable,
    StyleSheet,
    Text,
    TextInput,
    View,
    AccessibilityInfo,
} from 'react-native';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withTiming,
    interpolateColor,
} from 'react-native-reanimated';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useCommandBar } from '../../hooks/useCommandBar';
import { motion } from '../../motion';

interface CommandBarProps {
    walletId?: string;
    onAdvancedSubmit?: (parsed: {
        amount: number;
        type: 'income' | 'expense';
        category: string;
        description: string;
    }) => void;
    testID?: string;
}

/**
 * Command bar — jalur tercepat untuk mencatat. Aktif hanya di tab Beranda
 * (lihat PRD §10.3 NAV-7). Komponen ini tidak memaksakan batasan route —
 * route gating diurus pemanggil (DashboardScreen).
 */
export function CommandBar({ walletId, onAdvancedSubmit, testID }: CommandBarProps) {
    const { colors, motion: motionTokens } = useTheme();
    const { value, setValue, preview, submit, shake, hint, savedFlash, isEnabled, clear } = useCommandBar(walletId);
    const reducedMotion = motion.useReducedMotion();

    // Shake via token motion; fallback ke perubahan warna border pada reduced.
    // PENTING: `trigger()` harus dipanggil eksplisit. Semula hook ini hanya
    // mengembalikan `offset` sehingga shake tidak pernah berjalan sama sekali.
    const { offset, trigger, reset } = motion.useShake();
    const shakeStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: reducedMotion ? 0 : offset.value }],
    }));

    // Border colour dianimasikan lewat shared value + interpolateColor.
    // sebelumnya `withTiming()` dipanggil di dalam body `useAnimatedStyle`,
    // sehingga animasi dijadwal ulang setiap kali style dievaluasi (anti-pattern
    // Reanimated) dan nilai React closure (`value`/`preview`) tidak ter-track.
    // 0 = idle · 1 = isi tanpa parse · 2 = parse ok · 3 = parse gagal · 4 = tersimpan
    const borderProgress = useSharedValue(0);
    const hasContent = value.trim().length > 0;
    const borderState = savedFlash ? 4 : !hasContent ? 0 : preview ? 2 : shake ? 3 : 1;

    React.useEffect(() => {
        borderProgress.value = withTiming(borderState, { duration: motionTokens.duration.fast });
    }, [borderProgress, borderState, motionTokens.duration.fast]);

    // Shake hanya bila proses simpan gagal (CMD-3). Hindari trigger ulang
    // untuk state yang sama supaya getar tidak beruntun setiap ketikan.
    const prevShake = React.useRef(false);
    React.useEffect(() => {
        if (shake && !prevShake.current) {
            reset();
            trigger();
        }
        prevShake.current = shake;
    }, [reset, shake, trigger]);

    const borderStyle = useAnimatedStyle(() => ({
        borderColor: interpolateColor(
            borderProgress.value,
            [0, 1, 2, 3, 4],
            [
                colors.border,
                colors.borderStrong,
                colors.primary,
                colors.danger,
                colors.success,
            ]
        ),
    }));

    const handleSubmit = useCallback(async () => {
        const ok = await submit();
        if (ok) {
            AccessibilityInfo.announceForAccessibility('Transaksi tersimpan');
        } else {
            AccessibilityInfo.announceForAccessibility('Belum terbaca, coba lagi');
        }
    }, [submit]);

    const handleAdvanced = useCallback(() => {
        if (preview && onAdvancedSubmit) {
            onAdvancedSubmit({
                amount: preview.amount,
                type: preview.type,
                category: preview.category,
                description: preview.description,
            });
        }
    }, [preview, onAdvancedSubmit]);

    if (!isEnabled) return null;

    const leftIcon = preview?.icon ?? 'text-search';
    const sendDisabled = !hasContent;

    return (
        <Animated.View
            style={[styles.wrap, shakeStyle]}
            accessibilityRole="none"
        >
            <Animated.View style={[styles.container, { backgroundColor: colors.surfaceCard }, borderStyle]}>
                <View style={styles.row}>
                    <MaterialCommunityIcons
                        name={leftIcon as any}
                        size={20}
                        color={hasContent ? colors.primary : colors.textTertiary}
                    />
                    <TextInput
                        value={value}
                        onChangeText={setValue}
                        onSubmitEditing={handleSubmit}
                        placeholder="28rb kopi · +500rb gaji"
                        placeholderTextColor={colors.textDisabled}
                        returnKeyType="send"
                        blurOnSubmit={false}
                        autoCorrect={false}
                        autoCapitalize="none"
                        style={[styles.input, { color: colors.textPrimary }]}
                        accessibilityLabel="Catat cepat"
                        accessibilityHint="Ketik jumlah dan keterangan, contoh 28rb kopi"
                        testID={testID ?? 'command-bar-input'}
                    />
                    {hasContent ? (
                        <Pressable
                            onPress={clear}
                            accessibilityRole="button"
                            accessibilityLabel="Bersihkan input"
                            hitSlop={12}
                            style={styles.clearBtn}
                        >
                            <MaterialCommunityIcons
                                name="close-circle"
                                size={18}
                                color={colors.textTertiary}
                            />
                        </Pressable>
                    ) : null}
                    <Pressable
                        onPress={handleSubmit}
                        disabled={sendDisabled}
                        accessibilityRole="button"
                        accessibilityLabel="Kirim transaksi"
                        accessibilityState={{ disabled: sendDisabled }}
                        hitSlop={8}
                        style={[
                            styles.sendBtn,
                            { backgroundColor: sendDisabled ? colors.surfaceMuted : colors.primary },
                        ]}
                    >
                        <MaterialCommunityIcons
                            name="send"
                            size={18}
                            color={sendDisabled ? colors.textDisabled : colors.onPrimary}
                        />
                    </Pressable>
                </View>
                <View style={styles.hintRow}>
                    <Text
                        style={[
                            styles.hintText,
                            {
                                color: savedFlash
                                    ? colors.success
                                    : shake
                                        ? colors.danger
                                        : colors.textTertiary,
                            },
                        ]}
                        numberOfLines={1}
                        accessibilityLiveRegion="polite"
                    >
                        {hint}
                    </Text>
                    {preview && onAdvancedSubmit ? (
                        <Pressable
                            onPress={handleAdvanced}
                            accessibilityRole="link"
                            accessibilityLabel="Buka pencatatan lanjutan"
                            hitSlop={6}
                        >
                            <Text style={[styles.advanced, { color: colors.primary }]}>Lanjutan ›</Text>
                        </Pressable>
                    ) : null}
                </View>
            </Animated.View>
        </Animated.View>
    );
}

const styles = StyleSheet.create({
    wrap: {
        paddingHorizontal: Spacing.base,
        paddingTop: Spacing.sm,
        paddingBottom: Spacing.sm,
    },
    container: {
        borderRadius: 26,
        borderWidth: 1.5,
        paddingHorizontal: Spacing.base,
        paddingVertical: 8,
        shadowColor: 'transparent', // shadow disabled; gunakan `shadow` token di theme bila perlu
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
    },
    input: {
        flex: 1,
        fontFamily: FontFamily.body,
        fontSize: 14,
        paddingVertical: 6,
        minHeight: 28,
    },
    clearBtn: {
        padding: 2,
    },
    sendBtn: {
        width: 32,
        height: 32,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },
    hintRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 4,
        gap: Spacing.sm,
    },
    hintText: {
        fontFamily: FontFamily.body,
        fontSize: 11,
        flex: 1,
    },
    advanced: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: 11,
    },
});
