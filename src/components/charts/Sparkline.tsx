// Sparkline — garis tren ringan berbasis `react-native-svg` (PRD §8.4 / T4).
//
// Animasi "DrawSVG" (PRD §9.3 #3): garis tergambar dari kiri ke kanan saat
// data berubah, memakai `strokeDasharray`/`strokeDashoffset` — sama seperti
// cara DrawSVG_TOUGH plugin GSAP bekerja.
//
// Hanya `opacity`/`transform`/atribut stroke yang berubah; tidak ada animasi
// layout, jadi aman di perangkat Android menengah (PRD §9.5).
import React, { useEffect, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import Animated, {
    useAnimatedProps,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { Ease, MotionTokens, useReducedMotion } from '../../motion';
import { useTheme } from '../../store/useThemeStore';
import { buildLinePoints, pointsToPath } from './chartMath';

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface SparklineProps {
    values: number[];
    width: number;
    height?: number;
    color?: string;
    /** Isi area di bawah garis dengan gradien lembut. Default true. */
    fill?: boolean;
    /** Animasikan gambar garis saat nilai berubah. Default true. */
    animate?: boolean;
    testID?: string;
    accessibilityLabel?: string;
}

export function Sparkline({
    values,
    width,
    height = 56,
    color,
    fill = true,
    animate = true,
    testID,
    accessibilityLabel,
}: SparklineProps) {
    const { colors } = useTheme();
    const reducedMotion = useReducedMotion();
    const stroke = color ?? colors.primary;

    const padding = 4;
    const points = useMemo(
        () => buildLinePoints(values, width, height, padding),
        [values, width, height]
    );
    const path = useMemo(() => pointsToPath(points), [points]);

    // Panjang path tidak diketahui tanpa `getTotalLength()` (tidak tersedia di
    // react-native-svg). Estimasi dari jumlah titik sudah cukup untuk animasi
    // reveal yang eye-catching, dan jauh lebih murah daripada menghitung
    // panjang sebenarnya di UI thread.
    const approxLength = useMemo(
        () => points.reduce((acc, p, i) => (i === 0 ? 0 : acc + Math.abs(p.x - points[i - 1].x) + Math.abs(p.y - points[i - 1].y)), 0),
        [points]
    );

    const reveal = useSharedValue(animate && !reducedMotion ? 0 : 1);

    useEffect(() => {
        if (!animate || reducedMotion) {
            reveal.value = 1;
            return;
        }
        reveal.value = 0;
        reveal.value = withTiming(1, { duration: MotionTokens.duration.slow, easing: Ease.enter });
    }, [animate, path, reducedMotion, reveal]);

    const lineProps = useAnimatedProps(() => ({
        strokeDashoffset: approxLength * (1 - reveal.value),
    }));

    if (points.length === 0) {
        return <View style={{ width, height }} testID={testID} />;
    }

    // Area diisi dibuat dengan path yang ditutup ke baseline bawah kotak.
    const baseline = height - padding;
    const areaPath = `${path} L${points[points.length - 1].x.toFixed(2)},${baseline} L${points[0].x.toFixed(2)},${baseline} Z`;

    return (
        <View
            style={{ width, height }}
            testID={testID}
            accessible={!!accessibilityLabel}
            accessibilityLabel={accessibilityLabel}
            accessibilityRole="image"
        >
            <Svg width={width} height={height}>
                <Defs>
                    <LinearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={stroke} stopOpacity={0.28} />
                        <Stop offset="1" stopColor={stroke} stopOpacity={0} />
                    </LinearGradient>
                </Defs>

                {fill ? <Path d={areaPath} fill="url(#sparkFill)" /> : null}

                <AnimatedPath
                    d={path}
                    stroke={stroke}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    fill="none"
                    strokeDasharray={approxLength}
                    animatedProps={lineProps}
                />
            </Svg>
        </View>
    );
}