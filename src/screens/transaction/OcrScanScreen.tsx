// Layar scan struk (PRD OCR Integration §4.2).
//
// Satu layar menangani seluruh state: idle → kamera/galeri → processing →
// review → error. Hasil review diteruskan ke AddTransaction sebagai prefill,
// sehingga form yang dipakai tetap form transaksi yang sudah ada.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import * as ImagePicker from "expo-image-picker";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { ReceiptCameraOverlay } from "../../constants/colors";
import { BorderRadius } from "../../constants/theme";
import { FontFamily, FontSize, Typography } from "../../constants/typography";
import { useScreenLayout } from "../../hooks/useScreenLayout";
import { useOcrStore } from "../../store/useOcrStore";
import { useTheme } from "../../store/useThemeStore";
import { ocrService } from "../../services/ocrService";
import type { OcrPrefill } from "../../types/ocr";
import type { TransactionNavigationProp } from "../../types/navigation";
import { AppScreenHeader } from "../../components/common/AppScreenHeader";
import { Button } from "../../components/common/Button";
import { ContentPanel } from "../../components/common/ContentPanel";
import { ScreenShell } from "../../components/common/ScreenShell";
import { StatePanel } from "../../components/common/StatePanel";
import { CameraViewfinder } from "../../components/ocr/CameraViewfinder";
import { OcrConfirmationForm } from "../../components/ocr/OcrConfirmationForm";
import { OcrProcessingOverlay } from "../../components/ocr/OcrProcessingOverlay";

const TIPS = [
    {
        icon: "white-balance-sunny",
        title: "Cahaya cukup",
        body: "Hindari bayangan tangan dan pantulan di kertas struk.",
    },
    {
        icon: "crop-free",
        title: "Seluruh struk terlihat",
        body: "Pastikan bagian TOTAL dan tanggal tidak terpotong.",
    },
    {
        icon: "rotate-3d-variant",
        title: "Posisi tegak",
        body: "Letakkan struk di permukaan datar dan luruskan dengan bingkai.",
    },
];

export function OcrScanScreen() {
    const navigation = useNavigation<TransactionNavigationProp<"OcrScan">>();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const { contentBottomSpacing } = useScreenLayout();

    const {
        status,
        currentStep,
        progress,
        imageUri,
        extractedData,
        error,
        receiptId,
        saveReceiptImages,
        processImage,
        reset,
        discardCurrentScan,
    } = useOcrStore();

    const [mode, setMode] = useState<"idle" | "camera">("idle");
    const [picking, setPicking] = useState(false);
    const ocrAvailable = ocrService.isAvailable();

    // Receipt yang hasilnya sudah diteruskan ke form tidak boleh dibuang saat
    // layar unmount. Ref dipakai karena cleanup unmount melihat nilai terakhir.
    const handedOffRef = useRef(false);
    const currentReceiptRef = useRef<string | null>(null);
    currentReceiptRef.current = receiptId;

    // Scan selalu dimulai dari state bersih; receipt lama tidak boleh ikut
    // terbawa ke transaksi berikutnya.
    useEffect(() => {
        reset();
    }, [reset]);

    // Kalau layar ditutup (back/gesture) sebelum hasil dipakai, baris receipt
    // dan gambarnya dibuang supaya tidak menumpuk sebagai data yatim.
    useEffect(
        () => () => {
            const pending = currentReceiptRef.current;
            if (!pending || handedOffRef.current) return;
            void useOcrStore.getState().discardReceipt(pending);
        },
        [],
    );

    const runPipeline = useCallback(
        (uri: string, sourceWidth?: number) => {
            setMode("idle");
            // Scan ulang membuang hasil sebelumnya supaya tidak ada receipt yatim.
            void discardCurrentScan().then(() => {
                processImage(uri, { sourceWidth }).catch((pipelineError) => {
                    console.warn("[OcrScan] Unexpected pipeline error:", pipelineError);
                });
            });
        },
        [discardCurrentScan, processImage],
    );

    const handlePickFromGallery = useCallback(async () => {
        if (picking) return;
        setPicking(true);
        try {
            const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
            if (!permission.granted) {
                Alert.alert(
                    "Akses galeri diperlukan",
                    "Izinkan akses galeri untuk memilih foto struk, atau kembali dan isi transaksi manual.",
                    [{ text: "Oke" }],
                );
                return;
            }

            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ["images"],
                allowsEditing: false,
                quality: 1,
            });

            const asset = result.canceled ? null : result.assets?.[0];
            if (asset?.uri) {
                runPipeline(asset.uri, asset.width);
            }
        } catch (pickError) {
            console.warn("[OcrScan] Gagal memilih gambar:", pickError);
            Alert.alert("Gagal membuka galeri", "Coba lagi atau isi transaksi manual.");
        } finally {
            setPicking(false);
        }
    }, [picking, runPipeline]);

    const handleUseResult = useCallback(() => {
        if (!extractedData || !receiptId) return;

        const prefill: OcrPrefill = {
            amount: extractedData.amount,
            date: extractedData.date,
            merchant: extractedData.merchant,
            category: extractedData.suggestedCategory,
            receiptId,
            imageUri,
            confidence: extractedData.overallConfidence,
            amountConfidence: extractedData.amountConfidence,
            dateConfidence: extractedData.dateConfidence,
            merchantConfidence: extractedData.merchantConfidence,
            categoryConfidence: extractedData.categoryConfidence,
        };

        handedOffRef.current = true;
        reset();
        navigation.navigate("AddTransaction", { ocrPrefill: prefill });
    }, [extractedData, imageUri, navigation, receiptId, reset]);

    const handleManual = useCallback(() => {
        void discardCurrentScan();
        navigation.goBack();
    }, [discardCurrentScan, navigation]);

    // ── Kamera aktif ────────────────────────────────────────────────
    if (mode === "camera") {
        return (
            <View style={styles.cameraRoot}>
                <CameraViewfinder
                    onCapture={(uri) => runPipeline(uri)}
                    onClose={() => setMode("idle")}
                    onPickGallery={() => {
                        setMode("idle");
                        handlePickFromGallery();
                    }}
                    busy={status === "processing"}
                />
                {status === "processing" ? (
                    <OcrProcessingOverlay step={currentStep} progress={progress} imageUri={imageUri} />
                ) : null}
            </View>
        );
    }

    // ── Proses (dari galeri) ────────────────────────────────────────
    if (status === "processing") {
        return (
            <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
                <AppScreenHeader title="Membaca struk" subtitle="Hasil akan ditampilkan untuk kamu periksa." variant="transparent" />
                <View style={styles.processingWrap}>
                    <OcrProcessingOverlay step={currentStep} progress={progress} imageUri={imageUri} />
                </View>
            </ScreenShell>
        );
    }

    // ── Review hasil ────────────────────────────────────────────────
    if (status === "review" && extractedData) {
        return (
            <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
                <AppScreenHeader
                    title="Periksa hasil scan"
                    subtitle="Pastikan nominal dan tanggal sudah benar sebelum masuk ke form."
                    showBack
                    onBackPress={() => {
                        void discardCurrentScan();
                        setMode("camera");
                    }}
                    variant="transparent"
                />
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={[styles.content, { paddingBottom: contentBottomSpacing }]}
                >
                    <ContentPanel>
                        <OcrConfirmationForm
                            extracted={extractedData}
                            imageUri={imageUri}
                            onUse={handleUseResult}
                            onRetake={() => {
                                void discardCurrentScan();
                                setMode("camera");
                            }}
                            onManual={handleManual}
                        />
                    </ContentPanel>
                </ScrollView>
            </ScreenShell>
        );
    }

    // ── Error / fallback ────────────────────────────────────────────
    if (status === "error") {
        return (
            <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
                <AppScreenHeader
                    title="Scan belum berhasil"
                    subtitle="Tenang, transaksi tetap bisa dicatat manual."
                    showBack
                    onBackPress={() => {
                        void discardCurrentScan();
                        setMode("idle");
                    }}
                    variant="transparent"
                />
                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={[styles.content, { paddingBottom: contentBottomSpacing }]}
                >
                    <StatePanel
                        icon="receipt-text-remove-outline"
                        title="Struk belum terbaca"
                        description={error ?? "Coba foto ulang dengan pencahayaan lebih baik, atau isi manual."}
                        tone="warning"
                    />
                    <View style={styles.actions}>
                        <Button
                            label="Coba scan lagi"
                            onPress={() => {
                                void discardCurrentScan();
                                setMode("camera");
                            }}
                            fullWidth
                            icon={<MaterialCommunityIcons name="camera-retake-outline" size={18} color={colors.textInverse} />}
                        />
                        <Button label="Isi manual saja" variant="secondary" onPress={handleManual} fullWidth />
                    </View>
                </ScrollView>
            </ScreenShell>
        );
    }

    // ── Idle / entry point ──────────────────────────────────────────
    return (
        <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
            <AppScreenHeader
                title="Scan struk"
                subtitle="Isi nominal, tanggal, dan merchant otomatis dari foto struk."
                showClose
                onClosePress={() => navigation.goBack()}
                variant="transparent"
            />

            <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.content, { paddingBottom: contentBottomSpacing }]}
            >
                <ContentPanel style={styles.heroPanel}>
                    <View style={[styles.heroIcon, { backgroundColor: colors.primaryBg }]}>
                        <MaterialCommunityIcons name="line-scan" size={34} color={colors.primary} />
                    </View>
                    <Text style={styles.heroEyebrow}>OCR on-device</Text>
                    <Text style={styles.heroTitle}>Foto struk, form langsung terisi</Text>
                    <Text style={styles.heroBody}>
                        Teks dibaca langsung di perangkat. Tidak ada struk yang diunggah untuk proses OCR,
                        dan semua hasil tetap bisa kamu koreksi.
                    </Text>

                    <View style={styles.actions}>
                        <Button
                            label="Buka kamera"
                            onPress={() => setMode("camera")}
                            fullWidth
                            icon={<MaterialCommunityIcons name="camera-outline" size={18} color={colors.textInverse} />}
                        />
                        <Button
                            label="Pilih dari galeri"
                            variant="secondary"
                            onPress={handlePickFromGallery}
                            loading={picking}
                            fullWidth
                            icon={<MaterialCommunityIcons name="image-multiple-outline" size={18} color={colors.primary} />}
                        />
                    </View>

                    {!ocrAvailable ? (
                        <View style={styles.notice}>
                            <MaterialCommunityIcons name="information-outline" size={16} color={colors.warning} />
                            <Text style={styles.noticeText}>
                                Mesin OCR belum terpasang di build ini. Scan akan diarahkan ke input manual
                                tanpa mengganggu pencatatan.
                            </Text>
                        </View>
                    ) : null}
                </ContentPanel>

                <ContentPanel>
                    <Text style={styles.sectionTitle}>Agar hasil lebih akurat</Text>
                    <View style={styles.tipList}>
                        {TIPS.map((tip) => (
                            <View key={tip.title} style={styles.tipRow}>
                                <View style={styles.tipIcon}>
                                    <MaterialCommunityIcons name={tip.icon as any} size={18} color={colors.primary} />
                                </View>
                                <View style={styles.tipCopy}>
                                    <Text style={styles.tipTitle}>{tip.title}</Text>
                                    <Text style={styles.tipBody}>{tip.body}</Text>
                                </View>
                            </View>
                        ))}
                    </View>
                </ContentPanel>

                <View style={styles.privacy}>
                    <MaterialCommunityIcons name="shield-lock-outline" size={16} color={colors.success} />
                    <Text style={styles.privacyText}>
                        {saveReceiptImages
                            ? "Gambar struk disimpan lokal dan hanya disinkronkan saat kamu login. Bisa dimatikan di Pengaturan."
                            : "Gambar struk tidak disimpan. Hanya teks dan hasil ekstraksi yang tersimpan."}
                    </Text>
                </View>

                <TouchableOpacity onPress={handleManual} style={styles.manualLink}>
                    <Text style={styles.manualLinkText}>Lewati scan, isi transaksi manual</Text>
                </TouchableOpacity>
            </ScrollView>
        </ScreenShell>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>["colors"]) =>
    StyleSheet.create({
        cameraRoot: {
            flex: 1,
            backgroundColor: ReceiptCameraOverlay.background,
        },
        processingWrap: {
            flex: 1,
            paddingHorizontal: 20,
            paddingTop: 8,
        },
        content: {
            paddingHorizontal: 20,
            gap: 16,
        },
        heroPanel: {
            alignItems: "center",
            gap: 10,
            paddingVertical: 24,
        },
        heroIcon: {
            width: 72,
            height: 72,
            borderRadius: BorderRadius["3xl"],
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 2,
        },
        heroEyebrow: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            letterSpacing: 0.6,
            textTransform: "uppercase",
            color: colors.primary,
        },
        heroTitle: {
            ...Typography.h2,
            color: colors.textPrimary,
            textAlign: "center",
        },
        heroBody: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.body,
            lineHeight: 21,
            color: colors.textSecondary,
            textAlign: "center",
            maxWidth: 320,
        },
        actions: {
            width: "100%",
            gap: 10,
            marginTop: 8,
        },
        notice: {
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 8,
            borderRadius: BorderRadius.xl,
            paddingHorizontal: 12,
            paddingVertical: 10,
            backgroundColor: colors.warningBg,
        },
        noticeText: {
            flex: 1,
            fontFamily: FontFamily.body,
            fontSize: FontSize.label,
            lineHeight: 16,
            color: colors.textSecondary,
        },
        sectionTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        tipList: {
            gap: 12,
        },
        tipRow: {
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 10,
        },
        tipIcon: {
            width: 36,
            height: 36,
            borderRadius: BorderRadius.xl,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primaryBg,
        },
        tipCopy: {
            flex: 1,
            gap: 2,
        },
        tipTitle: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        tipBody: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.textSecondary,
        },
        privacy: {
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 8,
            paddingHorizontal: 4,
        },
        privacyText: {
            flex: 1,
            fontFamily: FontFamily.body,
            fontSize: FontSize.label,
            lineHeight: 16,
            color: colors.textTertiary,
        },
        manualLink: {
            alignItems: "center",
            paddingVertical: 8,
        },
        manualLinkText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.primary,
        },
    });
