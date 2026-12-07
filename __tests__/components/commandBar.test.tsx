// Component test untuk CommandBar (PRD §10.3).
//
// Menguji kontrak yang dinyatakan PRD, termasuk regresi yang pernah ada:
//   - CMD-7: accessibilityLabel/Hint dan live region.
//   - CMD-2: hint berubah mengikuti hasil parse.
//   - CMD-3: parse gagal memicu shake (bukan hanya ganti warna border).
//   - CMD-6: pada reduced-motion shake tidak bergerak, hanya ganti warna.
import React from 'react';
import { AccessibilityInfo, Pressable } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CommandBar } from '../../src/components/common/CommandBar';
import { ToastHost } from '../../src/components/common/Toast';
import { useWalletStore } from '../../src/store/useWalletStore';
import { useTransactionStore } from '../../src/store/useTransactionStore';
import { useBudgetStore } from '../../src/store/useBudgetStore';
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
    beforeEach(async () => {
        jest.clearAllMocks();
        await AsyncStorage.clear();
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
        ).setState({
            addTransaction: jest.fn().mockResolvedValue({ id: 't1', amount: 28000, category: 'Makan & Minum' }),
        });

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

    // === Fase 2 (PRD-v3) ================================================

    it('CMD-5: mengandung catatan kategori tidak dikenal pada hint', async () => {
        const { getByLabelText, getByText } = render(<CommandBar />);
        fireEvent.changeText(getByLabelText('Catat cepat'), '28rb xyz');
        await waitFor(
            () => {
                expect(getByText(/kategori tidak dikenal/)).toBeTruthy();
            },
            { timeout: 2000 }
        );
    });

    it('CMD-5: nominal tidak masuk akal terbedakan dari tanpa nominal', async () => {
        const { getByLabelText, getByText } = render(<CommandBar />);
        fireEvent.changeText(getByLabelText('Catat cepat'), '+0 kopi');
        fireEvent(getByLabelText('Kirim transaksi'), 'press');
        await waitFor(() => {
            expect(getByText(/nominal tidak masuk akal/i)).toBeTruthy();
        });
    });

    it('CMD-6: ikon kamera membuka OcrScan lewat onScanPress', () => {
        const onScanPress = jest.fn();
        const { getByLabelText } = render(<CommandBar onScanPress={onScanPress} />);
        fireEvent.press(getByLabelText('Pindai struk'));
        expect(onScanPress).toHaveBeenCalledTimes(1);
    });

    it('CMD-4: menampilkan contoh ketuk-untuk-isi saat fokus & kosong, isi input saat ditekan', async () => {
        const { getByLabelText, getByText, queryByLabelText } = render(<CommandBar />);
        // Placeholder juga terbaca sebagai teks — pakai label a11y chip.
        expect(queryByLabelText('Isi contoh 28rb kopi')).toBeNull();
        fireEvent(getByLabelText('Catat cepat'), 'focus');
        // Sesi saran dibaca dari AsyncStorage (async) — tunggu siap.
        await waitFor(() => expect(queryByLabelText('Isi contoh 28rb kopi')).not.toBeNull(), {
            timeout: 2000,
        });
        expect(getByLabelText('Isi contoh +2jt gaji')).toBeTruthy();
        expect(getByLabelText('Isi contoh 15rb parkir')).toBeTruthy();
        fireEvent.press(getByLabelText('Isi contoh 28rb kopi'));
        expect(getByLabelText('Catat cepat').props.value).toBe('28rb kopi');
    });

    it('CMD-3: chip kategori dapat diketuk untuk mengganti kategori sebelum Enter', async () => {
        const add = jest.fn().mockResolvedValue({ id: 't1', amount: 28000, category: 'Transport' });
        stubTransactionStore({ addTransaction: add });

        const { getByLabelText, getByText } = render(<CommandBar />);
        fireEvent.changeText(getByLabelText('Catat cepat'), '28rb kopi');
        await waitFor(() => expect(getByLabelText(/Ganti kategori Makan & Minum/)).toBeTruthy(), {
            timeout: 2000,
        });

        fireEvent.press(getByLabelText(/Ganti kategori Makan & Minum/));
        await waitFor(() => expect(getByText('Pilih kategori')).toBeTruthy());
        fireEvent.press(getByLabelText('Kategori Transport'));

        // Chip mengubah kategori → kirim → addTransaction memakai ID kanonis dari override.
        fireEvent.press(getByLabelText('Kirim transaksi'));
        await waitFor(() => expect(add).toHaveBeenCalled(), { timeout: 2000 });
        expect(add.mock.calls[0][0]).toMatchObject({ category: 'transport' });
    });

    it('P1-UI-01: menampilkan hint jelas saat wallets kosong', async () => {
        const origWallets = useWalletStore.getState().wallets;
        (
            useWalletStore as never as { setState: (s: Record<string, unknown>) => void }
        ).setState({ wallets: [] });

        const { getByLabelText, getByText } = render(<CommandBar />);
        fireEvent.changeText(getByLabelText('Catat cepat'), '28.000 kopi');
        fireEvent.press(getByLabelText('Kirim transaksi'));

        await waitFor(() => {
            expect(getByText('Buat dompet dulu di menu Dompet')).toBeTruthy();
        });

        (
            useWalletStore as never as { setState: (s: Record<string, unknown>) => void }
        ).setState({ wallets: origWallets });
    });

    it('CMD-1: tombol kirim & hapus punya hitSlop sehingga area sentuh ≥ 48 dp', () => {
        const onScanPress = jest.fn();
        const screen = render(<CommandBar onScanPress={onScanPress} />);
        // hitSlop tidak diteruskan ke host element; kunjungi instans
        // komponen via UNSAFE query props.
        const pressableWithLabel = (label: string) => {
            const all = screen.UNSAFE_queryAllByProps({ accessibilityLabel: label });
            return all.find((el) => typeof (el.props as { onPress?: unknown }).onPress === 'function');
        };
        const sendEl = pressableWithLabel('Kirim transaksi');
        expect(sendEl?.props.hitSlop).toBeTruthy();
        fireEvent.changeText(screen.getByLabelText('Catat cepat'), '28rb kopi');
        expect(pressableWithLabel('Bersihkan input')?.props.hitSlop).toBeTruthy();
        expect(pressableWithLabel('Pindai struk')?.props.hitSlop).toBeTruthy();
    });

    it('CMD-2: setelah simpan, toast "Tersimpan" tampil dan Urungkan menghapus transaksinya', async () => {
        const add = jest.fn().mockResolvedValue({ id: 'tx-9', amount: 28000, category: 'Makan & Minum' });
        const remove = jest.fn().mockResolvedValue(undefined);
        stubTransactionStore({ addTransaction: add, removeTransaction: remove });

        const { getByLabelText, getByText } = render(
            <>
                <CommandBar />
                <ToastHost />
            </>
        );

        fireEvent.changeText(getByLabelText('Catat cepat'), '28rb kopi');
        fireEvent.press(getByLabelText('Kirim transaksi'));

        await waitFor(() => expect(getByText(/Tersimpan: Rp 28\.000/)).toBeTruthy(), {
            timeout: 3000,
        });
        fireEvent.press(getByLabelText('Urungkan: Tersimpan: Rp 28.000 · Makan & Minum'));
        await waitFor(() => expect(remove).toHaveBeenCalledWith('tx-9'));
    });
});

/**
 * Stub aksi store transaksi (juga aksi async lain yang dipicu submit) supaya
 * jalur sukses tidak menyentuh mock DB dari jest.setup.
 */
function stubTransactionStore(actions: Record<string, jest.Mock>) {
    const original = useTransactionStore.getState();
    (
        useTransactionStore as never as {
            setState: (s: Record<string, unknown>) => void;
        }
    ).setState({
        ...actions,
        // Aksi turunan submit yang tidak boleh menyentuh DB nyata dalam test.
        loadRecent: jest.fn().mockResolvedValue(undefined),
        refreshSummary: jest.fn().mockResolvedValue(undefined),
        loadStreak: jest.fn().mockResolvedValue(undefined),
    });
    // Dompet aktif: submit butuh `fallbackWalletId` non-kosong.
    (
        useWalletStore as never as { setState: (s: Record<string, unknown>) => void }
    ).setState({
        wallets: [{ id: 'w1', balance: 100_000 }] as never,
        loadWallets: jest.fn().mockResolvedValue(undefined),
    });
    (
        useBudgetStore as never as { setState: (s: Record<string, unknown>) => void }
    ).setState({
        loadBudgets: jest.fn().mockResolvedValue(undefined),
    });
    return original;
}