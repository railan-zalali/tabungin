// Logika "Perlu perhatian" untuk Beranda (PRD §10.2 HOME-5).
//
// Dipisah dari komponen agar bisa diuji tanpa render (sesuai pola repo:
// `utils` murni, komponen_presentational).
//
// Tiga sumber item, sesuai PRD §10.2 HOME-5:
//   1. Utang jatuh tempo atau yang akan segera jatuh tempo
//   2. Anggaran yang hampir habis (≥ 80% terpakai)
//   3. Target tabungan yang tertinggal dari jadwalnya
import type { AttentionItem } from '../components/bento/AttentionBentoTile';
import {
    ATTENTION_BUDGET_THRESHOLD,
    ATTENTION_DEBT_WINDOW_DAYS,
} from '../components/bento/AttentionBentoTile';
import { formatRupiahShort } from './currency';
import type { Debt } from '../types/debt';
import type { SavingGoal } from '../types/saving';
import type { BudgetWithSpent } from '../database/budgetQueries';

const DAY_MS = 24 * 60 * 60 * 1000;

interface BuildAttentionOptions {
    debts: Debt[];
    budgets: BudgetWithSpent[];
    goals: SavingGoal[];
    now?: number;
    onPressDebt?: (id: string) => void;
    onPressBudget?: () => void;
    onPressGoal?: (id: string) => void;
}

/**
 * Susun daftar item "perlu perhatian", sudah terurut dari paling mendesak.
 * Mengembalikan array kosong bila tidak ada — pemanggil lalu tidak merender
 * ubin sama sekali (PRD §10.2 HOME-5).
 */
export function buildAttentionItems({
    debts,
    budgets,
    goals,
    now = Date.now(),
    onPressDebt,
    onPressBudget,
    onPressGoal,
}: BuildAttentionOptions): AttentionItem[] {
    const items: AttentionItem[] = [];

    // 1. Utang jatuh tempo / segera jatuh tempo.
    const windowEnd = now + ATTENTION_DEBT_WINDOW_DAYS * DAY_MS;
    const activeDebts = debts.filter((debt) => debt.status === 'active');

    for (const debt of activeDebts) {
        const remaining = debt.remaining_amount;
        if (remaining <= 0) continue;

        const direction = debt.type === 'receivable' ? 'Piutang' : 'Utang';
        const name = debt.counterparty || 'Tanpa nama';

        if (debt.due_date && debt.due_date < now) {
            const daysLate = Math.max(1, Math.round((now - debt.due_date) / DAY_MS));
            items.push({
                id: `debt-overdue-${debt.id}`,
                icon: 'alert-circle',
                title: `${direction} ${name} lewat tempo`,
                detail: `${formatRupiahShort(remaining)} · lewat ${daysLate} hari`,
                tone: 'danger',
                onPress: onPressDebt ? () => onPressDebt(debt.id) : undefined,
            });
        } else if (debt.due_date && debt.due_date <= windowEnd) {
            const daysLeft = Math.max(0, Math.round((debt.due_date - now) / DAY_MS));
            items.push({
                id: `debt-soon-${debt.id}`,
                icon: 'clock-alert-outline',
                title: `${direction} ${name} jatuh tempo`,
                detail: `${formatRupiahShort(remaining)} · ${daysLeft === 0 ? 'hari ini' : `${daysLeft} hari lagi`}`,
                tone: 'warning',
                onPress: onPressDebt ? () => onPressDebt(debt.id) : undefined,
            });
        }
    }

    // 2. Anggaran hampir habis.
    for (const budget of budgets) {
        if (budget.percentage < ATTENTION_BUDGET_THRESHOLD) continue;
        items.push({
            id: `budget-${budget.id}`,
            icon: budget.percentage >= 100 ? 'alert-circle' : 'gauge-full',
            title: `Anggaran ${budget.category}`,
            detail: budget.percentage >= 100
                ? `Lewat batas · ${formatRupiahShort(budget.spent)} dari ${formatRupiahShort(budget.amount)}`
                : `${Math.round(budget.percentage)}% terpakai · ${formatRupiahShort(budget.remaining)} tersisa`,
            tone: budget.percentage >= 100 ? 'danger' : 'warning',
            onPress: onPressBudget,
        });
    }

    // 3. Target tertinggal: sudah lewat estimated_date tapi belum tercapai.
    for (const goal of goals) {
        if (goal.is_completed) continue;
        if (!goal.estimated_date || goal.estimated_date >= now) continue;
        if (goal.current_amount >= goal.target_amount) continue;
        const daysLate = Math.max(1, Math.round((now - goal.estimated_date) / DAY_MS));
        items.push({
            id: `goal-${goal.id}`,
            icon: 'target',
            title: `Target ${goal.name} tertinggal`,
            detail: `Kurang ${formatRupiahShort(goal.target_amount - goal.current_amount)} · lewat ${daysLate} hari`,
            tone: 'info',
            onPress: onPressGoal ? () => onPressGoal(goal.id) : undefined,
        });
    }

    // Urutan: danger → warning → info (paling mendesak di atas).
    const toneRank = { danger: 0, warning: 1, info: 2 } as const;
    return items.sort((a, b) => toneRank[a.tone] - toneRank[b.tone]);
}