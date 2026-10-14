// Penyimpanan sesi lintas platform (keputusan web Q1 PRD §15).
//
// `expo-secure-store` tidak mendukung Web — impor langsung akan meledak saat
// bundle web. Modul ini memilih backend saat runtime:
//   - Native (Android/iOS): SecureStore (ter-enkripsi, perilaku lama).
//   - Web: AsyncStorage (localStorage). Catatan keamanan: sesi web TIDAK
//     ter-enkripsi di rest — setara cookie localStorage pada umumnya;
//     token sensitif tetap dipegang Supabase Auth (httpOnly-ish via lib).
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const isWeb = Platform.OS === 'web';

export async function sessionSetItem(key: string, value: string): Promise<void> {
    if (isWeb) {
        await AsyncStorage.setItem(key, value);
        return;
    }
    await SecureStore.setItemAsync(key, value);
}

export async function sessionGetItem(key: string): Promise<string | null> {
    if (isWeb) {
        return AsyncStorage.getItem(key);
    }
    return SecureStore.getItemAsync(key);
}

export async function sessionDeleteItem(key: string): Promise<void> {
    if (isWeb) {
        await AsyncStorage.removeItem(key);
        return;
    }
    await SecureStore.deleteItemAsync(key);
}
