import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';

interface InsightPanelProps {
    icon?: string;
    title: string;
    description: string;
    badges?: React.ReactNode;
    actionLabel?: string;
    onAction?: () => void;
}

export function InsightPanel({
    icon = 'lightbulb-on-outline',
    title,
    description,
    badges,
    actionLabel,
    onAction,
}: InsightPanelProps) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    return (
        <View style={styles.panel}>
            <View style={styles.header}>
                <View style={styles.iconWrap}>
                    <MaterialCommunityIcons name={icon as any} size={18} color={colors.primary} />
                </View>
                <View style={styles.copy}>
                    <Text style={styles.title}>{title}</Text>
                    <Text style={styles.description}>{description}</Text>
                </View>
            </View>

            {badges ? <View style={styles.badges}>{badges}</View> : null}

            {actionLabel && onAction ? (
                <TouchableOpacity
                    style={styles.action}
                    onPress={onAction}
                    accessibilityRole="button"
                    accessibilityLabel={actionLabel}
                    accessibilityHint={`Aksi panel ${title}`}
                >
                    <Text style={styles.actionText}>{actionLabel}</Text>
                    <MaterialCommunityIcons name="chevron-right" size={16} color={colors.primary} />
                </TouchableOpacity>
            ) : null}
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        panel: {
            backgroundColor: colors.panelSurface,
            borderRadius: BorderRadius['4xl'],
            padding: 18,
            borderWidth: 1,
            borderColor: colors.border,
            shadowColor: colors.shadowColor,
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: 0.08,
            shadowRadius: 18,
            elevation: 4,
        },
        header: {
            flexDirection: 'row',
            alignItems: 'flex-start',
            gap: 12,
        },
        iconWrap: {
            width: 38,
            height: 38,
            borderRadius: BorderRadius.xl,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primaryBg,
        },
        copy: {
            flex: 1,
        },
        title: {
            fontFamily: FontFamily.headingMedium,
            fontSize: FontSize.body,
            color: colors.textPrimary,
        },
        description: {
            fontFamily: FontFamily.body,
            fontSize: FontSize.caption,
            lineHeight: 18,
            color: colors.textSecondary,
            marginTop: 4,
        },
        badges: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 8,
            marginTop: 14,
        },
        action: {
            marginTop: 14,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            paddingVertical: 10,
            borderRadius: BorderRadius.xl,
            backgroundColor: colors.panelSurfaceAlt,
            borderWidth: 1,
            borderColor: colors.border,
        },
        actionText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.body,
            color: colors.primary,
        },
    });
