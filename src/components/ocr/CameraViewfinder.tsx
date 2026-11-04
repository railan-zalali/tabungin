// Viewfinder kamera untuk scan struk.
//
// Tanggung jawab: izin kamera, flash, guide frame, dan capture. Semua
// pemrosesan gambar diserahkan ke pemanggil lewat `onCapture`.
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
    ActivityIndicator,
    Linking,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";
import { CameraView, Camera } from "expo-camera";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ReceiptCameraOverlay } from "../../constants/colors";
import { BorderRadius } from "../../constants/theme";
import { FontFamily, FontSize, Typography } from "../../constants/typography";
import { useTheme } from "../../store/useThemeStore";
import { HapticPattern } from "../../utils/hapticPatterns";

interface CameraViewfinderProps {
    onCapture: (uri: string) => void;
    onClose: () => void;
    onPickGallery: () => void;
    /** Nonaktifkan shutter saat gambar sedang diproses. */
    busy?: boolean;
}

type PermissionState = "checking" | "granted" | "denied";

export function CameraViewfinder({ onCapture, onClose, onPickGallery, busy = false }: CameraViewfinderProps) {
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const cameraRef = useRef<CameraView | null>(null);

    const [permission, setPermission] = useState<PermissionState>("checking");
    const [flash, setFlash] = useState<"off" | "on" | "auto">("off");
    const [ready, setReady] = useState(false);
    const [capturing, setCapturing] = useState(false);

    useEffect(() => {
        let mounted = true;
        Camera.requestCameraPermissionsAsync()
            .then((result) => {
                if (mounted) setPermission(result.granted ? "granted" : "denied");
            })
            .catch(() => {
                if (mounted) setPermission("denied");
            });

        return () => {
            mounted = false;
        };
    }, []);

    const handleCapture = useCallback(async () => {
        if (!ready || capturing || busy || !cameraRef.current) return;

        try {
            setCapturing(true);
            HapticPattern.tap();
            const photo = await cameraRef.current.takePictureAsync({
                quality: 0.9,
                skipProcessing: true,
            });

            if (photo?.uri) {
                onCapture(photo.uri);
            }
        } catch (error) {
            console.warn("[CameraViewfinder] Gagal mengambil foto:", error);
        } finally {
            setCapturing(false);
        }
    }, [busy, capturing, onCapture, ready]);

    const handleRequestSettings = () => {
        Linking.openSettings().catch(() => undefined);
    };

    if (permission === "checking") {
        return (
            <View style={styles.centered}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={styles.permissionBody}>Menyiapkan kamera...</Text>
            </View>
        );
    }

    if (permission === "denied") {
        return (
            <View style={[styles.centered, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }]}>
                <View style={styles.permissionIcon}>
                    <MaterialCommunityIcons name="camera-off-outline" size={34} color={colors.warning} />
                </View>
                <Text style={styles.permissionTitle}>Izin kamera diperlukan</Text>
                <Text style={styles.permissionBody}>
                    Izinkan kamera untuk memotret struk. Kamu tetap bisa memilih foto struk dari galeri.
                </Text>
                <TouchableOpacity
                    style={styles.deniedPrimary}
                    onPress={handleRequestSettings}
                    accessibilityRole="button"
                    accessibilityLabel="Buka pengaturan kamera"
                    accessibilityHint="Membuka setelan sistem untuk memberi izin kamera"
                >
                    <MaterialCommunityIcons name="cog-outline" size={18} color={colors.textInverse} />
                    <Text style={styles.deniedPrimaryText}>Buka Pengaturan</Text>
                </TouchableOpacity>
                <TouchableOpacity
                    style={styles.deniedSecondary}
                    onPress={onPickGallery}
                    accessibilityRole="button"
                    accessibilityLabel="Pilih struk dari galeri"
                    accessibilityHint="Alternatif saat izin kamera ditolak"
                >
                    <MaterialCommunityIcons name="image-multiple-outline" size={18} color={colors.primary} />
                    <Text style={styles.deniedSecondaryText}>Gunakan Galeri</Text>
                </TouchableOpacity>
                <TouchableOpacity
                    onPress={onClose}
                    style={styles.deniedClose}
                    accessibilityRole="button"
                    accessibilityLabel="Tutup kamera"
                    accessibilityHint="Keluar dari layar scan struk"
                >
                    <Text style={styles.deniedCloseText}>Tutup</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
        <View style={styles.container}>
            <CameraView
                ref={cameraRef}
                style={StyleSheet.absoluteFillObject}
                facing="back"
                flash={flash}
                onCameraReady={() => setReady(true)}
            />

            <View style={styles.scrimTop} pointerEvents="none" />
            <View style={styles.scrimBottom} pointerEvents="none" />

            <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
                <TouchableOpacity style={styles.iconButton} onPress={onClose} accessibilityRole="button" accessibilityLabel="Tutup kamera">
                    <MaterialCommunityIcons name="close" size={22} color={colors.textInverse} />
                </TouchableOpacity>
                <View style={styles.titleWrap}>
                    <Text style={styles.title}>Scan struk</Text>
                    <Text style={styles.subtitle}>{busy ? "Memproses gambar..." : "Posisikan struk di dalam bingkai"}</Text>
                </View>
                <TouchableOpacity
                    style={styles.iconButton}
                    onPress={() => setFlash((current) => (current === "off" ? "auto" : current === "auto" ? "on" : "off"))}
                    accessibilityRole="button"
                    accessibilityLabel="Mode flash kamera"
                    accessibilityHint="Ketuk untuk berpindah antara mati, otomatis, dan menyala"
                    accessibilityState={{ checked: flash === "on" }}
                >
                    <MaterialCommunityIcons
                        name={flash === "on" ? "flash" : flash === "auto" ? "flash-auto" : "flash-off"}
                        size={22}
                        color={flash === "off" ? colors.textInverse : colors.warning}
                    />
                </TouchableOpacity>
            </View>

            <View style={styles.frameWrap} pointerEvents="none">
                <View style={styles.frame}>
                    <View style={[styles.corner, styles.cornerTopLeft]} />
                    <View style={[styles.corner, styles.cornerTopRight]} />
                    <View style={[styles.corner, styles.cornerBottomLeft]} />
                    <View style={[styles.corner, styles.cornerBottomRight]} />
                </View>
                <View style={styles.tipRow}>
                    <MaterialCommunityIcons name="lightbulb-on-outline" size={15} color={colors.warning} />
                    <Text style={styles.tip}>Pastikan seluruh struk terlihat dan cahaya cukup.</Text>
                </View>
            </View>

            <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 20 }]}>
                <TouchableOpacity
                    style={styles.sideButton}
                    onPress={onPickGallery}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel="Pilih foto struk dari galeri"
                    accessibilityHint="Membuka galeri untuk memilih foto struk tanpa memotret"
                >
                    <MaterialCommunityIcons name="image-multiple-outline" size={24} color={colors.textInverse} />
                    <Text style={styles.sideLabel}>Galeri</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={[styles.shutter, (!ready || capturing || busy) ? styles.shutterDisabled : null]}
                    onPress={handleCapture}
                    disabled={!ready || capturing || busy}
                    accessibilityRole="button"
                    accessibilityLabel="Ambil foto struk"
                >
                    {capturing || busy ? (
                        <ActivityIndicator color={colors.textInverse} />
                    ) : (
                        <View style={styles.shutterInner} />
                    )}
                </TouchableOpacity>

                {/* Spacer sejajar tombol samping: menggantikan tombol tema yang
                    tidak berfungsi (label "Gelap"/"Terang" tanpa onPress) supaya
                    shutter tetap tepat di tengah bar bawah. */}
                <View style={styles.sideButton} />
            </View>
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>["colors"]) =>
    StyleSheet.create({
        container: {
            flex: 1,
            backgroundColor: ReceiptCameraOverlay.background,
        },
        centered: {
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
            paddingHorizontal: 28,
            backgroundColor: colors.background,
        },
        permissionIcon: {
            width: 68,
            height: 68,
            borderRadius: BorderRadius["3xl"],
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.warningBg,
            marginBottom: 4,
        },
        permissionTitle: {
            ...Typography.h2,
            color: colors.textPrimary,
            textAlign: "center",
        },
        permissionBody: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.body,
            lineHeight: 21,
            color: colors.textSecondary,
            textAlign: "center",
        },
        deniedPrimary: {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            minHeight: 50,
            width: "100%",
            borderRadius: BorderRadius["2xl"],
            backgroundColor: colors.primary,
            marginTop: 8,
        },
        deniedPrimaryText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textInverse,
        },
        deniedSecondary: {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            minHeight: 50,
            width: "100%",
            borderRadius: BorderRadius["2xl"],
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surfaceElevated,
        },
        deniedSecondaryText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.primary,
        },
        deniedClose: {
            paddingVertical: 10,
        },
        deniedCloseText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textSecondary,
        },
        scrimTop: {
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: "22%",
            backgroundColor: ReceiptCameraOverlay.scrim,
        },
        scrimBottom: {
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: "24%",
            backgroundColor: ReceiptCameraOverlay.scrim,
        },
        topBar: {
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
            paddingHorizontal: 16,
            paddingBottom: 10,
        },
        iconButton: {
            width: 42,
            height: 42,
            borderRadius: BorderRadius.full,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: ReceiptCameraOverlay.chip,
            borderWidth: 1,
            borderColor: ReceiptCameraOverlay.chipBorder,
        },
        titleWrap: {
            flex: 1,
        },
        title: {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h3,
            color: colors.textInverse,
        },
        subtitle: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.label,
            color: ReceiptCameraOverlay.textMuted,
            marginTop: 2,
        },
        frameWrap: {
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: 14,
        },
        frame: {
            width: "84%",
            aspectRatio: 0.72,
            maxHeight: "72%",
            borderRadius: BorderRadius["2xl"],
        },
        corner: {
            position: "absolute",
            width: 30,
            height: 30,
            borderColor: colors.primary,
        },
        cornerTopLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 14 },
        cornerTopRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 14 },
        cornerBottomLeft: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 14 },
        cornerBottomRight: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 14 },
        tipRow: {
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 16,
            paddingVertical: 8,
            borderRadius: BorderRadius.full,
            backgroundColor: ReceiptCameraOverlay.chip,
        },
        tip: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: ReceiptCameraOverlay.text,
        },
        bottomBar: {
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 30,
        },
        sideButton: {
            alignItems: "center",
            gap: 6,
            width: 64,
        },
        sideLabel: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            color: ReceiptCameraOverlay.label,
        },
        shutter: {
            width: 76,
            height: 76,
            borderRadius: BorderRadius.full,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 3,
            borderColor: colors.textInverse,
            backgroundColor: ReceiptCameraOverlay.shutterFill,
        },
        shutterDisabled: {
            opacity: 0.5,
        },
        shutterInner: {
            width: 58,
            height: 58,
            borderRadius: BorderRadius.full,
            backgroundColor: colors.primary,
        },
    });
