// Component test ToastHost + showToast (PRD-v3 T5 / CMD-2).
//
// Kontrak:
//   - showToast → toast tampil dengan pesan + live region (CMD-2).
//   - Toast auto-dismiss setelah durasi.
//   - Aksi "Urungkan" menjalankan onAction lalu menutup toast.
//   - Toast baru menggantikan toast aktif.
//   - A11y: AnnounceForAccessibility dipanggil dengan pesan toast.
import React from 'react';
import { AccessibilityInfo, StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { ToastHost, showToast, hideToast, resetToastForTests } from '../../src/components/common/Toast';
import { useThemeStore } from '../../src/store/useThemeStore';

describe('ToastHost / showToast (T5, CMD-2)', () => {
    let announceSpy: jest.SpyInstance;

    beforeEach(() => {
        jest.useFakeTimers();
        resetToastForTests();
        announceSpy = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    });

    afterEach(() => {
        act(() => {
            hideToast();
        });
        jest.runOnlyPendingTimers();
        jest.useRealTimers();
        announceSpy.mockRestore();
    });

    it('menampilkan toast dengan pesan dan aksi undo', () => {
        const onAction = jest.fn();
        const { getByText } = render(<ToastHost />);
        act(() => {
            showToast({
                message: 'Tersimpan: Rp 28.000 · Makan & Minum',
                actionLabel: 'Urungkan',
                onAction,
                duration: 5000,
            });
        });

        expect(getByText('Tersimpan: Rp 28.000 · Makan & Minum')).toBeTruthy();
        expect(getByText('Urungkan')).toBeTruthy();
        // CMD-2: hasil diumumkan ke screen reader.
        expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
            'Tersimpan: Rp 28.000 · Makan & Minum'
        );
    });

    it('auto-dismiss setelah durasi (default 5 detik)', () => {
        const { queryByText } = render(<ToastHost />);
        act(() => {
            showToast({ message: 'Toast sementara', duration: 5000 });
        });
        expect(queryByText('Toast sementara')).not.toBeNull();
        act(() => {
            jest.advanceTimersByTime(5000);
        });
        expect(queryByText('Toast sementara')).toBeNull();
    });

    it('aksi undo menjalankan onAction dan menutup toast', async () => {
        const onAction = jest.fn();
        const { getByLabelText, queryByText } = render(<ToastHost />);
        act(() => {
            showToast({ message: 'Tersimpan: Rp 28.000', actionLabel: 'Urungkan', onAction });
        });
        await act(async () => {
            fireEvent.press(getByLabelText('Urungkan: Tersimpan: Rp 28.000'));
        });
        expect(onAction).toHaveBeenCalledTimes(1);
        expect(queryByText('Tersimpan: Rp 28.000')).toBeNull();
    });

    it('aksi yang reject tidak membuat toast menggantung', async () => {
        const onAction = jest.fn().mockRejectedValue(new Error('db'));
        const { getByLabelText, queryByText } = render(<ToastHost />);
        act(() => {
            showToast({ message: 'Tersimpan', actionLabel: 'Urungkan', onAction });
        });
        await act(async () => {
            fireEvent.press(getByLabelText('Urungkan: Tersimpan'));
        });
        expect(onAction).toHaveBeenCalledTimes(1);
        expect(queryByText('Tersimpan')).toBeNull();
    });

    it('toast baru menggantikan toast yang sedang tampil', () => {
        const { getByText, queryByText } = render(<ToastHost />);
        act(() => {
            showToast({ message: 'Pertama' });
            showToast({ message: 'Kedua' });
        });
        expect(getByText('Kedua')).toBeTruthy();
        expect(queryByText('Pertama')).toBeNull();
    });

    it('toast tanpa aksi tidak merender tombol', () => {
        const { queryByTestId } = render(<ToastHost />);
        act(() => {
            showToast({ message: 'Pasif saja' });
        });
        expect(queryByTestId('toast-action')).toBeNull();
    });

    it('tombol Urungkan memakai warna solid berkontras tinggi (bukan rgba transparan)', () => {
        useThemeStore.setState({ mode: 'light' });
        const { getByText, rerender } = render(<ToastHost />);
        act(() => {
            showToast({ message: 'Tersimpan', actionLabel: 'Urungkan', onAction: jest.fn() });
        });

        const lightActionStyle = StyleSheet.flatten(getByText('Urungkan').props.style);
        expect(lightActionStyle.color).toMatch(/^#[0-9a-fA-F]{6}$/);

        act(() => {
            useThemeStore.setState({ mode: 'dark' });
        });
        rerender(<ToastHost />);
        const darkActionStyle = StyleSheet.flatten(getByText('Urungkan').props.style);
        expect(darkActionStyle.color).toMatch(/^#[0-9a-fA-F]{6}$/);
        expect(darkActionStyle.color).not.toBe(lightActionStyle.color);

        act(() => {
            useThemeStore.setState({ mode: 'light' });
        });
    });
});
