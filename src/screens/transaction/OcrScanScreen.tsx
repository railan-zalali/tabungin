// Layar scan struk (PRD-v3 T8 / OCR-1..5).
//
// Satu layar menangani seluruh state: idle → kamera/galeri → processing →
// review → error. Berbeda dari perilaku lama, hasil review kini bisa:
//   - OCR-2: disimpan LANGSUNG dari layar review ("Simpan transaksi"), atau
//     diteruskan ke AddTransaction sebagai prefill (tombol "Lanjutan").
//   - OCR-4: pipeline dibatalkan kapan pun dari overlay proses ("Batal").
//   - OCR-5: kegagalan tampil spesifik per jenis (izin/gambar/mesin) dengan
//     aksi yang relevan, bukan satu pesan generik.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as ImagePicker from "expo-image-picker";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { ReceiptCameraOverlay } from "../../constants/colors";
import { BorderRadius } from "../../constants/theme";
import { FontFamily, FontSize, Typography } from "../../constants/typography";
import { useScreenLayout } from "../../hooks/useScreenLayout";
import { useCategoryStore } from "../../store/useCategoryStore";
import { useOcrStore } from "../../store/useOcrStore";
import { useProfileStore } from "../../store/useProfileStore";
import { useTransactionStore } from "../../store/useTransactionStore";
import { useWalletStore } from "../../store/useWalletStore";
import { useTheme } from "../../store/useThemeStore";
import { showToast } from "../../components/common/Toast";
import { normalizeCategoryId } from "../../utils/categoryResolver";
import { HapticPattern } from "../../utils/hapticPatterns";
import { ocrService } from "../../services/ocrService";
import type { OcrPrefill, OcrErrorKind } from "../../types/ocr";
import type { TransactionNavigationProp } from "../../types/navigation";
import { formatRupiah } from "../../utils/currency";
import { AppScreenHeader } from "../../components/common/AppScreenHeader";
import { Button } from "../../components/common/Button";
import { ContentPanel } from "../../components/common/ContentPanel";
import { ScreenShell } from "../../components/common/ScreenShell";
import { StatePanel } from "../../components/common/StatePanel";
import { CameraViewfinder } from "../../components/ocr/CameraViewfinder";
import { OcrConfirmationForm, type OcrPrefillDraft } from "../../components/ocr/OcrConfirmationForm";
import { OcrProcessingOverlay } from "../../components/ocr/OcrProcessingOverlay";

const OCR_TIPS_SEEN_KEY = "tabungin_ocr_tips_seen";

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

/** OCR-5: salindia kesalahan per jenis berbeda-beda + aksi yang cocok. */
const ERROR_COPY: Record<
    OcrErrorKind,
    { icon: string; title: string; description: string }
> = {
    permission: {
        icon: "lock-open-remove",
        title: "Izin kamera dibutuhkan",
        description: "Izin kamera diperlukan untuk scan struk. Buka Setelan dan izinkan Kamera, atau pilih foto dari galeri.",
    },
    quality: {
        icon: "image-off-outline",
        title: "Gambar tidak terbaca",
        description: "Struk terlalu buram, kurang cahaya, tidak tegak, terpotong, atau terlalu dekat. Foto ulang dengan tips di bawah.",
    },
    timeout: {
        icon: "timer-alert-outline",
        title: "Analisis terlalu lama",
        description: "Analisis struk memakan waktu terlalu lama. Coba foto dengan ukuran lebih kecil, atau pilih foto galeri.",
    },
    engine: {
        icon: "engine-off-outline",
        title: "Mesin OCR belum aktif",
        description: "Mesin OCR belum terpasang di build ini. Isi transaksi secara manual, ya — pencatatan tetap jalan.",
    },
    generic: {
        icon: "receipt-text-remove-outline",
        title: "Struk belum terbaca",
        description: "Coba foto ulang dengan pencahayaan lebih baik, atau isi manual.",
    },
};

export function OcrScanScreen() {
    const navigation = useNavigation<TransactionNavigationProp<"OcrScan">>();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const { contentBottomSpacing, insets } = useScreenLayout();

    const {
        status,
        currentStep,
        progress,
        imageUri,
        extractedData,
        errorKind,
        receiptId,
        saveReceiptImages,
        processImage,
        reset,
        discardCurrentScan,
        cancelScan,
    } = useOcrStore();

    const [mode, setMode] = useState<"idle" | "camera">("idle");
    const [picking, setPicking] = useState(false);
    const [saving, setSaving] = useState(false);
    const ocrAvailable = ocrService.isAvailable();
    const idleScrollRef = useRef<ScrollView | null>(null);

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

    // P1-UI-02: pengguna yang sudah pernah melihat tips langsung masuk kamera
    // saat membuka layar scan (hanya jika mesin OCR tersedia).
    useEffect(() => {
        if (!ocrAvailable) return;
        let active = true;
        AsyncStorage.getItem(OCR_TIPS_SEEN_KEY)
            .then((seen) => {
                if (active && seen === "1") {
                    setMode("camera");
                }
            })
            .catch(() => undefined);
        return () => {
            active = false;
        };
    }, [ocrAvailable]);

    const handleOpenCamera = useCallback(() => {
        AsyncStorage.setItem(OCR_TIPS_SEEN_KEY, "1").catch(() => undefined);
        setMode("camera");
    }, []);

    // Umpan balik haptic perubahan status pipeline (dipanggil di layar, bukan
    // di store, supaya test store tidak ikut menjalankan expo-haptics).
    // Pemanggilan dijaga dengan ref status sebelumnya agar tidak fire ganda
    // saat re-render dengan status yang sama.
    const prevStatusRef = useRef(status);
    useEffect(() => {
        const prev = prevStatusRef.current;
        prevStatusRef.current = status;
        if (prev === status) return;
        if (status === "review") {
            // Tahap terakhir pipeline selesai — hasil siap diperiksa.
            HapticPattern.success();
        } else if (status === "error") {
            HapticPattern.error();
        } else if (status === "idle" && prev === "processing") {
            // OCR-4: batal dari overlay — status kembali ke idle.
            HapticPattern.tap();
        }
    }, [status]);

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
                AsyncStorage.setItem(OCR_TIPS_SEEN_KEY, "1").catch(() => undefined);
                runPipeline(asset.uri, asset.width);
            }
        } catch (pickError) {
            console.warn("[OcrScan] Gagal memilih gambar:", pickError);
            Alert.alert("Gagal membuka galeri", "Coba lagi atau isi transaksi manual.");
        } finally {
            setPicking(false);
        }
    }, [picking, runPipeline]);

    const normalizeDraft = useCallback(
        (draft: OcrPrefillDraft): OcrPrefillDraft =>
            draft.merchant && draft.merchant.trim().length > 0
                ? { ...draft, merchant: draft.merchant.trim() }
                : { ...draft, merchant: draft.merchant },
        [],
    );

    /** Bungkus nilai hasil edit/koreksi di review jadi `OcrPrefill`. */
    const draftToPrefill = useCallback(
        (draft: OcrPrefillDraft): OcrPrefill | null => {
            if (!extractedData || !receiptId) return null;
            return {
                amount: draft.amount ?? extractedData.amount,
                date: draft.date ?? extractedData.date,
                merchant:
                    draft.merchant !== null && draft.merchant.trim().length > 0
                        ? draft.merchant.trim()
                        : extractedData.merchant,
                category: draft.category ?? extractedData.suggestedCategory,
                receiptId,
                imageUri,
                confidence: extractedData.overallConfidence,
                amountConfidence: extractedData.amountConfidence,
                dateConfidence: extractedData.dateConfidence,
                merchantConfidence: extractedData.merchantConfidence,
                categoryConfidence: extractedData.categoryConfidence,
            };
        },
        [extractedData, imageUri, receiptId],
    );

    /** OCR-2 "Lanjutan": kirim hasil edit ke AddTransaction sebagai prefill. */
    const handleUseResult = useCallback(
        (draft: OcrPrefillDraft) => {
            const prefill = draftToPrefill(normalizeDraft(draft));
            if (!prefill) return;

            handedOffRef.current = true;
            reset();
            navigation.navigate("AddTransaction", {
                ocrPrefill: prefill,
                ...(draft.walletId ? { walletId: draft.walletId } : {}),
            } as never);
        },
        [draftToPrefill, navigation, normalizeDraft, reset],
    );

    /** OCR-2 "Simpan transaksi": menyimpan langsung dari layar review. */
    const handleSaveDirect = useCallback(
        async (draft: OcrPrefillDraft) => {
            if (!receiptId || saving) return;
            const draftAmount = draft.amount ?? extractedData?.amount ?? null;
            if (!draftAmount || draftAmount <= 0) return;

            const walletState = useWalletStore.getState();
            const fallbackWalletId =
                (walletState as { activeWalletId?: string }).activeWalletId
                ?? walletState.wallets.find((w) => w.is_default)?.id
                ?? walletState.wallets[0]?.id;
            const walletId = draft.walletId ?? fallbackWalletId;
            const profileId = useProfileStore.getState().activeProfileId;
            const canonicalCategory = normalizeCategoryId(
                draft.category ?? "Lainnya",
                useCategoryStore.getState().categories,
                "expense",
            );

            setSaving(true);
            try {
                const transaction =
                    await useTransactionStore.getState().addTransaction({
                        type: "expense",
                        amount: draftAmount,
                        category: canonicalCategory,
                        note: draft.merchant?.trim() || null,
                        date: draft.date ?? Date.now(),
                        profile_id: profileId ?? "",
                        wallet_id: walletId,
                        receipt_id: receiptId,
                        source: "ocr",
                    });

                if (receiptId) {
                    await useOcrStore.getState().linkReceipt(receiptId, transaction.id);
                    handedOffRef.current = true;
                }

                showToast({
                    message: `Tersimpan: ${formatRupiah(transaction.amount)}`,
                    actionLabel: "Urungkan",
                    onAction: () => {
                        void useTransactionStore.getState().removeTransaction(transaction.id);
                    },
                });
                // Toast konfirmasi muncul — umpan balik sukses sekali di sini.
                HapticPattern.success();

                reset();
                // Pindah ke Beranda supaya saldo & transaksi terbaru langsung
                // terlihat — konfirmasi visual yang jelas di ToastHost.
                navigation.navigate("Dashboard");
            } catch (saveError) {
                console.warn("[OcrScan] Gagal menyimpan hasil OCR:", saveError);
                HapticPattern.error();
                Alert.alert(
                    "Gagal menyimpan",
                    "Transaksi belum tersimpan. Coba lagi, atau pakai tombol Lanjutan untuk mengedit form lengkap.",
                );
            } finally {
                setSaving(false);
            }
        },
        [extractedData, navigation, receiptId, reset, saving],
    );

    const handleManual = useCallback(() => {
        void discardCurrentScan();
        if (typeof navigation.replace === "function") {
            navigation.replace("AddTransaction");
        } else {
            navigation.navigate("AddTransaction");
        }
    }, [discardCurrentScan, navigation]);

    // OCR-4: batal dari overlay / layar proses — pipeline berhenti di
    // checkpoint berikutnya, receipt yatim dibuang.
    const handleCancelScan = useCallback(() => {
        void cancelScan();
        setMode("idle");
    }, [cancelScan]);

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
                {status !== "processing" ? (
                    <TouchableOpacity
                        style={[styles.cameraTipsBtn, { bottom: insets.bottom + 24 }]}
                        onPress={() => setMode("idle")}
                        accessibilityRole="button"
                        accessibilityLabel="Tips scan struk"
                        accessibilityHint="Buka panduan pencahayaan dan posisi struk"
                        testID="ocr-camera-tips-btn"
                    >
                        <MaterialCommunityIcons
                            name="help-circle-outline"
                            size={24}
                            color={colors.textInverse}
                        />
                        <Text style={styles.cameraTipsLabel}>Tips</Text>
                    </TouchableOpacity>
                ) : null}
                {status === "processing" ? (
                    <OcrProcessingOverlay
                        step={currentStep}
                        progress={progress}
                        imageUri={imageUri}
                        onCancel={handleCancelScan}
                    />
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
                    <OcrProcessingOverlay
                        step={currentStep}
                        progress={progress}
                        imageUri={imageUri}
                        onCancel={handleCancelScan}
                    />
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
                    subtitle="Cukup ketuk baris yang perlu dikoreksi, lalu simpan."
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
                            saving={saving}
                            onSave={handleSaveDirect}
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

    // ── Error / fallback (OCR-5: spesifik per jenis) ───────────────
    if (status === "error") {
        const kind: OcrErrorKind = errorKind ?? "generic";
        const copy = ERROR_COPY[kind] ?? ERROR_COPY.generic;
        const canRetry = kind !== "engine";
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
                        icon={copy.icon as never}
                        title={copy.title}
                        description={copy.description}
                        tone="warning"
                    />

                    {kind === "quality" ? (
                        <ContentPanel>
                            <Text style={styles.sectionTitle}>Supaya terbaca</Text>
                            <View style={styles.tipList}>
                                {TIPS.slice(0, 2).map((tip) => (
                                    <View key={tip.title} style={styles.tipRow}>
                                        <MaterialCommunityIcons
                                            name={tip.icon as never}
                                            size={18}
                                            color={colors.primary}
                                        />
                                        <View style={{ flex: 1 }}>
                                            <Text style={styles.tipTitle}>{tip.title}</Text>
                                            <Text style={styles.tipBody}>{tip.body}</Text>
                                        </View>
                                    </View>
                                ))}
                            </View>
                        </ContentPanel>
                    ) : null}

                    <View style={styles.actions}>
                        {canRetry ? (
                            <>
                                <Button
                                    label="Coba scan lagi"
                                    onPress={() => {
                                        void discardCurrentScan();
                                        setMode("camera");
                                    }}
                                    fullWidth
                                    icon={
                                        <MaterialCommunityIcons
                                            name="camera-retake-outline"
                                            size={18}
                                            color={colors.textInverse}
                                        />
                                    }
                                />
                                <Button
                                    label="Pilih dari galeri"
                                    variant="secondary"
                                    onPress={handlePickFromGallery}
                                    loading={picking}
                                    fullWidth
                                    icon={
                                        <MaterialCommunityIcons
                                            name="image-multiple-outline"
                                            size={18}
                                            color={colors.primary}
                                        />
                                    }
                                />
                            </>
                        ) : null}
                        {kind === "permission" ? (
                            <Button
                                label="Buka Setelan aplikasi"
                                variant="secondary"
                                onPress={() => {
                                    // OCR-5: tindakan langsung ke Setelan, bukan
                                    // memberi tahu pengguna "coba lagi".
                                    void Linking.openSettings();
                                }}
                                fullWidth
                                icon={
                                    <MaterialCommunityIcons
                                        name="cog-outline"
                                        size={18}
                                        color={colors.primary}
                                    />
                                }
                            />
                        ) : null}
                        <Button label="Isi manual saja" variant="ghost" onPress={handleManual} fullWidth />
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
                rightAction={{
                    icon: "help-circle-outline",
                    label: "Tips scan struk",
                    onPress: () => idleScrollRef.current?.scrollToEnd({ animated: true }),
                }}
                variant="transparent"
            />

            <ScrollView
                ref={idleScrollRef}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={[styles.content, { paddingBottom: contentBottomSpacing }]}
            >
                <ContentPanel style={styles.heroPanel}>
                    <View style={[styles.heroIcon, { backgroundColor: colors.primaryBg }]}>
                        <MaterialCommunityIcons name="line-scan" size={34} color={colors.primary} />
                    </View>
                    <Text style={styles.heroEyebrow}>OCR on-device</Text>
                    <Text style={styles.heroTitle}>Foto struk, transaksi langsung tersimpan</Text>
                    <Text style={styles.heroBody}>
                        Teks dibaca langsung di perangkat — kamu periksa dulu hasilnya, koreksi cukup
                        ketuk, lalu simpan. Gambar hanya disinkronkan setelah transaksi disimpan saat
                        kamu login.
                    </Text>

                    <View style={styles.actions}>
                        <Button
                            label="Buka kamera"
                            onPress={handleOpenCamera}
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

                {/* OCR-8: pernyataan privasi kini interaktif — ketuk untuk
                    membuka Setelan (di root stack, NAV-4) tempat preferensi
                    "Simpan gambar struk" diubah. */}
                <Pressable
                    style={styles.privacy}
                    onPress={() => navigation.navigate("Settings", { screen: "SettingsMain" })}
                    accessibilityRole="button"
                    accessibilityLabel="Ubah setelan simpan gambar struk"
                    accessibilityHint="Membuka Pengaturan untuk menyalakan atau mematikan penyimpanan gambar struk"
                >
                    <MaterialCommunityIcons name="shield-lock-outline" size={16} color={colors.success} />
                    <View style={styles.privacyTextWrap}>
                        <Text style={styles.privacyText}>
                            {saveReceiptImages
                                ? "Gambar struk disimpan lokal dan hanya disinkronkan setelah transaksi disimpan saat kamu login. Bisa dimatikan di Pengaturan."
                                : "Gambar struk tidak disimpan atau diunggah. Hanya teks dan hasil ekstraksi yang tersimpan."}
                        </Text>
                        <Text style={styles.privacyLink}>Ubah di Setelan ›</Text>
                    </View>
                </Pressable>

                <TouchableOpacity
                    onPress={handleManual}
                    style={styles.manualLink}
                    accessibilityRole="button"
                    accessibilityLabel="Isi transaksi manual tanpa struk"
                    accessibilityHint="Menutup layar scan dan membuka form transaksi biasa"
                >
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
        cameraTipsBtn: {
            position: "absolute",
            right: 30,
            width: 64,
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
        },
        cameraTipsLabel: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            color: ReceiptCameraOverlay.label,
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
        privacyTextWrap: {
            flex: 1,
            gap: 4,
        },
        privacyLink: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            color: colors.primary,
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
