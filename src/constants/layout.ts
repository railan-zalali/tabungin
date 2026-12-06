export const Layout = {
    screenPadding: 20,
    screenGap: 18,
    tabBarHeight: 68,
    tabBarBottomSpacing: 14,
    footerSpacing: 16,
    /**
     * HOME-1: tinggi blok command bar (padding + container ~64 dp) yang
     * diangkat keluar ScrollView. Dipakai untuk on scroll inset agar konten
     * terbawah tidak tertutup bar + tab dock.
     */
    commandBarHeight: 96,
} as const;
