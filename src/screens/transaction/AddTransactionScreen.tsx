import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Alert,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import DateTimePicker from '@react-native-community/datetimepicker';
import { BorderRadius } from '../../constants/theme';
import { Layout } from '../../constants/layout';
import { HapticPattern } from '../../utils/hapticPatterns';
import { FontFamily, FontSize, Typography } from '../../constants/typography';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import { useOcrPrefill } from '../../hooks/useOcrPrefill';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useProfileStore } from '../../store/useProfileStore';
import { useOcrStore } from '../../store/useOcrStore';
import { useTheme } from '../../store/useThemeStore';
import { useTransactionStore } from '../../store/useTransactionStore';
import { useWalletStore } from '../../store/useWalletStore';
import type { TransactionNavigationProp, TransactionStackParamList } from '../../types/navigation';
import type { TransactionType } from '../../types/transaction';
import { formatInputRupiah, formatRupiah, parseRupiah } from '../../utils/currency';
import { resolveCategoriesForType, resolveCategoryByKey } from '../../utils/categoryResolver';
import { formatDateLong } from '../../utils/date';
import { validateAmount } from '../../utils/validation';
import { resolveWalletContextMeta } from '../../utils/walletContext';
import { AppScreenHeader } from '../../components/common/AppScreenHeader';
import { ContentPanel } from '../../components/common/ContentPanel';
import { ContextBadge } from '../../components/common/ContextBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { PrimaryActionBar } from '../../components/common/PrimaryActionBar';
import { ScreenShell } from '../../components/common/ScreenShell';
import { SectionHeader } from '../../components/common/SectionHeader';
import { StatePanel } from '../../components/common/StatePanel';
import { CategoryPicker } from '../../components/transaction/CategoryPicker';
import { ConfidenceBadge } from '../../components/ocr/ConfidenceBadge';
import { ReceiptPreview } from '../../components/ocr/ReceiptPreview';

type AddTransactionRouteProp = RouteProp<TransactionStackParamList, 'AddTransaction'>;

const TYPE_OPTIONS: Array<{
    id: TransactionType;
    label: string;
    icon: string;
}> = [
    { id: 'expense', label: 'Pengeluaran', icon: 'arrow-up-bold' },
    { id: 'income', label: 'Pemasukan', icon: 'arrow-down-bold' },
    { id: 'transfer', label: 'Transfer', icon: 'swap-horizontal' },
];

function InlineError({ message, color }: { message: string; color: string }) {
    return (
        <View style={stylesStatic.inlineErrorRow}>
            <MaterialCommunityIcons name="alert-circle" size={14} color={color} />
            <Text style={[stylesStatic.inlineErrorText, { color }]}>{message}</Text>
        </View>
    );
}

export function AddTransactionScreen() {
    const navigation = useNavigation<TransactionNavigationProp<'AddTransaction'>>();
    const route = useRoute<AddTransactionRouteProp>();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const { insets } = useScreenLayout();
    const activeProfileId = useProfileStore((state) => state.activeProfileId);
    const { addTransaction, editTransaction, getTransactionById, isLoading } = useTransactionStore();
    const linkReceipt = useOcrStore((state) => state.linkReceipt);
    const discardReceipt = useOcrStore((state) => state.discardReceipt);
    const { wallets, loadWallets } = useWalletStore();
    const loadCategories = useCategoryStore((state) => state.loadCategories);
    const storedCategories = useCategoryStore((state) => state.categories);
    const categoryCount = storedCategories.length;
    const editId = route.params?.editId;
    const isEditMode = Boolean(editId);
    const paramWalletId = (route.params as { walletId?: string } | undefined)?.walletId;
    const hasInitialPrefill = !isEditMode && !route.params?.ocrPrefill;

    const [txType, setTxType] = useState<TransactionType>(route.params?.type ?? 'expense');
    const [amountInput, setAmountInput] = useState(() =>
        hasInitialPrefill && typeof route.params?.amount === 'number' && route.params.amount > 0
            ? formatInputRupiah(String(Math.round(route.params.amount)))
            : '',
    );
    const [category, setCategory] = useState('');
    const [note, setNote] = useState(() => (hasInitialPrefill ? (route.params?.note ?? '') : ''));
    const [date, setDate] = useState(new Date());
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [selectedWalletId, setSelectedWalletId] = useState(() => (hasInitialPrefill ? (paramWalletId ?? '') : ''));
    const [toWalletId, setToWalletId] = useState('');
    const [isPrefilling, setIsPrefilling] = useState(false);
    const [amountError, setAmountError] = useState<string | null>(null);
    const [categoryError, setCategoryError] = useState<string | null>(null);
    const [walletError, setWalletError] = useState<string | null>(null);
    const [toWalletError, setToWalletError] = useState<string | null>(null);
    const [receiptId, setReceiptId] = useState<string | null>(null);
    const [ocrImageUri, setOcrImageUri] = useState<string | null>(null);
    const [ocrMeta, setOcrMeta] = useState<{
        overall: number;
        amount: number;
        date: number;
        merchant: number;
        category: number;
    } | null>(null);

    // Struk hasil scan baru dianggap permanen setelah transaksi tersimpan.
    // Kalau form ditutup lebih dulu, baris receipt yang belum tertaut dibuang.
    const savedRef = useRef(false);
    const receiptIdRef = useRef<string | null>(null);
    receiptIdRef.current = receiptId;

    useEffect(
        () => () => {
            const pending = receiptIdRef.current;
            if (!pending || savedRef.current) return;
            void useOcrStore.getState().discardReceipt(pending);
        },
        [],
    );

    useEffect(() => {
        loadWallets().catch((error) => console.error('Failed to load wallets:', error));
    }, [loadWallets]);

    useEffect(() => {
        if (categoryCount === 0) {
            loadCategories().catch((error) => console.error('Failed to load categories:', error));
        }
    }, [categoryCount, loadCategories]);

    useEffect(() => {
        if (!selectedWalletId && wallets.length > 0) {
            const defaultWallet = wallets.find((wallet) => wallet.is_default);
            setSelectedWalletId(defaultWallet?.id || wallets[0].id);
        }
    }, [selectedWalletId, wallets]);

    useEffect(() => {
        if (txType !== 'transfer') return;
        if (wallets.length < 2) {
            if (toWalletId) setToWalletId('');
            return;
        }
        const hasValidDest =
            Boolean(toWalletId) &&
            toWalletId !== selectedWalletId &&
            wallets.some((wallet) => wallet.id === toWalletId);
        if (!hasValidDest) {
            const fallbackDest = wallets.find((wallet) => wallet.id !== selectedWalletId);
            setToWalletId(fallbackDest?.id ?? '');
            setToWalletError(null);
        }
    }, [txType, selectedWalletId, toWalletId, wallets]);

    useEffect(() => {
        let isMounted = true;

        async function loadTransactionForEdit() {
            if (!editId) return;

            setIsPrefilling(true);
            try {
                const transaction = await getTransactionById(editId);
                if (!transaction) {
                    Alert.alert('Transaksi tidak ditemukan', 'Data transaksi sudah tidak tersedia.');
                    navigation.goBack();
                    return;
                }

                if (!isMounted) return;

                setTxType(transaction.type);
                setAmountInput(formatInputRupiah(String(transaction.amount)));
                setCategory(transaction.category);
                setNote(transaction.note ?? '');
                setDate(new Date(transaction.date));
                setSelectedWalletId(transaction.wallet_id ?? '');
                setToWalletId(transaction.to_wallet_id ?? '');
            } finally {
                if (isMounted) {
                    setIsPrefilling(false);
                }
            }
        }

        loadTransactionForEdit().catch((error) => {
            console.error('Failed to prefill transaction:', error);
            setIsPrefilling(false);
        });

        return () => {
            isMounted = false;
        };
    }, [editId, getTransactionById, navigation]);

    // Prefill handoff dari CommandBar / QuickAddSheet ("Lanjutan"):
    // terapkan type, amount, category (resolusi nama -> id), note, dan walletId
    // sekali per kombinasi param supaya tidak menimpa koreksi manual pengguna.
    const appliedRoutePrefillRef = useRef<string | null>(null);
    useEffect(() => {
        if (isEditMode || route.params?.ocrPrefill) return;
        const { type: paramType, amount: paramAmount, category: paramCategory, note: paramNote } = route.params ?? {};
        const hasPrefill =
            paramType !== undefined ||
            (typeof paramAmount === 'number' && paramAmount > 0) ||
            Boolean(paramCategory) ||
            paramNote !== undefined ||
            Boolean(paramWalletId);
        if (!hasPrefill) return;

        const signature = JSON.stringify({
            paramType,
            paramAmount,
            paramCategory,
            paramNote,
            paramWalletId,
        });
        if (appliedRoutePrefillRef.current === signature) return;
        appliedRoutePrefillRef.current = signature;

        const nextType: 'income' | 'expense' = paramType ?? 'expense';
        if (paramType) {
            setTxType(paramType);
        }
        if (typeof paramAmount === 'number' && paramAmount > 0) {
            setAmountInput(formatInputRupiah(String(Math.round(paramAmount))));
            setAmountError(null);
        }
        if (paramCategory) {
            const available = resolveCategoriesForType(nextType, storedCategories);
            const normalized = paramCategory.trim().toLowerCase();
            const matched = available.find(
                (item) => item.id === paramCategory || item.name.trim().toLowerCase() === normalized,
            );
            setCategory(matched?.id ?? resolveCategoryByKey(paramCategory, storedCategories)?.id ?? paramCategory);
            setCategoryError(null);
        }
        if (paramNote !== undefined) {
            setNote(paramNote);
        }
        if (paramWalletId) {
            setSelectedWalletId(paramWalletId);
            setWalletError(null);
        }
    }, [isEditMode, paramWalletId, route.params, storedCategories]);

    // T9: prefill hasil OCR diterapkan lewat hook — form tidak menangani
    // rincian OCR langsung (lihat src/hooks/useOcrPrefill.ts).
    useOcrPrefill(route.params?.ocrPrefill, isEditMode, {
        setTxType,
        setAmountInput,
        setCategory,
        setNote,
        setDate,
        setReceiptId,
        setOcrImageUri,
        setOcrMeta,
        setAmountError,
        setCategoryError,
    });

    const amount = parseRupiah(amountInput);
    const isTransfer = txType === 'transfer';
    const selectedWallet = wallets.find((wallet) => wallet.id === selectedWalletId);
    const destinationWallet = wallets.find((wallet) => wallet.id === toWalletId);
    const walletContext = resolveWalletContextMeta(selectedWallet, activeProfileId);
    const accentColor = txType === 'income' ? colors.success : isTransfer ? colors.info : colors.danger;
    const accentBg = txType === 'income' ? colors.successBg : isTransfer ? colors.infoBg : colors.dangerBg;
    const heroIcon = txType === 'income' ? 'arrow-down-bold' : isTransfer ? 'swap-horizontal' : 'arrow-up-bold';
    const heroTitle =
        txType === 'income'
            ? 'Pemasukan masuk lebih rapi'
            : isTransfer
              ? 'Pindah saldo antar-dompet akurat'
              : 'Pengeluaran tercatat tanpa ribet';
    const isFormReady = isTransfer
        ? amount > 0 && Boolean(selectedWalletId) && Boolean(toWalletId) && selectedWalletId !== toWalletId
        : amount > 0 && Boolean(category) && Boolean(selectedWalletId);

    const handleDateChange = (event: { type?: string }, selectedDate?: Date) => {
        if (Platform.OS === 'android') {
            setShowDatePicker(false);
            if (event?.type === 'dismissed') return;
        }
        if (selectedDate) {
            setDate(selectedDate);
        }
    };

    const handleSave = async () => {
        let valid = true;
        const nextAmountError = validateAmount(amount);

        if (nextAmountError) {
            setAmountError(nextAmountError);
            valid = false;
        }

        if (!selectedWalletId) {
            setWalletError(
                isTransfer
                    ? 'Pilih dompet asal dulu sebelum memindahkan saldo.'
                    : 'Pilih dompet dulu supaya transaksi masuk ke konteks yang benar.',
            );
            valid = false;
        }

        if (isTransfer) {
            if (!toWalletId) {
                setToWalletError('Pilih dompet tujuan dulu untuk memindahkan saldo.');
                valid = false;
            } else if (selectedWalletId === toWalletId) {
                setToWalletError('Dompet asal dan dompet tujuan tidak boleh sama.');
                valid = false;
            }
        } else if (!category) {
            setCategoryError('Pilih kategori dulu supaya ringkasan dan laporan tetap presisi.');
            valid = false;
        }

        if (!valid) {
            HapticPattern.error();
            return;
        }

        const payload = {
            type: txType,
            amount,
            category: isTransfer ? 'transfer' : category,
            note: note.trim() || null,
            date: date.getTime(),
            wallet_id: selectedWalletId,
            to_wallet_id: isTransfer ? toWalletId : null,
        };

        try {
            if (isEditMode && editId) {
                await editTransaction(editId, {
                    ...payload,
                    // Jangan menimpa source transaksi lama saat edit biasa.
                    ...(receiptId ? { receipt_id: receiptId } : {}),
                });
            } else {
                const transaction = await addTransaction({
                    ...payload,
                    receipt_id: receiptId,
                    source: receiptId ? 'ocr' : 'manual',
                });

                if (receiptId) {
                    await linkReceipt(receiptId, transaction.id).catch((linkError) => {
                        console.warn('[AddTransaction] Gagal menautkan struk:', linkError);
                    });
                }
            }

            loadWallets().catch(console.error);
            savedRef.current = true;
            HapticPattern.success();
            navigation.goBack();
        } catch (error) {
            console.error('[AddTransaction] Gagal menyimpan transaksi:', error);
            HapticPattern.error();
            Alert.alert('Gagal menyimpan', 'Transaksi belum berhasil disimpan. Coba lagi.');
        }
    };

    // Scan ulang membuang struk lama dulu supaya tidak ada baris yatim.
    const handleRescan = () => {
        const pendingReceiptId = receiptIdRef.current;
        if (pendingReceiptId) {
            void discardReceipt(pendingReceiptId);
        }
        setReceiptId(null);
        setOcrImageUri(null);
        setOcrMeta(null);
        navigation.navigate('OcrScan');
    };

    return (
        <ScreenShell topInset={false} bottomInset={false} surfaceVariant="alt">
            <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.flex}>
                <AppScreenHeader
                    title={isEditMode ? 'Edit transaksi' : 'Tambah transaksi'}
                    subtitle={
                        isEditMode
                            ? 'Rapikan nominal, kategori, dan konteks dompet tanpa keluar dari flow utama.'
                            : 'Catat arus uang harian dengan urutan yang cepat dan tetap jelas.'
                    }
                    showClose
                    onClosePress={() => navigation.goBack()}
                    variant="transparent"
                />

                {isPrefilling ? (
                    <View style={styles.centerState}>
                        <StatePanel
                            icon="progress-clock"
                            title="Menyiapkan data transaksi"
                            description="Detail transaksi sedang dimuat supaya kamu bisa langsung mengoreksi bagian yang perlu."
                            loading
                        />
                    </View>
                ) : wallets.length === 0 ? (
                    <View style={styles.centerState}>
                        <EmptyState
                            icon="wallet-outline"
                            title="Belum ada dompet aktif"
                            description="Tambahkan dompet dulu agar transaksi bisa dicatat ke konteks personal atau bersama yang tepat."
                            actionLabel="Atur dompet"
                            onAction={() => navigation.navigate('Wallets', { screen: 'AddWallet' })}
                        />
                    </View>
                ) : (
                    <>
                        <ScrollView
                            showsVerticalScrollIndicator={false}
                            keyboardShouldPersistTaps="handled"
                            contentContainerStyle={[
                                styles.content,
                                { paddingBottom: Math.max(insets.bottom, Layout.footerSpacing) + 112 },
                            ]}
                        >
                            <ContentPanel style={styles.heroPanel}>
                                <View style={styles.heroTopRow}>
                                    <View style={styles.heroCopy}>
                                        <Text style={styles.eyebrow}>Flow cepat harian</Text>
                                        <Text style={styles.heroTitle}>{heroTitle}</Text>
                                    </View>
                                    <View style={[styles.heroIconWrap, { backgroundColor: accentBg }]}>
                                        <MaterialCommunityIcons
                                            name={heroIcon as any}
                                            size={24}
                                            color={accentColor}
                                        />
                                    </View>
                                </View>

                                {!isEditMode && !isTransfer ? (
                                    <TouchableOpacity
                                        style={styles.scanCta}
                                        onPress={() => navigation.navigate('OcrScan')}
                                        accessibilityRole="button"
                                        accessibilityLabel="Scan struk untuk mengisi form otomatis"
                                    >
                                        <View style={styles.scanIconWrap}>
                                            <MaterialCommunityIcons name="line-scan" size={22} color={colors.primary} />
                                        </View>
                                        <View style={styles.scanCopy}>
                                            <Text style={styles.scanTitle}>Scan struk</Text>
                                            <Text style={styles.scanSubtitle}>Isi nominal, tanggal, dan merchant dari foto.</Text>
                                        </View>
                                        <MaterialCommunityIcons name="chevron-right" size={20} color={colors.textTertiary} />
                                    </TouchableOpacity>
                                ) : null}

                                <View style={styles.typeToggleContainer}>
                                    {TYPE_OPTIONS.map((option) => {
                                        const active = option.id === txType;
                                        const optionAccent =
                                            option.id === 'income'
                                                ? colors.success
                                                : option.id === 'transfer'
                                                  ? colors.info
                                                  : colors.danger;
                                        const optionBg =
                                            option.id === 'income'
                                                ? colors.successBg
                                                : option.id === 'transfer'
                                                  ? colors.infoBg
                                                  : colors.dangerBg;

                                        return (
                                            <TouchableOpacity
                                                key={option.id}
                                                style={[
                                                    styles.typeBtn,
                                                    active
                                                        ? {
                                                              backgroundColor: optionAccent,
                                                              borderColor: optionAccent,
                                                          }
                                                        : null,
                                                ]}
                                                onPress={() => {
                                                    setTxType(option.id);
                                                    setCategory('');
                                                    setCategoryError(null);
                                                    setAmountError(null);
                                                    setToWalletError(null);
                                                }}
                                                accessibilityRole="button"
                                                accessibilityLabel={`Tipe ${option.label}`}
                                                accessibilityState={{ selected: active }}
                                            >
                                                <View style={[styles.typeIconWrap, !active ? { backgroundColor: optionBg } : null]}>
                                                    <MaterialCommunityIcons
                                                        name={option.icon as any}
                                                        size={18}
                                                        color={active ? colors.textInverse : optionAccent}
                                                    />
                                                </View>
                                                <Text
                                                    style={[styles.typeBtnText, active ? styles.typeBtnTextActive : null]}
                                                    numberOfLines={1}
                                                >
                                                    {option.label}
                                                </Text>
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>

                                <View style={styles.amountSection}>
                                    <View style={styles.labelWithBadge}>
                                        <Text style={styles.fieldLabel}>Nominal</Text>
                                        {ocrMeta ? <ConfidenceBadge confidence={ocrMeta.amount} compact /> : null}
                                    </View>
                                    <View
                                        style={[
                                            styles.amountContainer,
                                            { borderColor: amountError ? colors.danger : colors.border },
                                        ]}
                                    >
                                        <Text style={styles.currencyPrefix}>Rp</Text>
                                        <TextInput
                                            style={[styles.amountInput, amountInput.length > 11 ? styles.amountInputCompact : null]}
                                            value={amountInput}
                                            onChangeText={(text) => {
                                                setAmountInput(formatInputRupiah(text));
                                                setAmountError(null);
                                            }}
                                            keyboardType="numeric"
                                            placeholder="0"
                                            placeholderTextColor={colors.textDisabled}
                                            autoFocus={!isEditMode && !route.params?.amount && !route.params?.ocrPrefill}
                                        />
                                    </View>
                                    {amountError ? <InlineError message={amountError} color={colors.danger} /> : null}
                                </View>

                                <View style={styles.heroBadgeRow}>
                                    <ContextBadge icon="calendar-blank-outline" label={formatDateLong(date.getTime())} tone="neutral" />
                                    {isTransfer && selectedWallet && destinationWallet ? (
                                        <ContextBadge
                                            icon="swap-horizontal"
                                            label={`${selectedWallet.name} → ${destinationWallet.name}`}
                                            tone="neutral"
                                        />
                                    ) : (
                                        <ContextBadge icon={walletContext.icon} label={walletContext.label} tone={walletContext.tone} />
                                    )}
                                </View>
                            </ContentPanel>

                            {ocrMeta ? (
                                <ContentPanel compact style={styles.ocrPanel}>
                                    <View style={styles.ocrHeader}>
                                        <View style={styles.ocrIconWrap}>
                                            <MaterialCommunityIcons name="line-scan" size={20} color={colors.primary} />
                                        </View>
                                        <View style={styles.ocrCopy}>
                                            <Text style={styles.ocrTitle}>Diisi dari scan struk</Text>
                                            <Text style={styles.ocrSubtitle}>
                                                Field bertanda masih bisa diubah sebelum disimpan.
                                            </Text>
                                        </View>
                                        <ConfidenceBadge confidence={ocrMeta.overall} compact />
                                    </View>

                                    {ocrImageUri ? (
                                        <ReceiptPreview
                                            imageUri={ocrImageUri}
                                            height={140}
                                            onRetake={handleRescan}
                                        />
                                    ) : null}

                                    <TouchableOpacity
                                        style={styles.ocrRescan}
                                        onPress={handleRescan}
                                    >
                                        <MaterialCommunityIcons name="camera-retake-outline" size={16} color={colors.primary} />
                                        <Text style={styles.ocrRescanText}>Scan ulang struk</Text>
                                    </TouchableOpacity>
                                </ContentPanel>
                            ) : null}

                            <ContentPanel>
                                <SectionHeader
                                    title={isTransfer ? 'Dompet asal & tujuan' : 'Konteks transaksi'}
                                    subtitle={
                                        isTransfer
                                            ? 'Saldo dompet asal akan berkurang dan dompet tujuan bertambah secara otomatis.'
                                            : 'Pastikan transaksi masuk ke dompet yang tepat sebelum memilih kategori.'
                                    }
                                />

                                {isTransfer ? <Text style={styles.fieldLabel}>Dompet Asal</Text> : null}
                                <View style={styles.walletList}>
                                    {wallets.map((wallet) => {
                                        const active = wallet.id === selectedWalletId;
                                        const contextMeta = resolveWalletContextMeta(wallet, activeProfileId);
                                        return (
                                            <TouchableOpacity
                                                key={wallet.id}
                                                style={[
                                                    styles.walletBtn,
                                                    active
                                                        ? {
                                                              borderColor: wallet.color,
                                                              backgroundColor: colors.primaryBg,
                                                          }
                                                        : null,
                                                ]}
                                                onPress={() => {
                                                    setSelectedWalletId(wallet.id);
                                                    setWalletError(null);
                                                    if (isTransfer && wallet.id === toWalletId) {
                                                        const nextDest = wallets.find((item) => item.id !== wallet.id);
                                                        setToWalletId(nextDest?.id ?? '');
                                                        setToWalletError(null);
                                                    }
                                                }}
                                            >
                                                <View
                                                    style={[
                                                        styles.walletIconBg,
                                                        { backgroundColor: active ? wallet.color : colors.surfaceAlt },
                                                    ]}
                                                >
                                                    <MaterialCommunityIcons
                                                        name={
                                                            wallet.type === 'bank'
                                                                ? 'bank-outline'
                                                                : wallet.type === 'e-wallet'
                                                                  ? 'cellphone'
                                                                  : wallet.type === 'cash'
                                                                    ? 'cash'
                                                                    : 'wallet-outline'
                                                        }
                                                        size={18}
                                                        color={active ? colors.textInverse : colors.textSecondary}
                                                    />
                                                </View>
                                                <View style={styles.walletCopy}>
                                                    <Text style={styles.walletName}>{wallet.name}</Text>
                                                    <Text style={styles.walletMeta}>
                                                        {contextMeta.label} · {formatRupiah(wallet.balance || 0)}
                                                    </Text>
                                                </View>
                                                {wallet.is_default ? (
                                                    <MaterialCommunityIcons name="star-outline" size={16} color={colors.warning} />
                                                ) : null}
                                            </TouchableOpacity>
                                        );
                                    })}
                                </View>
                                {walletError ? <InlineError message={walletError} color={colors.danger} /> : null}

                                {isTransfer ? (
                                    <View style={styles.transferDestSection}>
                                        <Text style={styles.fieldLabel}>Dompet Tujuan</Text>
                                        {wallets.length < 2 ? (
                                            <View style={styles.transferHintCard}>
                                                <MaterialCommunityIcons
                                                    name="information-outline"
                                                    size={20}
                                                    color={colors.info}
                                                />
                                                <View style={styles.transferHintCopy}>
                                                    <Text style={styles.transferHintTitle}>
                                                        Butuh minimal 2 dompet untuk transfer
                                                    </Text>
                                                    <Text style={styles.transferHintText}>
                                                        Tambahkan satu dompet lagi (misalnya Bank, E-Wallet, atau Tunai) agar bisa memindahkan saldo.
                                                    </Text>
                                                    <TouchableOpacity
                                                        style={styles.transferHintAction}
                                                        onPress={() => navigation.navigate('Wallets', { screen: 'AddWallet' })}
                                                        accessibilityRole="button"
                                                        accessibilityLabel="Tambah dompet baru"
                                                    >
                                                        <Text style={styles.transferHintActionText}>Tambah dompet</Text>
                                                    </TouchableOpacity>
                                                </View>
                                            </View>
                                        ) : (
                                            <View style={styles.walletList}>
                                                {wallets.map((wallet) => {
                                                    const isSameAsSource = wallet.id === selectedWalletId;
                                                    const active = wallet.id === toWalletId && !isSameAsSource;
                                                    const contextMeta = resolveWalletContextMeta(wallet, activeProfileId);
                                                    return (
                                                        <TouchableOpacity
                                                            key={`dest-${wallet.id}`}
                                                            style={[
                                                                styles.walletBtn,
                                                                active
                                                                    ? {
                                                                          borderColor: colors.info,
                                                                          backgroundColor: colors.infoBg,
                                                                      }
                                                                    : null,
                                                                isSameAsSource ? styles.walletBtnDisabled : null,
                                                            ]}
                                                            onPress={() => {
                                                                if (isSameAsSource) {
                                                                    setToWalletError('Dompet asal dan dompet tujuan tidak boleh sama.');
                                                                    return;
                                                                }
                                                                setToWalletId(wallet.id);
                                                                setToWalletError(null);
                                                            }}
                                                            accessibilityRole="button"
                                                            accessibilityLabel={`Dompet tujuan ${wallet.name}`}
                                                            accessibilityState={{ selected: active, disabled: isSameAsSource }}
                                                        >
                                                            <View
                                                                style={[
                                                                    styles.walletIconBg,
                                                                    { backgroundColor: active ? colors.info : colors.surfaceAlt },
                                                                ]}
                                                            >
                                                                <MaterialCommunityIcons
                                                                    name={
                                                                        wallet.type === 'bank'
                                                                            ? 'bank-outline'
                                                                            : wallet.type === 'e-wallet'
                                                                              ? 'cellphone'
                                                                              : wallet.type === 'cash'
                                                                                ? 'cash'
                                                                                : 'wallet-outline'
                                                                    }
                                                                    size={18}
                                                                    color={active ? colors.textInverse : colors.textSecondary}
                                                                />
                                                            </View>
                                                            <View style={styles.walletCopy}>
                                                                <Text style={styles.walletName}>{wallet.name}</Text>
                                                                <Text style={styles.walletMeta}>
                                                                    {isSameAsSource
                                                                        ? 'Dipilih sebagai dompet asal'
                                                                        : `${contextMeta.label} · ${formatRupiah(wallet.balance || 0)}`}
                                                                </Text>
                                                            </View>
                                                            {active ? (
                                                                <MaterialCommunityIcons
                                                                    name="check-circle"
                                                                    size={18}
                                                                    color={colors.info}
                                                                />
                                                            ) : null}
                                                        </TouchableOpacity>
                                                    );
                                                })}
                                            </View>
                                        )}
                                        {toWalletError ? <InlineError message={toWalletError} color={colors.danger} /> : null}
                                    </View>
                                ) : selectedWallet ? (
                                    <ContextBadge
                                        icon={walletContext.icon}
                                        label={walletContext.description}
                                        tone={walletContext.tone}
                                    />
                                ) : null}
                            </ContentPanel>

                            <ContentPanel>
                                <SectionHeader
                                    title={isTransfer ? 'Waktu transfer' : 'Kategori dan waktu'}
                                    subtitle={
                                        isTransfer
                                            ? 'Transfer tidak dihitung sebagai pemasukan atau pengeluaran di laporan.'
                                            : 'Tambahkan penanda yang membuat laporan dan evaluasi bulanan tetap presisi.'
                                    }
                                />

                                <View style={styles.dateRow}>
                                    <TouchableOpacity style={styles.dateBtn} onPress={() => setShowDatePicker(true)}>
                                        <MaterialCommunityIcons name="calendar-outline" size={20} color={colors.primary} />
                                        <View style={styles.dateCopy}>
                                            <Text style={styles.dateLabel}>
                                                {isTransfer ? 'Tanggal transfer' : 'Tanggal transaksi'}
                                            </Text>
                                            <Text style={styles.dateText}>{formatDateLong(date.getTime())}</Text>
                                        </View>
                                        {ocrMeta ? <ConfidenceBadge confidence={ocrMeta.date} compact /> : null}
                                    </TouchableOpacity>
                                </View>
                                {showDatePicker ? (
                                    Platform.OS === 'ios' ? (
                                        <View style={styles.iosDatePickerWrap}>
                                            <DateTimePicker
                                                value={date}
                                                mode="date"
                                                display="spinner"
                                                onChange={handleDateChange}
                                                maximumDate={new Date()}
                                            />
                                            <TouchableOpacity
                                                style={styles.dateDoneBtn}
                                                onPress={() => setShowDatePicker(false)}
                                                accessibilityRole="button"
                                                accessibilityLabel="Selesai memilih tanggal"
                                            >
                                                <Text style={styles.dateDoneBtnText}>Selesai</Text>
                                            </TouchableOpacity>
                                        </View>
                                    ) : (
                                        <DateTimePicker
                                            value={date}
                                            mode="date"
                                            display="default"
                                            onChange={handleDateChange}
                                            maximumDate={new Date()}
                                        />
                                    )
                                ) : null}

                                {!isTransfer ? (
                                    <>
                                        <View style={styles.labelRow}>
                                            <View style={styles.labelWithBadge}>
                                                <Text style={styles.fieldLabel}>Kategori</Text>
                                                {ocrMeta ? <ConfidenceBadge confidence={ocrMeta.category} compact /> : null}
                                            </View>
                                            {categoryError ? <Text style={styles.errorTextInline}>{categoryError}</Text> : null}
                                        </View>
                                        <CategoryPicker
                                            type={txType}
                                            selectedCategory={category}
                                            onSelect={(categoryId) => {
                                                setCategory(categoryId);
                                                setCategoryError(null);
                                            }}
                                        />
                                    </>
                                ) : null}
                            </ContentPanel>

                            <ContentPanel>
                                <SectionHeader
                                    title="Catatan tambahan"
                                    subtitle="Opsional, tetapi berguna saat kamu meninjau transaksi ini lagi nanti."
                                />
                                {ocrMeta ? (
                                    <View style={styles.labelWithBadge}>
                                        <Text style={styles.fieldLabel}>Catatan merchant</Text>
                                        <ConfidenceBadge confidence={ocrMeta.merchant} compact />
                                    </View>
                                ) : null}
                                <TextInput
                                    style={styles.noteInput}
                                    value={note}
                                    onChangeText={setNote}
                                    placeholder="Contoh: makan siang tim, transfer klien, atau top up darurat."
                                    placeholderTextColor={colors.textDisabled}
                                    multiline
                                    numberOfLines={4}
                                    textAlignVertical="top"
                                />
                            </ContentPanel>
                        </ScrollView>

                        <PrimaryActionBar
                            primaryLabel={
                                isEditMode
                                    ? 'Simpan perubahan'
                                    : isTransfer
                                      ? 'Simpan transfer'
                                      : 'Simpan transaksi'
                            }
                            onPrimaryPress={handleSave}
                            primaryLoading={isLoading}
                            primaryDisabled={isLoading || !isFormReady}
                            offset={-Layout.tabBarHeight}
                        />
                    </>
                )}
            </KeyboardAvoidingView>
        </ScreenShell>
    );
}

const stylesStatic = StyleSheet.create({
    inlineErrorRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
    },
    inlineErrorText: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
        flex: 1,
    },
});

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        flex: { flex: 1 },
        centerState: {
            flex: 1,
            justifyContent: 'center',
            paddingHorizontal: 20,
            paddingBottom: 80,
        },
        content: {
            paddingHorizontal: 20,
            gap: 18,
        },
        heroPanel: {
            gap: 18,
        },
        heroTopRow: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: 12,
        },
        heroCopy: { flex: 1 },
        eyebrow: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
            color: colors.primary,
        },
        heroTitle: {
            ...Typography.h3,
            color: colors.textPrimary,
            marginTop: 6,
        },
        heroIconWrap: {
            width: 48,
            height: 48,
            borderRadius: BorderRadius['2xl'],
            alignItems: 'center',
            justifyContent: 'center',
        },
        scanCta: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.focusRing,
            backgroundColor: colors.primaryBg,
            paddingHorizontal: 14,
            paddingVertical: 12,
        },
        scanIconWrap: {
            width: 42,
            height: 42,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceElevated,
        },
        scanCopy: {
            flex: 1,
            gap: 2,
        },
        scanTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        scanSubtitle: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 17,
            color: colors.textSecondary,
        },
        ocrPanel: {
            gap: 10,
        },
        ocrHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
        },
        ocrIconWrap: {
            width: 38,
            height: 38,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primaryBg,
        },
        ocrCopy: {
            flex: 1,
            gap: 2,
        },
        ocrTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        ocrSubtitle: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.label,
            lineHeight: 16,
            color: colors.textSecondary,
        },
        ocrRescan: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            paddingVertical: 6,
        },
        ocrRescanText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.primary,
        },
        labelWithBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
        },
        typeToggleContainer: {
            flexDirection: 'row',
            gap: 8,
        },
        typeBtn: {
            flex: 1,
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            minHeight: 68,
            borderRadius: BorderRadius['2xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 8,
            paddingVertical: 10,
        },
        typeIconWrap: {
            width: 28,
            height: 28,
            borderRadius: BorderRadius.full,
            alignItems: 'center',
            justifyContent: 'center',
        },
        typeBtnText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        typeBtnTextActive: {
            color: colors.textInverse,
        },
        amountSection: {
            gap: 8,
        },
        fieldLabel: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            textTransform: 'uppercase',
            letterSpacing: 0.45,
        },
        amountContainer: {
            flexDirection: 'row',
            alignItems: 'center',
            minHeight: 84,
            backgroundColor: colors.surface,
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            paddingHorizontal: 18,
            gap: 12,
        },
        currencyPrefix: {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h2,
            color: colors.textSecondary,
        },
        amountInput: {
            flex: 1,
            fontFamily: FontFamily.heading,
            fontSize: 34,
            color: colors.textPrimary,
            paddingVertical: 0,
        },
        amountInputCompact: {
            fontSize: 28,
        },
        heroBadgeRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
        },
        walletList: {
            gap: 10,
        },
        walletBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 14,
            paddingVertical: 14,
        },
        walletBtnDisabled: {
            opacity: 0.55,
        },
        transferDestSection: {
            gap: 10,
            marginTop: 6,
        },
        transferHintCard: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 10,
            borderRadius: BorderRadius['2xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.infoBg,
            padding: 14,
        },
        transferHintCopy: {
            flex: 1,
            gap: 4,
        },
        transferHintTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        transferHintText: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.textSecondary,
        },
        transferHintAction: {
            alignSelf: 'flex-start',
            marginTop: 6,
            paddingHorizontal: 12,
            paddingVertical: 6,
            borderRadius: BorderRadius.full,
            backgroundColor: colors.info,
        },
        transferHintActionText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textInverse,
        },
        walletIconBg: {
            width: 40,
            height: 40,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
        },
        walletCopy: {
            flex: 1,
        },
        walletName: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        walletMeta: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            marginTop: 2,
        },
        dateRow: {
            gap: 10,
        },
        dateBtn: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 16,
            paddingVertical: 14,
        },
        dateCopy: {
            flex: 1,
        },
        dateLabel: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        dateText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
            marginTop: 2,
        },
        iosDatePickerWrap: {
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            overflow: 'hidden',
            paddingBottom: 12,
        },
        dateDoneBtn: {
            alignSelf: 'flex-end',
            marginRight: 16,
            paddingHorizontal: 18,
            paddingVertical: 10,
            borderRadius: BorderRadius.full,
            backgroundColor: colors.primary,
        },
        dateDoneBtnText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textInverse,
        },
        labelRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
        },
        errorTextInline: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.danger,
            flex: 1,
            textAlign: 'right',
        },
        noteInput: {
            minHeight: 112,
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 16,
            paddingVertical: 16,
            fontFamily: FontFamily.body,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
    });
