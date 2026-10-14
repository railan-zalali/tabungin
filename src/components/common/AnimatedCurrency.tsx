// Angka rupiah yang beranimasi naik/turun saat nilai berubah (Konsep C §C.1.3).
//
// Dipakai untuk saldo di hero card supaya perubahan angka (setelah sync atau
// ganti profil) terasa hidup, bukan melompat diam-diam. Hanya prop `text`
// yang dianimasikan — layout tidak ikut bergerak, jadi tidak ada reflow.
import React, { useEffect } from 'react';
import { Text, type TextStyle, type StyleProp } from 'react-native';
import Animated, {
    useAnimatedProps,
    useSharedValue,
    withTiming,
} from 'react-native-reanimated';
import { formatCurrencyWorklet } from '../../utils/currency';
import { MotionTokens, Ease, useReducedMotion } from '../../motion';

const AnimatedText = Animated.createAnimatedComponent(Text);

interface AnimatedCurrencyProps {
    value: number;
    style?: StyleProp<TextStyle>;
    duration?: number;
    withSymbol?: boolean;
    accessibilityLabel?: string;
}

export function AnimatedCurrency({
    value,
    style,
    duration = MotionTokens.duration.slow * 1.6,
    withSymbol = true,
    accessibilityLabel,
}: AnimatedCurrencyProps) {
    const animated = useSharedValue(value);
    const reducedMotion = useReducedMotion();

    useEffect(() => {
        animated.value = reducedMotion
            ? value
            : withTiming(value, { duration, easing: Ease.enter });
    }, [animated, duration, reducedMotion, value]);

    const animatedProps = useAnimatedProps(() => ({
        text: `${formatCurrencyWorklet(animated.value, withSymbol)}`,
        // defaultValue mencegah native sempat menampilkan string kosong pada
        // frame pertama, sebelum worklet sempat jalan.
        defaultValue: `${formatCurrencyWorklet(value, withSymbol)}`,
    }));

    return (
        <AnimatedText
            animatedProps={animatedProps as never}
            style={style}
            numberOfLines={1}
            accessibilityLabel={accessibilityLabel}
        >
            {formatCurrencyWorklet(value, withSymbol)}
        </AnimatedText>
    );
}