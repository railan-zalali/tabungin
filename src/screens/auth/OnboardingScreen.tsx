import React, { useMemo, useRef, useState } from 'react';
import {
    Dimensions,
    FlatList,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { BorderRadius } from '../../constants/theme';
import { MotionTokens, useReducedMotion } from '../../motion';
import { FontFamily, FontSize, Typography } from '../../constants/typography';
import { ProfileColorChoices } from '../../constants/colors';
import { formatInputRupiah, parseRupiah } from '../../utils/currency';
import { HapticPattern } from '../../utils/hapticPatterns';
import { ScreenShell } from '../../components/common/ScreenShell';
import { Button } from '../../components/common/Button';
import { useTheme } from '../../store/useThemeStore';
import type { RootStackParamList } from '../../types/navigation';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface Slide {
    id: string;
    icon: string;
    title: string;
    description: string;
    accent: 'primary' | 'warning' | 'info';
}

const SLIDES: Slide[] = [
    {
        id: 'capture',
        icon: 'wallet-outline',
        title: 'Catat arus uang tanpa ribet',
        description: 'Pemasukan, pengeluaran, dan dompet aktif tampil lebih jelas supaya kamu cepat paham kondisi hari ini.',
        accent: 'primary',
    },
    {
        id: 'goals',
        icon: 'bullseye-arrow',
        title: 'Dorong target pribadi dan bersama',
        description: 'Tabungan, progress, dan konteks shared wallet terasa rapi sehingga tujuan lebih mudah dipantau.',
        accent: 'warning',
    },
    {
        id: 'insight',
        icon: 'chart-box-outline',
        title: 'Baca insight yang benar-benar berguna',
        description: 'Snapshot, tren, dan insight keuangan membantu kamu ambil keputusan tanpa tenggelam di angka.',
        accent: 'info',
    },
    // Dua slide terakhir interaktif (Konsep C §C.1.1). Keduanya opsional —
    // selalu ada jalan lanjut tanpa memilih apa pun.
    {
        id: 'color',
        icon: 'palette-outline',
        title: 'Pilih warna profil utama kamu',
        description: 'Warna ini jadi identitas aksen seluruh aplikasi. Bisa diganti kapan saja.',
        accent: 'primary',
    },
    {
        id: 'goal',
        icon: 'piggy-bank-outline',
        title: 'Buat target pertama',
        description: 'Satu target saja cukup sebagai titik awal. Lewati kalau mau mulai dari dashboard kosong dulu.',
        accent: 'warning',
    },
];

function resolveSlidePalette(colors: ReturnType<typeof useTheme>['colors'], accent: Slide['accent']) {
    switch (accent) {
        case 'warning':
            return { bg: colors.warningSurface, ring: colors.warningBg, text: colors.warning };
        case 'info':
            return { bg: colors.infoBg, ring: colors.infoLight, text: colors.info };
        case 'primary':
        default:
            return { bg: colors.primaryBg, ring: colors.primaryLight, text: colors.primary };
    }
}

export function OnboardingScreen() {
    const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
    const flatListRef = useRef<FlatList<Slide>>(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const { colors, gradients } = useTheme();
    const reducedMotion = useReducedMotion();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    // Pilihan personalisasi (Konsep C §C.1.1). Default-nya sudah valid supaya
    // RegisterScreen bisa seed apa adanya tanpa cek tambahan.
    const [accentColor, setAccentColor] = useState(ProfileColorChoices[0]);
    const [goalName, setGoalName] = useState('');
    const [goalInput, setGoalInput] = useState('');

    const preferences = useMemo(
        () => ({
            color: accentColor,
            goalName: goalName.trim(),
            goalAmount: parseRupiah(goalInput),
        }),
        [accentColor, goalInput, goalName],
    );

    const handleNext = () => {
        if (currentIndex < SLIDES.length - 1) {
            flatListRef.current?.scrollToIndex({ index: currentIndex + 1, animated: true });
            return;
        }
        // Slide personalisasi terakhir: bawa pilihan ke Register supaya akun
        // terasa sudah "milik user" sejak detik pertama.
        navigation.navigate('Register', preferences);
    };

    return (
        <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
            <View style={styles.topBar}>
                <View style={styles.brandWrap}>
                    <LinearGradient colors={gradients.hero as unknown as [string, string, ...string[]]} style={styles.brandIcon}>
                        <MaterialCommunityIcons name="piggy-bank-outline" size={28} color={colors.textInverse} />
                    </LinearGradient>
                    <View>
                        <Text style={styles.brandTitle}>Tabungin</Text>
                        <Text style={styles.brandSubtitle}>Rapi, tenang, dan selalu kontekstual.</Text>
                    </View>
                </View>

                <TouchableOpacity style={styles.skipBtn} onPress={() => navigation.navigate('Login')}>
                    <Text style={styles.skipText}>Lewati</Text>
                </TouchableOpacity>
            </View>

            <View style={styles.heroIntro}>
                <Text style={styles.eyebrow}>Mission Control Keuangan Harian</Text>
                <Text style={styles.heroTitle}>Biar setiap rupiah terasa jelas, bukan sekadar tercatat.</Text>
            </View>

            <FlatList
                ref={flatListRef}
                data={SLIDES}
                keyExtractor={(item) => item.id}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.slider}
                onMomentumScrollEnd={(event) => {
                    const index = Math.round(event.nativeEvent.contentOffset.x / SCREEN_WIDTH);
                    setCurrentIndex(index);
                }}
                renderItem={({ item, index }) => {
                    const palette = resolveSlidePalette(colors, item.accent);
                    return (
                        <Animated.View
                            entering={
                                reducedMotion
                                    ? FadeIn.duration(MotionTokens.duration.fast)
                                    : FadeInDown.delay(index * MotionTokens.stagger.sm).springify()
                            }
                            style={[styles.slide, { width: SCREEN_WIDTH }]}
                        >
                            <View style={[styles.slideCard, { backgroundColor: colors.panelSurface }]}>
                                {item.id === 'color' ? (
                                    <View style={styles.interactiveStage}>
                                        <View style={[styles.previewCard, { backgroundColor: accentColor }]}>
                                            <MaterialCommunityIcons name="account" size={36} color={colors.textInverse} />
                                            <Text style={styles.previewName}>Profil Utama</Text>
                                        </View>
                                        <View style={styles.colorRow}>
                                            {ProfileColorChoices.map((choice) => (
                                                <TouchableOpacity
                                                    key={choice}
                                                    style={[
                                                        styles.colorSwatch,
                                                        { backgroundColor: choice },
                                                        accentColor === choice ? styles.colorSwatchActive : null,
                                                    ]}
                                                    onPress={() => {
                                                        setAccentColor(choice);
                                                        HapticPattern.selection();
                                                    }}
                                                    accessibilityRole="button"
                                                    accessibilityLabel={`Pilih warna ${choice}`}
                                                    accessibilityState={{ selected: accentColor === choice }}
                                                >
                                                    {accentColor === choice ? (
                                                        <MaterialCommunityIcons name="check" size={18} color={colors.textInverse} />
                                                    ) : null}
                                                </TouchableOpacity>
                                            ))}
                                        </View>
                                    </View>
                                ) : item.id === 'goal' ? (
                                    <View style={styles.interactiveStage}>
                                        <TextInput
                                            style={styles.goalNameInput}
                                            value={goalName}
                                            onChangeText={setGoalName}
                                            placeholder="Contoh: Dana darurat"
                                            placeholderTextColor={colors.textDisabled}
                                            accessibilityLabel="Nama target pertama"
                                        />
                                        <TextInput
                                            style={styles.goalAmountInput}
                                            value={goalInput}
                                            onChangeText={(value) => setGoalInput(formatInputRupiah(value))}
                                            placeholder="0"
                                            placeholderTextColor={colors.textDisabled}
                                            keyboardType="numeric"
                                            accessibilityLabel="Nominal target pertama"
                                        />
                                        <Text style={styles.goalHint}>Boleh dikosongkan, bisa dibuat nanti.</Text>
                                    </View>
                                ) : (
                                    <View style={[styles.iconStage, { backgroundColor: palette.bg }]}>
                                        <View style={[styles.iconRing, { backgroundColor: palette.ring }]} />
                                        <MaterialCommunityIcons name={item.icon as any} size={84} color={palette.text} />
                                    </View>
                                )}

                                <View style={styles.slideCopy}>
                                    <Text style={styles.slideTitle}>{item.title}</Text>
                                    <Text style={styles.slideDescription}>{item.description}</Text>
                                </View>
                            </View>
                        </Animated.View>
                    );
                }}
            />

            <View style={styles.footer}>
                <View style={styles.progressRow} accessibilityLabel={`Slide ${currentIndex + 1} dari ${SLIDES.length}`}>
                    {SLIDES.map((slide, index) => (
                        <View
                            key={slide.id}
                            style={[styles.dot, index === currentIndex ? styles.dotActive : styles.dotInactive]}
                        />
                    ))}
                </View>

                <Button
                    label={currentIndex === SLIDES.length - 1 ? 'Lanjut buat akun' : 'Lanjut'}
                    onPress={handleNext}
                    variant="primary"
                    size="lg"
                    fullWidth
                />

                <TouchableOpacity
                    style={styles.secondaryCta}
                    onPress={() => navigation.navigate('Register', preferences)}
                >
                    <Text style={styles.secondaryCtaText}>Belum punya akun? Buat akun baru</Text>
                </TouchableOpacity>
            </View>
        </ScreenShell>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        topBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 20,
            paddingTop: 56,
            paddingBottom: 12,
            gap: 12,
        },
        brandWrap: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            flex: 1,
        },
        brandIcon: {
            width: 48,
            height: 48,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
        },
        brandTitle: {
            ...Typography.h4,
            color: colors.textPrimary,
        },
        brandSubtitle: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            marginTop: 2,
        },
        skipBtn: {
            minHeight: 44,
            paddingHorizontal: 14,
            borderRadius: BorderRadius.full,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.panelSurface,
            borderWidth: 1,
            borderColor: colors.border,
        },
        skipText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        heroIntro: {
            paddingHorizontal: 20,
            paddingTop: 8,
            gap: 8,
        },
        eyebrow: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
            color: colors.primary,
            textTransform: 'uppercase',
            letterSpacing: 0.4,
        },
        heroTitle: {
            ...Typography.h1,
            color: colors.textPrimary,
        },
        slider: {
            paddingTop: 22,
        },
        slide: {
            paddingHorizontal: 20,
        },
        slideCard: {
            borderRadius: BorderRadius['5xl'],
            padding: 24,
            borderWidth: 1,
            borderColor: colors.border,
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 12 },
            shadowOpacity: 0.08,
            shadowRadius: 22,
            elevation: 5,
            gap: 22,
        },
        iconStage: {
            alignItems: 'center',
            justifyContent: 'center',
            minHeight: 260,
            borderRadius: BorderRadius['4xl'],
            overflow: 'hidden',
        },
        iconRing: {
            position: 'absolute',
            width: 188,
            height: 188,
            borderRadius: BorderRadius.full,
        },
        slideCopy: {
            gap: 10,
        },
        slideTitle: {
            ...Typography.h2,
            color: colors.textPrimary,
        },
        slideDescription: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.body,
            lineHeight: 22,
            color: colors.textSecondary,
        },
        footer: {
            paddingHorizontal: 20,
            paddingTop: 20,
            paddingBottom: 28,
            gap: 16,
        },
        progressRow: {
            flexDirection: 'row',
            justifyContent: 'center',
            gap: 8,
        },
        dot: {
            height: 8,
            borderRadius: BorderRadius.full,
        },
        dotActive: {
            width: 24,
            backgroundColor: colors.primary,
        },
        dotInactive: {
            width: 8,
            backgroundColor: colors.border,
        },
        secondaryCta: {
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 6,
        },
        secondaryCtaText: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.body,
            color: colors.textSecondary,
        },

        interactiveStage: {
            minHeight: 260,
            borderRadius: BorderRadius['4xl'],
            alignItems: 'center',
            justifyContent: 'center',
            gap: 18,
            padding: 20,
            backgroundColor: colors.surfaceMuted,
            overflow: 'hidden',
        },
        previewCard: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingVertical: 14,
            paddingHorizontal: 20,
            borderRadius: BorderRadius.full,
        },
        previewName: {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.body,
            // Teks di atas kartu preview berwarna aksen, jadi mengikuti token
            // yang sama dengan ProfileSwitcher (textInverse).
            color: colors.textInverse,
        },
        colorRow: {
            flexDirection: 'row',
            gap: 12,
            flexWrap: 'wrap',
            justifyContent: 'center',
        },
        colorSwatch: {
            width: 44,
            height: 44,
            borderRadius: BorderRadius.full,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 2,
            borderColor: 'transparent',
        },
        colorSwatchActive: {
            borderColor: colors.textPrimary,
        },
        goalNameInput: {
            width: '100%',
            minHeight: 52,
            borderRadius: BorderRadius.xl,
            paddingHorizontal: 16,
            fontFamily: FontFamily.body,
            fontSize: FontSize.body,
            color: colors.textPrimary,
            backgroundColor: colors.surfaceElevated,
            borderWidth: 1,
            borderColor: colors.border,
        },
        goalAmountInput: {
            width: '100%',
            minHeight: 60,
            borderRadius: BorderRadius.xl,
            paddingHorizontal: 16,
            textAlign: 'center',
            fontFamily: FontFamily.heading,
            fontSize: FontSize.h2,
            color: colors.textPrimary,
            backgroundColor: colors.surfaceElevated,
            borderWidth: 1,
            borderColor: colors.border,
        },
        goalHint: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            textAlign: 'center',
        },
    });
