// delete-account — Edge Function penghapusan akun aman (P0-SEC-03)
//
// Memverifikasi JWT pemanggil lalu:
//   1. Melepas keanggotaan pemanggil di shared wallet milik orang lain
//      TANPA menghapus dompet/transaksi/anggaran/target milik kolaborator.
//   2. Menghapus objek Storage milik pemanggil (`tabungin-receipts`).
//   3. Menghapus seluruh tabel pribadi milik pemanggil dalam urutan aman FK.
//   4. Menghapus akun dari `auth.users` via `supabaseAdmin.auth.admin.deleteUser`.
//
// Deploy:
//   npx supabase functions deploy delete-account --verify-jwt

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const RECEIPTS_BUCKET = 'tabungin-receipts';

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json',
            ...CORS_HEADERS,
        },
    });
}

function extractBearerToken(req: Request): string | null {
    const header = req.headers.get('Authorization') ?? req.headers.get('authorization');
    if (!header) return null;
    const match = header.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    return token ? token : null;
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false;
    return (
        error.code === 'PGRST205' ||
        error.code === '42P01' ||
        String(error.message ?? '').includes('schema cache')
    );
}

function assertNoError(
    step: string,
    error: { code?: string; message?: string } | null,
    optional = false,
): void {
    if (!error) return;
    if (optional && isMissingTableError(error)) return;
    throw new Error(`[delete-account] ${step} gagal: ${error.message ?? error.code}`);
}

async function listStoragePathsRecursive(
    supabaseAdmin: SupabaseClient,
    prefix: string,
): Promise<string[]> {
    const paths: string[] = [];
    const { data, error } = await supabaseAdmin.storage
        .from(RECEIPTS_BUCKET)
        .list(prefix, { limit: 1000 });

    if (error || !data) return paths;

    for (const item of data) {
        if (!item.name) continue;
        const fullPath = `${prefix}/${item.name}`;
        // Folder di Supabase Storage tidak memiliki `id` / `metadata`.
        if (item.id === null || item.metadata === null) {
            const nested = await listStoragePathsRecursive(supabaseAdmin, fullPath);
            paths.push(...nested);
        } else {
            paths.push(fullPath);
        }
    }
    return paths;
}

Deno.serve(async (req) => {
    if (req.method === 'OPTIONS') {
        return new Response('ok', { status: 200, headers: CORS_HEADERS });
    }
    if (req.method !== 'POST') {
        return jsonResponse({ error: 'Method tidak diizinkan' }, 405);
    }

    const token = extractBearerToken(req);
    if (!token) {
        return jsonResponse({ error: 'Autentikasi diperlukan' }, 401);
    }

    const supabaseAdmin = createClient(
        Deno.env.get('SUPABASE_URL')!,
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const {
        data: { user: caller },
        error: authError,
    } = await supabaseAdmin.auth.getUser(token);

    if (authError || !caller) {
        return jsonResponse({ error: 'Token autentikasi tidak valid' }, 401);
    }

    const userId = caller.id;
    const callerEmail = caller.email?.trim().toLowerCase() ?? null;

    try {
        // 1. Kumpulkan seluruh profile_id & wallet_id milik pemanggil sendiri.
        const { data: profiles, error: profilesError } = await supabaseAdmin
            .from('profiles')
            .select('id')
            .eq('user_id', userId);
        assertNoError('select profiles', profilesError);

        const profileIds = (profiles ?? []).map((p) => String(p.id));

        let ownedWalletIds: string[] = [];
        if (profileIds.length > 0) {
            const { data: wallets, error: walletsError } = await supabaseAdmin
                .from('wallets')
                .select('id')
                .in('profile_id', profileIds);
            assertNoError('select owned wallets', walletsError);
            ownedWalletIds = (wallets ?? []).map((w) => String(w.id));
        }

        // 2. Lepas keanggotaan pemanggil di shared wallet milik orang lain (tanpa menyentuh data kolaborator).
        if (callerEmail) {
            const { error: memberError } = await supabaseAdmin
                .from('wallet_members')
                .delete()
                .ilike('user_email', callerEmail);
            assertNoError('delete caller wallet_members', memberError);

            const { error: sharedGoalsError } = await supabaseAdmin
                .from('wallet_goals_shared')
                .delete()
                .ilike('user_email', callerEmail);
            assertNoError('delete caller wallet_goals_shared', sharedGoalsError, true);
        }

        // 3. Lindungi data yang pernah ditulis pemanggil ke shared wallet milik kolaborator:
        //    lepaskan referensi `profile_id` agar penghapusan `profiles` tidak menghapus/memutus
        //    transaksi/anggaran/target/utang pada dompet milik orang lain.
        if (profileIds.length > 0) {
            const sharedTables = ['transactions', 'budgets', 'saving_goals', 'debts'] as const;
            for (const table of sharedTables) {
                let query = supabaseAdmin
                    .from(table)
                    .update({ profile_id: null })
                    .in('profile_id', profileIds)
                    .not('wallet_id', 'is', null);

                if (ownedWalletIds.length > 0) {
                    const idList = `(${ownedWalletIds.map((id) => `"${id}"`).join(',')})`;
                    query = query.not('wallet_id', 'in', idList);
                }

                const { error } = await query;
                assertNoError(`detach shared ${table}`, error, table === 'debts');
            }
        }

        // 4. Hapus objek Storage milik pemanggil di bucket `tabungin-receipts` (best-effort).
        if (profileIds.length > 0) {
            const storagePaths = new Set<string>();
            const { data: receipts, error: receiptsSelectError } = await supabaseAdmin
                .from('receipts')
                .select('image_uri_remote')
                .in('profile_id', profileIds);

            if (!receiptsSelectError && receipts) {
                for (const r of receipts as { image_uri_remote?: string | null }[]) {
                    if (r.image_uri_remote) storagePaths.add(r.image_uri_remote);
                }
            }

            for (const profileId of profileIds) {
                const listed = await listStoragePathsRecursive(supabaseAdmin, profileId);
                for (const p of listed) storagePaths.add(p);
            }

            const pathList = [...storagePaths];
            for (let i = 0; i < pathList.length; i += 100) {
                const batch = pathList.slice(i, i + 100);
                const { error: storageError } = await supabaseAdmin.storage
                    .from(RECEIPTS_BUCKET)
                    .remove(batch);
                if (storageError) {
                    console.warn('[delete-account] gagal menghapus batch storage:', storageError.message);
                }
            }
        }

        // 5. Hapus tabel pribadi berbasis user_id.
        const userScopedTables = [
            { name: 'user_devices', optional: true },
            { name: 'notifications', optional: true },
            { name: 'recurring_transactions', optional: true },
            { name: 'transaction_categories', optional: true },
        ] as const;

        for (const table of userScopedTables) {
            const { error } = await supabaseAdmin.from(table.name).delete().eq('user_id', userId);
            assertNoError(`delete ${table.name}`, error, table.optional);
        }

        // 6. Hapus utang pribadi & pembayaran terkait (kecuali yang menempel di shared wallet orang lain).
        const { data: userDebts, error: debtsSelectError } = await supabaseAdmin
            .from('debts')
            .select('id, wallet_id')
            .eq('user_id', userId);

        if (!isMissingTableError(debtsSelectError)) {
            assertNoError('select user debts', debtsSelectError, true);
            const deletableDebtIds = (userDebts ?? [])
                .filter(
                    (d) =>
                        !d.wallet_id ||
                        ownedWalletIds.includes(String(d.wallet_id)),
                )
                .map((d) => String(d.id));

            if (deletableDebtIds.length > 0) {
                const { error: paymentsError } = await supabaseAdmin
                    .from('debt_payments')
                    .delete()
                    .in('debt_id', deletableDebtIds);
                assertNoError('delete debt_payments', paymentsError, true);

                const { error: debtsDeleteError } = await supabaseAdmin
                    .from('debts')
                    .delete()
                    .in('id', deletableDebtIds);
                assertNoError('delete debts', debtsDeleteError, true);
            }
        }

        // 7. Hapus metadata struk milik pemanggil.
        if (profileIds.length > 0) {
            const { error: receiptsDeleteError } = await supabaseAdmin
                .from('receipts')
                .delete()
                .in('profile_id', profileIds);
            assertNoError('delete receipts', receiptsDeleteError, true);
        }

        // 8. Hapus data milik dompet yang dimiliki pemanggil + data pribadi tanpa wallet_id.
        if (ownedWalletIds.length > 0) {
            const { error: activityError } = await supabaseAdmin
                .from('sharing_activity_log')
                .delete()
                .in('wallet_id', ownedWalletIds);
            assertNoError('delete sharing_activity_log', activityError, true);

            const { error: sharedByWalletError } = await supabaseAdmin
                .from('wallet_goals_shared')
                .delete()
                .in('wallet_id', ownedWalletIds);
            assertNoError('delete wallet_goals_shared by wallet', sharedByWalletError, true);

            const { error: membersByWalletError } = await supabaseAdmin
                .from('wallet_members')
                .delete()
                .in('wallet_id', ownedWalletIds);
            assertNoError('delete wallet_members by wallet', membersByWalletError);
        }

        // Kumpulkan saving_goals milik pemanggil (di dompet milik sendiri atau tanpa dompet).
        const ownedGoalIds = new Set<string>();
        if (ownedWalletIds.length > 0) {
            const { data: walletGoals, error } = await supabaseAdmin
                .from('saving_goals')
                .select('id')
                .in('wallet_id', ownedWalletIds);
            assertNoError('select wallet saving_goals', error);
            for (const g of walletGoals ?? []) ownedGoalIds.add(String(g.id));
        }
        if (profileIds.length > 0) {
            const { data: personalGoals, error } = await supabaseAdmin
                .from('saving_goals')
                .select('id')
                .in('profile_id', profileIds)
                .is('wallet_id', null);
            assertNoError('select personal saving_goals', error);
            for (const g of personalGoals ?? []) ownedGoalIds.add(String(g.id));
        }

        const goalIdList = [...ownedGoalIds];
        if (goalIdList.length > 0) {
            const { error: logsError } = await supabaseAdmin
                .from('saving_logs')
                .delete()
                .in('goal_id', goalIdList);
            assertNoError('delete saving_logs', logsError);

            const { error: goalsError } = await supabaseAdmin
                .from('saving_goals')
                .delete()
                .in('id', goalIdList);
            assertNoError('delete saving_goals', goalsError);
        }

        if (ownedWalletIds.length > 0) {
            const { error: txWalletErr } = await supabaseAdmin
                .from('transactions')
                .delete()
                .in('wallet_id', ownedWalletIds);
            assertNoError('delete wallet transactions', txWalletErr);

            const { error: budgetWalletErr } = await supabaseAdmin
                .from('budgets')
                .delete()
                .in('wallet_id', ownedWalletIds);
            assertNoError('delete wallet budgets', budgetWalletErr);

            const { error: walletDeleteErr } = await supabaseAdmin
                .from('wallets')
                .delete()
                .in('id', ownedWalletIds);
            assertNoError('delete owned wallets', walletDeleteErr);
        }

        if (profileIds.length > 0) {
            const { error: txPersonalErr } = await supabaseAdmin
                .from('transactions')
                .delete()
                .in('profile_id', profileIds)
                .is('wallet_id', null);
            assertNoError('delete personal transactions', txPersonalErr);

            const { error: budgetPersonalErr } = await supabaseAdmin
                .from('budgets')
                .delete()
                .in('profile_id', profileIds)
                .is('wallet_id', null);
            assertNoError('delete personal budgets', budgetPersonalErr);

            const { error: profilesDeleteErr } = await supabaseAdmin
                .from('profiles')
                .delete()
                .eq('user_id', userId);
            assertNoError('delete profiles', profilesDeleteErr);
        }

        // 9. Hapus akun dari auth.users.
        const { error: deleteUserError } = await supabaseAdmin.auth.admin.deleteUser(userId);
        if (deleteUserError) {
            throw new Error(`deleteUser gagal: ${deleteUserError.message}`);
        }

        return jsonResponse({ deleted: true });
    } catch (error) {
        console.error('[delete-account] error:', error);
        return jsonResponse(
            {
                error:
                    error instanceof Error
                        ? error.message
                        : 'Gagal menghapus akun secara lengkap',
            },
            500,
        );
    }
});
