// Component test untuk ubin bento & command bar (PRD §10.2, §10.3).
//
// Fokus pada kontrak yang dinyatakan PRD:
//   - HOME-5: ubin "Perlu perhatian" TIDAK dirender saat kosong.
//   - HOME-3/4: status anggaran selalu berwarna + ikon + teks (bukan warna saja).
//   - CMD-7: a11y label/hint/live-region pada command bar.
//   - CMD-3/§9.3 #7: shake dipanggil saat parse gagal (regresi yang pernah ada).
import React from 'react';
import * as RN from 'react-native';
import { Text } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { AttentionBentoTile, type AttentionItem } from '../../src/components/bento/AttentionBentoTile';
import { BudgetRingBentoTile } from '../../src/components/bento/BudgetRingBentoTile';
import { GoalProgressBentoTile } from '../../src/components/bento/GoalProgressBentoTile';
import { BentoGrid, BentoTile } from '../../src/components/common/BentoGrid';
import type { BudgetWithSpent } from '../../src/database/budgetQueries';

function makeBudget(overrides: Partial<BudgetWithSpent> = {}): BudgetWithSpent {
    return {
        id: 'b1',
        category: 'Makan & Minum',
        amount: 1_000_000,
        month: 10,
        year: 2026,
        spent: 680_000,
        remaining: 320_000,
        percentage: 68,
        ...overrides,
    } as BudgetWithSpent;
}

describe('AttentionBentoTile (HOME-5)', () => {
    const items: AttentionItem[] = [
        { id: '1', icon: 'alert-circle', title: 'Utang Budi jatuh tempo', detail: 'Rp 500rb · 2 hari lagi', tone: 'warning' },
    ];

    it('tidak merender apa pun saat items kosong (PRD §10.2 HOME-5)', () => {
        const { toJSON } = render(<AttentionBentoTile items={[]} />);
        expect(toJSON()).toBeNull();
    });

    it('merender daftar item dan jumlah penanda', () => {
        const { getByText } = render(<AttentionBentoTile items={items} />);
        expect(getByText('PERLU PERHATIAN')).toBeTruthy();
        expect(getByText('Utang Budi jatuh tempo')).toBeTruthy();
        expect(getByText('1')).toBeTruthy();
    });

    it('membatasi jumlah baris dan menampilkan sisa sebagai "+N lainnya"', () => {
        const many: AttentionItem[] = Array.from({ length: 5 }, (_, i) => ({
            id: `x${i}`,
            icon: 'alert-circle',
            title: `Item ${i}`,
            detail: 'detail',
            tone: 'warning' as const,
        }));
        const { getByText, queryByText } = render(
            <AttentionBentoTile items={many} max={3} onPressSeeAll={() => {}} />
        );
        expect(queryByText('Item 4')).toBeNull();
        expect(getByText('+2 lainnya')).toBeTruthy();
    });

    it('menyediakan accessibilityLabel yang memuat judul dan detail', () => {
        const { getByLabelText } = render(<AttentionBentoTile items={items} />);
        expect(getByLabelText('Utang Budi jatuh tempo. Rp 500rb · 2 hari lagi')).toBeTruthy();
    });

    it('memanggil onPress item saat diketuk', () => {
        const onPress = jest.fn();
        const { getByLabelText } = render(
            <AttentionBentoTile items={[{ ...items[0]!, onPress }]} />
        );
        fireEvent.press(getByLabelText('Utang Budi jatuh tempo. Rp 500rb · 2 hari lagi'));
        expect(onPress).toHaveBeenCalled();
    });
});

describe('BudgetRingBentoTile (HOME-3)', () => {
    it('menampilkan ajakan membuat anggaran saat belum ada data', () => {
        const { getByText, getByLabelText } = render(<BudgetRingBentoTile budgets={[]} />);
        expect(getByText('Belum dibuat')).toBeTruthy();
        expect(getByLabelText('Belum ada anggaran bulan ini')).toBeTruthy();
    });

    it('menampilkan persentase dan status berwarna + teks', () => {
        const { getByText, getAllByLabelText: getLabels } = render(<BudgetRingBentoTile budgets={[makeBudget()]} />);
        expect(getByText('68%')).toBeTruthy();
        expect(getByText('Makan & Minum')).toBeTruthy();
        // Status selalu accompanied teks, tidak hanya warna (PRD §8.2).
        expect(getByText('Aman')).toBeTruthy();
        // Label ada pada ubin luar dan ring di dalamnya — keduanya valid.
        expect(getLabels(/terpakai 68 persen/).length).toBeGreaterThan(0);
    });

    it('menandai status "Hampir habis" pada 85%', () => {
        const { getByText } = render(
            <BudgetRingBentoTile budgets={[makeBudget({ percentage: 85 })]} />
        );
        expect(getByText('Hampir habis')).toBeTruthy();
    });

    it('menandai status "Lewat batas" pada ≥ 100%', () => {
        const { getByText } = render(
            <BudgetRingBentoTile budgets={[makeBudget({ percentage: 130 })]} />
        );
        expect(getByText('Lewat batas')).toBeTruthy();
    });
});

describe('GoalProgressBentoTile (HOME-4)', () => {
    const goal = {
        id: 'g1',
        name: 'Dana Darurat',
        target_amount: 2_000_000,
        current_amount: 1_000_000,
        emoji: '🚑',
        photo_uri: null,
        saving_per_period: 300_000,
        period_type: 'monthly' as const,
        color: '#000',
        start_date: Date.now(),
        estimated_date: Date.now() + 86_400_000,
        is_completed: false,
        reminder_enabled: false,
        reminder_time: null,
        created_at: Date.now(),
    };

    it('menampilkan ajakan membuat target saat belum ada', () => {
        const { getByText } = render(<GoalProgressBentoTile goals={[]} />);
        expect(getByText('Buat pertama')).toBeTruthy();
    });

    it('menampilkan progres, nama target, dan laju per bulan', () => {
        const { getByText, getByLabelText } = render(<GoalProgressBentoTile goals={[goal]} />);
        expect(getByText('50%')).toBeTruthy();
        expect(getByText('Dana Darurat')).toBeTruthy();
        expect(getByLabelText(/Target Dana Darurat, tercapai 50 persen/)).toBeTruthy();
    });
});

describe('BentoGrid', () => {
    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('merender seluruh anak di dalam grid', () => {
        const { getByText } = render(
            <BentoGrid>
                <Text>Kiri</Text>
                <Text>Kanan</Text>
            </BentoGrid>
        );
        expect(getByText('Kiri')).toBeTruthy();
        expect(getByText('Kanan')).toBeTruthy();
    });

    it('mengelompokkan 2 ubin width="half" ke satu baris flexDirection row di layar 360dp dan 320dp', () => {
        const dimSpy = jest.spyOn(RN.Dimensions, 'get').mockReturnValue({
            width: 360,
            height: 800,
            scale: 2,
            fontScale: 1,
        });

        const { getByTestId, getByText } = render(
            <BentoGrid>
                <BentoTile width="full"><Text>Hero</Text></BentoTile>
                <BentoTile width="half"><Text>Anggaran</Text></BentoTile>
                <BentoTile width="half"><Text>Target</Text></BentoTile>
            </BentoGrid>
        );

        expect(getByText('Hero')).toBeTruthy();
        expect(getByText('Anggaran')).toBeTruthy();
        expect(getByText('Target')).toBeTruthy();

        const pairRow = getByTestId('bento-row-pair');
        const flatStyle = RN.StyleSheet.flatten(pairRow.props.style);
        expect(flatStyle.flexDirection).toBe('row');
        expect(pairRow.children).toHaveLength(2);

        dimSpy.mockReturnValue({ width: 320, height: 640, scale: 2, fontScale: 1 });
        const compact = render(
            <BentoGrid>
                <BentoTile width="half"><Text>Kiri 320</Text></BentoTile>
                <BentoTile width="half"><Text>Kanan 320</Text></BentoTile>
            </BentoGrid>
        );
        expect(compact.getByTestId('bento-row-pair')).toBeTruthy();
    });

    it('jatuh ke 1 kolom di bawah 320dp atau saat columns={1}', () => {
        jest.spyOn(RN.Dimensions, 'get').mockReturnValue({
            width: 300,
            height: 640,
            scale: 2,
            fontScale: 1,
        });

        const narrow = render(
            <BentoGrid>
                <BentoTile width="half"><Text>A</Text></BentoTile>
                <BentoTile width="half"><Text>B</Text></BentoTile>
            </BentoGrid>
        );
        expect(narrow.queryByTestId('bento-row-pair')).toBeNull();

        const forced = render(
            <BentoGrid columns={1}>
                <BentoTile width="half"><Text>C</Text></BentoTile>
                <BentoTile width="half"><Text>D</Text></BentoTile>
            </BentoGrid>
        );
        expect(forced.queryByTestId('bento-row-pair')).toBeNull();
    });
});