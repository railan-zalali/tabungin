// ContextSheet — sheet konteks dari header (PRD §10.1 NAV-3 / NAV-4).
//
// Sebelumnya Dompet dan Setelan adalah tab dock. Sekarang keduanya reached lewat
// sheet ini (PRD §7.1), supaya dock tab tetap ringkas (4 tab + [+]) tanpa
// membuat fitur jadi tidak ditemukan — justrusearchable dalam satu tempat.
//
// Isi sheet (NAV-4):
//   1. Ganti profil aktif
//   2. Ganti dompet aktif
//   3. Dompet & Berbagi
//   4. Notifikasi (dengan badge)
//   5. Setelan
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, SlideInDown } from 'react-native-reanimated';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useProfileStore } from '../../store/useProfileStore';
import { useNotificationStore } from '../../store/useNotificationStore';
import { useReducedMotion, MotionTokens } from '../../motion';
import { HapticPattern } from '../../utils/hapticPatterns';
import Constants from 'expo-constants';

/** Versi aplikasi untuk footer sheet konteks. */
const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

interface ContextSheetProps {
    visible: boolean;
    onClose: () => void;
    onOpenWallets?: () => void;
    onOpenNotifications?: () => void;
    onOpenSettings?: () => void;
    onOpenProfile?: () => void;
}

export function ContextSheet({
    visible,
    onClose,
    onOpenWallets,
    onOpenNotifications,
    onOpenSettings,
    onOpenProfile,
}: ContextSheetProps) {
    const { colors, hapticEnabled } = useTheme();
    const reducedMotion = useReducedMotion();

    const user = useAuthStore((state) => state.user);
    const { profiles, activeProfileId, setActiveProfile } = useProfileStore();
    const unreadCount = useNotificationStore((state) => state.unreadCount);

    const tap = (fn?: () => void) => () => {
        if (hapticEnabled) HapticPattern.tap();
        onClose();
        // Tutup dulu, baru pindah — sheet masih terbuka saat transisi.
        if (fn) setTimeout(fn, MotionTokens.duration.fast);
    };

    const entrance = reducedMotion
        ? FadeIn.duration(MotionTokens.duration.fast)
        : SlideInDown.duration(MotionTokens.duration.normal).springify().damping(18);

    const rows: {
        key: string;
        icon: string;
        label: string;
        description?: string;
        badge?: number;
        onPress?: () => void;
        tone?: 'default' | 'primary';
    }[] = [
        {
            key: 'wallets',
            icon: 'wallet-outline',
            label: 'Dompet & Berbagi',
            description: 'Kelola dompet, scanning QR, undang anggota',
            onPress: onOpenWallets,
        },
        {
            key: 'notifications',
            icon: 'bell-outline',
            label: 'Notifikasi',
            description: 'Pengingat jatuh tempo dan insight',
            badge: unreadCount > 0 ? unreadCount : undefined,
            onPress: onOpenNotifications,
        },
        {
            key: 'settings',
            icon: 'cog-outline',
            label: 'Setelan',
            description: 'Akun, tampilan, notifikasi, ekspor data',
            onPress: onOpenSettings,
        },
    ];

    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
            <View style={[styles.backdrop, { backgroundColor: colors.glassOverlay }]}>
                <Pressable
                    style={StyleSheet.absoluteFill}
                    onPress={onClose}
                    accessibilityRole="button"
                    accessibilityLabel="Tutup sheet konteks"
                />

                <Animated.View
                    entering={entrance}
                    style={[styles.sheet, { backgroundColor: colors.surfaceCard }]}
                >
                    <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />

                    {/* Identitas profil aktif (NAV-4: ganti profil). */}
                    <Pressable
                        onPress={tap(onOpenProfile)}
                        accessibilityRole="button"
                        accessibilityLabel="Ganti profil aktif"
                        style={[styles.identity, { backgroundColor: colors.surfaceInset }]}
                    >
                        <View style={[styles.avatar, { backgroundColor: colors.primaryBg }]}>
                            <MaterialCommunityIcons name="account" size={22} color={colors.primary} />
                        </View>
                        <View style={styles.identityText}>
                            <Text style={[styles.identityName, { color: colors.textPrimary }]} numberOfLines={1}>
                                {user?.name ?? 'Pengguna'}
                            </Text>
                            <Text style={[styles.identitySub, { color: colors.textTertiary }]} numberOfLines={1}>
                                {profiles.find((p) => p.id === activeProfileId)?.name ?? 'Profil personal'}
                            </Text>
                        </View>
                        <MaterialCommunityIcons name="chevron-down" size={18} color={colors.textTertiary} />
                    </Pressable>

                    {/* Profil lain — PRD G3: konteks aktif selalu terlihat. */}
                    {profiles.filter((p) => p.id !== activeProfileId).length > 0 ? (
                        <View style={styles.profileRow}>
                            {profiles
                                .filter((p) => p.id !== activeProfileId)
                                .map((profile) => (
                                    <Pressable
                                        key={profile.id}
                                        onPress={() => {
                                            if (hapticEnabled) HapticPattern.tap();
                                            setActiveProfile(profile.id);
                                            onClose();
                                        }}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Beralih ke profil ${profile.name}`}
                                        style={[
                                            styles.profileChip,
                                            { borderColor: colors.border, backgroundColor: colors.surfaceMuted },
                                        ]}
                                    >
                                        <Text style={[styles.profileChipText, { color: colors.textSecondary }]} numberOfLines={1}>
                                            {profile.name}
                                        </Text>
                                    </Pressable>
                                ))}
                        </View>
                    ) : null}

                    <ScrollView showsVerticalScrollIndicator={false} style={styles.list}>
                        {rows.map((row) => (
                            <Pressable
                                key={row.key}
                                onPress={tap(row.onPress)}
                                disabled={!row.onPress}
                                accessibilityRole="button"
                                accessibilityLabel={row.label}
                                accessibilityHint={row.description}
                                style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
                            >
                                <View style={[styles.rowIcon, { backgroundColor: colors.surfaceInset }]}>
                                    <MaterialCommunityIcons
                                        name={row.icon as never}
                                        size={19}
                                        color={colors.textSecondary}
                                    />
                                </View>
                                <View style={styles.rowText}>
                                    <Text style={[styles.rowLabel, { color: colors.textPrimary }]}>{row.label}</Text>
                                    {row.description ? (
                                        <Text style={[styles.rowDesc, { color: colors.textTertiary }]} numberOfLines={1}>
                                            {row.description}
                                        </Text>
                                    ) : null}
                                </View>
                                {row.badge ? (
                                    <View style={[styles.badge, { backgroundColor: colors.danger }]}>
                                        <Text style={[styles.badgeText, { color: colors.textInverse }]}>
                                            {row.badge > 99 ? '99+' : row.badge}
                                        </Text>
                                    </View>
                                ) : null}
                                {row.onPress ? (
                                    <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textTertiary} />
                                ) : null}
                            </Pressable>
                        ))}
                    </ScrollView>

                    <Text style={[styles.footer, { color: colors.textDisabled }]} numberOfLines={1}>
                        {`Tabungin · v${APP_VERSION}`}
                    </Text>
                </Animated.View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    backdrop: {
        flex: 1,
        justifyContent: 'flex-end',
    },
    sheet: {
        borderTopLeftRadius: BorderRadius['4xl'],
        borderTopRightRadius: BorderRadius['4xl'],
        paddingHorizontal: Spacing.base,
        paddingTop: Spacing.sm,
        paddingBottom: Spacing.lg,
        gap: Spacing.md,
    },
    handle: {
        alignSelf: 'center',
        width: 40,
        height: 4,
        borderRadius: BorderRadius.full,
        opacity: 0.6,
    },
    identity: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        padding: Spacing.md,
        borderRadius: BorderRadius['2xl'],
        minHeight: 56,
    },
    avatar: {
        width: 40,
        height: 40,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },
    identityText: {
        flex: 1,
    },
    identityName: {
        fontFamily: FontFamily.bodyBold,
        fontSize: FontSize.body,
    },
    identitySub: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
    },
    profileRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: Spacing.sm,
    },
    profileChip: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 8,
        borderRadius: BorderRadius.full,
        borderWidth: 1,
        minHeight: 36,
        justifyContent: 'center',
    },
    profileChipText: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
    },
    list: {
        maxHeight: 320,
    },
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: Spacing.sm,
        paddingVertical: Spacing.sm,
        minHeight: 52,
    },
    rowIcon: {
        width: 36,
        height: 36,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
    },
    rowText: {
        flex: 1,
    },
    rowLabel: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.body,
    },
    rowDesc: {
        fontFamily: FontFamily.body,
        fontSize: FontSize.caption,
    },
    badge: {
        minWidth: 20,
        paddingHorizontal: 6,
        paddingVertical: 1,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
    },
    badgeText: {
        fontFamily: FontFamily.bodyBold,
        fontSize: 10,
    },
    footer: {
        textAlign: 'center',
        fontFamily: FontFamily.body,
        fontSize: 10,
    },
});