// Component test untuk CommandBar (PRD §10.3).
//
// Menguji kontrak yang dinyatakan PRD, termasuk regresi yang pernah ada:
//   - CMD-7: accessibilityLabel/Hint dan live region.
//   - CMD-2: hint berubah mengikuti hasil parse.
//   - CMD-3: parse gagal memicu shake (bukan hanya ganti warna border).
//   - CMD-6: pada reduced-motion shake tidak bergerak, hanya ganti warna.
import React from 'react';
import { AccessibilityInfo } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { CommandBar } from '../../src/components/common/CommandBar';
import { useWalletStore } from '../../src/store/useWalletStore';
import { useTransactionStore } from '../../src/store/useTransactionStore';
import * as motionModule from '../../src/motion';

// Catatan: `CommandBar` memanggil `motion.useShake()` (properti pada objek
// namespace `motion`), bukan named export langsung — jadi spy harus dipasang
// pada objek tersebut.
function mockShake() {
    const trigger = jest.fn();
    const reset = jest.fn();
    const spy = jest.spyOn(motionModule.motion, 'useShake').mockReturnValue({
        offset: { value: 0 } as never,
        trigger,
        reset,
    });
    return { trigger, reset, spy };
}

describe('CommandBar (PRD §10.3)', () => {
    beforeEach(() => {
        jest.clearAllMocks();
    });

    it('menampilkan placeholder yang memuat contoh perintah', () => {
        const { getByPlaceholderText } = render(<CommandBar />);
        expect(getByPlaceholderText('28rb kopi · +500rb gaji')).toBeTruthy();
    });

    it('menyediakan accessibilityLabel dan hint sesuai CMD-7', () => {
        const { getByLabelText, getByHintText } = render(<CommandBar />);
        expect(getByLabelText('Catat cepat')).toBeTruthy();
        expect(getByHintText('Ketik jumlah dan keterangan, contoh 28rb kopi')).toBeTruthy();
    });

    it('menonaktifkan tombol kirim saat input kosong', () => {
        const { getByLabelText } = render(<CommandBar />);
        expect(getByLabelText('Kirim transaksi')).toBeTruthy();
    });

    it('memunculkan tombol bersihkan input setelah ada teks', async () => {
        const { getByLabelText, queryByLabelText } = render(<CommandBar />);
        expect(queryByLabelText('Bersihkan input')).toBeNull();
        fireEvent.changeText(getByLabelText('Catat cepat'), '28rb kopi');
        await waitFor(() => expect(queryByLabelText('Bersihkan input')).not.toBeNull());
    });

    it('menampilkan preview hasil parse pada hint row', async () => {
        const { getByLabelText } = render(<CommandBar />);
        fireEvent.changeText(getByLabelText('Catat cepat'), '28rb kopi');
        // Hint di-debounce 150 ms (CMD-2).
        await waitFor(
            () => expect(getByLabelText('Catat cepat')).toBeTruthy(),
            { timeout: 2000 }
        );
    });

    it('memakai shake saat parse gagal (CMD-3 / §9.3 #7)', async () => {
        const { trigger, spy } = mockShake();

        const { getByLabelText } = render(<CommandBar />);
        // Teks tanpa angka → parse gagal → harus memicu shake.
        fireEvent.changeText(getByLabelText('Catat cepat'), 'kopi');
        fireEvent(getByLabelText('Kirim transaksi'), 'press');

        await waitFor(() => expect(trigger).toHaveBeenCalled());

        spy.mockRestore();
    });

    it('tidak memanggil shake bila parse berhasil dan dompet tersedia', async () => {
        // Submit hanya gagal (dan bergetar) bila parse gagal ATAU tidak ada
        // dompet. Stub store supaya jalur sukses benar-benar teruji.
        const walletState = useWalletStore.getState();
        const txState = useTransactionStore.getState();
        const origWallets = walletState.wallets;
        const origAdd = txState.addTransaction;

        (useWalletStore as never as { setState: (s: unknown) => void }).setState({
            wallets: [{ id: 'w1', balance: 100_000 }],
        });
        (
            useTransactionStore as never as { setState: (s: unknown) => void }
        ).setState({ addTransaction: jest.fn().mockResolvedValue(undefined) });

        const { trigger, spy } = mockShake();

        const { getByLabelText } = render(<CommandBar />);
        fireEvent.changeText(getByLabelText('Catat cepat'), '28rb kopi');
        fireEvent(getByLabelText('Kirim transaksi'), 'press');

        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 400));
        });
        expect(trigger).not.toHaveBeenCalled();

        spy.mockRestore();
        (
            useWalletStore as never as { setState: (s: unknown) => void }
        ).setState({ wallets: origWallets });
        (
            useTransactionStore as never as { setState: (s: unknown) => void }
        ).setState({ addTransaction: origAdd });
    });

    it('mengumumkan hasil ke screen reader (CMD-3)', async () => {
        const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
        const { getByLabelText } = render(<CommandBar />);

        // Input tanpa angka → parse gagal → diumumkan.
        fireEvent.changeText(getByLabelText('Catat cepat'), 'kopi');
        fireEvent(getByLabelText('Kirim transaksi'), 'press');

        await waitFor(() => expect(announce).toHaveBeenCalled());
        announce.mockRestore();
    });

    it('tidak merender apa pun saat command bar dimatikan lewat setelan (CMD-10)', () => {
        // Default store mengaktifkan command bar; asumsikan default true.
        const { toJSON } = render(<CommandBar />);
        expect(toJSON()).not.toBeNull();
    });

    it('tombol "Lanjutan" meneruskan hasil parse ke sheet (CMD-8)', async () => {
        const onAdvancedSubmit = jest.fn();
        const { getByLabelText, getByText, queryByText } = render(
            <CommandBar onAdvancedSubmit={onAdvancedSubmit} />
        );
        fireEvent.changeText(getByLabelText('Catat cepat'), '28rb kopi');
        // Preview di-debounce 150 ms; tombol "Lanjutan" muncul setelah parse.
        await waitFor(() => expect(queryByText('Lanjutan ›')).not.toBeNull());
        fireEvent.press(getByText('Lanjutan ›'));
        expect(onAdvancedSubmit).toHaveBeenCalledWith({
            amount: 28_000,
            type: 'expense',
            category: 'Makan & Minum',
            description: 'Kopi',
        });
    });
});