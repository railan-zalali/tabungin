// Unit test sessionStorage — backend sesi lintas platform (Q1 §15).
//
// Di jest (native), backend-nya SecureStore yang sudah di-mock di setup.
import { sessionSetItem, sessionGetItem, sessionDeleteItem } from '../../src/lib/sessionStorage';
import * as SecureStore from 'expo-secure-store';

describe('sessionStorage (native)', () => {
    it('set/get/delete terus ke SecureStore', async () => {
        await sessionSetItem('k', '{"a":1}');
        expect(SecureStore.setItemAsync).toHaveBeenCalledWith('k', '{"a":1}');

        (SecureStore.getItemAsync as jest.Mock).mockResolvedValueOnce('{"a":1}');
        await expect(sessionGetItem('k')).resolves.toBe('{"a":1}');

        await sessionDeleteItem('k');
        expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('k');
    });
});
