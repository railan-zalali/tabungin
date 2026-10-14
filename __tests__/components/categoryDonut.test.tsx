// Component test untuk CategoryDonut (PRD §8.4 / RPT-2).
import React from 'react';
import { render } from '@testing-library/react-native';
import { CategoryDonut } from '../../src/components/charts/CategoryDonut';

const slices = [
    { label: 'Makan & Minum', value: 50000, color: '#F59E0B' },
    { label: 'Transport', value: 30000, color: '#3B82F6' },
    { label: 'Belanja', value: 20000, color: '#8B5CF6' },
];

describe('CategoryDonut (PRD RPT-2)', () => {
    it('menampilkan label tengah dan label aksesibilitas', () => {
        const { getByText, getByLabelText } = render(
            <CategoryDonut
                slices={slices}
                centerLabel="Rp 100.000"
                centerCaption="total keluar"
                accessibilityLabel="Komposisi pengeluaran"
            />
        );
        expect(getByText('Rp 100.000')).toBeTruthy();
        expect(getByText('total keluar')).toBeTruthy();
        expect(getByLabelText('Komposisi pengeluaran')).toBeTruthy();
    });

    it('merender tanpa crash saat tidak ada data', () => {
        const { getByLabelText } = render(
            <CategoryDonut slices={[]} accessibilityLabel="Komposisi kosong" />
        );
        expect(getByLabelText('Komposisi kosong')).toBeTruthy();
    });
});
