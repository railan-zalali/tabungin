// Error Boundary — menangkap error React tree untuk mencegah crash seluruh app
import React, { Component } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView } from 'react-native';
import { Colors } from '../../constants/colors';
import { useThemeStore } from '../../store/useThemeStore';
import { MaterialCommunityIcons } from '@expo/vector-icons';

interface Props {
    children: React.ReactNode;
    /** Optional: tampilan fallback kustom, misal untuk screen-level isolation */
    fallbackTitle?: string;
}

interface State {
    hasError: boolean;
    error: Error | null;
}

export class AppErrorBoundary extends Component<Props, State> {
    state: State = { hasError: false, error: null };

    static getDerivedStateFromError(error: Error): State {
        return { hasError: true, error };
    }

    componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
        console.error('[AppErrorBoundary] Uncaught error:', error, errorInfo, errorInfo?.componentStack);
    }

    handleReload = () => {
        this.setState({ hasError: false, error: null });
    };

    render() {
        if (!this.state.hasError) {
            return this.props.children;
        }

        const isDark = useThemeStore.getState().mode === 'dark';
        const palette = isDark ? Colors.dark : Colors;

        return (
            <View style={[styles.container, { backgroundColor: palette.background }]}>
                <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
                    <View style={[styles.iconWrap, { backgroundColor: isDark ? Colors.dark.dangerBg : Colors.dangerBg }]}>
                        <MaterialCommunityIcons name="alert-circle-outline" size={56} color={Colors.danger} />
                    </View>
                    <Text style={[styles.title, { color: palette.textPrimary }]}>{this.props.fallbackTitle ?? 'Terjadi Kesalahan'}</Text>
                    <Text style={[styles.subtitle, { color: palette.textSecondary }]}>
                        Aplikasi mengalami error yang tidak terduga. Coba muat ulang untuk melanjutkan.
                    </Text>
                    {__DEV__ && this.state.error ? (
                        <View style={[styles.errorBox, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                            <Text style={[styles.errorText, { color: Colors.danger }]}>{this.state.error.message}</Text>
                        </View>
                    ) : null}
                    <TouchableOpacity
                        style={[styles.button, { backgroundColor: Colors.primary }]}
                        onPress={this.handleReload}
                        accessibilityRole="button"
                        accessibilityLabel="Muat ulang"
                        accessibilityHint="Coba tampilkan konten lagi"
                    >
                        <Text style={[styles.buttonText, { color: Colors.textInverse }]}>Muat Ulang</Text>
                    </TouchableOpacity>
                </ScrollView>
            </View>
        );
    }
}

/**
 * HOC untuk isolasi error per-screen: crash di satu screen hanya menampilkan
 * fallback screen itu, bukan membawa seluruh navigator/app.
 * Dipakai di navigator sebagai `component={withScreenErrorBoundary(XScreen)}`.
 */
export function withScreenErrorBoundary<P extends object>(
    Component: React.ComponentType<P>,
    fallbackTitle?: string,
): React.ComponentType<P> {
    function Wrapped(props: P) {
        return (
            <AppErrorBoundary fallbackTitle={fallbackTitle}>
                <Component {...props} />
            </AppErrorBoundary>
        );
    }
    Wrapped.displayName = `withErrorBoundary(${Component.displayName ?? Component.name ?? 'Screen'})`;
    return Wrapped;
}

const styles = StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: Colors.dark.background,
    },
    content: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        padding: 32,
        gap: 16,
    },
    iconWrap: {
        width: 96,
        height: 96,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: Colors.dark.dangerBg,
        borderWidth: 1,
        borderColor: Colors.danger,
    },
    title: {
        fontSize: 22,
        fontWeight: '700',
        color: Colors.dark.textPrimary,
        letterSpacing: -0.3,
    },
    subtitle: {
        fontSize: 15,
        color: Colors.dark.textSecondary,
        textAlign: 'center',
        lineHeight: 22,
        maxWidth: 320,
    },
    errorBox: {
        width: '100%',
        maxWidth: 340,
        padding: 14,
        borderRadius: 12,
        backgroundColor: Colors.dark.dangerBg,
        borderWidth: 1,
        borderColor: Colors.danger,
    },
    errorText: {
        fontSize: 12,
        color: Colors.danger,
        fontFamily: 'monospace',
    },
    button: {
        backgroundColor: Colors.primary,
        borderRadius: 14,
        paddingVertical: 14,
        paddingHorizontal: 32,
        marginTop: 8,
    },
    buttonText: {
        color: Colors.textInverse,
        fontSize: 16,
        fontWeight: '600',
    },
});
