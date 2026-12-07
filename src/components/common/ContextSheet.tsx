// ContextSheet — sheet konteks dari header (PRD §10.1 NAV-3 / NAV-4, P1-UI-03c).
//
// Sebelumnya Dompet dan Setelan adalah tab dock. Sekarang keduanya dicapai lewat
// sheet ini (PRD §7.1), supaya dock tab tetap ringkas (4 tab + [+]) tanpa
// membuat fitur jadi tidak ditemukan.
//
// Isi sheet (NAV-4):
//   1. Identitas akun aktif (nama + email)
//   2. Filter dompet aktif ("Semua Dompet" + daftar dompet)
//   3. Dompet & Berbagi
//   4. Notifikasi (dengan badge)
//   5. Setelan
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius, Spacing } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useAuthStore } from '../../store/useAuthStore';
import { useWalletStore } from '../../store/useWalletStore';
import { useNotificationStore } from '../../store/useNotificationStore';
import { useReducedMotion } from '../../motion';
import { sheetIn } from '../../motion/presets';
import { HapticPattern } from '../../utils/hapticPatterns';
import Constants from 'expo-constants';

/** Versi aplikasi untuk footer sheet konteks. */
const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

type WalletStoreWithFilter = ReturnType<typeof useWalletStore.getState> & {
    activeWalletId?: string | null;
    setActiveWallet?: (walletId: string | null) => void;
};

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
    const insets = useSafeAreaInsets();
    const reducedMotion = useReducedMotion();

    const user = useAuthStore((state) => state.user);
    const wallets = useWalletStore((state) => state.wallets);
    const activeWalletId = useWalletStore(
        (state) => (state as WalletStoreWithFilter).activeWalletId ?? null
    );
    const setActiveWallet = useWalletStore(
        (state) => (state as WalletStoreWithFilter).setActiveWallet
    );
    const unreadCount = useNotificationStore((state) => state.unreadCount);

    const tap = (fn?: () => void) => () => {
        if (hapticEnabled) HapticPattern.tap();
        onClose();
        // Tutup dulu, baru pindah agar sheet tidak masih terbuka saat transisi.
        if (fn) setTimeout(fn, 120);
    };

    const handleSelectWallet = (walletId: string | null) => {
        if (hapticEnabled) HapticPattern.tap();
        setActiveWallet?.(walletId);
        onClose();
    };

    // MOT-2: masuk sheet memakai preset bertoken sheetIn() (varian reduced
    // otomatis, tanpa `.springify()` mentah).
    const entrance = sheetIn({ reduced: reducedMotion });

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
                    style={[
                        styles.sheet,
                        {
                            backgroundColor: colors.surfaceCard,
                            paddingBottom: Math.max(insets.bottom + Spacing.sm, Spacing.lg),
                        },
                    ]}
                >
                    <View style={[styles.handle, { backgroundColor: colors.borderStrong }]} />

                    {/* Identitas akun aktif. */}
                    <Pressable
                        onPress={tap(onOpenProfile)}
                        accessibilityRole="button"
                        accessibilityLabel="Buka profil akun"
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
                                {user?.email || 'Kelola profil akun'}
                            </Text>
                        </View>
                        <MaterialCommunityIcons name="chevron-right" size={18} color={colors.textTertiary} />
                    </Pressable>

                    {/* Filter dompet aktif (P1-UI-03c). */}
                    <View style={styles.walletSection}>
                        <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
                            Filter dompet aktif
                        </Text>
                        <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={styles.walletRow}
                        >
                            <Pressable
                                onPress={() => handleSelectWallet(null)}
                                accessibilityRole="button"
                                accessibilityLabel="Filter semua dompet"
                                accessibilityState={{ selected: activeWalletId === null }}
                                style={[
                                    styles.walletChip,
                                    {
                                        borderColor: activeWalletId === null ? colors.primary : colors.border,
                                        backgroundColor:
                                            activeWalletId === null ? colors.primaryBg : colors.surfaceMuted,
                                    },
                                ]}
                            >
                                <Text
                                    style={[
                                        styles.walletChipText,
                                        {
                                            color:
                                                activeWalletId === null
                                                    ? colors.primary
                                                    : colors.textSecondary,
                                        },
                                    ]}
                                    numberOfLines={1}
                                >
                                    Semua Dompet
                                </Text>
                            </Pressable>
                            {wallets.map((wallet) => {
                                const isSelected = activeWalletId === wallet.id;
                                return (
                                    <Pressable
                                        key={wallet.id}
                                        onPress={() => handleSelectWallet(wallet.id)}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Pilih dompet ${wallet.name}`}
                                        accessibilityState={{ selected: isSelected }}
                                        style={[
                                            styles.walletChip,
                                            {
                                                borderColor: isSelected ? colors.primary : colors.border,
                                                backgroundColor: isSelected
                                                    ? colors.primaryBg
                                                    : colors.surfaceMuted,
                                            },
                                        ]}
                                    >
                                        <Text
                                            style={[
                                                styles.walletChipText,
                                                {
                                                    color: isSelected
                                                        ? colors.primary
                                                        : colors.textSecondary,
                                                },
                                            ]}
                                            numberOfLines={1}
                                        >
                                            {wallet.name}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </ScrollView>
                    </View>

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
    walletSection: {
        gap: Spacing.xs,
    },
    sectionLabel: {
        fontFamily: FontFamily.bodyMedium,
        fontSize: FontSize.caption,
    },
    walletRow: {
        flexDirection: 'row',
        gap: Spacing.sm,
        paddingVertical: 2,
    },
    walletChip: {
        paddingHorizontal: Spacing.md,
        paddingVertical: 8,
        borderRadius: BorderRadius.full,
        borderWidth: 1,
        minHeight: 36,
        justifyContent: 'center',
    },
    walletChipText: {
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