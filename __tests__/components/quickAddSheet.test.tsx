// Component test untuk QuickAddSheet — termasuk rantai CMD-8 (PRD §10.3).
//
// Kontrak:
//   - TX-1: nominal, tipe, kategori, simpan tersedia.
//   - CMD-8: `initial` dari command bar langsung terisi (nominal + kategori),
//     tanpa mengetik ulang.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { QuickAddSheet } from '../../src/components/common/QuickAddSheet';
import { useTransactionStore } from '../../src/store/useTransactionStore';

describe('QuickAddSheet', () => {
    it('membuka kosong tanpa data awal', () => {
        const { getByText } = render(<QuickAddSheet visible onClose={() => {}} />);
        expect(getByText('Rp0')).toBeTruthy();
        expect(getByText('Simpan')).toBeTruthy();
    });

    it('mengisi nominal dan kategori dari command bar (CMD-8)', () => {
        const { getByText } = render(
            <QuickAddSheet
                visible
                initial={{ amount: 28_000, type: 'expense', category: 'Transport', note: 'Parkir' }}
                onClose={() => {}}
            />
        );
        // Nominal hasil parse langsung tampil tanpa mengetik.
        expect(getByText('Rp 28.000')).toBeTruthy();
        // Kategori hasil parse terpilih.
        expect(getByText('Transport')).toBeTruthy();
    });

    it('tidak bisa simpan tanpa nominal (canSave guard)', () => {
        const onClose = jest.fn();
        const { getByText } = render(<QuickAddSheet visible onClose={onClose} />);
        fireEvent.press(getByText('Simpan'));
        // Sheet tetap terbuka karena nominal 0.
        expect(onClose).not.toHaveBeenCalled();
    });

    it('menampilkan kategori terbaru dari riwayat (TX-1)', () => {
        (useTransactionStore as never as { setState: (s: unknown) => void }).setState({
            recentTransactions: [
                { id: 't1', type: 'expense', amount: 20000, category: 'Kesehatan', note: 'Obat', date: Date.now() },
            ],
        });
        const { getByText } = render(<QuickAddSheet visible onClose={() => {}} />);
        // Kategori dari transaksi terakhir muncul sebagai chip cepat.
        expect(getByText('Kesehatan')).toBeTruthy();
        (useTransactionStore as never as { setState: (s: unknown) => void }).setState({
            recentTransactions: [],
        });
    });
});
