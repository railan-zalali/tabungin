// send-push-notification — Edge Function pengirim notifikasi push terotorisasi (P0-SEC-01)
//
// Dipanggil oleh klien terautentikasi (wajib header Authorization: Bearer <jwt>).
// Tidak menerima target bebas (tokens / emails / userIds arbitrer) agar tidak
// bisa disalahgunakan sebagai open push relay atau enumerasi pengguna.
//
// Target yang diizinkan:
//   1. walletId -> pemanggil diverifikasi sebagai pemilik atau anggota aktif
//      (`status = 'active'`) dompet tsb, lalu server mengambil token perangkat
//      anggota aktif lain (mengecualikan pemanggil).
//   2. userId === caller.id atau target dikosongkan -> notifikasi ke perangkat
//      pemanggil sendiri.
//
// Deploy:
//   npx supabase functions deploy send-push-notification --verify-jwt

import { createClient } from 'npm:@supabase/supabase-js@2';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH_SIZE = 100;

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

type SendRequest = {
    title?: unknown;
    body?: unknown;
    data?: Record<string, unknown>;
    walletId?: unknown;
    userId?: unknown;
    // Field legacy/terlarang — ditolak eksplisit dengan 403
    emails?: unknown;
    tokens?: unknown;
    userIds?: unknown;
};

type ExpoTicket =
    | { status: 'ok'; id: string }
    | { status: 'error'; message: string; details?: { error?: string }; id?: string };

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json',
            ...CORS_HEADERS,
        },
    });
}

function chunk<T>(items: T[], size: number): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
    return out;
}

function extractBearerToken(req: Request): string | null {
    const header = req.headers.get('Authorization') ?? req.headers.get('authorization');
    if (!header) return null;
    const match = header.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    return token ? token : null;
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

    let payload: SendRequest;
    try {
        payload = await req.json();
    } catch {
        return jsonResponse({ error: 'Body bukan JSON yang valid' }, 400);
    }

    const title = typeof payload?.title === 'string' ? payload.title.trim() : '';
    const body = typeof payload?.body === 'string' ? payload.body.trim() : '';
    if (!title || !body) {
        return jsonResponse({ error: 'title dan body wajib diisi' }, 400);
    }

    // Tolak target terbuka (open relay / enumerasi email) tanpa membocorkan eksistensi user.
    if (
        payload.tokens !== undefined ||
        payload.emails !== undefined ||
        payload.userIds !== undefined
    ) {
        return jsonResponse({ error: 'Target notifikasi tidak diizinkan' }, 403);
    }

    const walletId = typeof payload.walletId === 'string' ? payload.walletId.trim() : '';
    const targetUserId = typeof payload.userId === 'string' ? payload.userId.trim() : '';

    if (targetUserId && targetUserId !== caller.id) {
        return jsonResponse({ error: 'Target notifikasi tidak diizinkan' }, 403);
    }

    const tokens = new Set<string>();

    if (walletId) {
        const callerEmail = caller.email?.trim().toLowerCase() ?? '';

        const { data: wallet, error: walletError } = await supabaseAdmin
            .from('wallets')
            .select('id, profile_id')
            .eq('id', walletId)
            .maybeSingle();

        if (walletError) {
            console.error('[push] gagal membaca dompet:', walletError.message);
            return jsonResponse({ error: 'Gagal memverifikasi akses dompet' }, 500);
        }

        if (!wallet) {
            return jsonResponse({ error: 'Akses ditolak' }, 403);
        }

        let ownerUserId: string | null = null;
        if (wallet.profile_id) {
            const { data: ownerProfile, error: profileError } = await supabaseAdmin
                .from('profiles')
                .select('user_id')
                .eq('id', wallet.profile_id)
                .maybeSingle();

            if (profileError) {
                console.error('[push] gagal membaca profil pemilik:', profileError.message);
                return jsonResponse({ error: 'Gagal memverifikasi akses dompet' }, 500);
            }
            ownerUserId = (ownerProfile?.user_id as string | null) ?? null;
        }

        const { data: activeMembers, error: membersError } = await supabaseAdmin
            .from('wallet_members')
            .select('user_email')
            .eq('wallet_id', walletId)
            .eq('status', 'active');

        if (membersError) {
            console.error('[push] gagal membaca anggota dompet:', membersError.message);
            return jsonResponse({ error: 'Gagal memverifikasi akses dompet' }, 500);
        }

        const activeEmails = (activeMembers ?? [])
            .map((m) => String((m as { user_email?: string }).user_email ?? '').trim().toLowerCase())
            .filter(Boolean);

        const isOwner = ownerUserId !== null && ownerUserId === caller.id;
        const isActiveMember = callerEmail.length > 0 && activeEmails.includes(callerEmail);

        if (!isOwner && !isActiveMember) {
            return jsonResponse({ error: 'Akses ditolak' }, 403);
        }

        // Kumpulkan token anggota aktif lain (mengecualikan pemanggil).
        const recipientEmails = [...new Set(activeEmails.filter((email) => email !== callerEmail))];
        if (recipientEmails.length > 0) {
            const { data: memberDevices, error: rpcError } = await supabaseAdmin.rpc(
                'devices_for_emails',
                { p_emails: recipientEmails },
            );
            if (rpcError) {
                console.error('[push] devices_for_emails gagal:', rpcError.message);
                return jsonResponse({ error: 'Gagal mengambil perangkat penerima' }, 500);
            }
            for (const row of (memberDevices ?? []) as { user_id?: string; push_token?: string }[]) {
                if (row.push_token && row.user_id !== caller.id) {
                    tokens.add(row.push_token);
                }
            }
        }

        // Sertakan pemilik dompet jika bukan pemanggil (pemilik mungkin belum tercatat di wallet_members).
        if (ownerUserId && ownerUserId !== caller.id) {
            const { data: ownerDevices, error: ownerDevicesError } = await supabaseAdmin
                .from('user_devices')
                .select('push_token')
                .eq('user_id', ownerUserId);

            if (ownerDevicesError) {
                console.error('[push] query user_devices pemilik gagal:', ownerDevicesError.message);
                return jsonResponse({ error: 'Gagal mengambil perangkat penerima' }, 500);
            }
            for (const row of (ownerDevices ?? []) as { push_token?: string }[]) {
                if (row.push_token) tokens.add(row.push_token);
            }
        }
    } else {
        // Self-notification (target userId === caller.id atau target dikosongkan).
        const { data: selfDevices, error: selfDevicesError } = await supabaseAdmin
            .from('user_devices')
            .select('push_token')
            .eq('user_id', caller.id);

        if (selfDevicesError) {
            console.error('[push] query user_devices pemanggil gagal:', selfDevicesError.message);
            return jsonResponse({ error: 'Gagal mengambil perangkat penerima' }, 500);
        }
        for (const row of (selfDevices ?? []) as { push_token?: string }[]) {
            if (row.push_token) tokens.add(row.push_token);
        }
    }

    if (tokens.size === 0) {
        return jsonResponse({ sent: 0, reason: 'Tidak ada device yang menerima token' });
    }

    const message = {
        title,
        body,
        data: payload.data ?? {},
        sound: 'default' as const,
    };
    const tokenList = [...tokens];
    const messageBatches = chunk(tokenList, EXPO_BATCH_SIZE).map((batch) =>
        batch.map((to) => ({ to, ...message })),
    );

    const tickets: ExpoTicket[] = [];
    let transportError: string | null = null;

    for (const batch of messageBatches) {
        try {
            const res = await fetch(EXPO_PUSH_URL, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(batch),
            });
            const json = (await res.json()) as { data?: ExpoTicket[] | ExpoTicket };
            if (!res.ok) {
                transportError = `Expo menolak (${res.status}): ${JSON.stringify(json).slice(0, 300)}`;
                break;
            }
            const list = Array.isArray(json.data) ? json.data : json.data ? [json.data] : [];
            tickets.push(...list);
        } catch (err) {
            transportError = `Gagal menghubungi Expo Push API: ${String(err)}`;
            break;
        }
    }

    const deadTokens: string[] = [];
    for (const [index, ticket] of tickets.entries()) {
        if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') {
            const deadToken = messageBatches[Math.floor(index / EXPO_BATCH_SIZE)]?.[
                index % EXPO_BATCH_SIZE
            ]?.to;
            if (deadToken) deadTokens.push(deadToken);
        }
    }

    let removed = 0;
    if (deadTokens.length > 0) {
        const { error } = await supabaseAdmin
            .from('user_devices')
            .delete()
            .in('push_token', deadTokens);
        if (error) console.error('[push] gagal membuang token mati:', error.message);
        else removed = deadTokens.length;
    }

    const failed = tickets.filter((t) => t.status === 'error').length;
    const sent = tickets.filter((t) => t.status === 'ok').length;

    return jsonResponse({
        sent,
        failed,
        removedDeadTokens: removed,
        ...(transportError ? { transportError } : {}),
    });
});
