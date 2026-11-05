// Komponen Card dengan entrance animation lewat preset motion (`src/motion/presets`).
import React from 'react';
import { StyleSheet, ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';
import { enterStack } from '../../motion/presets';
import { useTheme } from '../../store/useThemeStore';
import { BorderRadius } from '../../constants/theme';

interface CardProps {
    children: React.ReactNode;
    style?: ViewStyle;
    elevated?: boolean;
    variant?: 'default' | 'flat' | 'outlined' | 'glass';
    animationDelay?: number;
    onPress?: () => void;
    accessibilityLabel?: string;
    interactive?: boolean;
}

export function Card({
    children,
    style,
    elevated = false,
    variant = 'default',
    animationDelay = 0,
    interactive = false,
}: CardProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const entering = React.useMemo(
        () => enterStack(0).delay(animationDelay),
        [animationDelay]
    );

    return (
        <Animated.View
            entering={entering}
            style={[
                styles.base,
                variant === 'flat' && styles.flat,
                variant === 'outlined' && styles.outlined,
                variant === 'glass' && styles.glass,
                elevated ? styles.shadowLg : variant !== 'flat' ? styles.shadowSm : null,
                interactive && styles.interactive,
                style,
            ]}
        >
            {children}
        </Animated.View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        base: {
            backgroundColor: colors.surfaceElevated,
            borderRadius: BorderRadius['3xl'],
            padding: 18,
            overflow: 'hidden',
            borderWidth: 1,
            borderColor: colors.border,
        },
        flat: {
            backgroundColor: colors.surfaceAlt,
            borderColor: 'transparent',
        },
        outlined: {
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.borderStrong,
        },
        glass: {
            backgroundColor: colors.surfaceGlass,
            borderColor: colors.glassStroke,
        },
        interactive: {
            shadowOpacity: 0.12,
        },
        shadowSm: {
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.08,
            shadowRadius: 14,
            elevation: 3,
        },
        shadowLg: {
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 14 },
            shadowOpacity: 0.12,
            shadowRadius: 24,
            elevation: 8,
        },
    });
