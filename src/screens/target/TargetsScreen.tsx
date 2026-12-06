import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { AppScreenHeader } from '../../components/common/AppScreenHeader';
import { ContextHeaderButton } from '../../components/common/ContextHeaderButton';
import { ScreenShell } from '../../components/common/ScreenShell';
import { SegmentedControl } from '../../components/common/SegmentedControl';
import { SavingListScreen } from '../saving/SavingListScreen';
import { DebtListScreen } from '../debt/DebtListScreen';
import { BudgetScreen } from '../budget/BudgetScreen';
import { MotionTokens, useReducedMotion } from '../../motion';
import type { TargetNavigationProp, TargetStackParamList } from '../../types/navigation';

/**
 * Tab Target — satu pintu untuk tiga domain yang sebelumnya tersebar
 * (PRD §10.5 TGT-1, dan temuan U1/U3: fitur "tabung" tidak punya tab sendiri
 * sementara anggaran justru hidup di Setelan).
 *
 * Segmen: Tabungan · Utang & Piutang · Anggaran.
 *
 * Ketiga daftar dirender dalam mode `embedded`: header dan shell Provided oleh
 * layar ini, sehingga tidak ada dua header bertumpuk.
 */
type TargetSegment = 'savings' | 'debts' | 'budget';

const SEGMENTS: { id: TargetSegment; label: string }[] = [
    { id: 'savings', label: 'Tabungan' },
    { id: 'debts', label: 'Utang & Piutang' },
    { id: 'budget', label: 'Anggaran' },
];

export function TargetsScreen() {
    const navigation = useNavigation<TargetNavigationProp<'TargetHub'>>();
    const route = useRoute<RouteProp<TargetStackParamList, 'TargetHub'>>();
    const reducedMotion = useReducedMotion();
    const [segment, setSegment] = useState<TargetSegment>(route.params?.initialSegment ?? 'savings');
    // Sinyal untuk membuka form budget (lihat `BudgetScreen.createSignal`).
    const [budgetCreateSignal, setBudgetCreateSignal] = useState(0);

    useEffect(() => {
        if (route.params?.initialSegment) {
            setSegment(route.params.initialSegment);
        }
    }, [route.params?.initialSegment]);

    const transition = reducedMotion
        ? FadeIn.duration(120)
        : FadeIn.duration(MotionTokens.duration.fast);

    // Mode sematan menyembunyikan header tiap daftar — termasuk tombol
    // "buat"-nya. Karena itu aksi membuat harus disediakan oleh host; tanpa
    // ini "Buat target" / "Catat utang" / "Buat budget" jadi tak terjangkau.
    const rightAction =
        segment === 'savings'
            ? {
                  icon: 'plus',
                  label: 'Buat target',
                  onPress: () => navigation.navigate('AddSavingGoal'),
              }
            : segment === 'debts'
              ? {
                    icon: 'plus',
                    label: 'Catat utang',
                    onPress: () => navigation.navigate('AddDebt'),
                }
              : {
                    icon: 'plus',
                    label: 'Buat budget baru',
                    onPress: () => setBudgetCreateSignal((n) => n + 1),
                };

    return (
        <ScreenShell topInset={false} bottomInset surfaceVariant="alt">
            <AppScreenHeader
                title="Target"
                subtitle="Tabungan, utang-piutang, dan anggaran dalam satu tempat."
                variant="transparent"
                rightSlot={<ContextHeaderButton />}
                rightAction={rightAction}
            />

            <View style={[styles.segmentBlock, { paddingHorizontal: 20 }]}>
                <SegmentedControl
                    value={segment}
                    onChange={setSegment}
                    scrollable
                    options={SEGMENTS.map((item) => ({ id: item.id, label: item.label }))}
                />
            </View>

            {/* Key pada segmen memaksa remount agar tiap daftar memuat data
                sendiri saat pertama kali dibuka — mencegah empty state yang
                menyesatkan. */}
            <Animated.View key={segment} entering={transition} exiting={FadeOut.duration(90)} style={styles.content}>
                {segment === 'savings' ? (
                    <SavingListScreen embedded />
                ) : segment === 'debts' ? (
                    <DebtListScreen embedded />
                ) : (
                    <BudgetScreen embedded createSignal={budgetCreateSignal} />
                )}
            </Animated.View>
        </ScreenShell>
    );
}

const styles = StyleSheet.create({
    segmentBlock: {
        paddingBottom: 12,
    },
    content: {
        flex: 1,
        // Daftar yang disematkan sudah punya padding sendiri; spacing vertikal
        // dikecilkan supaya segmen tidak terasa terpisah dari isi.
        marginTop: 0,
    },
});