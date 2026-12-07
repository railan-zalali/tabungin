import React from 'react';
import { act, render, fireEvent } from '@testing-library/react-native';
import * as Reanimated from 'react-native-reanimated';
import { Button } from '../../src/components/common/Button';
import { useThemeStore } from '../../src/store/useThemeStore';
import { HapticPattern } from '../../src/utils/hapticPatterns';

describe('Button', () => {
    afterEach(() => {
        act(() => {
            useThemeStore.setState({ hapticEnabled: true, reduceMotion: false });
        });
        jest.restoreAllMocks();
    });

    it('renders the label', () => {
        const { getByText } = render(<Button label="Simpan" onPress={() => {}} />);
        expect(getByText('Simpan')).toBeTruthy();
    });

    it('calls onPress when pressed', () => {
        const onPress = jest.fn();
        const { getByText } = render(<Button label="Simpan" onPress={onPress} />);
        fireEvent.press(getByText('Simpan'));
        expect(onPress).toHaveBeenCalledTimes(1);
    });

    it('does not call onPress when disabled', () => {
        const onPress = jest.fn();
        const { getByText } = render(<Button label="Simpan" onPress={onPress} disabled />);
        fireEvent.press(getByText('Simpan'));
        expect(onPress).not.toHaveBeenCalled();
    });

    it('does not call onPress when loading', () => {
        const onPress = jest.fn();
        // Saat loading, label tidak dirender (ganti ActivityIndicator) -> pakai label aksesibilitas
        const { getByLabelText } = render(<Button label="Simpan" onPress={onPress} loading />);
        fireEvent.press(getByLabelText('Simpan'));
        expect(onPress).not.toHaveBeenCalled();
    });

    it('passes accessibility hint through to the touchable', () => {
        const { getByLabelText } = render(
            <Button
                label="Simpan"
                onPress={() => {}}
                accessibilityHint="Menyimpan data transaksi"
            />,
        );
        expect(getByLabelText('Simpan').props.accessibilityHint).toBe('Menyimpan data transaksi');
    });

    it('exposes busy/disabled accessibility state when loading', () => {
        const { getByLabelText } = render(<Button label="Simpan" onPress={() => {}} loading />);
        expect(getByLabelText('Simpan').props.accessibilityState).toEqual({
            disabled: true,
            busy: true,
        });
    });

    it('respects hapticEnabled from theme store', () => {
        const tapSpy = jest.spyOn(HapticPattern, 'tap').mockImplementation(() => {});
        act(() => {
            useThemeStore.setState({ hapticEnabled: false });
        });

        const { getByText } = render(<Button label="Simpan" onPress={() => {}} />);
        fireEvent.press(getByText('Simpan'));
        expect(tapSpy).not.toHaveBeenCalled();

        act(() => {
            useThemeStore.setState({ hapticEnabled: true });
        });
        fireEvent.press(getByText('Simpan'));
        expect(tapSpy).toHaveBeenCalledTimes(1);
    });

    it('skips spring press animation when reduced motion is enabled', () => {
        const springSpy = jest.spyOn(Reanimated, 'withSpring');
        act(() => {
            useThemeStore.setState({ reduceMotion: true });
        });

        const { getByLabelText } = render(<Button label="Simpan" onPress={() => {}} />);
        fireEvent(getByLabelText('Simpan'), 'pressIn');
        fireEvent(getByLabelText('Simpan'), 'pressOut');

        expect(springSpy).not.toHaveBeenCalled();
    });

    it('matches snapshot for primary variant', () => {
        const tree = render(<Button label="Lanjut" onPress={() => {}} />).toJSON();
        expect(tree).toMatchSnapshot();
    });
});
