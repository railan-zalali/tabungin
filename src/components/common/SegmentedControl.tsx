import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { BorderRadius } from '../../constants/theme';
import { FontFamily, FontSize } from '../../constants/typography';
import { useTheme } from '../../store/useThemeStore';

function isMaterialIconName(icon: string): boolean {
    const glyphMap = MaterialCommunityIcons.glyphMap as Record<string, number> | undefined;
    if (glyphMap) {
        return Boolean(glyphMap[icon]);
    }
    return /^[a-z0-9-]+$/i.test(icon);
}

interface SegmentOption<T extends string> {
    id: T;
    label: string;
    icon?: string;
    count?: number | string;
}

interface SegmentedControlProps<T extends string> {
    value: T;
    options: SegmentOption<T>[];
    onChange: (value: T) => void;
    scrollable?: boolean;
}

export function SegmentedControl<T extends string>({
    value,
    options,
    onChange,
    scrollable = false,
}: SegmentedControlProps<T>) {
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    const content = (
        <View style={[styles.container, scrollable && styles.containerScrollable]}>
            {options.map((option) => {
                const active = option.id === value;
                return (
                    <TouchableOpacity
                        key={option.id}
                        style={[styles.segment, scrollable && styles.segmentAuto, active && styles.segmentActive]}
                        onPress={() => onChange(option.id)}
                        accessibilityRole="button"
                        accessibilityLabel={option.label}
                        accessibilityState={{ selected: active }}
                    >
                        <View style={styles.segmentInner}>
                            {option.icon ? (
                                isMaterialIconName(option.icon) ? (
                                    <MaterialCommunityIcons
                                        name={option.icon as any}
                                        size={16}
                                        color={active ? colors.textPrimary : colors.textSecondary}
                                    />
                                ) : (
                                    <Text style={[styles.segmentIcon, active && styles.segmentLabelActive]}>{option.icon}</Text>
                                )
                            ) : null}
                            <Text style={[styles.segmentLabel, active && styles.segmentLabelActive]}>{option.label}</Text>
                            {option.count !== undefined ? (
                                <View style={[styles.countBadge, active && styles.countBadgeActive]}>
                                    <Text style={[styles.countText, active && styles.countTextActive]}>{option.count}</Text>
                                </View>
                            ) : null}
                        </View>
                    </TouchableOpacity>
                );
            })}
        </View>
    );

    if (scrollable) {
        return (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollableWrap}>
                {content}
            </ScrollView>
        );
    }

    return content;
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        container: {
            flexDirection: 'row',
            backgroundColor: colors.surfaceAlt,
            borderRadius: BorderRadius.xl,
            padding: 4,
            borderWidth: 1,
            borderColor: colors.border,
            gap: 4,
        },
        containerScrollable: {
            alignSelf: 'flex-start',
        },
        scrollableWrap: {
            paddingRight: 4,
        },
        segment: {
            flex: 1,
            paddingVertical: 10,
            paddingHorizontal: 8,
            alignItems: 'center',
            borderRadius: BorderRadius.lg,
        },
        segmentAuto: {
            flex: 0,
            minWidth: 96,
        },
        segmentActive: {
            backgroundColor: colors.background,
            borderWidth: 1,
            borderColor: colors.focusRing,
        },
        segmentInner: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
        },
        segmentIcon: {
            fontSize: FontSize.caption,
        },
        segmentLabel: {
            fontFamily: FontFamily.bodyMedium,
            fontSize: FontSize.caption,
            color: colors.textSecondary,
            textAlign: 'center',
        },
        segmentLabelActive: {
            color: colors.textPrimary,
            fontFamily: FontFamily.bodyBold,
        },
        countBadge: {
            minWidth: 22,
            paddingHorizontal: 6,
            paddingVertical: 2,
            borderRadius: BorderRadius.full,
            backgroundColor: colors.surface,
        },
        countBadgeActive: {
            backgroundColor: colors.primaryBg,
        },
        countText: {
            fontFamily: FontFamily.bodyBold,
            fontSize: FontSize.label,
            color: colors.textSecondary,
        },
        countTextActive: {
            color: colors.primary,
        },
    });
