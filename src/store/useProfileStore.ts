import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fetchProfiles, insertProfile, type Profile } from '../database/profileQueries';
import { useWalletStore } from './useWalletStore';
import { useTransactionStore } from './useTransactionStore';
import { useSavingStore } from './useSavingStore';

interface ProfileState {
    profiles: Profile[];
    activeProfileId: string | null;
    isLoading: boolean;
    /** True selama store dependen dimuat ulang setelah ganti profil. */
    isSwitchingProfile: boolean;

    loadProfiles: () => Promise<void>;
    setActiveProfile: (id: string) => void;
    addProfile: (name: string, icon?: string, color?: string) => Promise<void>;
    switchProfile: (profileId: string) => Promise<void>;
}

/**
 * Muat ulang semua store yang bergantung pada profil aktif.
 * Dipanggil oleh switchProfile DAN addProfile (addProfile juga mengaktifkan
 * profil baru, jadi pemanggilnya tidak bisa leveraging switchProfile —
 * early-return "same id" akan melewati reload).
 */
async function reloadDependentStores() {
    // Static import (bukan dynamic import()) — pemakaian tetap lazy
    // di dalam fungsi, jadi aman terhadap circular dependency dan
    // tidak bergantung pada transform dynamic import.
    try {
        await Promise.all([
            useWalletStore.getState().loadWallets(),
            useTransactionStore.getState().loadTransactions(),
            useTransactionStore.getState().loadRecent(),
            useTransactionStore.getState().refreshSummary(),
            useSavingStore.getState().loadGoals(),
        ]);
    } catch (error) {
        console.error('Failed to reload stores after profile switch:', error);
    }
}

export const useProfileStore = create<ProfileState>()(
    persist(
        (set, get) => ({
            profiles: [],
            activeProfileId: null,
            isLoading: false,
            isSwitchingProfile: false,

            loadProfiles: async () => {
                set({ isLoading: true });
                try {
                    const profiles = await fetchProfiles();
                    set({ profiles });
                    
                    // Jika belum ada activeProfileId atau ID tidak valid, set ke yang pertama
                    const currentId = get().activeProfileId;
                    if (!currentId || !profiles.find(p => p.id === currentId)) {
                        if (profiles.length > 0) {
                            set({ activeProfileId: profiles[0].id });
                        }
                    }
                } catch (error) {
                    console.error('Failed to load profiles:', error);
                } finally {
                    set({ isLoading: false });
                }
            },

            setActiveProfile: (id) => {
                set({ activeProfileId: id });
            },

            addProfile: async (name, icon, color) => {
                set({ isLoading: true });
                try {
                    const newProfile = await insertProfile(name, icon, color);
                    await get().loadProfiles();
                    set({ activeProfileId: newProfile.id }); // Auto switch to new profile
                    await reloadDependentStores();
                } catch (error) {
                    console.error('Failed to add profile:', error);
                    throw error;
                } finally {
                    set({ isLoading: false });
                }
            },

            switchProfile: async (profileId) => {
                const currentId = get().activeProfileId;
                if (currentId === profileId) return;

                set({ activeProfileId: profileId, isSwitchingProfile: true });
                try {
                    await reloadDependentStores();
                } finally {
                    set({ isSwitchingProfile: false });
                }
            },
        }),
        {
            name: 'profile-storage',
            storage: createJSONStorage(() => AsyncStorage),
            partialize: (state) => ({ activeProfileId: state.activeProfileId }), // Hanya persist ID aktif
        }
    )
);
