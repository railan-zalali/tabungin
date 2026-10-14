// BentoGrid — layout grid 2 kolom ala prototipe Layout B (PRD §13.1).
//
// Aturan:
//   - Span 2 (full) atau span 1 (half). Span dikontrol lewat `width` di BentoTile.
//   - Gap 12 dp (sesuai PRD §8.4). Padding luar dikontrol pemanggil.
//   - Layar kecil ≤ 360 dp otomatis jatuh ke 1 kolom.
//   - Hanya `transform` & `opacity` yang boleh dianimasikan (PRD §9.5).
import React from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View, type ViewStyle } from 'react-native';
import Animated, {
    FadeInDown,
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { Spacing } from '../../constants/theme';
import { useTheme } from '../../store/useThemeStore';
import { MotionTokens, useReducedMotion } from '../../motion';
import { HapticPattern } from '../../utils/hapticPatterns';

// `Pressable` menerima style berupa fungsi `{pressed}`; `Animated` hanya
// understands style objek, jadi komponen dibungkus sekali di module scope
// agar tidak re-create tiap render.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Lebar di bawah mana grid bento jatuh ke 1 kolom (PRD §13.4).
 * 360 dp adalah ambang yang ditetapkan PRD, bukan angka acak.
 */
export const BENTO_SINGLE_COLUMN_MAX_WIDTH = 360;
/** Di bawah 320 dp, ubin span-1 juga jadi penuh (PRD §13.4). */
export const BENTO_HALF_MIN_WIDTH = 320;

export type BentoColumnCount = 1 | 2;

interface BentoGridProps {
    children: React.ReactNode;
    /** Paksa jumlah kolom (default: otomatis dari lebar layar). */
    columns?: BentoColumnCount;
    /** Spacing antar ubin. Default `Spacing.md` (12 dp). */
    gap?: number;
    style?: ViewStyle;
}

/**
 * Container grid 2-kolom dengan fallback 1-kolom di layar ≤ 360 dp.
 * Pemanggil menaruh `<BentoTile>` sebagai children dengan prop `width`.
 */
export function BentoGrid({ children, columns, gap = Spacing.md, style }: BentoGridProps) {
    const { width } = useWindowDimensions();
    const reducedMotion = useReducedMotion();

    // Jumlah kolom dari LEBAR LAYAR yang sebenarnya.
    // Versi sebelumnya memakai `useScreenLayout().horizontalPadding`, tetapi nilai
    // itu konstanta `Layout.screenPadding` — tidak pernah berubah per perangkat,
    // sehingga fallback 1 kolom untuk layar ≤ 360 dp tidak pernah aktif.
    const autoColumns: BentoColumnCount = width <= BENTO_SINGLE_COLUMN_MAX_WIDTH ? 1 : 2;
    const effectiveColumns: BentoColumnCount = columns ?? autoColumns;

    const tiles = React.Children.toArray(children).filter(React.isValidElement);
    // PRD §9.3 #1: stagger dari pusat grid (ala `stagger: { from: 'center' }`).
    const center = (tiles.length - 1) / 2;

    return (
        <View style={[gridStyles.container, { gap }, style]}>
            {tiles.map((child, index) => {
                const widthProp: BentoTileWidth = (child.props as BentoTileProps).width ?? 'full';
                // PRD §13.4: di bawah 320 dp tidak ada ruang untuk dua ubin
                // yang tetap terbaca, jadi span-1 ikut melebar penuh.
                const isHalf = widthProp === 'half';
                const resolvedWidth =
                    effectiveColumns === 1 || (isHalf && width < BENTO_HALF_MIN_WIDTH)
                        ? '100%'
                        : isHalf
                            ? '48.5%'
                            : '100%';

                // PRD §9.3 #1: satu timeline untuk masuknya seluruh ubin, dengan
                // stagger dari pusat. Pada reduced-motion stagger dimatikan total (§9.3 #10).
                const entrance = reducedMotion
                    ? undefined
                    : FadeInDown.duration(MotionTokens.duration.normal).delay(
                          Math.round(Math.abs(index - center) * MotionTokens.stagger.sm)
                      );

                return (
                    <Animated.View
                        key={child.key ?? index}
                        entering={entrance}
                        style={[gridStyles.cell, { width: resolvedWidth }]}
                    >
                        {child}
                    </Animated.View>
                );
            })}
        </View>
    );
}

const gridStyles = StyleSheet.create({
    container: {
        width: '100%',
        flexDirection: 'row',
        flexWrap: 'wrap',
    },
    cell: {
        justifyContent: 'flex-start',
    },
});

// === BentoTile ===================================================================
//
// Wrapper visual untuk setiap ubin. Varian ditentukan oleh prop `variant`.
// Komponen varian spesifik (HeroBentoTile, RecentTransactionsBentoTile, dst.)
// memakai `BentoTile` sebagai kerangka.
export type BentoTileWidth = 'full' | 'half';
export type BentoTileVariant = 'plain' | 'glass' | 'gradient';

export interface BentoTileProps {
    children: React.ReactNode;
    width?: BentoTileWidth;
    variant?: BentoTileVariant;
    onPress?: () => void;
    accessibilityLabel?: string;
    accessibilityHint?: string;
    style?: ViewStyle;
    testID?: string;
}

export function BentoTile({
    children,
    variant = 'glass',
    onPress,
    accessibilityLabel,
    accessibilityHint,
    style,
    testID,
}: BentoTileProps) {
    const { colors, shadow, hapticEnabled } = useTheme();
    const reducedMotion = useReducedMotion();
    const pressed = useSharedValue(false);

    // PRD §9.3 #9: skala 0.97 + haptik pada setiap ubin yang bisa ditekan.
    // Hooks harus dipanggil tanpa syarat, jadi animated style dibuat lebih dulu.
    const pressStyle = useAnimatedStyle(() => ({
        opacity: withTiming(pressed.value ? 0.94 : 1, { duration: MotionTokens.duration.fast }),
        transform: reducedMotion ? [] : [{ scale: withTiming(pressed.value ? 0.97 : 1, { duration: MotionTokens.duration.fast }) }],
    }));

    const variantStyle = getVariantStyle(variant, colors, shadow);

    if (!onPress) {
        // Tanpa `onPress`, label a11y tetap harus ikut terbawa — kalau dibuang,
        // konten ubin jadi tidak terbaca screen reader (mis. ubin anggaran
        // yang masih kosong).
        return (
            <View
                style={[tileStyles.tile, variantStyle, style]}
                testID={testID}
                accessible={!!accessibilityLabel}
                accessibilityLabel={accessibilityLabel}
                accessibilityHint={accessibilityHint}
            >
                {children}
            </View>
        );
    }

    return (
        <AnimatedPressable
            onPress={onPress}
            onPressIn={() => {
                pressed.value = true;
                if (hapticEnabled) HapticPattern.tap();
            }}
            onPressOut={() => {
                pressed.value = false;
            }}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityHint={accessibilityHint}
            android_ripple={{ color: colors.primaryLight, borderless: false }}
            style={[tileStyles.pressable, pressStyle]}
        >
            <View style={[tileStyles.tile, variantStyle, style]} testID={testID}>
                {children}
            </View>
        </AnimatedPressable>
    );
}

function getVariantStyle(
    variant: BentoTileVariant,
    colors: ReturnType<typeof useTheme>['colors'],
    shadow: ReturnType<typeof useTheme>['shadow']
) {
    switch (variant) {
        case 'gradient':
            return { backgroundColor: colors.heroStart, borderColor: 'transparent', shadowColor: shadow.lg.shadowColor };
        case 'plain':
            return { backgroundColor: colors.surfaceCard, borderColor: colors.border, shadowColor: shadow.sm.shadowColor };
        case 'glass':
        default:
            return { backgroundColor: colors.surfaceGlass, borderColor: colors.glassStroke, shadowColor: shadow.md.shadowColor };
    }
}

const tileStyles = StyleSheet.create({
    pressable: {
        borderRadius: 24,
        overflow: 'hidden',
    },
    tile: {
        borderRadius: 24,
        borderWidth: 1,
        padding: 16,
        minHeight: 96,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.08,
        shadowRadius: 18,
        elevation: 3,
    },
});
