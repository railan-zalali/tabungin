// Panel konfirmasi hasil OCR (PRD §4.3).
//
// Bukan form duplikat: nilai hanya ditampilkan untuk dicek, lalu diteruskan
// ke AddTransaction yang sudah punya semua input editable + validasi.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BorderRadius } from "../../constants/theme";
import { FontFamily, FontSize, Typography } from "../../constants/typography";
import { useTheme } from "../../store/useThemeStore";
import { useCategoryStore } from "../../store/useCategoryStore";
import type { OcrExtractedData } from "../../types/ocr";
import { formatRupiah } from "../../utils/currency";
import { formatDateLong } from "../../utils/date";
import { resolveCategoryByKey } from "../../utils/categoryResolver";
import { Button } from "../common/Button";
import { ConfidenceBadge } from "./ConfidenceBadge";
import { ExtractedFieldRow } from "./ExtractedFieldRow";
import { ReceiptPreview } from "./ReceiptPreview";

interface OcrConfirmationFormProps {
    extracted: OcrExtractedData;
    imageUri: string | null;
    onUse: () => void;
    onRetake: () => void;
    onManual: () => void;
    saving?: boolean;
}

export function OcrConfirmationForm({
    extracted,
    imageUri,
    onUse,
    onRetake,
    onManual,
    saving = false,
}: OcrConfirmationFormProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const categories = useCategoryStore((state) => state.categories);
    const category = extracted.suggestedCategory
        ? resolveCategoryByKey(extracted.suggestedCategory, categories)
        : null;

    const amountText = extracted.amount !== null ? formatRupiah(extracted.amount) : null;
    const dateText = extracted.date !== null ? formatDateLong(extracted.date) : null;
    const merchantText = extracted.merchant?.trim() || null;
    const categoryText = category?.name ?? extracted.suggestedCategory ?? null;

    return (
        <View style={styles.wrapper}>
            <ReceiptPreview imageUri={imageUri} onRetake={onRetake} />

            <View style={styles.summary}>
                <View style={styles.summaryCopy}>
                    <Text style={styles.eyebrow}>Hasil scan</Text>
                    <Text style={styles.title}>
                        {merchantText ?? "Struk berhasil dibaca"}
                    </Text>
                    <Text style={styles.subtitle}>
                        Periksa field di bawah. Semua nilai masih bisa diubah di form transaksi.
                    </Text>
                </View>
                <ConfidenceBadge confidence={extracted.overallConfidence} label="Keyakinan" />
            </View>

            <View style={styles.fieldList}>
                <ExtractedFieldRow
                    icon="cash"
                    label="Nominal"
                    value={amountText}
                    confidence={extracted.amountConfidence}
                    hint={extracted.amount === null ? "Cari baris TOTAL di struk atau isi manual." : undefined}
                />
                <View style={styles.divider} />
                <ExtractedFieldRow
                    icon="calendar-outline"
                    label="Tanggal"
                    value={dateText}
                    confidence={extracted.dateConfidence}
                />
                <View style={styles.divider} />
                <ExtractedFieldRow
                    icon="storefront-outline"
                    label="Merchant"
                    value={merchantText}
                    confidence={extracted.merchantConfidence}
                />
                <View style={styles.divider} />
                <ExtractedFieldRow
                    icon="tag-outline"
                    label="Kategori"
                    value={categoryText}
                    confidence={extracted.categoryConfidence}
                />
            </View>

            <View style={styles.legend}>
                <MaterialCommunityIcons name="information-outline" size={15} color={colors.textTertiary} />
                <Text style={styles.legendText}>
                    Hijau siap pakai, kuning perlu dicek, merah sebaiknya diisi manual.
                </Text>
            </View>

            <Button
                label="Gunakan hasil scan"
                onPress={onUse}
                loading={saving}
                fullWidth
                icon={<MaterialCommunityIcons name="arrow-right" size={18} color={colors.textInverse} />}
                iconPosition="right"
            />
            <View style={styles.secondaryRow}>
                <Button label="Scan ulang" variant="secondary" onPress={onRetake} style={styles.secondaryButton} />
                <Button label="Isi manual" variant="ghost" onPress={onManual} style={styles.secondaryButton} />
            </View>
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>["colors"]) =>
    StyleSheet.create({
        wrapper: {
            gap: 14,
        },
        summary: {
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
        },
        summaryCopy: {
            flex: 1,
            gap: 3,
        },
        eyebrow: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            letterSpacing: 0.5,
            textTransform: "uppercase",
            color: colors.primary,
        },
        title: {
            ...Typography.h3,
            color: colors.textPrimary,
        },
        subtitle: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.textSecondary,
        },
        fieldList: {
            borderRadius: BorderRadius["3xl"],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 14,
            paddingVertical: 2,
        },
        divider: {
            height: 1,
            backgroundColor: colors.divider,
            marginLeft: 50,
        },
        legend: {
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 2,
        },
        legendText: {
            flex: 1,
            fontFamily: FontFamily.body,
            fontSize: FontSize.label,
            lineHeight: 16,
            color: colors.textTertiary,
        },
        secondaryRow: {
            flexDirection: "row",
            gap: 10,
        },
        secondaryButton: {
            flex: 1,
        },
    });
