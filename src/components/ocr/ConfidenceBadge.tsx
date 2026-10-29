// Badge tingkat keyakinan hasil OCR.
// > 90 hijau, 60–90 kuning, < 60 merah (PRD §4.3).
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BorderRadius } from "../../constants/theme";
import { FontFamily, FontSize } from "../../constants/typography";
import { useTheme } from "../../store/useThemeStore";
import { getConfidenceTier, type ConfidenceTier } from "../../types/ocr";

interface ConfidenceBadgeProps {
    confidence: number;
    /** Label tambahan, mis. "Nominal". */
    label?: string;
    compact?: boolean;
}

const TIER_META: Record<
    ConfidenceTier,
    { icon: string; tone: "success" | "warning" | "danger"; message: string }
> = {
    high: { icon: "check-circle-outline", tone: "success", message: "Siap pakai" },
    medium: { icon: "alert-circle-outline", tone: "warning", message: "Perlu dicek" },
    low: { icon: "alert-octagon-outline", tone: "danger", message: "Isi manual" },
};

export function ConfidenceBadge({ confidence, label, compact = false }: ConfidenceBadgeProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const tier = getConfidenceTier(confidence);
    const meta = TIER_META[tier];
    const foreground =
        meta.tone === "success" ? colors.success : meta.tone === "warning" ? colors.warning : colors.danger;
    const background =
        meta.tone === "success" ? colors.successBg : meta.tone === "warning" ? colors.warningBg : colors.dangerBg;

    return (
        <View
            style={[styles.badge, compact ? styles.badgeCompact : null, { backgroundColor: background }]}
            accessible
            accessibilityLabel={`${label ? `${label}: ` : ""}keyakinan ${Math.round(confidence)} persen, ${meta.message}`}
        >
            <MaterialCommunityIcons name={meta.icon as any} size={compact ? 12 : 14} color={foreground} />
            <Text style={[styles.text, compact ? styles.textCompact : null, { color: foreground }]}>
                {label ? `${label} · ` : ""}
                {Math.round(confidence)}%
            </Text>
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>["colors"]) =>
    StyleSheet.create({
        badge: {
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            borderRadius: BorderRadius.full,
            paddingHorizontal: 10,
            paddingVertical: 5,
            alignSelf: "flex-start",
        },
        badgeCompact: {
            paddingHorizontal: 8,
            paddingVertical: 3,
        },
        text: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textPrimary,
        },
        textCompact: {
            fontSize: FontSize.label,
        },
    });
