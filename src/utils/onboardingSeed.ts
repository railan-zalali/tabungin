// Seeding dari jawaban onboarding (Konsep C §C.1.1).
//
// Efeknya sengaja dibuat gagal-diam: Onboarding hanyalah pemoles rasa
// "ini app saya", bukan data kritis. Kalau seeding gagal, user tetap jalan
// dengan akun kosong yang bisa diisi sendiri.
import { useProfileStore } from '../store/useProfileStore';
import { useSavingStore } from '../store/useSavingStore';
import type { OnboardingPreferences } from '../types/navigation';

export async function seedFromOnboarding(
    userName: string,
    preferences?: OnboardingPreferences,
): Promise<void> {
    if (!preferences) return;

    const profileStore = useProfileStore.getState();
    const existing = profileStore.profiles[0];
    const name = existing?.name || userName || 'Profil Saya';

    // Profil default dibuat kalau belum ada (warna hasil pilihan onboarding).
    if (!existing) {
        await profileStore.addProfile(name, 'account', preferences.color);
    }

    if (preferences.goalName && preferences.goalAmount > 0) {
        const now = Date.now();
        await useSavingStore.getState().addGoal({
            name: preferences.goalName,
            target_amount: preferences.goalAmount,
            current_amount: 0,
            emoji: '🎯',
            photo_uri: null,
            saving_per_period: Math.max(Math.round(preferences.goalAmount / 12), 1),
            period_type: 'monthly',
            color: preferences.color,
            start_date: now,
            estimated_date: now + 90 * 86_400_000,
            is_completed: false,
            reminder_enabled: false,
            reminder_time: null,
        });
    }
}