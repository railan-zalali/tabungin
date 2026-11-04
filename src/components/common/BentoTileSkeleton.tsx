// BentoTileSkeleton — skeleton ubin bento dengan bentuk SAMA dengan ubin asli
// (PRD-v3 HOME-3: skeleton ubin menggantikan teks "Menyiapkan data…").
//
// "Satu pulse bersama, bukan per ubin": grup skeleton dianimasikan oleh SATU
// `useSharedValue` di level grup — tidak ada pulse dengan fase sendiri-sendiri.
//
// Reduced-motion (MOT-5): pulse berhenti — grup tampil statis tone netral.
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withRepeat,
    withTiming,
    cancelAnimation,
    Easing,
} from 'react-native-reanimated';
import { BentoTile } from './BentoGrid';
import { BorderRadius } from '../../constants/theme';
import { useTheme } from '../../store/useThemeStore';
import { useReducedMotion } from '../../motion';

const TILE_ROWS = 3;

export function BentoTileSkeleton({ columns = 2, rows = TILE_ROWS }: { columns?: number; rows?: number }) {
    const { colors } = useTheme();
    const reducedMotion = useReducedMotion();
    const pulse = useSharedValue(0.55);

    useEffect(() => {
        cancelAnimation(pulse);
        if (reducedMotion) {
            // MOT-5/H3: tone statis, tanpa loop berulang.
            pulse.value = 0.7;
            return;
        }
        pulse.value = withRepeat(
            withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
            -1,
            true
        );
        // Cleanup ala ctx.revert(): hentikan loop saat unmount.
        return () => {
            cancelAnimation(pulse);
        };
    }, [pulse, reducedMotion]);

    const pulseStyle = useAnimatedStyle(() => ({
        opacity: pulse.value,
    }));

    return (
        <View style={styles.grid} accessibilityLabel="Menyiapkan anggaran dan target..." accessibilityLiveRegion="polite">
            <Animated.View style={[styles.row, pulseStyle]}>
                {Array.from({ length: columns }).map((_, i) => (
                    <BentoTile key={i} width="half" variant="glass">
                        <View style={[styles.titleBar, { backgroundColor: colors.surfaceMuted }]} />
                        {Array.from({ length: rows }).map((__, j) => (
                            <View
                                key={j}
                                style={[
                                    styles.rowBar,
                                    { backgroundColor: colors.surfaceMuted },
                                    j % 2 === 0 ? styles.rowWide : styles.rowShort,
                                ]}
                            />
                        ))}
                    </BentoTile>
                ))}
            </Animated.View>
        </View>
    );
}

export default BentoTileSkeleton;

const styles = StyleSheet.create({
    grid: {
        gap: 14,
    },
    row: {
        flexDirection: 'row',
        gap: 14,
    },
    titleBar: {
        height: 12,
        width: '44%',
        borderRadius: BorderRadius.xs,
        marginBottom: 10,
    },
    rowBar: {
        height: 10,
        borderRadius: BorderRadius.xs,
        marginBottom: 8,
    },
    rowWide: {
        width: '84%',
    },
    rowShort: {
        width: '58%',
    },
});
