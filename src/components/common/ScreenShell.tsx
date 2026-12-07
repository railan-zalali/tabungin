import React from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../store/useThemeStore';

interface ScreenShellProps extends ViewProps {
    children: React.ReactNode;
    topInset?: boolean;
    bottomInset?: boolean;
    bottomPadding?: number;
    contentPadding?: number;
    stickyFooterOffset?: number;
    headerMode?: 'default' | 'transparent' | 'sticky';
    surfaceVariant?: 'default' | 'panel' | 'alt';
}

export function ScreenShell({
    children,
    style,
    topInset = true,
    bottomInset = false,
    bottomPadding = 0,
    contentPadding = 0,
    stickyFooterOffset = 0,
    headerMode = 'default',
    surfaceVariant = 'default',
    ...rest
}: ScreenShellProps) {
    const insets = useSafeAreaInsets();
    const { colors } = useTheme();
    const styles = React.useMemo(() => getStyles(colors), [colors]);

    return (
        <View
            style={[
                styles.container,
                surfaceVariant === 'panel' ? styles.panelSurface : null,
                surfaceVariant === 'alt' ? styles.altSurface : null,
                topInset ? { paddingTop: insets.top } : null,
                bottomInset
                    ? { paddingBottom: insets.bottom + bottomPadding + stickyFooterOffset }
                    : { paddingBottom: bottomPadding + stickyFooterOffset },
                contentPadding ? { paddingHorizontal: contentPadding } : null,
                headerMode === 'sticky' ? styles.stickyHeader : null,
                style,
            ]}
            {...rest}
        >
            {children}
        </View>
    );
}

const getStyles = (colors: ReturnType<typeof useTheme>['colors']) =>
    StyleSheet.create({
        container: {
            flex: 1,
            backgroundColor: colors.background,
        },
        panelSurface: {
            backgroundColor: colors.panelSurfaceAlt,
        },
        altSurface: {
            backgroundColor: colors.backgroundAlt,
        },
        stickyHeader: {
            backgroundColor: colors.stickyHeader,
        },
    });
