// CommandBar — input teks selalu terlihat di Beranda (PRD §10.3, v3 T6).
//
// Anatomi visual:
//   ┌──────────────────────────────────────────────┐
//   │ 🔍  28rb kopi                 [📷][ ✕ ][ ➤ ] │  ← input
//   │ Pengeluaran · [Makan & Minum ·] Rp 28.000    │  ← hint + chip kategori
//   │ ┌─────────┐ ┌─────────┐ ┌─────────┐          │  ← saran (CMD-4)
//   └──────────────────────────────────────────────┘
//
// State (PRD §8.5):
//   - Idle: placeholder abu
//   - Aktif: border highlight + hint preview + saran contoh (CMD-4)
//   - Parse berhasil: hint preview + chip kategori yang dapat diketuk (CMD-3)
//   - Parse gagal: shake (atau border color flip pada reduced-motion), CMD-5
//     membedakan "tidak ada nominal" vs "nominal tidak masuk akal".
//   - Tersimpan: input bersih → toast undo (di useCommandBar, CMD-2)
//
// Target sentuh (CMD-1): tombol kirim & hapus visual ~40 dp + hitSlop —
// area sentuh efektif ≥ 48 dp. Hint ≥ 12 dp dan ikut skala teks (textScale).
import React, { useCallback, useRef, useState } from 'react';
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
import { FontFamily } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useCommandBar, COMMAND_EXAMPLES } from '../../hooks/useCommandBar';
import { useCommandSuggestions } from '../../hooks/useCommandSuggestions';
import { CategoryQuickSheet } from './CategoryQuickSheet';
import { motion } from '../../motion';

interface CommandBarProps {
    walletId?: string;
    onAdvancedSubmit?: (parsed: {
        amount: number;
        type: 'income' | 'expense';
        category: string;
        description: string;
    }) => void;
    /** CMD-6: buka OcrScan (pintu masuk OCR #1). */
    onScanPress?: () => void;
    testID?: string;
}

/**
 * Command bar — jalur tercepat untuk mencatat. Aktif hanya di tab Beranda
 * (lihat PRD §10.3 NAV-7). Komponen ini tidak memaksakan batasan route —
 * route gating diurus pemanggil (DashboardScreen); HOME-1 menempatkan bar
 * ini DI LUAR ScrollView, di atas tab dock.
 */
export function CommandBar({ walletId, onAdvancedSubmit, onScanPress, testID }: CommandBarProps) {
    const { colors, motion: motionTokens, textScale } = useTheme();
    const {
        value,
        setValue,
        preview,
        submit,
        shake,
        hint,
        savedFlash,
        isEnabled,
        clear,
        categoryOverride,
        setCategoryOverride,
    } = useCommandBar(walletId);
    const reducedMotion = motion.useReducedMotion();
    const suggestionsEnabled = useCommandSuggestions();
    const [focused, setFocused] = useState(false);
    const [pickerOpen, setPickerOpen] = useState(false);
    const inputRef = useRef<TextInput>(null);

    // Shake via token motion; fallback ke perubahan warna border pada reduced.
    // PENTING: `trigger()` harus dipanggil eksplisit. Semula hook ini hanya
    // mengembalikan `offset` sehingga shake tidak pernah berjalan sama sekali.
    const { offset, trigger, reset } = motion.useShake();
    const shakeStyle = useAnimatedStyle(() => ({
        transform: [{ translateX: reducedMotion ? 0 : offset.value }],
    }));

    // Border colour dianimasikan lewat shared value + interpolateColor.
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
                // CMD-3: kirim kategori hasil override, bukan hasil parser.
                category: categoryOverride ?? preview.category,
                description: preview.description,
            });
        }
    }, [preview, categoryOverride, onAdvancedSubmit]);

    // CMD-4: ketuk contoh → isi input + fokus kembali.
    const applyExample = useCallback((example: string) => {
        setValue(example);
        inputRef.current?.focus();
    }, [setValue]);

    if (!isEnabled) return null;

    const leftIcon = preview?.icon ?? 'text-search';
    const sendDisabled = !hasContent;
    // CMD-4: saran muncul saat kosong + fokus + jatah sesi masih ada.
    const showSuggestions = suggestionsEnabled && focused && !hasContent;
    // CMD-3: chip kategori aktif — parse berhasil.
    const activeCategory = categoryOverride ?? preview?.category ?? null;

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
                        ref={inputRef}
                        value={value}
                        onChangeText={setValue}
                        onSubmitEditing={handleSubmit}
                        onFocus={() => setFocused(true)}
                        onBlur={() => setFocused(false)}
                        placeholder="28rb kopi · +500rb gaji"
                        placeholderTextColor={colors.textDisabled}
                        returnKeyType="send"
                        blurOnSubmit={false}
                        autoCorrect={false}
                        autoCapitalize="none"
                        style={[styles.input, { color: colors.textPrimary, fontSize: 14 * textScale }]}
                        accessibilityLabel="Catat cepat"
                        accessibilityHint="Ketik jumlah dan keterangan, contoh 28rb kopi"
                        testID={testID ?? 'command-bar-input'}
                    />
                    {/* CMD-6: pintu masuk OCR #1 — kamera membuka OcrScan. */}
                    {onScanPress ? (
                        <Pressable
                            onPress={onScanPress}
                            accessibilityRole="button"
                            accessibilityLabel="Pindai struk"
                            accessibilityHint="Buka pemindai struk belanja"
                            hitSlop={7}
                            style={styles.iconBtn}
                            testID="command-bar-scan"
                        >
                            <MaterialCommunityIcons
                                name="camera-outline"
                                size={20}
                                color={colors.textSecondary}
                            />
                        </Pressable>
                    ) : null}
                    {hasContent ? (
                        <Pressable
                            onPress={clear}
                            accessibilityRole="button"
                            accessibilityLabel="Bersihkan input"
                            hitSlop={7}
                            style={styles.iconBtn}
                        >
                            <MaterialCommunityIcons
                                name="close-circle"
                                size={18}
                                color={colors.textTertiary}
                            />
                        </Pressable>
                    ) : null}
                    {/* CMD-1: area sentuh efektif 40 + 2×7 = 54 dp ≥ 48 dp. */}
                    <Pressable
                        onPress={handleSubmit}
                        disabled={sendDisabled}
                        accessibilityRole="button"
                        accessibilityLabel="Kirim transaksi"
                        accessibilityState={{ disabled: sendDisabled }}
                        hitSlop={7}
                        style={[
                            styles.sendBtn,
                            { backgroundColor: sendDisabled ? colors.surfaceMuted : colors.primary },
                        ]}
                    >
                        <MaterialCommunityIcons
                            name="send"
                            size={18}
                            color={sendDisabled ? colors.textDisabled : colors.textInverse}
                        />
                    </Pressable>
                </View>
                <View style={styles.hintRow}>
                    {preview && activeCategory ? (
                        // CMD-3: preview ber-aksi — ketuk chip untuk ganti kategori.
                        <Pressable
                            onPress={() => setPickerOpen(true)}
                            accessibilityRole="button"
                            accessibilityLabel={`Ganti kategori ${activeCategory}`}
                            accessibilityHint="Buka daftar kategori"
                            hitSlop={6}
                            style={styles.categoryChip}
                            testID="command-bar-category-chip"
                        >
                            <Text
                                style={[
                                    styles.chipText,
                                    { color: colors.primary, fontSize: 12 * textScale },
                                ]}
                                numberOfLines={1}
                            >
                                {activeCategory}
                            </Text>
                            <MaterialCommunityIcons
                                name="pencil-outline"
                                size={11}
                                color={colors.primary}
                            />
                        </Pressable>
                    ) : null}
                    <Text
                        style={[
                            styles.hintText,
                            {
                                color: savedFlash
                                    ? colors.success
                                    : shake
                                        ? colors.danger
                                        : colors.textTertiary,
                                fontSize: 12 * textScale,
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
                            <Text style={[styles.advanced, { color: colors.primary, fontSize: 12 * textScale }]}>
                                Lanjutan ›
                            </Text>
                        </Pressable>
                    ) : null}
                </View>
                {showSuggestions ? (
                    // CMD-4: tiga contoh ketuk-untuk-isi.
                    <View style={styles.suggestions} accessibilityLabel="Contoh cepat">
                        {COMMAND_EXAMPLES.map((example) => (
                            <Pressable
                                key={example}
                                onPress={() => applyExample(example)}
                                accessibilityRole="button"
                                accessibilityLabel={`Isi contoh ${example}`}
                                style={[styles.suggestionChip, { borderColor: colors.border }]}
                            >
                                <Text style={[styles.chipText, { color: colors.textSecondary, fontSize: 12 * textScale }]}>
                                    {example}
                                </Text>
                            </Pressable>
                        ))}
                    </View>
                ) : null}
            </Animated.View>

            <CategoryQuickSheet
                visible={pickerOpen}
                type={preview?.type ?? 'expense'}
                selected={activeCategory}
                onSelect={(name) => {
                    setCategoryOverride(name);
                    setPickerOpen(false);
                }}
                onClose={() => setPickerOpen(false)}
            />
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
        paddingVertical: 8,
        minHeight: 40,
    },
    iconBtn: {
        width: 44,
        height: 44,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },
    sendBtn: {
        width: 44,
        height: 44,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },
    hintRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginTop: 6,
        gap: Spacing.sm,
    },
    categoryChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 3,
        borderRadius: BorderRadius.full,
        backgroundColor: 'transparent',
    },
    hintText: {
        fontFamily: FontFamily.body,
        flex: 1,
    },
    advanced: {
        fontFamily: FontFamily.bodyMedium,
    },
    suggestions: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: Spacing.xs,
        marginTop: 6,
    },
    suggestionChip: {
        borderWidth: 1,
        borderRadius: BorderRadius.full,
        paddingVertical: 10,
        paddingHorizontal: Spacing.md,
        minHeight: 44,
        justifyContent: 'center',
    },
    chipText: {
        fontFamily: FontFamily.bodyMedium,
    },
});
