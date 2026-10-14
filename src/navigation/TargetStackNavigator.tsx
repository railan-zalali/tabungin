import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { TargetStackParamList } from '../types/navigation';
import { withScreenErrorBoundary } from '../components/common/AppErrorBoundary';

import { TargetsScreen } from '../screens/target/TargetsScreen';
import { AddSavingGoalScreen } from '../screens/saving/AddSavingGoalScreen';
import { SavingDetailScreen } from '../screens/saving/SavingDetailScreen';
import { AddDebtScreen } from '../screens/debt/AddDebtScreen';
import { DebtDetailScreen } from '../screens/debt/DebtDetailScreen';

// Di-hoist ke module scope agar tipe komponen stabil (tidak remount tiap render).
const TargetHub = withScreenErrorBoundary(TargetsScreen);
const AddSavingGoal = withScreenErrorBoundary(AddSavingGoalScreen);
const SavingDetail = withScreenErrorBoundary(SavingDetailScreen);
const AddDebt = withScreenErrorBoundary(AddDebtScreen);
const DebtDetail = withScreenErrorBoundary(DebtDetailScreen);

const Stack = createNativeStackNavigator<TargetStackParamList>();

/**
 * Stack tab Target (PRD §10.5).
 *
 * `TargetHub` memegang tiga segmen (Tabungan · Utang & Piutang · Anggaran);
 * layar detail tetap layar penuh supaya alur "lihat daftar → buka detail →
 * kembali" tidak berubah.
 */
export function TargetStackNavigator() {
    return (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="TargetHub" component={TargetHub} />
            <Stack.Screen name="AddSavingGoal" component={AddSavingGoal} />
            <Stack.Screen name="SavingDetail" component={SavingDetail} />
            <Stack.Screen name="AddDebt" component={AddDebt} />
            <Stack.Screen name="DebtDetail" component={DebtDetail} />
        </Stack.Navigator>
    );
}