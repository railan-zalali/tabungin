import { HapticPattern } from '../utils/hapticPatterns';
import React, { useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute } from '@react-navigation/native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import Animated, {
    useAnimatedStyle,
    useSharedValue,
    withSpring,
    withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { FontFamily, FontSize } from '../constants/typography';
import { BorderRadius, Spacing } from '../constants/theme';
import { Layout } from '../constants/layout';
import { useReducedMotion } from '../motion';
import type { TabParamList } from '../types/navigation';
import { useTransactionStore } from '../store/useTransactionStore';
import { useWalletStore } from '../store/useWalletStore';
import { useTheme } from '../store/useThemeStore';

import { DashboardScreen } from '../screens/dashboard/DashboardScreen';
import { TransactionStackNavigator } from './TransactionStackNavigator';
import { TargetStackNavigator } from './TargetStackNavigator';
import { ReportScreen } from '../screens/report/ReportScreen';
import { withScreenErrorBoundary } from '../components/common/AppErrorBoundary';
import { QuickAddSheet } from '../components/common/QuickAddSheet';

// Di-hoist ke module scope agar tipe komponen stabil (tidak remount tiap render).
const Dashboard = withScreenErrorBoundary(DashboardScreen);
const Report = withScreenErrorBoundary(ReportScreen);

const Tab = createBottomTabNavigator<TabParamList>();

type TabRouteName = keyof TabParamList;

/**
 * Metadata tab dock (PRD §7.1). Diekspor agar urutan & label tab bisa diuji
 * tanpa merender navigator.
 *
 * HOME-5: aksen tab aktif DISETARAKAN ke `primary` untuk SEMUA tab. Warna
 * success/warning/info hanya boleh dipakai untuk status DATA (ring anggaran,
 * ikon arus kas, dsb.) — bukan untuk menandai status navigasi di dock.
 */
export const TAB_META: Record<
    TabRouteName,
    { label: string; icon: string; activeIcon: string; accent: 'primary' | 'success' | 'warning' | 'info' }
> = {
    Dashboard: {
        label: 'Beranda',
        icon: 'home-outline',
        activeIcon: 'home',
        accent: 'primary',
    },
    Transactions: {
        label: 'Transaksi',
        icon: 'swap-horizontal',
        activeIcon: 'swap-horizontal-bold',
        // HOME-5: aksen tab disamakan ke primary (bukan success).
        accent: 'primary',
    },
    // PRD §7.1: tab Target menggantikan Dompet + Setelan di dock.
    Targets: {
        label: 'Target',
        icon: 'target',
        activeIcon: 'target',
        // HOME-5: aksen tab disamakan ke primary (bukan warning).
        accent: 'primary',
    },
    Report: {
        label: 'Laporan',
        icon: 'chart-box-outline',
        activeIcon: 'chart-box',
        // HOME-5: aksen tab disamakan ke primary (bukan info).
        accent: 'primary',
    },
};

export const ROOT_TAB_SCREENS = new Set(['Dashboard', 'TransactionList', 'TargetHub', 'Report']);

export function shouldShowTabBar(state: Pick<BottomTabBarProps['state'], 'index' | 'routes'>): boolean {
    const focusedRoute = state.routes[state.index];
    if (!focusedRoute) return false;
    const nestedRouteName = getFocusedRouteNameFromRoute(focusedRoute);
    if (!nestedRouteName) {
        return focusedRoute.name in TAB_META;
    }
    return ROOT_TAB_SCREENS.has(nestedRouteName);
}

function resolveAccentColor(colors: ReturnType<typeof useTheme>['colors'], accent: (typeof TAB_META)[TabRouteName]['accent']) {
    switch (accent) {
        case 'success':
            return colors.success;
        case 'warning':
            return colors.warning;
        case 'info':
            return colors.info;
        case 'primary':
        default:
            return colors.primary;
    }
}

function TabBarButton({
    routeName,
    isFocused,
    onPress,
}: {
    routeName: TabRouteName;
    isFocused: boolean;
    onPress: () => void;
}) {
    const { colors, motion, hapticEnabled } = useTheme();
    const reducedMotion = useReducedMotion();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const meta = TAB_META[routeName];
    const accentColor = resolveAccentColor(colors, meta.accent);
    const scale = useSharedValue(isFocused ? 1 : 0.96);
    const lift = useSharedValue(isFocused && !reducedMotion ? -4 : 0);
    const glow = useSharedValue(isFocused ? 1 : 0);

    React.useEffect(() => {
        if (reducedMotion) {
            scale.value = 1;
            lift.value = 0;
            glow.value = withTiming(isFocused ? 1 : 0, { duration: motion.duration.fast });
            return;
        }
        scale.value = withSpring(isFocused ? 1 : 0.97, motion.spring.snappy);
        lift.value = withSpring(isFocused ? -5 : 0, motion.spring.lift);
        glow.value = withTiming(isFocused ? 1 : 0, { duration: motion.duration.normal });
    }, [
        glow,
        isFocused,
        lift,
        motion.duration.fast,
        motion.duration.normal,
        motion.spring.lift,
        motion.spring.snappy,
        reducedMotion,
        scale,
    ]);

    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: lift.value }, { scale: scale.value }],
    }));

    const indicatorStyle = useAnimatedStyle(() => ({
        opacity: glow.value,
        transform: [{ scaleX: glow.value }],
    }));

    return (
        <TouchableOpacity
            style={styles.pressable}
            onPress={() => {
                if (hapticEnabled) {
                    HapticPattern.tap();
                }
                onPress();
            }}
            activeOpacity={0.9}
            accessibilityRole="button"
            accessibilityLabel={meta.label}
            accessibilityState={{ selected: isFocused }}
        >
            <Animated.View style={[styles.tabButton, animatedStyle]}>
                {isFocused && (
                    <LinearGradient
                        colors={[`${accentColor}20`, colors.surfaceCard]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.activeGlow}
                    />
                )}
                <Animated.View style={[styles.activeIndicator, { backgroundColor: accentColor }, indicatorStyle]} />
                <View style={[styles.iconWrap, isFocused && { backgroundColor: `${accentColor}18` }]}>
                    <MaterialCommunityIcons
                        name={(isFocused ? meta.activeIcon : meta.icon) as any}
                        size={22}
                        color={isFocused ? accentColor : colors.textSecondary}
                    />
                </View>
                <Text
                    style={[
                        styles.tabLabel,
                        { color: isFocused ? colors.textPrimary : colors.textSecondary },
                        isFocused && styles.tabLabelFocused,
                    ]}
                    numberOfLines={1}
                >
                    {meta.label}
                </Text>
            </Animated.View>
        </TouchableOpacity>
    );
}

/**
 * Tombol [+] di tengah tab bar (PRD §10.1 NAV-1/NAV-2).
 *
 * Membuka `QuickAddSheet` — jalur pencatatan visual yang berjalan berdampingan
 * dengan command bar (PRD §7.1). Tersedia di SEMUA tab, tidak hanya Beranda.
 */
function QuickAddCenterButton({ onPress }: { onPress: () => void }) {
    const { colors, motion, hapticEnabled } = useTheme();
    const reducedMotion = useReducedMotion();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const scale = useSharedValue(1);

    const pressIn = useCallback(() => {
        if (reducedMotion) return;
        scale.value = withSpring(0.94, motion.spring.snappy);
    }, [motion.spring.snappy, reducedMotion, scale]);

    const pressOut = useCallback(() => {
        if (reducedMotion) {
            scale.value = 1;
            return;
        }
        scale.value = withSpring(1, motion.spring.snappy);
    }, [motion.spring.snappy, reducedMotion, scale]);

    // Hanya `transform` yang dianimasikan (PRD §9.5).
    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ translateY: -14 }, { scale: scale.value }],
    }));

    return (
        <View style={styles.centerSlot} pointerEvents="box-none">
            <Animated.View style={animatedStyle}>
                <TouchableOpacity
                    onPress={() => {
                        if (hapticEnabled) HapticPattern.tap();
                        onPress();
                    }}
                    onPressIn={pressIn}
                    onPressOut={pressOut}
                    activeOpacity={0.9}
                    accessibilityRole="button"
                    accessibilityLabel="Catat transaksi"
                    accessibilityHint="Buka panel pencatatan cepat"
                    testID="quick-add-fab"
                    style={[
                        styles.fab,
                        {
                            backgroundColor: colors.primary,
                            borderColor: colors.surface,
                            shadowColor: colors.shadowColor,
                        },
                    ]}
                >
                    <MaterialCommunityIcons name="plus" size={28} color={colors.textInverse} />
                </TouchableOpacity>
            </Animated.View>
        </View>
    );
}

export function CustomTabBar({ state, navigation }: BottomTabBarProps) {
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const [quickAddOpen, setQuickAddOpen] = React.useState(false);

    if (!shouldShowTabBar(state)) {
        return null;
    }

    const activeRouteKey = state.routes[state.index]?.key;
    const routes = state.routes.filter((route) => route.name in TAB_META);
    // [+] diletakkan di tengah (PRD §7.1): 2 tab kiri, sisanya di kanan.
    const splitIndex = Math.ceil(routes.length / 2);

    const renderTab = (route: (typeof routes)[number]) => {
        const isFocused = route.key === activeRouteKey;
        const onPress = () => {
            const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
                navigation.navigate(route.name as never);
            }
        };

        return (
            <TabBarButton
                key={route.key}
                routeName={route.name as TabRouteName}
                isFocused={isFocused}
                onPress={onPress}
            />
        );
    };

    return (
        <View pointerEvents="box-none" style={styles.tabBarOuter}>
            <View style={[styles.tabBarShell, { paddingBottom: Math.max(insets.bottom, Layout.footerSpacing) }]}>
                <LinearGradient
                    colors={[colors.tabBarGlass, colors.surfaceGlass]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.tabBar}
                >
                    {routes.slice(0, splitIndex).map(renderTab)}

                    <QuickAddCenterButton onPress={() => setQuickAddOpen(true)} />

                    {routes.slice(splitIndex).map(renderTab)}
                </LinearGradient>
            </View>

            <QuickAddSheet
                visible={quickAddOpen}
                onClose={() => setQuickAddOpen(false)}
                onOpenAdvanced={(initial) =>
                    (navigation as unknown as {
                        navigate: (name: string, params: object) => void;
                    }).navigate('Transactions', {
                        screen: 'AddTransaction',
                        params: initial,
                    })
                }
                onScanPress={() => {
                    // OCR-1 pintu masuk #2: sheet ditutup dulu supaya tidak
                    // menumpuk di atas layar scan (_CMD-6/OCR-1).
                    setQuickAddOpen(false);
                    (navigation as unknown as {
                        navigate: (name: string, params: object) => void;
                    }).navigate('Transactions', {
                        screen: 'OcrScan',
                    });
                }}
            />
        </View>
    );
}

export function TabNavigator() {
    const initTxRealtime = useTransactionStore((s) => s.initRealtime);
    const stopTxRealtime = useTransactionStore((s) => s.stopRealtime);
    const initWalletRealtime = useWalletStore((s) => s.initRealtime);
    const stopWalletRealtime = useWalletStore((s) => s.stopRealtime);

    React.useEffect(() => {
        initTxRealtime();
        initWalletRealtime();

        return () => {
            stopTxRealtime();
            stopWalletRealtime();
        };
    }, [initTxRealtime, initWalletRealtime, stopTxRealtime, stopWalletRealtime]);

    return (
        <Tab.Navigator
            tabBar={(props) => <CustomTabBar {...props} />}
            screenOptions={{
                headerShown: false,
                tabBarShowLabel: false,
                tabBarHideOnKeyboard: true,
            }}
        >
            <Tab.Screen name="Dashboard" component={Dashboard} />
            <Tab.Screen name="Transactions" component={TransactionStackNavigator} />
            <Tab.Screen name="Targets" component={TargetStackNavigator} />
            <Tab.Screen name="Report" component={Report} />
        </Tab.Navigator>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        tabBarOuter: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
        },
        tabBarShell: {
            paddingHorizontal: Spacing.base,
        },
        tabBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 12,
            paddingTop: 12,
            paddingBottom: 6,
            borderRadius: BorderRadius['5xl'],
            borderWidth: 1,
            borderColor: colors.border,
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 14 },
            shadowOpacity: Platform.OS === 'ios' ? 0.14 : 0.22,
            shadowRadius: 28,
            elevation: 16,
            backgroundColor: colors.tabBarGlass,
            minHeight: Layout.tabBarHeight,
        },
        pressable: {
            flex: 1,
        },
centerSlot: {
            width: 64,
            alignItems: 'center',
            justifyContent: 'center',
        },
fab: {
            width: 52,
            height: 52,
            borderRadius: BorderRadius.full,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 3,
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.24,
            shadowRadius: 12,
            elevation: 8,
        },
        tabButton: {
            minHeight: 66,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            borderRadius: BorderRadius['4xl'],
            overflow: 'hidden',
            paddingHorizontal: 6,
            paddingVertical: 10,
            position: 'relative',
        },
        activeGlow: {
            ...StyleSheet.absoluteFillObject,
            borderRadius: BorderRadius['4xl'],
        },
        activeIndicator: {
            position: 'absolute',
            top: 0,
            alignSelf: 'center',
            width: 26,
            height: 4,
            borderBottomLeftRadius: BorderRadius.sm,
            borderBottomRightRadius: BorderRadius.sm,
        },
        iconWrap: {
            width: 40,
            height: 40,
            borderRadius: BorderRadius['2xl'],
            alignItems: 'center',
            justifyContent: 'center',
        },
        tabLabel: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: 11,
            textAlign: 'center',
            letterSpacing: 0.15,
        },
        tabLabelFocused: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
        },
    });
