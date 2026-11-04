// useCommandSuggestions — saran awal command bar (PRD-v3 CMD-4).
//
// Aturan PRD: 3 contoh ketuk-untuk-isi hanya tampil terbatas — "mis. 3 sesi
// pertama". Implementasi: hitung sesi aplikasi (cold start) di mana saran
// pernah tampil; lewat 3 sesi, saran tidak muncul lagi.
//
// Sesi ditandai lewat AsyncStorage key `commandbar:suggestion-sessions`.
// Logika:
//   - On mount, baca counter. Counter < 3 → saran aktif sesi ini, dan
//     counter di-increment SEKALI per sesi (guard ref agar efek re-run tidak
//     dobel menambah).
//   - Counter >= 3 → saran tetap nonaktif selamanya.
// Gagal baca/tulis pun tidak boleh mematikan fitur (default tampil).
import { useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const SESSION_KEY = 'commandbar:suggestion-sessions';
export const MAX_SUGGESTION_SESSIONS = 3;

export function useCommandSuggestions(): boolean {
    const [enabled, setEnabled] = useState(false);
    const countedRef = useRef(false);

    useEffect(() => {
        if (countedRef.current) return;
        countedRef.current = true;
        let mounted = true;
        (async () => {
            try {
                const raw = await AsyncStorage.getItem(SESSION_KEY);
                const count = raw ? Number.parseInt(raw, 10) || 0 : 0;
                if (count >= MAX_SUGGESTION_SESSIONS) return;
                await AsyncStorage.setItem(SESSION_KEY, String(count + 1));
                if (mounted) setEnabled(true);
            } catch {
                // Storage gagal → tetap tampilkan (fail-open), fitur tidak
                // layak hangus gara-gara AsyncStorage.
                if (mounted) setEnabled(true);
            }
        })();
        return () => {
            mounted = false;
        };
    }, []);

    return enabled;
}

/** Reset counter sesi — khusus test / pengaturan latihan. */
export async function resetSuggestionSessions(): Promise<void> {
    try {
        await AsyncStorage.removeItem(SESSION_KEY);
    } catch {
        /* abaikan */
    }
}
