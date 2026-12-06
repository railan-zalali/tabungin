import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius } from '../../constants/theme';
import { useNotificationStore } from '../../store/useNotificationStore';
import { useTheme } from '../../store/useThemeStore';
import type { RootStackParamList } from '../../types/navigation';
import { ContextSheet } from './ContextSheet';

/**
 * Tombol avatar header global yang membuka ContextSheet (ganti profil, Dompet,
 * Notifikasi, dan Setelan) dari tab mana pun.
 */
export function ContextHeaderButton() {
    const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
    const { colors } = useTheme();
    const unreadCount = useNotificationStore((state) => state.unreadCount);
    const [open, setOpen] = useState(false);

    return (
        <>
            <Pressable
                onPress={() => setOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Buka menu konteks"
                accessibilityHint="Ganti profil, buka dompet, notifikasi, dan setelan"
                style={[
                    styles.avatarBtn,
                    { backgroundColor: colors.primaryBg, borderColor: colors.border },
                ]}
            >
                <MaterialCommunityIcons name="account" size={20} color={colors.primary} />
                {unreadCount > 0 ? (
                    <View style={[styles.avatarDot, { backgroundColor: colors.danger }]} />
                ) : null}
            </Pressable>

            <ContextSheet
                visible={open}
                onClose={() => setOpen(false)}
                onOpenWallets={() => navigation.navigate('Wallets', { screen: 'WalletList' })}
                onOpenNotifications={() => navigation.navigate('Settings', { screen: 'Notifications' })}
                onOpenSettings={() => navigation.navigate('Settings', { screen: 'SettingsMain' })}
                onOpenProfile={() => navigation.navigate('Settings', { screen: 'Profile' })}
            />
        </>
    );
}

const styles = StyleSheet.create({
    avatarBtn: {
        width: 44,
        height: 44,
        borderRadius: BorderRadius.full,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
    },
    avatarDot: {
        position: 'absolute',
        top: 6,
        right: 6,
        width: 8,
        height: 8,
        borderRadius: BorderRadius.full,
    },
});
