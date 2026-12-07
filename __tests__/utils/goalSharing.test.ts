import {
    getGoalScope,
    getGoalScopeLabel,
    getGoalScopeDescription,
    getGoalComputedMeta,
    getSharingActivityLabel,
    getSharingActivityDescription,
    summarizeGoalContributors,
    resolveGoalRole,
    getGoalRoleLabel,
    canContributeToGoal,
    canEditGoal,
    canDeleteGoal,
    type GoalRoleWallet,
} from '../../src/utils/goalSharing';
import type { SavingGoal, SavingLog, GoalSharingMember, GoalSharingActivity } from '../../src/types/saving';
import type { Wallet } from '../../src/database/walletQueries';

const personalGoal = { id: 'g1', profile_id: 'p1', wallet_id: null } as unknown as SavingGoal;
const walletGoal = { id: 'g2', profile_id: 'p1', wallet_id: 'w1' } as unknown as SavingGoal;
const ownWallet = { id: 'w1', profile_id: 'p1' } as unknown as Wallet;
const foreignWallet = { id: 'w1', profile_id: 'p2' } as unknown as Wallet;

describe('getGoalScope', () => {
    it('returns personal for own goal without wallet sharing', () => {
        expect(getGoalScope(personalGoal, undefined, 'p1')).toBe('personal');
    });

    it('returns shared_direct when sharing members exist', () => {
        const members = [{ user_email: 'x@y.z' }] as GoalSharingMember[];
        expect(getGoalScope(personalGoal, undefined, 'p1', members)).toBe('shared_direct');
    });

    it('returns shared_direct when goal belongs to another profile', () => {
        expect(getGoalScope({ ...personalGoal, profile_id: 'p2' }, undefined, 'p1')).toBe(
            'shared_direct',
        );
    });

    it('returns shared_wallet when wallet belongs to another profile', () => {
        expect(getGoalScope(walletGoal, foreignWallet, 'p1')).toBe('shared_wallet');
    });

    it('returns personal when goal is another profile but wallet is foreign too', () => {
        // wallet foreign menang (shared_wallet) karena !hasWalletAccess guard
        const goal = { ...personalGoal, profile_id: 'p2', wallet_id: 'w1' } as SavingGoal;
        expect(getGoalScope(goal, foreignWallet, 'p1')).toBe('shared_wallet');
    });

    it('returns personal for own goal with own wallet', () => {
        expect(getGoalScope(walletGoal, ownWallet, 'p1')).toBe('personal');
    });
});

describe('getGoalScopeLabel / Description', () => {
    it('labels shared wallet', () => {
        expect(getGoalScopeLabel('shared_wallet')).toBe('Dompet Bersama');
        expect(getGoalScopeDescription('shared_wallet')).toContain('dompet bersama');
    });

    it('labels shared direct', () => {
        expect(getGoalScopeLabel('shared_direct')).toBe('Shared to You');
        expect(getGoalScopeDescription('shared_direct')).toContain('dibagikan langsung');
    });

    it('defaults to personal', () => {
        expect(getGoalScopeLabel('personal')).toBe('Pribadi');
        expect(getGoalScopeLabel('unknown' as never)).toBe('Pribadi');
        expect(getGoalScopeDescription('personal')).toContain('personal');
        expect(getGoalScopeDescription('unknown' as never)).toContain('personal');
    });
});

describe('getGoalComputedMeta', () => {
    it('computes meta flags for personal goal', () => {
        const meta = getGoalComputedMeta(personalGoal, undefined, 'p1');
        expect(meta.scope).toBe('personal');
        expect(meta.isSharedGoal).toBe(false);
        expect(meta.isSharedWalletGoal).toBe(false);
        expect(meta.isSharedDirectGoal).toBe(false);
        expect(meta.scopeLabel).toBe('Pribadi');
    });

    it('computes meta flags for shared wallet goal', () => {
        const meta = getGoalComputedMeta(walletGoal, foreignWallet, 'p1');
        expect(meta.isSharedGoal).toBe(true);
        expect(meta.isSharedWalletGoal).toBe(true);
        expect(meta.isSharedDirectGoal).toBe(false);
    });

    it('computes meta flags for shared direct goal', () => {
        const members = [{ user_email: 'x@y.z' }] as GoalSharingMember[];
        const meta = getGoalComputedMeta(personalGoal, undefined, 'p1', members);
        expect(meta.isSharedGoal).toBe(true);
        expect(meta.isSharedDirectGoal).toBe(true);
    });
});

describe('getSharingActivityLabel / Description', () => {
    const base = {
        action: 'shared',
        performed_by: 'Andi',
        user_email: 'budi@mail.com',
    } as GoalSharingActivity;

    it('labels each action type', () => {
        expect(getSharingActivityLabel({ ...base, action: 'shared' })).toBe('Target dibagikan');
        expect(getSharingActivityLabel({ ...base, action: 'permission_changed' })).toBe(
            'Izin diubah',
        );
        expect(getSharingActivityLabel({ ...base, action: 'revoked' })).toBe('Akses dicabut');
        expect(getSharingActivityLabel({ ...base, action: 'access_granted' })).toBe(
            'Akses diberikan',
        );
        expect(getSharingActivityLabel({ ...base, action: 'other' as never })).toBe(
            'Target dibagikan',
        );
    });

    it('describes each action type with actor and recipient', () => {
        expect(getSharingActivityDescription({ ...base, action: 'shared' })).toBe(
            'Andi membagikan target ini ke budi@mail.com.',
        );
        expect(getSharingActivityDescription({ ...base, action: 'permission_changed' })).toBe(
            'Andi memperbarui izin untuk budi@mail.com.',
        );
        expect(getSharingActivityDescription({ ...base, action: 'revoked' })).toBe(
            'Andi mencabut akses budi@mail.com.',
        );
        expect(getSharingActivityDescription({ ...base, action: 'access_granted' })).toBe(
            'budi@mail.com mendapatkan akses ke target ini.',
        );
    });

    it('falls back to Sistem when no actor', () => {
        const result = getSharingActivityDescription({
            ...base,
            performed_by: undefined,
        } as unknown as GoalSharingActivity);
        expect(result).toContain('Sistem');
    });
});

describe('summarizeGoalContributors', () => {
    const makeLog = (overrides: Partial<SavingLog>): SavingLog => ({
        id: 'l1',
        goal_id: 'g1',
        amount: 100000,
        note: null,
        actor_name: 'Andi',
        date: 1,
        created_at: 1,
        ...overrides,
    });

    it('returns empty list when there are no positive deposits', () => {
        expect(summarizeGoalContributors([])).toEqual([]);
        expect(
            summarizeGoalContributors([
                makeLog({ id: 'l1', amount: -50000, actor_name: 'Andi' }),
                makeLog({ id: 'l2', amount: 0, actor_name: 'Budi' }),
            ]),
        ).toEqual([]);
    });

    it('aggregates multiple contributors, ignores withdrawals, sorts descending, and sums percentages cleanly', () => {
        const summary = summarizeGoalContributors([
            makeLog({ id: 'l1', amount: 200000, actor_name: 'Budi' }),
            makeLog({ id: 'l2', amount: 500000, actor_name: 'Andi' }),
            makeLog({ id: 'l3', amount: -100000, actor_name: 'Andi' }),
            makeLog({ id: 'l4', amount: 300000, actor_name: 'Budi' }),
            makeLog({ id: 'l5', amount: 250000, actor_name: 'Andi' }),
        ]);

        expect(summary).toEqual([
            { actorName: 'Andi', totalAmount: 750000, count: 2, percentage: 60 },
            { actorName: 'Budi', totalAmount: 500000, count: 2, percentage: 40 },
        ]);
        expect(summary.reduce((sum, item) => sum + item.percentage, 0)).toBe(100);
    });

    it('falls back to Kamu when actor_name is missing or blank', () => {
        const summary = summarizeGoalContributors([
            makeLog({ id: 'l1', amount: 100000, actor_name: null }),
            makeLog({ id: 'l2', amount: 150000, actor_name: '   ' }),
            makeLog({ id: 'l3', amount: 250000, actor_name: undefined }),
        ]);

        expect(summary).toEqual([
            { actorName: 'Kamu', totalAmount: 500000, count: 3, percentage: 100 },
        ]);
    });

    it('distributes rounded percentages cleanly to total 100 for uneven splits', () => {
        const summary = summarizeGoalContributors([
            makeLog({ id: 'l1', amount: 100000, actor_name: 'Andi' }),
            makeLog({ id: 'l2', amount: 100000, actor_name: 'Budi' }),
            makeLog({ id: 'l3', amount: 100000, actor_name: 'Citra' }),
        ]);

        expect(summary).toHaveLength(3);
        expect(summary.reduce((sum, item) => sum + item.percentage, 0)).toBe(100);
        expect(summary.map((item) => item.percentage)).toEqual([34, 33, 33]);
    });
});

describe('resolveGoalRole & permission helpers', () => {
    it('resolves owner for personal goal and own wallet', () => {
        expect(resolveGoalRole(personalGoal, [ownWallet], 'owner@mail.com')).toBe('owner');
        expect(resolveGoalRole(walletGoal, [ownWallet], 'owner@mail.com')).toBe('owner');
    });

    it('resolves owner, editor, and viewer from wallet members (case-insensitive, active only)', () => {
        const sharedWallet = {
            ...ownWallet,
            members: [
                { user_email: 'owner@mail.com', role: 'owner' as const, status: 'active' as const },
                { user_email: 'editor@mail.com', role: 'editor' as const, status: 'active' as const },
                { user_email: 'viewer@mail.com', role: 'viewer' as const, status: 'active' as const },
                { user_email: 'pending@mail.com', role: 'viewer' as const, status: 'pending' as const },
            ],
        } as GoalRoleWallet;

        expect(resolveGoalRole(walletGoal, [sharedWallet], 'OWNER@mail.com')).toBe('owner');
        expect(resolveGoalRole(walletGoal, [sharedWallet], 'editor@mail.com')).toBe('editor');
        expect(resolveGoalRole(walletGoal, [sharedWallet], 'viewer@mail.com')).toBe('viewer');
        expect(resolveGoalRole(walletGoal, [sharedWallet], 'pending@mail.com')).toBe('owner');
    });

    it('resolves role from explicit wallet.role fallback', () => {
        expect(
            resolveGoalRole(walletGoal, [{ ...ownWallet, role: 'viewer' } as GoalRoleWallet], 'u@mail.com'),
        ).toBe('viewer');
        expect(
            resolveGoalRole(walletGoal, [{ ...ownWallet, role: 'editor' } as GoalRoleWallet], 'u@mail.com'),
        ).toBe('editor');
        expect(
            resolveGoalRole(walletGoal, [{ ...ownWallet, role: 'owner' } as GoalRoleWallet], 'u@mail.com'),
        ).toBe('owner');
    });

    it('resolves role from direct sharingMembers permission_level', () => {
        const members: GoalSharingMember[] = [
            { user_email: 'viewer@mail.com', shared_by: 'o', shared_at: 1, permission_level: 'read_only' },
            { user_email: 'editor@mail.com', shared_by: 'o', shared_at: 1, permission_level: 'read_write' },
            { user_email: 'admin@mail.com', shared_by: 'o', shared_at: 1, permission_level: 'admin' },
        ];

        expect(resolveGoalRole(personalGoal, [], 'viewer@mail.com', { sharingMembers: members })).toBe('viewer');
        expect(resolveGoalRole(personalGoal, [], 'editor@mail.com', { sharingMembers: members })).toBe('editor');
        expect(resolveGoalRole(personalGoal, [], 'admin@mail.com', { sharingMembers: members })).toBe('editor');
        expect(resolveGoalRole(personalGoal, [], 'owner@mail.com', { sharingMembers: members })).toBe('owner');
    });

    it('returns localized labels and enforces owner/editor/viewer permissions', () => {
        expect(getGoalRoleLabel('owner')).toBe('Pemilik');
        expect(getGoalRoleLabel('editor')).toBe('Editor');
        expect(getGoalRoleLabel('viewer')).toBe('Hanya Lihat');

        expect(canContributeToGoal('owner')).toBe(true);
        expect(canEditGoal('owner')).toBe(true);
        expect(canDeleteGoal('owner')).toBe(true);

        expect(canContributeToGoal('editor')).toBe(true);
        expect(canEditGoal('editor')).toBe(true);
        expect(canDeleteGoal('editor')).toBe(false);

        expect(canContributeToGoal('viewer')).toBe(false);
        expect(canEditGoal('viewer')).toBe(false);
        expect(canDeleteGoal('viewer')).toBe(false);
    });
});
