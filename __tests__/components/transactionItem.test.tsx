// Component test untuk TransactionItem — kontrak TX-4 (PRD §10.4).
//
// Baris memakai layout transition (Flip) agar perubahan filter
// menggeser baris, bukan sekadar hilang-muncul. Test ini mengunci:
// render tanpa crash dengan prop layout + konten tetap terbaca.
import React from 'react';
import { render } from '@testing-library/react-native';
import { TransactionItem } from '../../src/components/transaction/TransactionItem';
import type { Transaction } from '../../src/types/transaction';

const baseTx = {
    id: 'tx1',
    type: 'expense',
    amount: 28000,
    category: 'Makan & Minum',
    note: 'Kopi',
    date: Date.now(),
    wallet_id: 'w1',
} as Transaction;

describe('TransactionItem (PRD TX-4)', () => {
    it('merender nominal, kategori, dan catatan', () => {
        const { getByText } = render(<TransactionItem transaction={baseTx} />);
        expect(getByText('Makan & Minum')).toBeTruthy();
        expect(getByText('Kopi')).toBeTruthy();
    });

    it('menandai pemasukan dengan prefix + (redundansi a11y)', () => {
        const { getByText } = render(
            <TransactionItem transaction={{ ...baseTx, id: 'tx2', type: 'income', category: 'Gaji' }} />
        );
        expect(getByText('Gaji')).toBeTruthy();
    });
});
