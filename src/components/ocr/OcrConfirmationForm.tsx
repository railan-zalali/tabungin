// Panel review hasil OCR — PRD-v3 OCR-2 (review inline) & OCR-3 (kandidat).
//
// PRD-v3 menegaskan ini bukan form duplikat, tetapi "review": nilai hasil
// ekstraksi ditampilkan sebagai baris yang bisa langsung diedit inline tanpa
// pindah layar. Aksi utama "Simpan transaksi" menyimpan langsung ke form:
// transaksi langsung dibuat. Tombol sekunder "Lanjutan" membuka
// AddTransaction dengan prefill — hanya bila pengguna butuh catatan tambahan,
// transaksi berulang, atau dompet spesifik.
//
// OCR-3: kandidat nominal lewat chips (hanya bila parser mengembalikannya —
// `amountCandidates`); bila kosong, tampilan cukup minta isi manual.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    AccessibilityInfo,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useCategoryStore } from '../../store/useCategoryStore';
import { useWalletStore } from '../../store/useWalletStore';
import type { OcrExtractedData } from '../../types/ocr';
import { formatRupiah, formatInputRupiah, parseRupiah } from '../../utils/currency';
import { HapticPattern } from '../../utils/hapticPatterns';
import { formatDateLong } from '../../utils/date';
import { resolveCategoryByKey } from '../../utils/categoryResolver';
import { Button } from '../common/Button';
import { Reveal } from '../common/Reveal';
import { ExtractedFieldRow } from './ExtractedFieldRow';
import { ReceiptPreview } from './ReceiptPreview';
import { CategoryPicker } from '../transaction/CategoryPicker';

/** Nilai hasil koreksi inline yang dikirim ke pemanggil (layar store). */
export interface OcrPrefillDraft {
    amount: number | null;
    date: number | null;
    merchant: string | null;
    category: string | null;
    walletId?: string | null;
}

interface OcrConfirmationFormProps {
    extracted: OcrExtractedData;
    imageUri: string | null;
    /** true saat transaksi sedang disimpan langsung (tombol disabled). */
    saving?: boolean;
    /** OCR-2 Aksi utama: "Simpan transaksi" — simpan langsung dari review. */
    onSave: (draft: OcrPrefillDraft) => void;
    /** OCR-2 Lanjutan: kirim draft ke AddTransaction sebagai prefill. */
    onUse: (draft: OcrPrefillDraft) => void;
    onRetake: () => void;
    onManual: () => void;
}

type EditorField = 'amount' | 'date' | 'merchant' | 'category' | null;

export function OcrConfirmationForm({
    extracted,
    imageUri,
    saving = false,
    onSave,
    onUse,
    onRetake,
    onManual,
}: OcrConfirmationFormProps) {
    const { colors } = useTheme();
    const categoryStore = useCategoryStore();
    const storedCategories = useMemo(
        () => (Array.isArray(categoryStore?.categories) ? categoryStore.categories : []),
        [categoryStore?.categories],
    );
    const walletStore = useWalletStore();
    const wallets = useMemo(
        () => (Array.isArray(walletStore?.wallets) ? walletStore.wallets : []),
        [walletStore?.wallets],
    );
    const defaultWalletId = useMemo(
        () =>
            (walletStore as { activeWalletId?: string })?.activeWalletId
            ?? wallets.find((w) => w.is_default)?.id
            ?? wallets[0]?.id
            ?? null,
        [walletStore, wallets],
    );
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    // Nilai awal draft: hasil ekstraksi apa adanya (field confidence rendah
    // tetap tampil dengan badge). Koreksi via editor inline di bawah.
    const [draft, setDraft] = useState<OcrPrefillDraft>(() => ({
        amount: extracted.amount,
        date: extracted.date,
        merchant: extracted.merchant,
        category: extracted.suggestedCategory,
        walletId: defaultWalletId,
    }));
    const [editor, setEditor] = useState<EditorField>(
        // OCR-5 no-total: kalau TOTAL tidak terdeteksi, editor nominal
        // langsung terbuka supaya pengguna bisa mengisi manual.
        extracted.amount === null ? 'amount' : null,
    );
    const [amountInput, setAmountInput] = useState(() =>
        extracted.amount !== null ? formatInputRupiah(String(extracted.amount)) : '',
    );
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [amountTouched, setAmountTouched] = useState(false);
    const amountInputRef = useRef<TextInput>(null);
    /** Tandai agar pengumuman layar scan hanya sekali saat data pertama kali tersedia. */
    const ocrAnnouncedRef = useRef(false);

    useEffect(() => {
        if (!draft.walletId && defaultWalletId) {
            setDraft((prev) => ({ ...prev, walletId: defaultWalletId }));
        }
    }, [draft.walletId, defaultWalletId]);

    useEffect(() => {
        // Hanya umumkan sekali saat hasil scan pertama kali tersedia; ref mencegah
        // double-announce pada re-render berikutnya meski prop `extracted` berganti referensi.
        if (ocrAnnouncedRef.current) return;
        const adaHasil =
            extracted.amount !== null ||
            extracted.date !== null ||
            extracted.merchant !== null;
        if (!adaHasil) return;
        ocrAnnouncedRef.current = true;

        const nominal =
            extracted.amount !== null ? formatRupiah(extracted.amount) : 'belum terdeteksi';
        const tanggal =
            extracted.date !== null ? formatDateLong(extracted.date) : 'belum terdeteksi';
        const merchant = extracted.merchant ?? 'belum terdeteksi';

        AccessibilityInfo.announceForAccessibility(
            `Hasil scan struk tersedia. Nominal ${nominal}, tanggal ${tanggal}, merchant ${merchant}.`,
        );
    }, [extracted]);

    const resolvedCategory = useMemo(() => {
        if (!draft.category) return null;
        return resolveCategoryByKey(draft.category, storedCategories);
    }, [draft.category, storedCategories]);

    // OCR-3: chips kandidat nominal tampil bila parser mengembalikannya dan
    // nilainya belum dikonfirmasi user (belum diselesaikan/koreksi) atau
    // nominal rendah keyakinannya atau null.
    const candidateChips = useMemo(() => {
        const candidates = extracted.amountCandidates ?? [];
        if (candidates.length === 0) return [];
        const needsHelp =
            draft.amount === null ||
            extracted.amountConfidence < 70 ||
            editor === 'amount';
        if (!needsHelp) return [];
        return candidates;
    }, [draft.amount, editor, extracted.amountCandidates, extracted.amountConfidence]);

    const parsedAmount = parseRupiah(amountInput);
    /** OCR-5 / no-total: nominal belum ada dan belum diisi manual. */
    const amountMissing = parsedAmount <= 0;

    const activeWalletId = draft.walletId ?? defaultWalletId;

    const handleSave = () => {
        if (amountMissing) {
            HapticPattern.error();
            setAmountTouched(true);
            setEditor('amount');
            amountInputRef.current?.focus();
            return;
        }
        onSave({
            amount: parsedAmount,
            date: draft.date,
            merchant: draft.merchant,
            category: draft.category,
            walletId: activeWalletId,
        });
    };

    const handleUseAdvanced = () => {
        if (amountMissing && draft.amount === null) {
            // Tanpa nominal sama sekali, Lanjutan tetap boleh (form penuh
            // memakai field nominal sendiri).
            onUse({
                amount: null,
                date: draft.date,
                merchant: draft.merchant,
                category: draft.category,
                walletId: activeWalletId,
            });
            return;
        }
        onUse({
            amount: amountMissing ? draft.amount : parsedAmount,
            date: draft.date,
            merchant: draft.merchant,
            category: draft.category,
            walletId: activeWalletId,
        });
    };

    const isEditing = (field: Exclude<EditorField, null>) => editor === field;
    const toggleEditor = (field: Exclude<EditorField, null>) =>
        setEditor((current) => (current === field ? null : field));

    return (
        <View>
            <ReceiptPreview imageUri={imageUri} />

            <Reveal index={1} preset="sheet">
                <View style={styles.formBody}>
                    <Text style={styles.bodyTitle}>Cek & cukup ketuk yang perlu diubah</Text>

                    <View style={styles.fieldGroup}>
                        {/* ── Nominal ─────────────────────────────────── */}
                        <Pressable
                            onPress={() => toggleEditor('amount')}
                            accessibilityRole="button"
                            accessibilityLabel={`Nominal ${draft.amount ? formatRupiah(draft.amount) : 'belum terdeteksi'}`}
                            accessibilityHint="Ketuk untuk mengedit nominal"
                            testID="ocr-row-amount"
                        >
                            <ExtractedFieldRow
                                icon="cash-check"
                                label="Nominal"
                                value={draft.amount !== null ? formatRupiah(draft.amount) : null}
                                confidence={extracted.amountConfidence}
                                hint={
                                    draft.amount === null
                                        ? 'TOTAL tidak terdeteksi dari struk'
                                        : 'Terdeteksi dari baris TOTAL'
                                }
                            />
                        </Pressable>

                        {candidateChips.length > 0 && !isEditing('amount') ? (
                            <View style={styles.chipsRow}>
                                <Text style={styles.chipsLabel}>Cek ini:</Text>
                                {candidateChips.map((candidate) => (
                                    <Pressable
                                        key={candidate}
                                        onPress={() => {
                                            setDraft({ ...draft, amount: candidate });
                                            setAmountInput(formatInputRupiah(String(candidate)));
                                            setEditor(null);
                                        }}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Pakai kandidat ${formatRupiah(candidate)}`}
                                        style={styles.chip}
                                    >
                                        <Text style={styles.chipText}>{formatRupiah(candidate)}</Text>
                                    </Pressable>
                                ))}
                            </View>
                        ) : null}

                        {isEditing('amount') ? (
                            <Reveal index={0} preset="fade">
                                <View style={styles.editorBox} testID="ocr-editor-amount">
                                    <Text style={styles.editorLabel}>Ubah nominal</Text>
                                    <TextInput
                                        ref={amountInputRef}
                                        style={[
                                            styles.input,
                                            { color: colors.textPrimary },
                                            amountMissing && amountTouched ? styles.inputError : null,
                                        ]}
                                        value={amountInput}
                                        onChangeText={(text) => {
                                            setAmountInput(formatInputRupiah(text));
                                            if (parseRupiah(text) > 0) setAmountTouched(false);
                                        }}
                                        keyboardType="numeric"
                                        placeholder="mis. 45.000"
                                        placeholderTextColor={colors.textTertiary}
                                        accessibilityLabel="Input nominal transaksi"
                                        testID="ocr-amount-input"
                                    />
                                    {amountMissing && amountTouched ? (
                                        <Text style={styles.errorText}>
                                            Nominal belum diisi — wajib sebelum menyimpan.
                                        </Text>
                                    ) : null}
                                    <View style={styles.editorActions}>
                                        {candidateChips.map((candidate) => (
                                            <Pressable
                                                key={candidate}
                                                onPress={() => {
                                                    setDraft({ ...draft, amount: candidate });
                                                    setAmountInput(formatInputRupiah(String(candidate)));
                                                }}
                                                accessibilityRole="button"
                                                accessibilityLabel={`Pakai kandidat ${formatRupiah(candidate)}`}
                                                accessibilityHint="Mengganti nominal dengan kandidat ini"
                                                style={styles.chip}
                                            >
                                                <Text style={styles.chipText}>
                                                    {formatRupiah(candidate)}
                                                </Text>
                                            </Pressable>
                                        ))}
                                    </View>
                                    <Pressable
                                        onPress={() => {
                                            setDraft({
                                                ...draft,
                                                amount: parsedAmount > 0 ? parsedAmount : null,
                                            });
                                            setEditor(null);
                                        }}
                                        accessibilityRole="button"
                                        accessibilityLabel="Selesai ubah nominal"
                                        accessibilityHint="Menutup editor dan menyimpan nominal"
                                        style={styles.doneLink}
                                    >
                                        <Text style={styles.doneText}>Selesai</Text>
                                    </Pressable>
                                </View>
                            </Reveal>
                        ) : null}

                        {/* ── Tanggal (1 ketuk langsung buka pemilih tanggal) ───────── */}
                        <Pressable
                            onPress={() => {
                                if (showDatePicker && isEditing('date')) {
                                    setShowDatePicker(false);
                                    setEditor(null);
                                } else {
                                    setEditor('date');
                                    setShowDatePicker(true);
                                }
                            }}
                            accessibilityRole="button"
                            accessibilityLabel={`Tanggal ${draft.date ? formatDateLong(draft.date) : 'perlu diisi'}`}
                            accessibilityHint="Ketuk untuk mengubah tanggal transaksi"
                            testID="ocr-row-date"
                        >
                            <ExtractedFieldRow
                                icon="calendar-check"
                                label="Tanggal"
                                value={draft.date !== null ? formatDateLong(draft.date) : null}
                                confidence={extracted.dateConfidence}
                                hint="Tanggal tercetak pada struk"
                            />
                        </Pressable>

                        {showDatePicker ? (
                            <View style={styles.editorBox} testID="ocr-editor-date">
                                <DateTimePicker
                                    value={draft.date !== null ? new Date(draft.date) : new Date()}
                                    mode="date"
                                    display="default"
                                    onChange={(event, selected) => {
                                        if (Platform.OS !== 'ios') {
                                            setShowDatePicker(false);
                                            setEditor(null);
                                        }
                                        if (event?.type !== 'dismissed' && selected) {
                                            setDraft((prev) => ({ ...prev, date: selected.getTime() }));
                                        }
                                    }}
                                    testID="ocr-date-picker"
                                />
                                {Platform.OS === 'ios' ? (
                                    <Pressable
                                        onPress={() => {
                                            setShowDatePicker(false);
                                            setEditor(null);
                                        }}
                                        accessibilityRole="button"
                                        accessibilityLabel="Selesai ubah tanggal"
                                        style={styles.doneLink}
                                    >
                                        <Text style={styles.doneText}>Selesai</Text>
                                    </Pressable>
                                ) : null}
                            </View>
                        ) : null}

                        {/* ── Merchant / catatan ────────────────────── */}
                        <Pressable
                            onPress={() => toggleEditor('merchant')}
                            accessibilityRole="button"
                            accessibilityLabel={`Nama tempat ${draft.merchant ?? 'belum terdeteksi'}`}
                            accessibilityHint="Ketuk untuk mengedit nama merchant"
                            testID="ocr-row-merchant"
                        >
                            <ExtractedFieldRow
                                icon="store-outline"
                                label="Nama tempat"
                                value={draft.merchant}
                                confidence={extracted.merchantConfidence}
                                hint={
                                    draft.merchant
                                        ? 'Nama merchant terdeteksi dari struk'
                                        : 'Nama tempat tidak ditemukan di struk'
                                }
                            />
                        </Pressable>

                        {isEditing('merchant') ? (
                            <View style={styles.editorBox} testID="ocr-editor-merchant">
                                <Text style={styles.editorLabel}>Ubah nama tempat</Text>
                                <TextInput
                                    style={[styles.input, { color: colors.textPrimary }]}
                                    value={draft.merchant ?? ''}
                                    onChangeText={(text) =>
                                        setDraft({ ...draft, merchant: text })
                                    }
                                    placeholder="mis. Coffee Corner"
                                    placeholderTextColor={colors.textTertiary}
                                    accessibilityLabel="Input nama tempat"
                                    testID="ocr-merchant-input"
                                />
                                <Pressable
                                    onPress={() => setEditor(null)}
                                    accessibilityRole="button"
                                    accessibilityLabel="Selesai ubah nama tempat"
                                    accessibilityHint="Menutup editor nama merchant"
                                    style={styles.doneLink}
                                >
                                    <Text style={styles.doneText}>Selesai</Text>
                                </Pressable>
                            </View>
                        ) : null}

                        {/* ── Kategori ──────────────────────────────── */}
                        <Pressable
                            onPress={() => toggleEditor('category')}
                            accessibilityRole="button"
                            accessibilityLabel={`Kategori ${resolvedCategory?.name ?? 'belum dipilih'}`}
                            accessibilityHint="Ketuk untuk memilih kategori"
                            testID="ocr-row-category"
                        >
                            <ExtractedFieldRow
                                icon="folder-open-outline"
                                label="Kategori"
                                value={
                                    draft.category
                                        ? (resolvedCategory?.name ?? draft.category)
                                        : null
                                }
                                confidence={extracted.categoryConfidence}
                                hint={
                                    draft.category
                                        ? `Dipakai karena ${draft.merchant ?? 'isi struk'} cocok`
                                        : 'Pilih dari daftar siapa tahu lebih cocok'
                                }
                            />
                        </Pressable>

                        {isEditing('category') ? (
                            <View style={[styles.editorBox, styles.editorBoxWide]} testID="ocr-editor-category">
                                <Text style={styles.editorLabel}>Pilih kategori</Text>
                                <CategoryPicker
                                    type="expense"
                                    selectedCategory={draft.category ?? ''}
                                    onSelect={(categoryId) => {
                                        setDraft({ ...draft, category: categoryId });
                                    }}
                                />
                                <Pressable
                                    onPress={() => setEditor(null)}
                                    accessibilityRole="button"
                                    accessibilityLabel="Selesai pilih kategori"
                                    accessibilityHint="Menutup pemilih kategori"
                                    style={styles.doneLink}
                                >
                                    <Text style={styles.doneText}>Selesai</Text>
                                </Pressable>
                            </View>
                        ) : null}

                        {/* ── Dompet ────────────────────────────────── */}
                        {wallets.length > 0 ? (
                            <View style={styles.walletSection} testID="ocr-wallet-selector">
                                <Text style={styles.walletLabel}>Dompet</Text>
                                <ScrollView
                                    horizontal
                                    showsHorizontalScrollIndicator={false}
                                    contentContainerStyle={styles.walletRow}
                                >
                                    {wallets.map((wallet) => {
                                        const selected = wallet.id === activeWalletId;
                                        return (
                                            <Pressable
                                                key={wallet.id}
                                                onPress={() => {
                                                    HapticPattern.tap();
                                                    setDraft((prev) => ({ ...prev, walletId: wallet.id }));
                                                }}
                                                accessibilityRole="radio"
                                                accessibilityState={{ selected }}
                                                accessibilityLabel={`Dompet ${wallet.name}`}
                                                style={[
                                                    styles.walletChip,
                                                    selected ? styles.walletChipActive : null,
                                                ]}
                                            >
                                                <MaterialCommunityIcons
                                                    name="wallet-outline"
                                                    size={14}
                                                    color={selected ? colors.primary : colors.textSecondary}
                                                />
                                                <Text
                                                    style={[
                                                        styles.walletChipText,
                                                        selected ? styles.walletChipTextActive : null,
                                                    ]}
                                                    numberOfLines={1}
                                                >
                                                    {wallet.name}
                                                </Text>
                                            </Pressable>
                                        );
                                    })}
                                </ScrollView>
                            </View>
                        ) : null}
                    </View>

                    <View style={styles.actions}>
                        <Button
                            label="Simpan transaksi"
                            onPress={handleSave}
                            disabled={saving}
                            loading={saving}
                            fullWidth
                            icon={
                                <MaterialCommunityIcons
                                    name="check-circle-outline"
                                    size={18}
                                    color={colors.textInverse}
                                />
                            }
                        />
                        <View style={styles.secondaryRow}>
                            <Pressable
                                onPress={onRetake}
                                accessibilityRole="button"
                                accessibilityLabel="Scan ulang struk"
                                accessibilityHint="Membuang hasil ini dan membuka kamera lagi"
                                style={styles.linkBtn}
                            >
                                <Text style={styles.secondaryLink}>Scan ulang</Text>
                            </Pressable>
                            <Pressable
                                onPress={handleUseAdvanced}
                                accessibilityRole="button"
                                accessibilityLabel="Lanjut ke form transaksi lengkap"
                                accessibilityHint="Membuka AddTransaction dengan hasil scan terisi otomatis"
                                style={styles.linkBtn}
                            >
                                <Text style={[styles.secondaryLink, styles.linkAccent]}>
                                    Lanjutan ›
                                </Text>
                            </Pressable>
                        </View>
                        <Pressable
                            onPress={onManual}
                            accessibilityRole="button"
                            accessibilityLabel="Buang hasil scan & isi manual"
                            accessibilityHint="Membuang hasil scan dan kembali ke form transaksi biasa"
                        >
                            <Text style={styles.discardLink}>Buang hasil & isi manual</Text>
                        </Pressable>
                    </View>
                </View>
            </Reveal>
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        formBody: {
            gap: Spacing['2xl'],
            marginTop: 12,
        },
        bodyTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
            textAlign: 'center',
        },
        fieldGroup: {
            gap: 8,
            paddingHorizontal: 16,
        },
        chipsRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 8,
            marginTop: 4,
        },
        chipsLabel: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textTertiary,
        },
        chip: {
            borderRadius: BorderRadius.full,
            borderWidth: 1,
            borderColor: colors.primary,
            paddingHorizontal: Spacing.md,
            paddingVertical: 6,
        },
        chipText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.primary,
        },
        editorBox: {
            gap: 8,
            borderRadius: BorderRadius['3xl'],
            borderWidth: 1,
            borderColor: colors.glassOverlay,
            padding: Spacing.lg,
            marginTop: 4,
            backgroundColor: colors.surfaceInset,
        },
        editorBoxWide: {
            // Grid kategori butuh lebar penuh panel.
            marginHorizontal: -Spacing.md,
        },
        editorLabel: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            textTransform: 'uppercase',
            letterSpacing: 0.5,
        },
        editorActions: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
        },
        input: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.body,
            borderRadius: BorderRadius['2xl'],
            borderWidth: 1,
            borderColor: colors.border,
            paddingHorizontal: Spacing.md,
            paddingVertical: Spacing.sm,
        },
        inputError: {
            borderColor: colors.danger,
            borderWidth: 2,
        },
        errorText: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.danger,
        },
        doneLink: {
            alignSelf: 'flex-end',
            paddingVertical: 4,
        },
        doneText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.primary,
        },
        walletSection: {
            gap: 6,
            paddingTop: 4,
        },
        walletLabel: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        walletRow: {
            gap: 8,
            paddingVertical: 2,
        },
        walletChip: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            paddingHorizontal: Spacing.md,
            paddingVertical: 7,
            borderRadius: BorderRadius.full,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceMuted,
            minHeight: 36,
            maxWidth: 170,
        },
        walletChipActive: {
            borderColor: colors.primary,
            backgroundColor: colors.primaryBg,
        },
        walletChipText: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        walletChipTextActive: {
            color: colors.primary,
        },
        actions: {
            gap: 10,
            paddingHorizontal: 16,
        },
        secondaryRow: {
            flexDirection: 'row',
            justifyContent: 'space-around',
            gap: 12,
        },
        linkBtn: {
            flex: 1,
            minHeight: 48,
            alignItems: 'center',
            justifyContent: 'center',
        },
        secondaryLink: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textSecondary,
        },
        linkAccent: {
            color: colors.primary,
        },
        discardLink: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textTertiary,
            textAlign: 'center',
        },
    });

export default OcrConfirmationForm;
