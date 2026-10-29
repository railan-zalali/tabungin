// Overlay progres OCR dengan indikator langkah (bukan spinner kosong).
import React from "react";
import { ActivityIndicator, Image, StyleSheet, Text, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BorderRadius } from "../../constants/theme";
import { FontFamily, FontSize, Typography } from "../../constants/typography";
import { useTheme } from "../../store/useThemeStore";

interface OcrProcessingOverlayProps {
    step: string | null;
    progress: number;
    imageUri?: string | null;
}

const STEPS = [
    { label: "Menyiapkan gambar", threshold: 20, icon: "image-edit-outline" },
    { label: "Membaca teks struk", threshold: 75, icon: "text-recognition" },
    { label: "Mengidentifikasi nominal", threshold: 100, icon: "cash-check" },
];

export function OcrProcessingOverlay({ step, progress, imageUri }: OcrProcessingOverlayProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const safeProgress = Math.max(0, Math.min(100, progress));

    return (
        <View style={styles.overlay}>
            {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.backdrop} blurRadius={18} />
            ) : null}
            <View style={styles.scrim} />

            <View style={styles.card}>
                <View style={styles.badge}>
                    <MaterialCommunityIcons name="receipt-text-outline" size={26} color={colors.primary} />
                </View>

                <Text style={styles.title}>{step ?? "Membaca struk..."}</Text>
                <Text style={styles.subtitle}>
                    Mesin OCR sedang bekerja di perangkat. Hasilnya selalu bisa kamu koreksi sebelum disimpan.
                </Text>

                <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${safeProgress}%` }]} />
                </View>
                <Text style={styles.progressLabel}>{Math.round(safeProgress)}%</Text>

                <View style={styles.stepList}>
                    {STEPS.map((item, index) => {
                        const done = safeProgress >= item.threshold;
                        const active = !done && (index === 0 || safeProgress >= STEPS[index - 1].threshold);
                        return (
                            <View key={item.label} style={styles.stepRow}>
                                <View
                                    style={[
                                        styles.stepIcon,
                                        done ? styles.stepIconDone : null,
                                        active ? styles.stepIconActive : null,
                                    ]}
                                >
                                    {active ? (
                                        <ActivityIndicator size="small" color={colors.primary} />
                                    ) : (
                                        <MaterialCommunityIcons
                                            name={done ? "check" : (item.icon as any)}
                                            size={14}
                                            color={done ? colors.textInverse : colors.textTertiary}
                                        />
                                    )}
                                </View>
                                <Text
                                    style={[
                                        styles.stepText,
                                        done ? styles.stepTextDone : null,
                                        active ? styles.stepTextActive : null,
                                    ]}
                                >
                                    {item.label}
                                </Text>
                            </View>
                        );
                    })}
                </View>

                <Text style={styles.footnote}>Tetap di halaman ini sampai analisis selesai.</Text>
            </View>
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>["colors"]) =>
    StyleSheet.create({
        overlay: {
            ...StyleSheet.absoluteFillObject,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 24,
            zIndex: 30,
        },
        backdrop: {
            ...StyleSheet.absoluteFillObject,
            width: "100%",
            height: "100%",
        },
        scrim: {
            ...StyleSheet.absoluteFillObject,
            backgroundColor: colors.overlay,
        },
        card: {
            width: "100%",
            maxWidth: 420,
            borderRadius: BorderRadius["4xl"],
            paddingHorizontal: 22,
            paddingVertical: 24,
            gap: 10,
            backgroundColor: colors.panelSurface,
            borderWidth: 1,
            borderColor: colors.glassStroke,
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 16 },
            shadowOpacity: 0.22,
            shadowRadius: 28,
            elevation: 10,
        },
        badge: {
            width: 52,
            height: 52,
            borderRadius: BorderRadius["2xl"],
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primaryBg,
        },
        title: {
            ...Typography.h3,
            color: colors.textPrimary,
            marginTop: 2,
        },
        subtitle: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.textSecondary,
        },
        progressTrack: {
            height: 8,
            borderRadius: BorderRadius.full,
            backgroundColor: colors.surfaceAlt,
            overflow: "hidden",
            marginTop: 6,
        },
        progressFill: {
            height: "100%",
            borderRadius: BorderRadius.full,
            backgroundColor: colors.primary,
        },
        progressLabel: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            color: colors.textTertiary,
            textAlign: "right",
        },
        stepList: {
            gap: 10,
            marginTop: 4,
        },
        stepRow: {
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
        },
        stepIcon: {
            width: 26,
            height: 26,
            borderRadius: BorderRadius.full,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.surfaceAlt,
        },
        stepIconActive: {
            backgroundColor: colors.primaryBg,
        },
        stepIconDone: {
            backgroundColor: colors.primary,
        },
        stepText: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.body,
            color: colors.textTertiary,
        },
        stepTextActive: {
            fontFamily: FontFamily.bodyBold,
            color: colors.textPrimary,
        },
        stepTextDone: {
            color: colors.textSecondary,
        },
        footnote: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.label,
            color: colors.textTertiary,
            marginTop: 6,
        },
    });
