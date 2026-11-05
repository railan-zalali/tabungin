// Test arsitektur informasi (PRD §7.1, §10.1 NAV-1..NAV-6).
//
// Mengunci keputusan layout yang mudah rusak diam-diam: dock tab harus 4 tab
// + tombol [+] di tengah, dan Dompet/Setelan harus tetap terjangkau lewat root
// stack + sheet konteks (bukan hilang bersama perpindahan tab).
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { ContextSheet } from '../../src/components/common/ContextSheet';
import { TAB_META } from '../../src/navigation/TabNavigator';
import { linking } from '../../src/navigation/LinkingConfiguration';

describe('Dock tab (PRD §7.1 / NAV-1)', () => {
    it('memuat tepat 4 tab: Beranda, Transaksi, Target, Laporan', () => {
        expect(Object.keys(TAB_META)).toEqual([
            'Dashboard',
            'Transactions',
            'Targets',
            'Report',
        ]);
    });

    it('label tab_target memakai istilah "Target"', () => {
        expect(TAB_META.Targets.label).toBe('Target');
    });

    it('Dompet dan Setelan tidak lagi menjadi tab dock', () => {
        expect(TAB_META).not.toHaveProperty('Wallet');
        expect(TAB_META).not.toHaveProperty('Settings');
    });
});

describe('Deep link (PRD §10.1 NAV-5)', () => {
    const screens = linking.config.screens as Record<string, unknown>;

    it('path lama Dompet tetap tersedia di root', () => {
        expect(screens.Wallets).toBeDefined();
    });

    it('path lama Setelan tetap tersedia di root', () => {
        expect(screens.Settings).toBeDefined();
    });

    it('path lama tabungan tetap tersedia', () => {
        expect(screens.Savings).toBeDefined();
    });

    it('path budget tetap tersedia', () => {
        expect(screens.Budget).toBe('budget');
    });
});

describe('ContextSheet (PRD §10.1 NAV-4)', () => {
    const noop = () => {};

    it('tidak merender saat tidak visible', () => {
        const { toJSON } = render(<ContextSheet visible={false} onClose={noop} />);
        expect(toJSON()).toBeNull();
    });

    it('menampilkan pintu Dompet, Notifikasi, dan Setelan', () => {
        const { getByText, getByLabelText } = render(
            <ContextSheet
                visible
                onClose={noop}
                onOpenWallets={noop}
                onOpenNotifications={noop}
                onOpenSettings={noop}
            />
        );
        expect(getByText('Dompet & Berbagi')).toBeTruthy();
        expect(getByText('Notifikasi')).toBeTruthy();
        expect(getByText('Setelan')).toBeTruthy();
        expect(getByLabelText('Dompet & Berbagi')).toBeTruthy();
    });

    it('menutup sheet saat latar diketuk', () => {
        const onClose = jest.fn();
        const { getByLabelText } = render(
            <ContextSheet visible onClose={onClose} onOpenWallets={noop} />
        );
        fireEvent.press(getByLabelText('Tutup sheet konteks'));
        expect(onClose).toHaveBeenCalled();
    });

    it('menutup sheet ketika salah satu pintu ditekan', () => {
        const onClose = jest.fn();
        const { getByLabelText } = render(
            <ContextSheet visible onClose={onClose} onOpenWallets={noop} />
        );
        fireEvent.press(getByLabelText('Dompet & Berbagi'));
        expect(onClose).toHaveBeenCalled();
    });
});