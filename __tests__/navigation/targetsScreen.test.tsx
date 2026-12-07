// Test tab Target (PRD §10.5 TGT-1).
//
// Mengunci keputusan: Tabungan · Utang & Piutang · Anggaran hidup dalam satu
// tab, menggantikan posisi anggaran di Setelan (temuan U3).
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, NavigationRouteContext } from '@react-navigation/native';
import { TargetsScreen } from '../../src/screens/target/TargetsScreen';
import { withScreenErrorBoundary } from '../../src/components/common/AppErrorBoundary';
import type { TargetSegment } from '../../src/types/navigation';

function renderTargets(initialSegment?: TargetSegment) {
    const Screen = withScreenErrorBoundary(TargetsScreen);
    const route = initialSegment
        ? { key: 'TargetHub-test', name: 'TargetHub', params: { initialSegment } }
        : undefined;

    const buildTree = (nextSegment?: TargetSegment) => {
        const nextRoute = nextSegment
            ? { key: 'TargetHub-test', name: 'TargetHub', params: { initialSegment: nextSegment } }
            : undefined;
        return (
            <NavigationContainer>
                {nextRoute ? (
                    <NavigationRouteContext.Provider value={nextRoute as any}>
                        <Screen />
                    </NavigationRouteContext.Provider>
                ) : (
                    <Screen />
                )}
            </NavigationContainer>
        );
    };

    const result = render(buildTree(route?.params?.initialSegment));
    return {
        ...result,
        rerenderWithSegment: (nextSegment: TargetSegment) => result.rerender(buildTree(nextSegment)),
    };
}

describe('TargetsScreen (TGT-1)', () => {
    it('merender segmented control dengan tiga segmen', () => {
        const { getByText } = renderTargets();
        expect(getByText('Tabungan')).toBeTruthy();
        expect(getByText('Utang & Piutang')).toBeTruthy();
        expect(getByText('Anggaran')).toBeTruthy();
    });

    it('memakai judul "Target" di header', () => {
        const { getByText } = renderTargets();
        expect(getByText('Target')).toBeTruthy();
    });

    // Regresi: mode `embedded` menyembunyikan header tiap daftar, termasuk
    // tombol buatnya. Kalau host tidak menyediakan aksi sendiri, pengguna tidak
    // bisa membuat target / utang / budget dari tab Target sama sekali.
    it('menyediakan aksi "Buat target" pada segmen Tabungan', () => {
        const { getByLabelText } = renderTargets();
        expect(getByLabelText('Buat target')).toBeTruthy();
    });

    it('menyediakan aksi "Catat utang" pada segmen Utang & Piutang', () => {
        const { getByText, getByLabelText } = renderTargets();
        fireEvent.press(getByText('Utang & Piutang'));
        expect(getByLabelText('Catat utang')).toBeTruthy();
    });

    it('menyediakan aksi "Buat budget baru" pada segmen Anggaran', () => {
        const { getByText, getByLabelText } = renderTargets();
        fireEvent.press(getByText('Anggaran'));
        expect(getByLabelText('Buat budget baru')).toBeTruthy();
    });

    it('membuka segmen Anggaran langsung saat initialSegment="budget"', () => {
        const { getByLabelText } = renderTargets('budget');
        expect(getByLabelText('Buat budget baru')).toBeTruthy();
    });

    it('membuka segmen Utang & Piutang langsung saat initialSegment="debts"', () => {
        const { getByLabelText } = renderTargets('debts');
        expect(getByLabelText('Catat utang')).toBeTruthy();
    });

    it('memperbarui segmen aktif ketika route.params.initialSegment berubah', () => {
        const { getByLabelText, rerenderWithSegment } = renderTargets('savings');
        expect(getByLabelText('Buat target')).toBeTruthy();

        rerenderWithSegment('budget');
        expect(getByLabelText('Buat budget baru')).toBeTruthy();

        rerenderWithSegment('debts');
        expect(getByLabelText('Catat utang')).toBeTruthy();
    });
});