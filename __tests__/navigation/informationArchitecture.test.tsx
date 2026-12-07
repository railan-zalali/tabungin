// Test arsitektur informasi (PRD §7.1, §10.1 NAV-1..NAV-6).
//
// Mengunci keputusan layout yang mudah rusak diam-diam: dock tab harus 4 tab
// + tombol [+] di tengah, dan Dompet/Setelan harus tetap terjangkau lewat root
// stack + sheet konteks (bukan hilang bersama perpindahan tab).
import React from 'react';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { fireEvent, render } from '@testing-library/react-native';
import { getStateFromPath } from '@react-navigation/native';
import { ContextSheet } from '../../src/components/common/ContextSheet';
import { CustomTabBar, shouldShowTabBar, TAB_META } from '../../src/navigation/TabNavigator';
import { linking } from '../../src/navigation/LinkingConfiguration';
import { useWalletStore } from '../../src/store/useWalletStore';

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

describe('Deep link & zero duplicate routes (PRD §10.1 NAV-5, P1-UI-03a)', () => {
    const screens = linking.config.screens as Record<string, unknown>;

    it('path lama Dompet tetap tersedia di root', () => {
        expect(screens.Wallets).toBeDefined();
    });

    it('path lama Setelan tetap tersedia di root', () => {
        expect(screens.Settings).toBeDefined();
    });

    it('tidak ada lagi route root duplikat Budget, Savings, atau NotFound', () => {
        expect(screens).not.toHaveProperty('Budget');
        expect(screens).not.toHaveProperty('Savings');
        expect(screens).not.toHaveProperty('NotFound');
    });

    it('mengarahkan budget, savings, dan debts ke Main > Targets secara bersih', () => {
        const resolveLeaf = (path: string) => {
            const state = getStateFromPath(path, linking.config as any);
            const mainRoute = state?.routes[0];
            const tabRoute = mainRoute?.state?.routes[0];
            const targetRoute = tabRoute?.state?.routes[0];
            return {
                root: mainRoute?.name,
                tab: tabRoute?.name,
                screen: targetRoute?.name,
                params: targetRoute?.params,
            };
        };

        expect(resolveLeaf('targets')).toMatchObject({
            root: 'Main',
            tab: 'Targets',
            screen: 'TargetHub',
        });
        expect(resolveLeaf('budget')).toMatchObject({
            root: 'Main',
            tab: 'Targets',
            screen: 'TargetHub',
            params: { initialSegment: 'budget' },
        });
        expect(resolveLeaf('savings')).toMatchObject({
            root: 'Main',
            tab: 'Targets',
            screen: 'TargetHub',
            params: { initialSegment: 'savings' },
        });
        expect(resolveLeaf('debts')).toMatchObject({
            root: 'Main',
            tab: 'Targets',
            screen: 'TargetHub',
            params: { initialSegment: 'debts' },
        });
        expect(resolveLeaf('savings/add')).toMatchObject({
            root: 'Main',
            tab: 'Targets',
            screen: 'AddSavingGoal',
        });
        expect(resolveLeaf('savings/goal-42')).toMatchObject({
            root: 'Main',
            tab: 'Targets',
            screen: 'SavingDetail',
            params: { goalId: 'goal-42' },
        });
        expect(resolveLeaf('debts/add')).toMatchObject({
            root: 'Main',
            tab: 'Targets',
            screen: 'AddDebt',
        });
        expect(resolveLeaf('debts/debt-7')).toMatchObject({
            root: 'Main',
            tab: 'Targets',
            screen: 'DebtDetail',
            params: { debtId: 'debt-7' },
        });
    });

    it('tidak menyisakan SavingStackNavigator dan route duplikat di Root/Transaction navigator', () => {
        const navDir = join(__dirname, '..', '..', 'src', 'navigation');
        expect(existsSync(join(navDir, 'SavingStackNavigator.tsx'))).toBe(false);

        const rootSrc = readFileSync(join(navDir, 'RootNavigator.tsx'), 'utf8');
        expect(rootSrc).not.toMatch(/name="Budget"|name="Savings"|SavingStackNavigator/);

        const txSrc = readFileSync(join(navDir, 'TransactionStackNavigator.tsx'), 'utf8');
        expect(txSrc).not.toMatch(/name="DebtList"|name="AddDebt"|name="DebtDetail"/);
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

    it('menampilkan switcher dompet aktif ("Semua Dompet" + daftar dompet)', () => {
        const prevWallets = useWalletStore.getState().wallets;
        const setActiveWallet = jest.fn();
        useWalletStore.setState({
            wallets: [
                { id: 'w-1', name: 'Dompet Utama', balance: 500000, type: 'general', color: '#10b981', is_default: true, created_at: 1 },
                { id: 'w-2', name: 'Bank BCA', balance: 1500000, type: 'bank', color: '#0284c7', is_default: false, created_at: 2 },
            ],
            activeWalletId: null,
            setActiveWallet,
        } as any);

        let unmount: (() => void) | undefined;
        try {
            const onClose = jest.fn();
            const rendered = render(
                <ContextSheet visible onClose={onClose} onOpenWallets={noop} />
            );
            unmount = rendered.unmount;
            const { getByText, getByLabelText } = rendered;
            expect(getByText('Semua Dompet')).toBeTruthy();
            expect(getByText('Dompet Utama')).toBeTruthy();
            expect(getByText('Bank BCA')).toBeTruthy();

            fireEvent.press(getByLabelText('Pilih dompet Bank BCA'));
            expect(setActiveWallet).toHaveBeenCalledWith('w-2');
            expect(onClose).toHaveBeenCalled();
        } finally {
            unmount?.();
            useWalletStore.setState({ wallets: prevWallets } as any);
        }
    });
});

describe('CustomTabBar active-state & visibility (P0-UI-03a)', () => {
    const buildState = (
        activeIndex: number,
        nestedByTab: Record<string, string | undefined> = {},
    ) => {
        const tabNames = ['Dashboard', 'Transactions', 'Targets', 'Report'] as const;
        return {
            index: activeIndex,
            key: 'tab-state',
            routeNames: [...tabNames],
            type: 'tab' as const,
            stale: false as const,
            history: [],
            routes: tabNames.map((name) => {
                const nested = nestedByTab[name];
                return {
                    key: `${name}-key`,
                    name,
                    ...(nested
                        ? {
                              state: {
                                  index: 0,
                                  routes: [{ key: `${nested}-key`, name: nested }],
                              },
                          }
                        : {}),
                };
            }),
        };
    };

    const buildNav = () => ({
        emit: jest.fn(() => ({ defaultPrevented: false })),
        navigate: jest.fn(),
    });

    it.each([
        [0, 'Beranda'],
        [1, 'Transaksi'],
        [2, 'Target'],
        [3, 'Laporan'],
    ])('menandai hanya tab aktif pada index %i (%s) termasuk sisi kanan setelah split', (index, activeLabel) => {
        const state = buildState(index);
        const navigation = buildNav();
        const { getByLabelText } = render(
            <CustomTabBar
                state={state as any}
                descriptors={{} as any}
                navigation={navigation as any}
                insets={{ top: 0, right: 0, bottom: 0, left: 0 }}
            />
        );

        for (const label of ['Beranda', 'Transaksi', 'Target', 'Laporan']) {
            const btn = getByLabelText(label);
            expect(btn.props.accessibilityState?.selected).toBe(label === activeLabel);
        }
    });

    it('menekan tab sisi kanan (Laporan) saat Beranda aktif menavigasi ke Report', () => {
        const state = buildState(0);
        const navigation = buildNav();
        const { getByLabelText } = render(
            <CustomTabBar
                state={state as any}
                descriptors={{} as any}
                navigation={navigation as any}
                insets={{ top: 0, right: 0, bottom: 0, left: 0 }}
            />
        );

        fireEvent.press(getByLabelText('Laporan'));
        expect(navigation.navigate).toHaveBeenCalledWith('Report');
    });

    it('tampil hanya di root tab screens dan tersembunyi di child screens nested stack', () => {
        expect(shouldShowTabBar(buildState(0))).toBe(true);
        expect(shouldShowTabBar(buildState(1, { Transactions: 'TransactionList' }))).toBe(true);
        expect(shouldShowTabBar(buildState(2, { Targets: 'TargetHub' }))).toBe(true);
        expect(shouldShowTabBar(buildState(3))).toBe(true);

        const childCases: Array<[number, Record<string, string>]> = [
            [1, { Transactions: 'AddTransaction' }],
            [1, { Transactions: 'TransactionDetail' }],
            [1, { Transactions: 'OcrScan' }],
            [2, { Targets: 'SavingDetail' }],
            [2, { Targets: 'AddSavingGoal' }],
            [2, { Targets: 'DebtDetail' }],
            [2, { Targets: 'AddDebt' }],
        ];

        for (const [tabIdx, nested] of childCases) {
            const state = buildState(tabIdx, nested);
            expect(shouldShowTabBar(state)).toBe(false);
            const { toJSON } = render(
                <CustomTabBar
                    state={state as any}
                    descriptors={{} as any}
                    navigation={buildNav() as any}
                    insets={{ top: 0, right: 0, bottom: 0, left: 0 }}
                />
            );
            expect(toJSON()).toBeNull();
        }
    });
});