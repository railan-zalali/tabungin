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
    useAnimatedStyle,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { Spacing } from '../../constants/theme';
import { useTheme } from '../../store/useThemeStore';
import { MotionTokens, useReducedMotion, listItemIn } from '../../motion';
import { HapticPattern } from '../../utils/hapticPatterns';

// `Pressable` menerima style berupa fungsi `{pressed}`; `Animated` hanya
// understands style objek, jadi komponen dibungkus sekali di module scope
// agar tidak re-create tiap render.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/**
 * Di bawah 320 dp, ubin span-1 jatuh ke 1 kolom agar konten tetap terbaca
 * (PRD v4 §6.1 / P0-UI-04: 2 kolom selalu muat presisi dari 320dp hingga 430dp+).
 */
export const BENTO_HALF_MIN_WIDTH = 320;
export const BENTO_SINGLE_COLUMN_MAX_WIDTH = BENTO_HALF_MIN_WIDTH - 1;

export type BentoColumnCount = 1 | 2;

interface BentoGridProps {
    children: React.ReactNode;
    /** Paksa jumlah kolom (default: otomatis dari lebar layar). */
    columns?: BentoColumnCount;
    /** Spacing antar ubin. Default `Spacing.md` (12 dp). */
    gap?: number;
    style?: ViewStyle;
}

interface BentoGridItem {
    element: React.ReactElement;
    index: number;
    isHalf: boolean;
}

/**
 * Container grid 2-kolom dengan layout baris eksplisit (`flexDirection: 'row'` + `flex: 1`)
 * sehingga dua ubin `width="half"` selalu sejajar presisi di layar 320dp–430dp+
 * tanpa overflow atau wrapping, dan jatuh ke 1 kolom di bawah 320dp atau saat `columns={1}`.
 */
export function BentoGrid({ children, columns, gap = Spacing.md, style }: BentoGridProps) {
    const { width } = useWindowDimensions();
    const reducedMotion = useReducedMotion();

    const autoColumns: BentoColumnCount = width < BENTO_HALF_MIN_WIDTH ? 1 : 2;
    const effectiveColumns: BentoColumnCount = columns ?? autoColumns;

    const items: BentoGridItem[] = React.Children.toArray(children)
        .filter(React.isValidElement)
        .map((element, index) => ({
            element,
            index,
            isHalf: ((element.props as BentoTileProps).width ?? 'full') === 'half',
        }));

    const rows: React.ReactNode[] = [];
    for (let i = 0; i < items.length; i += 1) {
        const current = items[i]!;
        const next = items[i + 1];

        if (effectiveColumns === 2 && current.isHalf && next?.isHalf) {
            const pairKey = `${current.element.key ?? current.index}-${next.element.key ?? next.index}`;
            rows.push(
                <View key={pairKey} style={[gridStyles.row, { gap }]} testID="bento-row-pair">
                    <Animated.View
                        entering={listItemIn(current.index, { reduced: reducedMotion })}
                        style={gridStyles.halfCell}
                    >
                        {current.element}
                    </Animated.View>
                    <Animated.View
                        entering={listItemIn(next.index, { reduced: reducedMotion })}
                        style={gridStyles.halfCell}
                    >
                        {next.element}
                    </Animated.View>
                </View>
            );
            i += 1;
            continue;
        }

        rows.push(
            <Animated.View
                key={current.element.key ?? current.index}
                entering={listItemIn(current.index, { reduced: reducedMotion })}
                style={gridStyles.fullCell}
            >
                {current.element}
            </Animated.View>
        );
    }

    return <View style={[gridStyles.container, { gap }, style]}>{rows}</View>;
}

const gridStyles = StyleSheet.create({
    container: {
        width: '100%',
    },
    row: {
        width: '100%',
        flexDirection: 'row',
    },
    fullCell: {
        width: '100%',
        justifyContent: 'flex-start',
    },
    halfCell: {
        flex: 1,
        minWidth: 0,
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
