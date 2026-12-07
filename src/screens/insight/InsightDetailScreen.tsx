// Insight Detail (roadmap §5.1 P2-06 tahap 1, task IN-1).
//
// Layar khusus yang menampilkan seluruh insight + penjelasan angka dan
// langkah yang bisa diambil. Sebelumnya tombol "Buka detail insight" di
// Dashboard hanya berpindah ke tab Report — pengguna tidak pernah mendapat
// halaman detail tersendiri.
//
// Sumber data sama dengan Report (`useInsights`, jendela 6 bulan), jadi
// angka di sini tidak pernah berbeda dengan laporan.

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, type CompositeNavigationProp } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { FontSize, Typography } from '../../constants/typography';
import { useScreenLayout } from '../../hooks/useScreenLayout';
import { INSIGHT_WINDOW_MONTHS, useInsights } from '../../hooks/useInsights';
import { useTheme } from '../../store/useThemeStore';
import type { RootStackParamList, TabParamList } from '../../types/navigation';
import { AppScreenHeader } from '../../components/common/AppScreenHeader';
import { EmptyState } from '../../components/common/EmptyState';
import { InsightCard } from '../../components/common/InsightCard';
import { ScreenShell } from '../../components/common/ScreenShell';
import { SectionHeader } from '../../components/common/SectionHeader';
import { Skeleton } from '../../components/common/SkeletonLoader';
import { INSIGHT_EXPLANATIONS, type InsightExplanation } from '../../utils/insightExplain';

const FALLBACK_EXPLANATION: InsightExplanation = {
    meaning: 'Insight ini dirangkum dari pola transaksi kamu dalam beberapa bulan terakhir.',
    action: 'Tinjau rincian laporan untuk memastikan arus kas tetap sesuai rencanamu.',
};

// Root-stack screen yang boleh melompat ke tab Report tanpa harus melewati
// `navigate('Main', { screen })` — composite membuat keduanya type-safe.
type InsightDetailNavigationProp = CompositeNavigationProp<
    NativeStackNavigationProp<RootStackParamList, 'InsightDetail'>,
    BottomTabNavigationProp<TabParamList>
>;

function ExplanationBlock({ label, text }: { label: string; text: string }) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    return (
        <View style={styles.explanation}>
            <Text style={styles.explanationLabel}>{label}</Text>
            <Text style={styles.explanationText}>{text}</Text>
        </View>
    );
}

export function InsightDetailScreen() {
    const navigation = useNavigation<InsightDetailNavigationProp>();
    const { colors } = useTheme();
    const { contentBottomSpacing } = useScreenLayout();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const { insights, isLoading } = useInsights();

    return (
        <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
            <AppScreenHeader
                title="Detail insight"
                subtitle={`${INSIGHT_WINDOW_MONTHS} bulan terakhir`}
                showBack
                onBackPress={() => navigation.goBack()}
            />

            <ScrollView contentContainerStyle={[styles.content, { paddingBottom: contentBottomSpacing }]}>
                <SectionHeader
                    title={`${insights.length} insight terbaca`}
                    subtitle="Setiap insight menyertakan angka dasarnya dan langkah yang bisa diambil."
                />

                {isLoading ? (
                    <View style={styles.stack}>
                        <Skeleton height={140} borderRadius={24} />
                        <Skeleton height={140} borderRadius={24} />
                    </View>
                ) : insights.length === 0 ? (
                    <EmptyState
                        icon="lightbulb-on-outline"
                        title="Belum ada insight"
                        description="Tambahkan transaksi dulu supaya pola pengeluaran, tabungan, dan perkiraan bulan depan mulai terbentuk."
                    />
                ) : (
                    <View style={styles.stack}>
                        {insights.map((insight) => {
                            const explanation = INSIGHT_EXPLANATIONS[insight.id] ?? FALLBACK_EXPLANATION;
                            return (
                                <View key={insight.id} style={styles.insightItem}>
                                    <InsightCard insight={insight} />
                                    <View style={styles.explanationGroup}>
                                        <ExplanationBlock label="Apa artinya" text={explanation.meaning} />
                                        <ExplanationBlock label="Yang bisa dilakukan" text={explanation.action} />
                                    </View>
                                </View>
                            );
                        })}
                    </View>
                )}

                <SectionHeader
                    title="Laporan lengkap"
                    subtitle="Snapshot keuangan, breakdown kategori per periode, dan ekspor ke PDF."
                    actionLabel="Buka laporan"
                    onAction={() => navigation.navigate('Main', { screen: 'Report' })}
                />
            </ScrollView>
        </ScreenShell>
    );
}

const getStyles = (
    colors: ReturnType<typeof useTheme>['colors'],
) =>
    StyleSheet.create({
        content: {
            paddingHorizontal: 20,
            gap: 18,
        },
        stack: {
            gap: 14,
        },
        insightItem: {
            gap: 10,
        },
        explanationGroup: {
            gap: 10,
            paddingHorizontal: 6,
        },
        explanation: {
            gap: 4,
        },
        explanationLabel: {
            ...Typography.label,
            fontSize: FontSize.label,
            color: colors.textSecondary,
            textTransform: 'uppercase',
            letterSpacing: 0.6,
        },
        explanationText: {
            ...Typography.body,
            fontSize: FontSize.body,
            color: colors.textPrimary,
            lineHeight: Math.round(FontSize.body * 1.5),
        },
    });
