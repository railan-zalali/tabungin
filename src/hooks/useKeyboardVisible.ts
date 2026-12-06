import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

/**
 * Melacak apakah keyboard sedang tampil.
 * Dipakai oleh CustomTabBar (menyembunyikan dock saat mengetik) dan
 * DashboardScreen (menghilangkan offset dock pada CommandBar saat keyboard aktif).
 */
export function useKeyboardVisible(): boolean {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
        const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

        const showSub = Keyboard.addListener(showEvent, () => setVisible(true));
        const hideSub = Keyboard.addListener(hideEvent, () => setVisible(false));

        return () => {
            showSub.remove();
            hideSub.remove();
        };
    }, []);

    return visible;
}
