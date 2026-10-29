// Satu baris field hasil OCR + badge keyakinan.
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BorderRadius } from "../../constants/theme";
import { FontFamily, FontSize } from "../../constants/typography";
import { useTheme } from "../../store/useThemeStore";
import { ConfidenceBadge } from "./ConfidenceBadge";

interface ExtractedFieldRowProps {
    icon: string;
    label: string;
    value: string | null;
    confidence: number;
    /** Keterangan tambahan, mis. "Nama merchant terdeteksi dari struk". */
    hint?: string;
}

export function ExtractedFieldRow({ icon, label, value, confidence, hint }: ExtractedFieldRowProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    return (
        <View style={styles.row}>
            <View style={styles.iconWrap}>
                <MaterialCommunityIcons name={icon as any} size={18} color={colors.primary} />
            </View>
            <View style={styles.copy}>
                <View style={styles.labelRow}>
                    <Text style={styles.label}>{label}</Text>
                    <ConfidenceBadge confidence={confidence} compact />
                </View>
                <Text style={[styles.value, !value ? styles.valueEmpty : null]} numberOfLines={2}>
                    {value || "Belum terdeteksi — isi manual"}
                </Text>
                {hint ? <Text style={styles.hint}>{hint}</Text> : null}
            </View>
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>["colors"]) =>
    StyleSheet.create({
        row: {
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 12,
            paddingVertical: 10,
        },
        iconWrap: {
            width: 38,
            height: 38,
            borderRadius: BorderRadius.xl,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primaryBg,
        },
        copy: {
            flex: 1,
            gap: 3,
        },
        labelRow: {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
        },
        label: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            textTransform: "uppercase",
            letterSpacing: 0.4,
        },
        value: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
            lineHeight: 21,
        },
        valueEmpty: {
            color: colors.textTertiary,
            fontFamily: FontFamily.body,
        },
        hint: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.label,
            color: colors.textTertiary,
            lineHeight: 15,
        },
    });
