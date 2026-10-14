// ProgressRing — ring progres berbasis `react-native-svg` (PRD §8.4 / T4).
//
// Tidak menambah library chart: hanya `react-native-svg` yang sudah terpasang.
//
// Animasi `strokeDashoffset` mengikuti PRD §9.3 #3: ring terisi dari nilai
// sebelumnya ke nilai baru. Pada reduced-motion perpindahan terjadi instan.
//
// Dibuat reusable karena dipakai oleh dua ubin berbeda:
//   - `BudgetRingTile`  (HOME-3) — anggaran kategori
//   - `GoalProgressTile` (HOME-4) — target tabungan
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import Animated, {
    useAnimatedProps,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { Ease, MotionTokens, useReducedMotion } from '../../motion';
import { useTheme } from '../../store/useThemeStore';
import { clamp01 } from './chartMath';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

interface ProgressRingProps {
    /** 0..1. Nilai di luar rentang di-clamp. */
    progress: number;
    size?: number;
    thickness?: number;
    /** Warna progres. Status (hijau/kuning/merah) ditentukan pemanggil. */
    color?: string;
    trackColor?: string;
    /** Label besar di tengah ring, mis. "68%". */
    centerLabel?: string;
    /** Label kecil di bawah centerLabel, mis. nama kategori. */
    centerCaption?: string;
    /** Warna teks label tengah. Default `colors.textPrimary`. */
    labelColor?: string;
    captionColor?: string;
    labelFontSize?: number;
    captionFontSize?: number;
    accessibilityLabel: string;
    testID?: string;
}

export function ProgressRing({
    progress,
    size = 64,
    thickness = 6,
    color,
    trackColor,
    centerLabel,
    centerCaption,
    labelColor,
    captionColor,
    labelFontSize = 15,
    captionFontSize = 9,
    accessibilityLabel,
    testID,
}: ProgressRingProps) {
    const { colors } = useTheme();
    const reducedMotion = useReducedMotion();

    const radius = (size - thickness) / 2;
    const circumference = 2 * Math.PI * radius;
    const target = clamp01(progress);

    const animatedProgress = useSharedValue(target);

    useEffect(() => {
        animatedProgress.value = reducedMotion
            ? target
            : withTiming(target, { duration: MotionTokens.duration.slow, easing: Ease.enter });
    }, [animatedProgress, reducedMotion, target]);

    const animatedProps = useAnimatedProps(() => ({
        strokeDashoffset: circumference * (1 - animatedProgress.value),
    }));

    const stroke = color ?? colors.primary;
    const track = trackColor ?? colors.surfaceMuted;

    return (
        <View
            style={[styles.wrapper, { width: size, height: size }]}
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={accessibilityLabel}
            accessibilityValue={{ min: 0, max: 100, now: Math.round(target * 100) }}
            testID={testID}
        >
            <Svg width={size} height={size}>
                {/* Putar -90° supaya progres mulai dari atas, bukan dari kanan. */}
                <G rotation={-90} origin={`${size / 2}, ${size / 2}`}>
                    <Circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        stroke={track}
                        strokeWidth={thickness}
                        fill="none"
                    />
                    <AnimatedCircle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        stroke={stroke}
                        strokeWidth={thickness}
                        strokeLinecap="round"
                        fill="none"
                        strokeDasharray={circumference}
                        animatedProps={animatedProps}
                    />
                </G>
            </Svg>

            {centerLabel || centerCaption ? (
                <View style={styles.center} pointerEvents="none">
                    {centerLabel ? (
                        <Text
                            style={{
                                color: labelColor ?? colors.textPrimary,
                                fontSize: labelFontSize,
                            }}
                            numberOfLines={1}
                        >
                            {centerLabel}
                        </Text>
                    ) : null}
                    {centerCaption ? (
                        <Text
                            style={{
                                color: captionColor ?? colors.textTertiary,
                                fontSize: captionFontSize,
                            }}
                            numberOfLines={2}
                        >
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
        paddingHorizontal: 2,
    },
});