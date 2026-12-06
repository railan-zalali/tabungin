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
import Animated, { FadeIn } from 'react-native-reanimated';
import { useReducedMotion } from '../../motion';
import { sheetIn } from '../../motion/presets';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Button } from './Button';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useWalletStore } from '../../store/useWalletStore';
import { useProfileStore } from '../../store/useProfileStore';
import { formatCurrency, parseRupiah } from '../../utils/currency';
import { HapticPattern } from '../../utils/hapticPatterns';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const;

interface QuickAddSheetProps {
    visible: boolean;
    onClose: () => void;
    /** Data awal dari command bar (CMD-8 "Lanjutan"). */
    initial?: {
        amount?: number;
        type?: 'income' | 'expense';
        category?: string;
        note?: string;
    };
    /** Buka form penuh dengan data yang sama (TX-2). */
    onOpenAdvanced?: (initial: {
        amount: number;
        type: 'income' | 'expense';
        category: string;
        note: string;
    }) => void;
    /**
     * OCR-1 pintu masuk #2: ikon kamera → OcrScan langsung (CMD-6/OCR-1).
     * Sheet ditutup dulu oleh pemanggil sebelum menavigasi.
     */
    onScanPress?: () => void;
}

export function QuickAddSheet({ visible, onClose, initial, onOpenAdvanced, onScanPress }: QuickAddSheetProps) {
    const { colors, hapticEnabled } = useTheme();
    const reducedMotion = useReducedMotion();

    const [digits, setDigits] = useState('');
    const [type, setType] = useState<'income' | 'expense'>('expense');
    const [category, setCategory] = useState<string>(initial?.category ?? 'Makan & Minum');
    const [selectedWalletId, setSelectedWalletId] = useState<string>('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const addTransaction = useTransactionStore((s) => s.addTransaction);
    const wallets = useWalletStore((s) => s.wallets);
    const activeProfileId = useProfileStore((s) => s.activeProfileId);

    // Kategori umum (selaras dengan CategoryColors) supaya pencatatan cepat tidak butuh menggulir.
    const quickCategories = useMemo(
        () => (type === 'income' ? ['Gaji', 'Freelance', 'Bisnis', 'Hadiah'] : ['Makan & Minum', 'Transport', 'Belanja', 'Tagihan']),
        [type]
    );

    // Reset state tiap kali sheet dibuka, hormati data awal dari command bar.
    useEffect(() => {
        if (!visible) return;
        const nextType = initial?.type ?? 'expense';
        setDigits(initial?.amount ? String(Math.round(initial.amount)) : '');
        setType(nextType);
        setCategory(initial?.category ?? (nextType === 'income' ? 'Gaji' : 'Makan & Minum'));
        const currentWallets = useWalletStore.getState().wallets;
        const defaultWallet = currentWallets.find((w) => w.is_default) ?? currentWallets[0];
        setSelectedWalletId(defaultWallet?.id ?? '');
        setError(null);
    }, [initial, visible]);

    const handleTypeChange = useCallback((nextType: 'income' | 'expense') => {
        setType(nextType);
        setCategory(nextType === 'income' ? 'Gaji' : 'Makan & Minum');
    }, []);

    const amount = parseRupiah(digits) || 0;
    const canSave = amount > 0 && !saving;

    const pressKey = useCallback(
        (key: string) => {
            if (hapticEnabled) HapticPattern.tap();
            setDigits((prev) => {
                // Cegah leading zero yang tidak perlu (termasuk '000' saat kosong).
                if (!prev || prev === '0') {
                    return key === '000' || key === '0' ? '' : key;
                }
                if (prev.length + key.length > 12) return prev;
                return prev + key;
            });
        },
        [hapticEnabled]
    );

    const handleSave = useCallback(async () => {
        if (!canSave) return;
        const walletId = selectedWalletId || wallets.find((w) => w.is_default)?.id || wallets[0]?.id;
        if (!walletId) {
            setError('Buat dompet dulu di Beranda.');
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await addTransaction({
                type,
                amount,
                category,
                note: initial?.note ?? category,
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
        activeProfileId, addTransaction, amount, canSave, category, hapticEnabled,
        initial?.note, onClose, selectedWalletId, type, wallets,
    ]);

    const handleAdvanced = useCallback(() => {
        if (!canSave || !onOpenAdvanced) return;
        onOpenAdvanced({ amount, type, category, note: initial?.note ?? category });
        onClose();
    }, [amount, canSave, category, initial?.note, onClose, onOpenAdvanced, type]);

    // MOT-2: masuk sheet memakai preset bertoken sheetIn() (varian reduced
    // otomatis, tanpa `.springify()` mentah).
    const sheetEntrance = sheetIn({ reduced: reducedMotion });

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
                    behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                    style={styles.sheetWrapper}
                >
                    <Animated.View
                        entering={sheetEntrance}
                        style={[styles.sheet, { backgroundColor: colors.surfaceCard }]}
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
                                            name={value === 'income' ? 'arrow-up-circle-outline' : 'arrow-down-circle-outline'}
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
                        >
                            {amount > 0 ? formatCurrency(amount) : 'Rp0'}
                        </Text>

                        {/* Pemilih dompet eksplisit */}
                        {wallets.length > 0 ? (
                            <ScrollView
                                horizontal
                                showsHorizontalScrollIndicator={false}
                                contentContainerStyle={styles.categoryRow}
                            >
                                {wallets.map((wallet) => {
                                    const active = wallet.id === selectedWalletId;
                                    return (
                                        <Pressable
                                            key={wallet.id}
                                            onPress={() => setSelectedWalletId(wallet.id)}
                                            accessibilityRole="radio"
                                            accessibilityState={{ selected: active }}
                                            accessibilityLabel={`Dompet ${wallet.name}`}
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
                                                {wallet.name}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </ScrollView>
                        ) : null}

                        {/* Kategori cepat */}
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.categoryRow}
                        >
                            {quickCategories.map((item) => {
                                const active = item === category;
                                return (
                                    <Pressable
                                        key={item}
                                        onPress={() => setCategory(item)}
                                        accessibilityRole="radio"
                                        accessibilityState={{ selected: active }}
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
                                            {item}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </ScrollView>

                        {error ? (
                            <Animated.Text
                                entering={FadeIn.duration(120)}
                                style={[styles.error, { color: colors.danger }]}
                                accessibilityLiveRegion="polite"
                            >
                                {error}
                            </Animated.Text>
                        ) : null}

                        {/* Keypad */}
                        <View style={styles.keypad}>
                            {KEYS.map((key) => (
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
                                onPress={() => {
                                    if (hapticEnabled) HapticPattern.tap();
                                    setDigits((prev) => prev.slice(0, -1));
                                }}
                                onLongPress={() => {
                                    if (hapticEnabled) HapticPattern.tap();
                                    setDigits('');
                                }}
                                disabled={digits.length === 0}
                                accessibilityRole="button"
                                accessibilityLabel="Hapus satu digit"
                                accessibilityHint="Tahan lama untuk menghapus seluruh nominal"
                                style={styles.key}
                            >
                                <MaterialCommunityIcons
                                    name="backspace-outline"
                                    size={20}
                                    color={digits.length ? colors.textSecondary : colors.textDisabled}
                                />
                            </Pressable>
                            <Pressable
                                onPress={() => pressKey('000')}
                                accessibilityRole="button"
                                accessibilityLabel="Tambah tiga nol"
                                style={styles.key}
                            >
                                <Text style={[styles.keyText, { color: colors.textSecondary }]}>000</Text>
                            </Pressable>
                        </View>

                        {/* Aksi */}
                        <View style={styles.actions}>
                            {onScanPress ? (
                                <Button
                                    variant="ghost"
                                    label="Scan struk"
                                    accessibilityHint="Buka kamera untuk scan struk ke transaksi"
                                    onPress={onScanPress}
                                    icon={
                                        <MaterialCommunityIcons
                                            name="camera-outline"
                                            size={18}
                                            color={colors.primary}
                                        />
                                    }
                                />
                            ) : null}
                            <Button
                                variant="ghost"
                                label="Lanjutan"
                                onPress={handleAdvanced}
                                disabled={!canSave || !onOpenAdvanced}
                            />
                            <Button
                                label="Simpan"
                                onPress={handleSave}
                                disabled={!canSave}
                                loading={saving}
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
        paddingBottom: Spacing.lg,
        gap: Spacing.md,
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
    categoryRow: {
        gap: Spacing.sm,
        paddingVertical: 2,
    },
    categoryChip: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 10,
        borderRadius: BorderRadius.full,
        borderWidth: 1,
        minHeight: 44,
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
    },
    keyText: {
        fontFamily: FontFamily.heading,
        fontSize: 22,
    },
    actions: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        gap: Spacing.sm,
        alignItems: 'center',
    },
});