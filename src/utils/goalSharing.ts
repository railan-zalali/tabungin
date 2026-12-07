import type { Wallet, WalletMember } from '../database/walletQueries';
import type {
    GoalContributorSummary,
    GoalRole,
    GoalSharingActivity,
    GoalSharingMember,
    GoalScope,
    SavingGoal,
    SavingGoalComputedMeta,
    SavingLog,
} from '../types/saving';

export type { GoalRole };

export type GoalRoleWallet = Wallet & {
    role?: GoalRole;
    is_shared?: boolean;
    members?: Array<Pick<WalletMember, 'user_email' | 'role'> & { status?: WalletMember['status'] }>;
};

export interface ResolveGoalRoleOptions {
    activeProfileId?: string | null;
    sharingMembers?: GoalSharingMember[];
    walletMembers?: Array<Pick<WalletMember, 'user_email' | 'role'> & { status?: WalletMember['status'] }>;
}

function hasWalletAccessFromOtherProfile(wallet: Wallet | undefined, activeProfileId: string | null) {
    return Boolean(wallet?.profile_id && wallet.profile_id !== activeProfileId);
}

export function getGoalScope(
    goal: SavingGoal,
    wallet: Wallet | undefined,
    activeProfileId: string | null,
    sharingMembers: GoalSharingMember[] = []
): GoalScope {
    if (sharingMembers.length > 0) {
        return 'shared_direct';
    }

    if (goal.profile_id && activeProfileId && goal.profile_id !== activeProfileId && !hasWalletAccessFromOtherProfile(wallet, activeProfileId)) {
        return 'shared_direct';
    }

    if (goal.wallet_id && hasWalletAccessFromOtherProfile(wallet, activeProfileId)) {
        return 'shared_wallet';
    }

    return 'personal';
}

export function getGoalScopeLabel(scope: GoalScope): string {
    switch (scope) {
        case 'shared_wallet':
            return 'Dompet Bersama';
        case 'shared_direct':
            return 'Shared to You';
        case 'personal':
        default:
            return 'Pribadi';
    }
}

export function getGoalScopeDescription(scope: GoalScope): string {
    switch (scope) {
        case 'shared_wallet':
            return 'Target ini mengikuti konteks dompet bersama.';
        case 'shared_direct':
            return 'Target ini dibagikan langsung ke anggota tertentu.';
        case 'personal':
        default:
            return 'Target ini hanya berada di ruang personal aktif.';
    }
}

export function getGoalComputedMeta(
    goal: SavingGoal,
    wallet: Wallet | undefined,
    activeProfileId: string | null,
    sharingMembers: GoalSharingMember[] = []
): SavingGoalComputedMeta {
    const scope = getGoalScope(goal, wallet, activeProfileId, sharingMembers);

    return {
        scope,
        scopeLabel: getGoalScopeLabel(scope),
        scopeDescription: getGoalScopeDescription(scope),
        isSharedGoal: scope !== 'personal',
        isSharedWalletGoal: scope === 'shared_wallet',
        isSharedDirectGoal: scope === 'shared_direct',
    };
}

export function getSharingActivityLabel(activity: GoalSharingActivity): string {
    switch (activity.action) {
        case 'permission_changed':
            return 'Izin diubah';
        case 'revoked':
            return 'Akses dicabut';
        case 'access_granted':
            return 'Akses diberikan';
        case 'shared':
        default:
            return 'Target dibagikan';
    }
}

export function getSharingActivityDescription(activity: GoalSharingActivity): string {
    const actor = activity.performed_by || 'Sistem';
    const recipient = activity.user_email;

    switch (activity.action) {
        case 'permission_changed':
            return `${actor} memperbarui izin untuk ${recipient}.`;
        case 'revoked':
            return `${actor} mencabut akses ${recipient}.`;
        case 'access_granted':
            return `${recipient} mendapatkan akses ke target ini.`;
        case 'shared':
        default:
            return `${actor} membagikan target ini ke ${recipient}.`;
    }
}

export function summarizeGoalContributors(logs: SavingLog[]): GoalContributorSummary[] {
    const totals = new Map<string, { totalAmount: number; count: number }>();

    for (const log of logs) {
        if (!Number.isFinite(log.amount) || log.amount <= 0) continue;
        const actorName = log.actor_name?.trim() || 'Kamu';
        const existing = totals.get(actorName);
        if (existing) {
            existing.totalAmount += log.amount;
            existing.count += 1;
        } else {
            totals.set(actorName, { totalAmount: log.amount, count: 1 });
        }
    }

    if (totals.size === 0) return [];

    const sorted = Array.from(totals.entries())
        .map(([actorName, stats]) => ({ actorName, ...stats }))
        .sort((a, b) => {
            if (b.totalAmount !== a.totalAmount) return b.totalAmount - a.totalAmount;
            if (b.count !== a.count) return b.count - a.count;
            return a.actorName.localeCompare(b.actorName);
        });

    const grandTotal = sorted.reduce((sum, item) => sum + item.totalAmount, 0);
    if (grandTotal <= 0) return [];

    // Largest remainder method agar persentase bulat selalu menjumlah tepat 100.
    const exacts = sorted.map((item) => (item.totalAmount / grandTotal) * 100);
    const floors = exacts.map((value) => Math.floor(value));
    let remaining = 100 - floors.reduce((sum, value) => sum + value, 0);

    const order = exacts
        .map((value, index) => ({ index, remainder: value - floors[index] }))
        .sort((a, b) => b.remainder - a.remainder || a.index - b.index);

    for (let i = 0; i < order.length && remaining > 0; i += 1) {
        floors[order[i].index] += 1;
        remaining -= 1;
    }

    return sorted.map((item, index) => ({
        actorName: item.actorName,
        totalAmount: item.totalAmount,
        count: item.count,
        percentage: floors[index],
    }));
}

function isGoalRole(value: unknown): value is GoalRole {
    return value === 'owner' || value === 'editor' || value === 'viewer';
}

export function resolveGoalRole(
    goal: Pick<SavingGoal, 'wallet_id' | 'profile_id' | 'is_shared'> & { role?: GoalRole },
    wallets: GoalRoleWallet[],
    currentUserEmail?: string | null,
    options?: ResolveGoalRoleOptions
): GoalRole {
    if (isGoalRole(goal.role)) {
        return goal.role;
    }

    const normalizedEmail = currentUserEmail?.trim().toLowerCase() || '';
    const wallet = goal.wallet_id ? wallets.find((item) => item.id === goal.wallet_id) : undefined;
    const activeProfileId = options?.activeProfileId ?? null;
    const sharingMembers = options?.sharingMembers ?? [];
    const walletMembers = options?.walletMembers ?? wallet?.members ?? [];

    if (normalizedEmail) {
        const directMember = sharingMembers.find(
            (member) => member.user_email.trim().toLowerCase() === normalizedEmail
        );
        if (directMember) {
            return directMember.permission_level === 'read_only' ? 'viewer' : 'editor';
        }

        const activeWalletMember = walletMembers.find(
            (member) =>
                member.user_email.trim().toLowerCase() === normalizedEmail &&
                (!member.status || member.status === 'active')
        );
        if (activeWalletMember && isGoalRole(activeWalletMember.role)) {
            return activeWalletMember.role;
        }
    }

    if (isGoalRole(wallet?.role)) {
        return wallet.role;
    }

    if (activeProfileId) {
        const isForeignWallet = hasWalletAccessFromOtherProfile(wallet, activeProfileId);
        const isForeignGoal = Boolean(goal.profile_id && goal.profile_id !== activeProfileId);

        if (isForeignGoal && !isForeignWallet) {
            return 'viewer';
        }
        if (isForeignWallet) {
            return 'editor';
        }
    }

    return 'owner';
}

export function getGoalRoleLabel(role: GoalRole): string {
    switch (role) {
        case 'owner':
            return 'Pemilik';
        case 'editor':
            return 'Editor';
        case 'viewer':
            return 'Hanya Lihat';
    }
}

export function canContributeToGoal(role: GoalRole): boolean {
    return role === 'owner' || role === 'editor';
}

export function canEditGoal(role: GoalRole): boolean {
    return role === 'owner' || role === 'editor';
}

export function canDeleteGoal(role: GoalRole): boolean {
    return role === 'owner';
}
