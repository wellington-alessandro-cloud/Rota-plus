import React from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';

import { BigButton, Card, CarrierChip, colors, styles } from '../components/ui';
import { createDemoOperation, DEMO_ORIGIN } from '../domain/demo';
import { dailyCount, ensureActiveOperation } from '../domain/operation';
import { FREE_DAILY_LIMIT, todayISO } from '../domain/types';
import type { ScreenProps } from '../navigation';
import { assignAllLots, routeView } from '../state/operationHelpers';
import { useStore } from '../state/store';

export default function InicioScreen({ go }: ScreenProps) {
  const { state, update, location } = useStore();
  const today = todayISO();
  const active = state.operations.find((op) => op.status === 'active' && op.dateISO === today);
  const pending = active?.packages.filter((p) => p.status === 'pending') ?? [];
  const nextStop = active ? routeView(active, location).stops[0] : undefined;
  const countToday = dailyCount(state, today);
  const isFree = state.profile.plan === 'free';

  const startOrContinue = () => {
    if (!active) {
      update((s) => ensureActiveOperation(s).state);
      go('ler');
      return;
    }
    go(pending.length > 0 ? 'navegacao' : 'ler');
  };

  const loadDemo = () => {
    const demo = assignAllLots(createDemoOperation(), DEMO_ORIGIN);
    update((s) => ({
      ...s,
      operations: [demo, ...s.operations.filter((op) => !op.demo)],
    }));
    Alert.alert(
      'Demonstração carregada',
      'Rota fictícia de Joinville com 13 pacotes de várias transportadoras. Você pode removê-la no Histórico.',
    );
    go('organizacao');
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Rota+</Text>

      <BigButton
        label={active && pending.length > 0 ? 'Continuar rota' : 'Iniciar rota'}
        onPress={startOrContinue}
      />

      <Card>
        <Text style={styles.muted}>Veículo selecionado</Text>
        <Text style={{ fontSize: 20, fontWeight: '800', color: colors.text }}>
          {state.profile.vehicleName || 'Nenhum veículo cadastrado'}
          {state.profile.plate ? ` • ${state.profile.plate}` : ''}
        </Text>
        {isFree && (
          <Text style={styles.muted}>
            Plano grátis: {countToday}/{FREE_DAILY_LIMIT} pacotes hoje
            {countToday >= 45 ? ' — quase no limite' : ''}
          </Text>
        )}
      </Card>

      <BigButton label="Ler pacotes" variant="secondary" onPress={() => go('ler')} />

      {nextStop && (
        <Card>
          <Text style={styles.muted}>Próxima entrega</Text>
          <View style={styles.row}>
            {nextStop.packages[0]?.lotCode && (
              <Text style={{ fontSize: 22, fontWeight: '900', color: colors.primary }}>
                {nextStop.packages[0].lotCode}
              </Text>
            )}
            <CarrierChip carrier={nextStop.packages[0].carrier} />
          </View>
          <Text style={{ fontSize: 17, fontWeight: '700', color: colors.text }}>
            {nextStop.address} — {nextStop.neighborhood}
          </Text>
          <BigButton label="Ir para a entrega" variant="secondary" onPress={() => go('navegacao')} />
        </Card>
      )}

      {!active && (
        <BigButton label="Carregar rota de demonstração (Joinville)" variant="ghost" onPress={loadDemo} />
      )}
    </ScrollView>
  );
}
