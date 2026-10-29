// Preview gambar struk dengan aksi foto ulang.
import React from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { BorderRadius } from "../../constants/theme";
import { FontFamily, FontSize } from "../../constants/typography";
import { useTheme } from "../../store/useThemeStore";

interface ReceiptPreviewProps {
    imageUri: string | null;
    onRetake?: () => void;
    label?: string;
    /** Tinggi preview; default 240. */
    height?: number;
}

export function ReceiptPreview({ imageUri, onRetake, label = "Foto struk", height = 240 }: ReceiptPreviewProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    return (
        <View style={[styles.wrapper, { height }]}>
            {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.image} resizeMode="cover" />
            ) : (
                <View style={styles.placeholder}>
                    <MaterialCommunityIcons name="receipt-text-outline" size={34} color={colors.textTertiary} />
                    <Text style={styles.placeholderText}>Gambar struk tidak tersedia</Text>
                </View>
            )}

            <View style={styles.topRow}>
                <View style={styles.chip}>
                    <MaterialCommunityIcons name="receipt-text-outline" size={13} color={colors.textInverse} />
                    <Text style={styles.chipText}>{label}</Text>
                </View>
                {onRetake ? (
                    <TouchableOpacity style={styles.retake} onPress={onRetake} accessibilityRole="button" accessibilityLabel="Foto ulang struk">
                        <MaterialCommunityIcons name="camera-retake-outline" size={16} color={colors.textInverse} />
                        <Text style={styles.retakeText}>Foto ulang</Text>
                    </TouchableOpacity>
                ) : null}
            </View>
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>["colors"]) =>
    StyleSheet.create({
        wrapper: {
            width: "100%",
            borderRadius: BorderRadius["3xl"],
            overflow: "hidden",
            backgroundColor: colors.surfaceAlt,
            borderWidth: 1,
            borderColor: colors.border,
        },
        image: {
            ...StyleSheet.absoluteFillObject,
            width: "100%",
            height: "100%",
        },
        placeholder: {
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
        },
        placeholderText: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textTertiary,
        },
        topRow: {
            position: "absolute",
            top: 10,
            left: 10,
            right: 10,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
        },
        chip: {
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            borderRadius: BorderRadius.full,
            paddingHorizontal: 10,
            paddingVertical: 5,
            backgroundColor: colors.overlay,
        },
        chipText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            color: colors.textInverse,
        },
        retake: {
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            borderRadius: BorderRadius.full,
            paddingHorizontal: 10,
            paddingVertical: 5,
            backgroundColor: colors.overlay,
        },
        retakeText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            color: colors.textInverse,
        },
    });
