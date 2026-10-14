// CategoryDonut — donat komposisi kategori berbasis `react-native-svg` (PRD §8.4 / RPT-2).
//
// Tidak menambah library chart. Tiap segmen adalah Circle dengan
// `strokeDasharray` + rotasi offset — teknik yang sama dengan ProgressRing.
// Animasi: progres reveal 0→1 (DrawSVG, §9.3 #3); instan saat reduced-motion.
//
// Aksesibilitas (§11): ring berlabel `progressbar` + tabel teks di pemanggil
// sebagai alternatif (jangan hanya mengandalkan warna).
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import Animated, {
    useAnimatedProps,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { Ease, MotionTokens, useReducedMotion } from '../../motion';
import { useTheme } from '../../store/useThemeStore';
import { FontFamily, FontSize } from '../../constants/typography';
import { buildDonutSegments } from './chartMath';

const AnimatedG = Animated.createAnimatedComponent(G);

export interface DonutSlice {
    label: string;
    value: number;
    color: string;
}

interface CategoryDonutProps {
    slices: DonutSlice[];
    size?: number;
    thickness?: number;
    /** Label tengah, mis. total pengeluaran. */
    centerLabel?: string;
    centerCaption?: string;
    accessibilityLabel: string;
    testID?: string;
}

export function CategoryDonut({
    slices,
    size = 148,
    thickness = 18,
    centerLabel,
    centerCaption,
    accessibilityLabel,
    testID,
}: CategoryDonutProps) {
    const { colors } = useTheme();
    const reducedMotion = useReducedMotion();

    const total = useMemo(() => slices.reduce((acc, s) => acc + Math.max(0, s.value), 0), [slices]);
    const segments = useMemo(
        () => buildDonutSegments(slices.map((s) => s.value)),
        [slices]
    );

    const radius = (size - thickness) / 2;
    const circumference = 2 * Math.PI * radius;
    const center = size / 2;

    const reveal = useSharedValue(reducedMotion ? 1 : 0);

    useEffect(() => {
        reveal.value = reducedMotion
            ? 1
            : withTiming(1, { duration: MotionTokens.duration.slow, easing: Ease.enter });
    }, [reducedMotion, reveal, slices]);

    const animatedProps = useAnimatedProps(() => ({
        opacity: reveal.value,
    }));

    return (
        <View
            style={[styles.wrapper, { width: size, height: size }]}
            accessible
            accessibilityRole="image"
            accessibilityLabel={accessibilityLabel}
            testID={testID}
        >
            <Svg width={size} height={size}>
                <AnimatedG animatedProps={animatedProps}>
                    {segments.map((segment, index) => {
                        const slice = slices[index];
                        if (!slice || segment.fraction <= 0) return null;
                        const dash = segment.fraction * circumference;
                        const gap = circumference - dash;
                        // Mulai dari atas (-90°), searah jarum jam.
                        const rotation = -90 + segment.offset * 360;
                        return (
                            <Circle
                                key={`${slice.label}-${index}`}
                                cx={center}
                                cy={center}
                                r={radius}
                                stroke={slice.color}
                                strokeWidth={thickness}
                                fill="none"
                                strokeDasharray={`${dash.toFixed(2)} ${gap.toFixed(2)}`}
                                rotation={rotation}
                                origin={`${center}, ${center}`}
                                strokeLinecap="butt"
                            />
                        );
                    })}
                    {total <= 0 ? (
                        <Circle
                            cx={center}
                            cy={center}
                            r={radius}
                            stroke={colors.surfaceMuted}
                            strokeWidth={thickness}
                            fill="none"
                        />
                    ) : null}
                </AnimatedG>
            </Svg>

            {centerLabel || centerCaption ? (
                <View style={styles.center} pointerEvents="none">
                    {centerLabel ? (
                        <Text style={[styles.label, { color: colors.textPrimary }]} numberOfLines={1}>
                            {centerLabel}
                        </Text>
                    ) : null}
                    {centerCaption ? (
                        <Text style={[styles.caption, { color: colors.textTertiary }]} numberOfLines={2}>
                            {centerCaption}
                        </Text>
                    ) : null}
                </View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    wrapper: {
        alignItems: 'center',
        justifyContent: 'center',
    },
    center: {
        ...StyleSheet.absoluteFillObject,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 8,
    },
    label: {
        fontSize: FontSize.body,
        fontFamily: FontFamily.bodyBold,
    },
    caption: {
        fontSize: FontSize.caption,
        fontFamily: FontFamily.body,
        textAlign: 'center',
    },
});
