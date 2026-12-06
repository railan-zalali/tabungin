import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Layout } from '../constants/layout';

export function useScreenLayout(options?: { hasTabBar?: boolean }) {
    const insets = useSafeAreaInsets();
    const hasTabBar = options?.hasTabBar ?? true;

    return useMemo(
        () => {
            const tabSpace = hasTabBar ? Layout.tabBarHeight + Layout.tabBarBottomSpacing + 16 : 16;
            const footerTabSpace = hasTabBar ? Layout.tabBarHeight + Layout.footerSpacing : Layout.footerSpacing;
            return {
                insets,
                horizontalPadding: Layout.screenPadding,
                screenGap: Layout.screenGap,
                contentBottomSpacing: Math.max(insets.bottom, Layout.tabBarBottomSpacing) + tabSpace,
                stickyFooterSpacing: Math.max(insets.bottom, Layout.footerSpacing) + footerTabSpace,
            };
        },
        [hasTabBar, insets],
    );
}
