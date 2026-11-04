// Animated progress bar untuk saving goals.
//
// PRD-v3 §6.1 MOT-6: menganimasikan `width` (properti layout) melanggar aturan
// "hanya transform/opacity" (gsap-performance). Pengisian baris sekarang lewat
// `transform: scaleX` + `transformOrigin: 'left'` — API dan perilaku visual
// komponen tetap sama (prop `progress`, `height`, label persen, aksesibilitas).
import React, { useEffect } from 'react';
import { View, Text, StyleSheet, ViewStyle } from 'react-native';
import Animated, {
    useSharedValue,
    useAnimatedStyle,
    withSpring,
    withDelay,
    cancelAnimation,
} from 'react-native-reanimated';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { useReducedMotion, MotionTokens } from '../../motion';

interface ProgressBarProps {
    progress: number; // 0-100
    color?: string;
    height?: number;
    showLabel?: boolean;
    label?: string;
    style?: ViewStyle;
    animationDelay?: number;
    accessibilityLabel?: string;
}

export function ProgressBar({
    progress,
    color,
    height = 10,
    showLabel = false,
    label,
    style,
    animationDelay = 0,
    accessibilityLabel,
}: ProgressBarProps) {
    // scaleX: 0 → 1 memenuhi persentase target.
    const scaleValue = useSharedValue(0);
    const reducedMotion = useReducedMotion();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const resolvedColor = color ?? colors.primary;
    const clampedProgress = Math.min(Math.max(progress, 0), 100);
    const target = clampedProgress / 100;

    useEffect(() => {
        cancelAnimation(scaleValue);
        if (reducedMotion) {
            // Varian reduced-motion: nilai langsung, tanpa spring, tanpa delay.
            scaleValue.value = target;
            return;
        }
        scaleValue.value = withDelay(
            animationDelay,
            withSpring(target, MotionTokens.spring.soft)
        );
    }, [target, animationDelay, reducedMotion, scaleValue]);

    const animFill = useAnimatedStyle(() => ({
        opacity: scaleValue.value <= 0 ? 0 : 1,
        transform: [{ scaleX: scaleValue.value }],
    }));

    return (
        <View style={style}>
            {(showLabel || label) && (
                <View style={styles.labelRow}>
                    {label && (
                        <Text style={styles.labelText} allowFontScaling={true}>
                            {label}
                        </Text>
                    )}
                    {showLabel && (
                        <Text
                            style={[styles.percentText, { color: resolvedColor }]}
                            allowFontScaling={true}
                            accessibilityLiveRegion="polite"
                            accessibilityLabel={accessibilityLabel ?? `Progress ${clampedProgress.toFixed(0)} persen`}
                        >
                            {clampedProgress.toFixed(0)}%
                        </Text>
                    )}
                </View>
            )}

            <View
                style={[styles.track, { height }]}
                accessible={true}
                accessibilityRole="progressbar"
                accessibilityLabel={accessibilityLabel ?? `Progress ${clampedProgress.toFixed(0)} persen`}
                accessibilityValue={{
                    min: 0,
                    max: 100,
                    now: clampedProgress,
                }}
                accessibilityLiveRegion="polite"
            >
                <Animated.View
                    style={[
                        styles.fill,
                        { backgroundColor: resolvedColor, height, transformOrigin: 'left' },
                        animFill,
                    ]}
                />
            </View>
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        labelRow: {
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginBottom: 6,
        },
        labelText: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
        },
        percentText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.caption,
        },
        track: {
            width: '100%',
            backgroundColor: colors.surfaceMuted,
            borderRadius: 999,
            overflow: 'hidden',
        },
        // Fill melebar 100% statis; pengisian visual dikontrol scaleX di atas.
        fill: {
            width: '100%',
            borderRadius: 999,
        },
    });
