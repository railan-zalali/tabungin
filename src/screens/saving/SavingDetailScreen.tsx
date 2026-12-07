// Layar detail target tabungan — komposisi hero, statistik, sharing, riwayat.
// Section diekstrak ke components/saving/*.
import { HapticPattern } from '../../utils/hapticPatterns';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated from 'react-native-reanimated';
import { FontFamily, FontSize } from '../../constants/typography';
import { BorderRadius } from '../../constants/theme';
import { useSavingStore } from '../../store/useSavingStore';
import { useAuthStore } from '../../store/useAuthStore';
import { Button } from '../../components/common/Button';
import { ContextBadge } from '../../components/common/ContextBadge';
import { EmptyState } from '../../components/common/EmptyState';
import { ScreenShell } from '../../components/common/ScreenShell';
import { AppScreenHeader } from '../../components/common/AppScreenHeader';
import { Reveal } from '../../components/common/Reveal';
import { SectionHeader } from '../../components/common/SectionHeader';
import { listLayout, useReducedMotion } from '../../motion';
import { formatInputRupiah, parseRupiah, formatCurrency } from '../../utils/currency';
import { formatDateShort } from '../../utils/date';
import { calculateProgress } from '../../utils/calculator';
import { useTheme } from '../../store/useThemeStore';
import { useWalletStore } from '../../store/useWalletStore';
import { useProfileStore } from '../../store/useProfileStore';
import { fetchWalletMembers, type WalletMember } from '../../database/walletQueries';
import type { SavingNavigationProp, SavingStackParamList } from '../../types/navigation';
import {
    canContributeToGoal,
    canDeleteGoal,
    canEditGoal,
    getGoalComputedMeta,
    getGoalRoleLabel,
    resolveGoalRole,
    summarizeGoalContributors,
    type GoalRole,
} from '../../utils/goalSharing';
import { ProgressBar } from '../../components/saving/ProgressBar';
import { SavingSimulator } from '../../components/saving/SavingSimulator';
import { SavingGoalHero } from '../../components/saving/SavingGoalHero';
import { GoalStatsGrid } from '../../components/saving/GoalStatsGrid';
import { SharingAccessSection } from '../../components/saving/SharingAccessSection';
import { AddSavingModal } from '../../components/saving/AddSavingModal';

const PERIOD_LABELS: Record<string, string> = {
    daily: 'hari',
    weekly: 'minggu',
    monthly: 'bulan',
};

const ROLE_BADGE_META: Record<GoalRole, { icon: string; tone: 'primary' | 'info' | 'warning' }> = {
    owner: { icon: 'shield-account-outline', tone: 'primary' },
    editor: { icon: 'pencil-outline', tone: 'info' },
    viewer: { icon: 'eye-outline', tone: 'warning' },
};

export function SavingDetailScreen() {
    const navigation = useNavigation<SavingNavigationProp<'SavingDetail'>>();
    const route = useRoute<RouteProp<SavingStackParamList, 'SavingDetail'>>();
    const goalId = route.params.goalId;
    const { colors } = useTheme();
    const insets = useSafeAreaInsets();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const wallets = useWalletStore((state) => state.wallets);
    const activeProfileId = useProfileStore((state) => state.activeProfileId);
    const user = useAuthStore((state) => state.user);

    const {
        currentGoal,
        currentLogs,
        sharingMembers,
        sharingActivity,
        justCompletedGoalId,
        loadGoalById,
        loadLogs,
        loadSharingDetails,
        addSavingLog,
        removeGoal,
        clearJustCompleted,
    } = useSavingStore();

    const [showAddModal, setShowAddModal] = useState(false);
    const [addAmount, setAddAmount] = useState('');
    const [addNote, setAddNote] = useState('');
    const [isAdding, setIsAdding] = useState(false);
    const [isLoadingGoal, setIsLoadingGoal] = useState(true);
    const [showConfetti, setShowConfetti] = useState(false);
    const [walletMembers, setWalletMembers] = useState<WalletMember[]>([]);
    const isReducedMotion = useReducedMotion();

    useEffect(() => {
        let mounted = true;
        setIsLoadingGoal(true);
        Promise.all([
            loadGoalById(goalId),
            loadLogs(goalId),
            loadSharingDetails(goalId),
        ])
            .catch((error) => console.error('[SavingDetail] Gagal memuat target:', error))
            .finally(() => {
                if (mounted) setIsLoadingGoal(false);
            });
        return () => {
            mounted = false;
        };
    }, [goalId, loadGoalById, loadLogs, loadSharingDetails]);

    useEffect(() => {
        if (justCompletedGoalId !== goalId) return;
        setShowConfetti(true);
        clearJustCompleted();
        // Tepuk haptic sekali di sini (TGT-2): overlay statis pun tetap dapat
        // umpan balik haptic — JANGAN memicu success() lagi di tempat lain.
        HapticPattern.success();

        // Timer harus dibersihkan: kalau layar ditutup sebelum 1,2 detik,
        // setState akan menyasar komponen yang sudah unmount. Konform PRD TGT-2:
        // perayaan maksimal ≤ 1,2 detik.
        const timer = setTimeout(() => setShowConfetti(false), 1200);
        return () => clearTimeout(timer);
    }, [clearJustCompleted, goalId, justCompletedGoalId]);

    const goal = currentGoal?.id === goalId ? currentGoal : null;

    useEffect(() => {
        let active = true;
        if (!goal?.wallet_id) {
            setWalletMembers([]);
            return;
        }
        fetchWalletMembers(goal.wallet_id)
            .then((members) => {
                if (active) setWalletMembers(members);
            })
            .catch(() => {
                if (active) setWalletMembers([]);
            });
        return () => {
            active = false;
        };
    }, [goal?.wallet_id]);

    const role = goal
        ? resolveGoalRole(goal, wallets, user?.email, {
              activeProfileId,
              sharingMembers,
              walletMembers,
          })
        : 'owner';
    const canContribute = canContributeToGoal(role);
    const canEdit = canEditGoal(role);
    const canDelete = canDeleteGoal(role);

    const handleAddSaving = async () => {
        if (!canContribute) return;
        const amount = parseRupiah(addAmount);
        if (amount <= 0) {
            Alert.alert('Nominal tidak valid', 'Masukkan nominal yang lebih dari Rp 0');
            return;
        }
        setIsAdding(true);
        try {
            await addSavingLog({
                goal_id: goalId,
                amount,
                note: addNote.trim() || null,
                date: Date.now(),
            });
            setShowAddModal(false);
            setAddAmount('');
            setAddNote('');
            HapticPattern.success();
        } finally {
            setIsAdding(false);
        }
    };

    const handleDeleteGoal = () => {
        if (!goal || !canDelete) return;
        Alert.alert(
            'Hapus Target',
            `Yakin ingin menghapus target "${goal.name}"? Semua riwayat tabungan pada target ini akan ikut terhapus.`,
            [
                { text: 'Batal', style: 'cancel' },
                {
                    text: 'Hapus',
                    style: 'destructive',
                    onPress: async () => {
                        await removeGoal(goal.id);
                        navigation.goBack();
                    },
                },
            ],
        );
    };

    if (!goal) {
        return (
            <ScreenShell topInset={false} bottomInset={false}>
                <AppScreenHeader
                    title="Detail Target"
                    showBack
                    onBackPress={() => navigation.goBack()}
                />
                <View style={styles.loadingContainer}>
                    {isLoadingGoal ? (
                        <>
                            <ActivityIndicator size="large" color={colors.primary} />
                            <Text style={styles.loadingText}>Memuat...</Text>
                        </>
                    ) : (
                        <EmptyState
                            icon="piggy-bank-outline"
                            title="Target tidak ditemukan"
                            description="Target tabungan ini mungkin sudah dihapus atau belum tersedia."
                            actionLabel="Kembali"
                            onAction={() => navigation.goBack()}
                        />
                    )}
                </View>
            </ScreenShell>
        );
    }

    const progress = calculateProgress(goal.current_amount, goal.target_amount);
    const remaining = Math.max(goal.target_amount - goal.current_amount, 0);
    const isCompleted = goal.is_completed || progress >= 100;
    const wallet = wallets.find((item) => item.id === goal.wallet_id);
    const goalMeta = getGoalComputedMeta(goal, wallet, activeProfileId, sharingMembers);
    const hasActiveWalletMembers = walletMembers.some((member) => member.status === 'active');
    const isSharedGoal = Boolean(goal.is_shared) || goalMeta.isSharedGoal || hasActiveWalletMembers;
    const roleLabel = getGoalRoleLabel(role);
    const roleBadgeMeta = ROLE_BADGE_META[role];
    const contributors = summarizeGoalContributors(currentLogs);
    const periodLabel = PERIOD_LABELS[goal.period_type] ?? goal.period_type;

    const infoItems = [
        { label: 'Target', value: formatCurrency(goal.target_amount), icon: 'flag-variant' },
        { label: 'Terkumpul', value: formatCurrency(goal.current_amount), icon: 'piggy-bank' },
        { label: 'Sisa', value: formatCurrency(remaining), icon: 'timer-sand' },
        {
            label: 'Nabung/Periode',
            value: `${formatCurrency(goal.saving_per_period)}/${periodLabel}`,
            icon: 'calendar-refresh',
        },
    ];

    const hasSharingSection =
        isSharedGoal || sharingMembers.length > 0 || sharingActivity.length > 0;

    // Isi overlay perayaan TGT-2 — dibungkus <Reveal enterTile> saat mode normal,
    // dirender statis saat reduced-motion.
    const confettiBody = (
        <>
            <Text style={styles.confettiText}>🎉</Text>
            <Text style={styles.confettiTitle}>Selamat!</Text>
            <Text style={styles.confettiSub}>
                Target {goal.name} sudah tercapai!
            </Text>
        </>
    );

    return (
        <ScreenShell topInset={false} bottomInset={false}>
            <AppScreenHeader
                title={goal.name}
                showBack
                onBackPress={() => navigation.goBack()}
                rightAction={
                    canEdit
                        ? {
                              icon: 'pencil',
                              label: 'Edit',
                              onPress: () => navigation.navigate('AddSavingGoal', { editId: goalId }),
                          }
                        : undefined
                }
                contextBadges={
                    isSharedGoal ? (
                        <ContextBadge
                            icon={roleBadgeMeta.icon}
                            label={roleLabel}
                            tone={roleBadgeMeta.tone}
                        />
                    ) : undefined
                }
            />

            {showConfetti ? (
                <View
                    style={styles.confettiOverlay}
                    accessibilityLiveRegion="assertive"
                    accessibilityLabel={`Selamat! Target ${goal.name} sudah tercapai`}
                >
                    {isReducedMotion ? (
                        // Reduced-motion: overlay statis tanpa Reveal/animasi apa pun.
                        <View style={styles.confettiContent}>{confettiBody}</View>
                    ) : (
                        // Mode normal: masuk satu kali lewat preset bertoken —
                        // diperbolehkan karena overlay sudah dibatasi ≤ 1,2 s.
                        <Reveal preset="enterTile" style={styles.confettiContent}>
                            {confettiBody}
                        </Reveal>
                    )}
                </View>
            ) : null}

            <ScrollView
                contentContainerStyle={[
                    styles.content,
                    { paddingBottom: isCompleted ? Math.max(insets.bottom, 24) + 24 : 32 },
                ]}
                showsVerticalScrollIndicator={false}
            >
                <Reveal index={0}>
                    <SavingGoalHero
                        goal={goal}
                        progress={progress}
                        isCompleted={isCompleted}
                        wallet={wallet}
                        meta={goalMeta}
                        memberCount={sharingMembers.length}
                    />
                </Reveal>

                <GoalStatsGrid
                    items={infoItems}
                    accentColor={goal.color}
                    scopeLabel={goalMeta.scopeLabel}
                    walletLabel={wallet?.name || 'Tanpa dompet khusus'}
                />

                {!isCompleted ? (
                    <Reveal index={1}>
                        <SavingSimulator
                            targetAmount={goal.target_amount}
                            currentAmount={goal.current_amount}
                            periodType={goal.period_type}
                            initialSavingAmount={goal.saving_per_period}
                        />
                    </Reveal>
                ) : null}

                {hasSharingSection ? (
                    <SharingAccessSection members={sharingMembers} activity={sharingActivity} />
                ) : null}

                {isSharedGoal && contributors.length > 0 ? (
                    <View style={styles.section}>
                        <Reveal index={2}>
                            <SectionHeader
                                title="Kontribusi anggota"
                                subtitle={`${contributors.length} kontributor tercatat`}
                            />
                        </Reveal>
                        <View style={styles.contributorCard}>
                            {contributors.map((contributor, idx) => (
                                <View key={contributor.actorName}>
                                    <View style={styles.contributorItem}>
                                        <View style={styles.contributorHeader}>
                                            <View style={styles.contributorIdentity}>
                                                <View style={styles.contributorAvatar}>
                                                    <MaterialCommunityIcons
                                                        name="account-outline"
                                                        size={18}
                                                        color={colors.primary}
                                                    />
                                                </View>
                                                <View style={styles.contributorCopy}>
                                                    <Text style={styles.contributorName} numberOfLines={1}>
                                                        {contributor.actorName}
                                                    </Text>
                                                    <Text style={styles.contributorCount}>
                                                        {contributor.count}x setor
                                                    </Text>
                                                </View>
                                            </View>
                                            <View style={styles.contributorStats}>
                                                <Text style={[styles.contributorAmount, { color: goal.color }]}>
                                                    {formatCurrency(contributor.totalAmount)}
                                                </Text>
                                                <Text style={styles.contributorPercent}>
                                                    {contributor.percentage}%
                                                </Text>
                                            </View>
                                        </View>
                                        <ProgressBar
                                            progress={contributor.percentage}
                                            color={goal.color}
                                            height={8}
                                            accessibilityLabel={`Kontribusi ${contributor.actorName} ${contributor.percentage} persen`}
                                        />
                                    </View>
                                    {idx < contributors.length - 1 ? <View style={styles.contributorDivider} /> : null}
                                </View>
                            ))}
                        </View>
                    </View>
                ) : null}

                {currentLogs.length > 0 ? (
                    <View style={styles.section}>
                        <Reveal index={2}>
                            <SectionHeader
                                title="Riwayat Tabungan"
                                subtitle={`${currentLogs.length} kontribusi tercatat`}
                            />
                        </Reveal>
                        {/* Container list MOT-7: layout={listLayout({ reduced })} untuk transisi
                            penyisipan; entri tiap baris lewat <Reveal listItem>. */}
                        <Animated.View style={styles.logList} layout={listLayout({ reduced: isReducedMotion })}>
                            {currentLogs.map((log, idx) => (
                                <Reveal key={log.id} preset="listItem" index={idx}>
                                    <View style={styles.logItem}>
                                        <View style={styles.logIcon}>
                                            <MaterialCommunityIcons
                                                name="plus"
                                                size={20}
                                                color={goal.color}
                                            />
                                        </View>
                                        <View style={styles.logInfo}>
                                            <Text style={[styles.logAmount, { color: goal.color }]}>
                                                +{formatCurrency(log.amount)}
                                            </Text>
                                            {log.note ? <Text style={styles.logNote}>{log.note}</Text> : null}
                                        </View>
                                        <View style={styles.logMetaRow}>
                                            {log.actor_name ? (
                                                <>
                                                    <Text style={styles.logActor} numberOfLines={1}>
                                                        {log.actor_name}
                                                    </Text>
                                                    <Text style={styles.logDateSeparator}>•</Text>
                                                </>
                                            ) : null}
                                            <Text style={styles.logDate}>{formatDateShort(log.date)}</Text>
                                        </View>
                                    </View>
                                    {idx < currentLogs.length - 1 && <View style={styles.logDivider} />}
                                </Reveal>
                            ))}
                        </Animated.View>
                    </View>
                ) : null}

                {canDelete ? (
                    <Button
                        label="Hapus Target"
                        onPress={handleDeleteGoal}
                        variant="danger"
                        accessibilityHint="Menghapus target tabungan ini secara permanen"
                        fullWidth
                    />
                ) : null}
            </ScrollView>

            {!isCompleted ? (
                <View
                    style={[
                        styles.footer,
                        {
                            backgroundColor: colors.surfaceElevated,
                            borderTopColor: colors.border,
                            paddingBottom: Math.max(insets.bottom, 16) + 8,
                        },
                    ]}
                >
                    {canContribute ? (
                        <Button
                            label="+ Tambah Tabungan"
                            onPress={() => setShowAddModal(true)}
                            variant="primary"
                            size="lg"
                            accessibilityHint="Mencatat setoran tabungan baru ke target ini"
                            fullWidth
                        />
                    ) : (
                        <View
                            style={styles.viewerNotice}
                            accessible
                            accessibilityRole="text"
                            accessibilityLabel="Mode hanya lihat. Kamu dapat memantau progres dan riwayat target ini tanpa mengubahnya."
                        >
                            <MaterialCommunityIcons
                                name="eye-outline"
                                size={18}
                                color={colors.textSecondary}
                            />
                            <Text style={styles.viewerNoticeText}>
                                Mode hanya lihat — kamu dapat memantau progres dan riwayat kontribusi target ini.
                            </Text>
                        </View>
                    )}
                </View>
            ) : null}

            <AddSavingModal
                visible={showAddModal && canContribute}
                goalEmoji={goal.emoji}
                goalName={goal.name}
                accentColor={goal.color}
                amount={addAmount}
                onAmountChange={(value) => setAddAmount(formatInputRupiah(value))}
                note={addNote}
                onNoteChange={setAddNote}
                isSubmitting={isAdding}
                onClose={() => setShowAddModal(false)}
                onSubmit={handleAddSaving}
            />
        </ScreenShell>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        loadingContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
        loadingText: {
            padding: 20,
            color: colors.textSecondary,
            fontFamily: FontFamily.body,
        },
        content: { padding: 20, gap: 24 },
        section: { gap: 12 },
        confettiOverlay: {
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: colors.success,
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            gap: 12,
        },
        // Konten di dalam Reveal/varian statis overlay perayaan TGT-2.
        confettiContent: {
            alignItems: 'center',
            gap: 12,
        },
        confettiText: { fontSize: 80 },
        confettiTitle: {
            fontFamily: FontFamily.heading,
            fontSize: 36,
            color: colors.textInverse,
        },
        confettiSub: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.h3,
            color: colors.textInverse,
            textAlign: 'center',
            paddingHorizontal: 40,
        },
        logList: {
            backgroundColor: colors.surfaceElevated,
            borderRadius: 24,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: colors.border,
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.08,
            shadowRadius: 16,
            elevation: 3,
        },
        logItem: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16 },
        logIcon: {
            width: 42,
            height: 42,
            borderRadius: 21,
            backgroundColor: colors.primaryBg,
            alignItems: 'center',
            justifyContent: 'center',
        },
        logInfo: { flex: 1 },
        logAmount: { fontFamily: FontFamily.headingMedium, fontSize: FontSize.body },
        logNote: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            marginTop: 2,
        },
        logDate: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        logMetaRow: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            maxWidth: '48%',
        },
        logActor: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.textTertiary,
            flexShrink: 1,
        },
        logDateSeparator: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textTertiary,
        },
        logDivider: { height: 1, backgroundColor: colors.divider, marginLeft: 74 },
        contributorCard: {
            backgroundColor: colors.surfaceElevated,
            borderRadius: 24,
            padding: 18,
            borderWidth: 1,
            borderColor: colors.border,
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.08,
            shadowRadius: 16,
            elevation: 3,
        },
        contributorItem: {
            gap: 10,
            paddingVertical: 6,
        },
        contributorHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
        },
        contributorIdentity: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            flex: 1,
        },
        contributorAvatar: {
            width: 36,
            height: 36,
            borderRadius: BorderRadius.lg,
            backgroundColor: colors.primaryBg,
            alignItems: 'center',
            justifyContent: 'center',
        },
        contributorCopy: {
            flex: 1,
        },
        contributorName: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        contributorCount: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            marginTop: 1,
        },
        contributorStats: {
            alignItems: 'flex-end',
        },
        contributorAmount: {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.body,
        },
        contributorPercent: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            marginTop: 1,
        },
        contributorDivider: {
            height: 1,
            backgroundColor: colors.divider,
            marginVertical: 10,
        },
        viewerNotice: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingVertical: 12,
            paddingHorizontal: 14,
            borderRadius: BorderRadius.xl,
            backgroundColor: colors.surfaceCard,
            borderWidth: 1,
            borderColor: colors.border,
        },
        viewerNoticeText: {
            flex: 1,
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            lineHeight: 18,
        },
        footer: {
            paddingHorizontal: 20,
            paddingTop: 16,
            borderTopWidth: 1,
        },
    });
