import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';
import { Button } from './Button';

type StateTone = 'default' | 'success' | 'warning' | 'danger';

interface StatePanelProps {
    icon?: string;
    title: string;
    description?: string;
    tone?: StateTone;
    loading?: boolean;
    actionLabel?: string;
    onAction?: () => void;
}

export function StatePanel({
    icon = 'information-outline',
    title,
    description,
    tone = 'default',
    loading = false,
    actionLabel,
    onAction,
}: StatePanelProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);
    const toneMap = {
        default: { bg: colors.panelSurface, accent: colors.primary },
        success: { bg: colors.successSurface, accent: colors.success },
        warning: { bg: colors.warningSurface, accent: colors.warning },
        danger: { bg: colors.dangerSurface, accent: colors.danger },
    };
    const palette = toneMap[tone];

    return (
        <View style={[styles.panel, { backgroundColor: palette.bg }]}>
            <View style={[styles.iconWrap, { backgroundColor: `${palette.accent}18` }]}>
                {loading ? (
                    <ActivityIndicator size="small" color={palette.accent} />
                ) : (
                    <MaterialCommunityIcons name={icon as any} size={22} color={palette.accent} />
                )}
            </View>
            <Text style={styles.title}>{title}</Text>
            {description ? <Text style={styles.description}>{description}</Text> : null}
            {actionLabel && onAction ? (
                <Button label={actionLabel} onPress={onAction} variant="secondary" />
            ) : null}
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        panel: {
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 24,
            paddingVertical: 28,
            gap: 12,
            borderRadius: BorderRadius['4xl'],
            borderWidth: 1,
            borderColor: colors.border,
        },
        iconWrap: {
            width: 56,
            height: 56,
            borderRadius: BorderRadius.full,
            alignItems: 'center',
            justifyContent: 'center',
        },
        title: {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.h4,
            color: colors.textPrimary,
            textAlign: 'center',
        },
        description: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            lineHeight: 18,
            textAlign: 'center',
        },
    });
