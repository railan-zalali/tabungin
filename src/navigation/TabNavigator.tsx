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
import type { TabParamList } from '../types/navigation';
import { useTransactionStore } from '../store/useTransactionStore';
import { useWalletStore } from '../store/useWalletStore';
import { useReducedMotion } from '../motion';
import { useTheme } from '../store/useThemeStore';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';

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

const ROOT_TAB_SCREENS: Partial<Record<TabRouteName, string>> = {
    Transactions: 'TransactionList',
    Targets: 'TargetHub',
};

function shouldShowTabBar(route?: BottomTabBarProps['state']['routes'][number]): boolean {
    if (!route) return true;
    const expectedRoot = ROOT_TAB_SCREENS[route.name as TabRouteName];
    if (!expectedRoot) return true;
    const nestedRoute = getFocusedRouteNameFromRoute(route);
    return !nestedRoute || nestedRoute === expectedRoot;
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
    const lift = useSharedValue(isFocused ? -1.5 : 0);
    const glow = useSharedValue(isFocused ? 1 : 0);

    React.useEffect(() => {
        if (reducedMotion) {
            scale.value = withTiming(1, { duration: motion.duration.reduce });
            lift.value = withTiming(0, { duration: motion.duration.reduce });
            glow.value = withTiming(isFocused ? 1 : 0, { duration: motion.duration.reduce });
            return;
        }
        scale.value = withSpring(isFocused ? 1 : 0.97, motion.spring.snappy);
        lift.value = withSpring(isFocused ? -1.5 : 0, motion.spring.lift);
        glow.value = withTiming(isFocused ? 1 : 0, { duration: motion.duration.normal });
    }, [glow, isFocused, lift, motion.duration.normal, motion.duration.reduce, motion.spring.lift, motion.spring.snappy, reducedMotion, scale]);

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
                        size={20}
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
    const { colors, hapticEnabled } = useTheme();
    const reducedMotion = useReducedMotion();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const scale = useSharedValue(1);

    const pressIn = useCallback(() => {
        if (reducedMotion) return;
        scale.value = withSpring(0.94, { damping: 14, stiffness: 240 });
    }, [reducedMotion, scale]);

    const pressOut = useCallback(() => {
        if (reducedMotion) return;
        scale.value = withSpring(1, { damping: 14, stiffness: 240 });
    }, [reducedMotion, scale]);

    // Hanya `transform` yang dianimasikan (PRD §9.5).
    // Tombol [+] diposisikan sejajar di tengah dock agar tidak menabrak
    // CommandBar atau konten di atas menu bar.
    const animatedStyle = useAnimatedStyle(() => ({
        transform: [{ scale: scale.value }],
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
                    <MaterialCommunityIcons name="plus" size={26} color={colors.textInverse} />
                </TouchableOpacity>
            </Animated.View>
        </View>
    );
}

function CustomTabBar({ state, navigation }: BottomTabBarProps) {
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const keyboardVisible = useKeyboardVisible();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const [quickAddOpen, setQuickAddOpen] = React.useState(false);

    const activeRoute = state.routes[state.index];
    const hideTabBar = keyboardVisible || !shouldShowTabBar(activeRoute);

    const routes = state.routes.filter((route) => route.name in TAB_META);
    // [+] diletakkan di tengah (PRD §7.1): 2 tab kiri, sisanya di kanan.
    const splitIndex = Math.ceil(routes.length / 2);

    const renderTab = (route: (typeof routes)[number]) => {
        const isFocused = state.routes[state.index]?.key === route.key;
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
            {!hideTabBar ? (
                <View style={[styles.tabBarShell, { paddingBottom: Math.max(insets.bottom, Layout.tabBarBottomSpacing) }]}>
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
            ) : null}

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

const renderCustomTabBar = (props: BottomTabBarProps) => <CustomTabBar {...props} />;

export function TabNavigator() {
    const initTxRealtime = useTransactionStore((state) => state.initRealtime);
    const stopTxRealtime = useTransactionStore((state) => state.stopRealtime);
    const initWalletRealtime = useWalletStore((state) => state.initRealtime);
    const stopWalletRealtime = useWalletStore((state) => state.stopRealtime);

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
            tabBar={renderCustomTabBar}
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
            zIndex: 30,
        },
        tabBarShell: {
            paddingHorizontal: Spacing.base,
        },
        tabBar: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            height: Layout.tabBarHeight,
            paddingHorizontal: 8,
            paddingVertical: 6,
            borderRadius: BorderRadius['4xl'],
            borderWidth: 1,
            borderColor: colors.border,
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: Platform.OS === 'ios' ? 0.14 : 0.2,
            shadowRadius: 22,
            elevation: 14,
            backgroundColor: colors.tabBarGlass,
        },
        pressable: {
            flex: 1,
        },
        centerSlot: {
            width: 58,
            alignItems: 'center',
            justifyContent: 'center',
        },
        fab: {
            width: 48,
            height: 48,
            borderRadius: BorderRadius.full,
            alignItems: 'center',
            justifyContent: 'center',
            borderWidth: 2,
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.2,
            shadowRadius: 8,
            elevation: 6,
        },
        tabButton: {
            height: 54,
            alignItems: 'center',
            justifyContent: 'center',
            gap: 2,
            borderRadius: BorderRadius['3xl'],
            overflow: 'hidden',
            paddingHorizontal: 4,
            paddingVertical: 4,
            position: 'relative',
        },
        activeGlow: {
            ...StyleSheet.absoluteFillObject,
            borderRadius: BorderRadius['3xl'],
        },
        activeIndicator: {
            position: 'absolute',
            top: 0,
            alignSelf: 'center',
            width: 22,
            height: 3,
            borderBottomLeftRadius: BorderRadius.sm,
            borderBottomRightRadius: BorderRadius.sm,
        },
        iconWrap: {
            width: 32,
            height: 32,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
        },
        tabLabel: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.label,
            lineHeight: 14,
            textAlign: 'center',
            letterSpacing: 0.1,
        },
        tabLabelFocused: {
            fontFamily: FontFamily.bodyBold,
        },
    });
