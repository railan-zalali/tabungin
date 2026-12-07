// QuickAddSheet — bottom sheet pencatatan cepat via tombol [+] (PRD §10.4 TX-1).
//
// Berbeda dari `AddTransactionScreen` (form penuh), sheet ini hanya menanyakan
// empat hal: nominal, tipe, kategori, dompet. Opsi "Lanjutan" membuka form
// penuh untuk catatan tambahan (TX-2).
//
// Ini adalah jalur paralel command bar — bukan penggantinya (PRD §7.1):
// pengguna yang lebih nyaman dengan keypad memakai sheet ini, yang lebih
// nyaman mengetik memakai command bar. Keduanya menulis ke store yang sama.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '../../motion';
import { sheetIn, fadeSwap } from '../../motion/presets';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Button } from './Button';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useWalletStore } from '../../store/useWalletStore';
import { useProfileStore } from '../../store/useProfileStore';
import { normalizeCategoryId, resolveCategoriesForType } from '../../utils/categoryResolver';
import { formatCurrency, parseRupiah } from '../../utils/currency';
import { HapticPattern } from '../../utils/hapticPatterns';

const NUMERIC_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;
const MAX_DIGITS = 12;

interface QuickAddSheetProps {
    visible: boolean;
    onClose: () => void;
    /** Data awal dari command bar (CMD-8 "Lanjutan"). */
    initial?: {
        amount?: number;
        type?: 'income' | 'expense';
        category?: string;
        note?: string;
        walletId?: string;
    };
    /** Buka form penuh dengan data yang sama (TX-2). */
    onOpenAdvanced?: (initial: {
        amount: number;
        type: 'income' | 'expense';
        category: string;
        note: string;
        walletId?: string;
    }) => void;
    /**
     * OCR-1 pintu masuk #2: ikon kamera → OcrScan langsung (CMD-6/OCR-1).
     * Sheet ditutup dulu oleh pemanggil sebelum menavigasi.
     */
    onScanPress?: () => void;
}

export function QuickAddSheet({ visible, onClose, initial, onOpenAdvanced, onScanPress }: QuickAddSheetProps) {
    const { colors, hapticEnabled } = useTheme();
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();

    const txStore = useTransactionStore();
    const addTransaction = txStore.addTransaction;
    const walletStore = useWalletStore();
    const wallets = useMemo(
        () => (Array.isArray(walletStore?.wallets) ? walletStore.wallets : []),
        [walletStore?.wallets],
    );
    const activeWalletId = (walletStore as { activeWalletId?: string })?.activeWalletId;
    const categoryStore = useCategoryStore();
    const customCategories = useMemo(
        () => (Array.isArray(categoryStore?.categories) ? categoryStore.categories : []),
        [categoryStore?.categories],
    );
    const loadCategories = categoryStore?.loadCategories;
    const activeProfileId = useProfileStore((s) => s.activeProfileId);

    const defaultWalletId = useMemo(
        () => activeWalletId ?? wallets.find((w) => w.is_default)?.id ?? wallets[0]?.id ?? '',
        [activeWalletId, wallets],
    );

    const [digits, setDigits] = useState('');
    const [type, setType] = useState<'income' | 'expense'>(initial?.type ?? 'expense');
    const [category, setCategory] = useState<string>(() => {
        const initType = initial?.type ?? 'expense';
        if (initial?.category) {
            return normalizeCategoryId(initial.category, customCategories, initType);
        }
        return resolveCategoriesForType(initType, customCategories)[0]?.id ?? 'food';
    });
    const [selectedWalletId, setSelectedWalletId] = useState<string>(() => initial?.walletId ?? defaultWalletId);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const quickCategories = useMemo(
        () => resolveCategoriesForType(type, customCategories),
        [type, customCategories],
    );

    // Muat kategori pengguna bila belum dimuat di store.
    useEffect(() => {
        if (visible && customCategories.length === 0 && typeof loadCategories === 'function') {
            loadCategories().catch(() => undefined);
        }
    }, [visible, customCategories.length, loadCategories]);

    // Reset state tiap kali sheet dibuka, hormati data awal dari command bar.
    useEffect(() => {
        if (!visible) return;
        const initType = initial?.type ?? 'expense';
        const resolvedList = resolveCategoriesForType(initType, customCategories);
        const initialCat = initial?.category
            ? normalizeCategoryId(initial.category, customCategories, initType)
            : (resolvedList[0]?.id ?? (initType === 'income' ? 'salary' : 'food'));

        setDigits(initial?.amount ? String(Math.round(initial.amount)) : '');
        setType(initType);
        setCategory(initialCat);
        setSelectedWalletId(initial?.walletId ?? defaultWalletId);
        setError(null);
    }, [initial, visible, defaultWalletId, customCategories]);

    // Jaga agar kategori selalu cocok dengan tipe aktif (mis. saat berpindah expense ↔ income).
    useEffect(() => {
        if (quickCategories.length === 0) return;
        if (!quickCategories.some((item) => item.id === category)) {
            setCategory(quickCategories[0].id);
        }
    }, [quickCategories, category]);

    // Jaga agar dompet terpilih tetap valid ketika daftar dompet baru dimuat.
    useEffect(() => {
        if (!selectedWalletId && defaultWalletId) {
            setSelectedWalletId(defaultWalletId);
        }
    }, [selectedWalletId, defaultWalletId]);

    const amount = parseRupiah(digits) || 0;
    const canSave = amount > 0 && !saving;

    const handleTypeChange = useCallback(
        (nextType: 'income' | 'expense') => {
            if (nextType === type) return;
            if (hapticEnabled) HapticPattern.tap();
            setType(nextType);
            const nextList = resolveCategoriesForType(nextType, customCategories);
            setCategory(nextList[0]?.id ?? (nextType === 'income' ? 'other_income' : 'other_expense'));
        },
        [type, hapticEnabled, customCategories],
    );

    const pressKey = useCallback(
        (key: string) => {
            if (hapticEnabled) HapticPattern.tap();
            setDigits((prev) => {
                if (key === '000') {
                    // Cegah leading zero berubah menjadi "000" dan jaga batas 12 digit.
                    if (prev === '' || prev === '0' || prev.length >= MAX_DIGITS) return prev;
                    return (prev + '000').slice(0, MAX_DIGITS);
                }
                if (key === '0' && prev === '') {
                    return '';
                }
                if (prev === '0') return key;
                if (prev.length >= MAX_DIGITS) return prev;
                return prev + key;
            });
        },
        [hapticEnabled],
    );

    const handleBackspace = useCallback(() => {
        if (hapticEnabled) HapticPattern.tap();
        setDigits((prev) => prev.slice(0, -1));
    }, [hapticEnabled]);

    const handleClearDigits = useCallback(() => {
        if (hapticEnabled) HapticPattern.tap();
        setDigits('');
    }, [hapticEnabled]);

    const handleSave = useCallback(async () => {
        if (!canSave) return;
        const walletId = selectedWalletId || defaultWalletId;
        if (!walletId) {
            setError('Buat dompet dulu di Beranda.');
            return;
        }
        const canonicalCategory = normalizeCategoryId(category, customCategories, type);
        const categoryName = quickCategories.find((item) => item.id === canonicalCategory)?.name ?? category;

        setSaving(true);
        setError(null);
        try {
            await addTransaction({
                type,
                amount,
                category: canonicalCategory,
                note: initial?.note ?? categoryName,
                date: Date.now(),
                wallet_id: walletId,
                profile_id: activeProfileId ?? undefined,
            });
            if (hapticEnabled) HapticPattern.success();
            onClose();
        } catch {
            setError('Gagal menyimpan. Coba lagi.');
        } finally {
            setSaving(false);
        }
    }, [
        activeProfileId,
        addTransaction,
        amount,
        canSave,
        category,
        customCategories,
        defaultWalletId,
        hapticEnabled,
        initial?.note,
        onClose,
        quickCategories,
        selectedWalletId,
        type,
    ]);

    const handleAdvanced = useCallback(() => {
        if (!onOpenAdvanced) return;
        const canonicalCategory = normalizeCategoryId(category, customCategories, type);
        const walletId = selectedWalletId || defaultWalletId || undefined;
        onOpenAdvanced({
            amount,
            type,
            category: canonicalCategory,
            note: initial?.note ?? '',
            walletId,
        });
        onClose();
    }, [
        amount,
        category,
        customCategories,
        defaultWalletId,
        initial?.note,
        onClose,
        onOpenAdvanced,
        selectedWalletId,
        type,
    ]);

    // MOT-2: masuk sheet memakai preset bertoken sheetIn() (varian reduced
    // otomatis, tanpa `.springify()` mentah).
    const sheetEntrance = sheetIn({ reduced: reducedMotion });
    const sheetBottomPadding = Math.max(Spacing.lg, insets.bottom + Spacing.sm);

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={[styles.backdrop, { backgroundColor: colors.glassOverlay }]}>
                <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={onClose}
                    accessibilityRole="button"
                    accessibilityLabel="Tutup pencatatan cepat"
                />

                <KeyboardAvoidingView
                    behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                    style={styles.sheetWrapper}
                >
                    <Animated.View
                        entering={sheetEntrance}
                        style={[
                            styles.sheet,
                            {
                                backgroundColor: colors.surfaceCard,
                                paddingBottom: sheetBottomPadding,
                            },
                        ]}
                    >
                        {/* Handle */}
                        <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />

                        <View style={styles.typeRow}>
                            {(['expense', 'income'] as const).map((value) => {
                                const active = type === value;
                                const activeColor = value === 'income' ? colors.success : colors.danger;
                                return (
                                    <Pressable
                                        key={value}
                                        onPress={() => handleTypeChange(value)}
                                        accessibilityRole="radio"
                                        accessibilityState={{ selected: active }}
                                        accessibilityLabel={value === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                                        style={[
                                            styles.typeButton,
                                            {
                                                backgroundColor: active ? `${activeColor}1F` : 'transparent',
                                                borderColor: active ? activeColor : colors.border,
                                            },
                                        ]}
                                    >
                                        <MaterialCommunityIcons
                                            name={value === 'income' ? 'arrow-down-bold' : 'arrow-up-bold'}
                                            size={16}
                                            color={active ? activeColor : colors.textTertiary}
                                        />
                                        <Text
                                            style={[
                                                styles.typeText,
                                                { color: active ? activeColor : colors.textSecondary },
                                            ]}
                                        >
                                            {value === 'income' ? 'Pemasukan' : 'Pengeluaran'}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </View>

                        {/* Nominal */}
                        <Text
                            style={[styles.amount, { color: amount > 0 ? colors.textPrimary : colors.textDisabled }]}
                            accessibilityLabel={`Nominal ${amount > 0 ? formatCurrency(amount) : 'kosong'}`}
                            testID="quick-add-amount"
                        >
                            {amount > 0 ? formatCurrency(amount) : 'Rp0'}
                        </Text>

                        {/* Pemilih dompet ringkas */}
                        {wallets.length > 0 ? (
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={styles.pillRow}
                                accessibilityLabel="Pilih dompet"
                            >
                                {wallets.map((wallet) => {
                                    const active = wallet.id === (selectedWalletId || defaultWalletId);
                                    return (
                                        <Pressable
                                            key={wallet.id}
                                            onPress={() => {
                                                if (hapticEnabled) HapticPattern.tap();
                                                setSelectedWalletId(wallet.id);
                                            }}
                                            accessibilityRole="radio"
                                            accessibilityState={{ selected: active }}
                                            accessibilityLabel={`Dompet ${wallet.name}`}
                                            style={[
                                                styles.walletChip,
                                                {
                                                    backgroundColor: active ? colors.primaryBg : colors.surfaceMuted,
                                                    borderColor: active ? colors.primary : colors.border,
                                                },
                                            ]}
                                        >
                                            <MaterialCommunityIcons
                                                name="wallet-outline"
                                                size={14}
                                                color={active ? colors.primary : colors.textSecondary}
                                            />
                                            <Text
                                                style={[
                                                    styles.categoryText,
                                                    { color: active ? colors.primary : colors.textSecondary },
                                                ]}
                                                numberOfLines={1}
                                            >
                                                {wallet.name}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </ScrollView>
                        ) : null}

                        {/* Kategori cepat dari store + default */}
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.pillRow}
                        >
                            {quickCategories.map((item) => {
                                const active = item.id === category;
                                return (
                                    <Pressable
                                        key={item.id}
                                        onPress={() => setCategory(item.id)}
                                        accessibilityRole="radio"
                                        accessibilityState={{ selected: active }}
                                        accessibilityLabel={`Kategori ${item.name}`}
                                        style={[
                                            styles.categoryChip,
                                            {
                                                backgroundColor: active ? colors.primaryBg : colors.surfaceMuted,
                                                borderColor: active ? colors.primary : 'transparent',
                                            },
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.categoryText,
                                                { color: active ? colors.primary : colors.textSecondary },
                                            ]}
                                        >
                                            {item.name}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </ScrollView>

                        {error ? (
                            <Animated.Text
                                entering={fadeSwap({ reduced: reducedMotion })}
                                style={[styles.error, { color: colors.danger }]}
                                accessibilityLiveRegion="polite"
                            >
                                {error}
                            </Animated.Text>
                        ) : null}

                        {/* Keypad 4×3 standar: 1-9, lalu [000][0][⌫] */}
                        <View style={styles.keypad}>
                            {NUMERIC_KEYS.map((key) => (
                                <Pressable
                                    key={key}
                                    onPress={() => pressKey(key)}
                                    accessibilityRole="button"
                                    accessibilityLabel={`Angka ${key}`}
                                    style={({ pressed }) => [
                                        styles.key,
                                        { backgroundColor: pressed ? colors.surfaceMuted : 'transparent' },
                                    ]}
                                >
                                    <Text style={[styles.keyText, { color: colors.textPrimary }]}>{key}</Text>
                                </Pressable>
                            ))}

                            <Pressable
                                onPress={() => pressKey('000')}
                                accessibilityRole="button"
                                accessibilityLabel="Tambah tiga nol"
                                style={({ pressed }) => [
                                    styles.key,
                                    { backgroundColor: pressed ? colors.surfaceMuted : 'transparent' },
                                ]}
                            >
                                <Text style={[styles.keyText, { color: colors.textSecondary }]}>000</Text>
                            </Pressable>
                            <Pressable
                                onPress={() => pressKey('0')}
                                accessibilityRole="button"
                                accessibilityLabel="Angka 0"
                                style={({ pressed }) => [
                                    styles.key,
                                    { backgroundColor: pressed ? colors.surfaceMuted : 'transparent' },
                                ]}
                            >
                                <Text style={[styles.keyText, { color: colors.textPrimary }]}>0</Text>
                            </Pressable>
                            <Pressable
                                onPress={handleBackspace}
                                onLongPress={handleClearDigits}
                                disabled={digits.length === 0}
                                accessibilityRole="button"
                                accessibilityLabel="Hapus satu digit"
                                accessibilityHint="Ketuk untuk hapus satu angka, tahan untuk hapus semua"
                                testID="quick-add-backspace"
                                style={({ pressed }) => [
                                    styles.key,
                                    { backgroundColor: pressed ? colors.surfaceMuted : 'transparent' },
                                ]}
                            >
                                <MaterialCommunityIcons
                                    name="backspace-outline"
                                    size={20}
                                    color={digits.length ? colors.textSecondary : colors.textDisabled}
                                />
                            </Pressable>
                        </View>

                        {/* Aksi — muat nyaman di layar 360dp */}
                        <View style={styles.actions}>
                            {onScanPress ? (
                                <Pressable
                                    onPress={onScanPress}
                                    accessibilityRole="button"
                                    accessibilityLabel="Scan struk"
                                    accessibilityHint="Buka kamera untuk scan struk ke transaksi"
                                    testID="quick-add-scan-btn"
                                    style={[
                                        styles.scanIconBtn,
                                        {
                                            backgroundColor: colors.primaryBg,
                                            borderColor: colors.border,
                                        },
                                    ]}
                                >
                                    <MaterialCommunityIcons
                                        name="camera-outline"
                                        size={20}
                                        color={colors.primary}
                                    />
                                </Pressable>
                            ) : null}
                            <Button
                                variant="ghost"
                                size="sm"
                                label="Lanjutan"
                                onPress={handleAdvanced}
                                disabled={!onOpenAdvanced}
                                style={styles.advancedBtn}
                            />
                            <Button
                                label="Simpan"
                                onPress={handleSave}
                                disabled={!canSave}
                                loading={saving}
                                style={styles.saveBtn}
                            />
                        </View>
                    </Animated.View>
                </KeyboardAvoidingView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        justifyContent: 'flex-end',
    },
    sheetWrapper: {
        width: '100%',
    },
    sheet: {
        borderTopLeftRadius: BorderRadius['4xl'],
        borderTopRightRadius: BorderRadius['4xl'],
        paddingHorizontal: Spacing.base,
        paddingTop: Spacing.sm,
        gap: Spacing.sm,
    },
    handle: {
        alignSelf: 'center',
        width: 40,
        height: 4,
        borderRadius: BorderRadius.full,
        opacity: 0.6,
        marginBottom: Spacing.xs,
    },
    typeRow: {
        flexDirection: 'row',
        gap: Spacing.sm,
    },
    typeButton: {
        flex: 1,
        minHeight: 44,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        borderRadius: BorderRadius['2xl'],
        borderWidth: 1,
    },
    typeText: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
    },
    amount: {
        fontFamily: FontFamily.heading,
        fontSize: 34,
        textAlign: 'center',
        fontVariant: ['tabular-nums'],
    },
    pillRow: {
        gap: Spacing.sm,
        paddingVertical: 2,
    },
    walletChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        paddingHorizontal: Spacing.md,
        paddingVertical: 6,
        borderRadius: BorderRadius.full,
        borderWidth: 1,
        minHeight: 34,
        maxWidth: 160,
    },
    categoryChip: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 8,
        borderRadius: BorderRadius.full,
        borderWidth: 1,
        minHeight: 36,
        justifyContent: 'center',
    },
    categoryText: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
    },
    error: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
        textAlign: 'center',
    },
    keypad: {
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    key: {
        width: '33.33%',
        minHeight: 52,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: BorderRadius.lg,
    },
    keyText: {
        fontFamily: FontFamily.heading,
        fontSize: 22,
    },
    actions: {
        flexDirection: 'row',
        gap: Spacing.sm,
        alignItems: 'center',
    },
    scanIconBtn: {
        width: 48,
        height: 48,
        borderRadius: BorderRadius['2xl'],
        borderWidth: 1,
        alignItems: 'center',
        justifyContent: 'center',
    },
    advancedBtn: {
        minHeight: 48,
        paddingHorizontal: Spacing.md,
    },
    saveBtn: {
        flex: 1,
        minHeight: 48,
    },
});
