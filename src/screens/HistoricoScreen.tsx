import React from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';

import { BigButton, Card, CarrierChip, colors, styles } from '../components/ui';
import { historyByDate, operationSummary } from '../domain/operation';
import { formatBRL, formatDateBR } from '../domain/types';
import type { ScreenProps } from '../navigation';
import { useStore } from '../state/store';

function timeBR(iso?: string): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

export default function HistoricoScreen(_props: ScreenProps) {
  const { state, update } = useStore();
  const groups = historyByDate(state.operations.filter((op) => op.packages.length > 0));

  const removeDemo = () => {
    Alert.alert('Remover demonstração?', 'A rota fictícia de Joinville sai do histórico.', [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: () =>
          update((s) => ({ ...s, operations: s.operations.filter((op) => !op.demo) })),
      },
    ]);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Histórico</Text>
      {groups.length === 0 && (
        <Text style={styles.subtitle}>Nenhuma rota registrada ainda.</Text>
      )}

      {groups.map((group) => (
        <View key={group.dateISO} style={{ gap: 12 }}>
          <Text style={{ fontSize: 18, fontWeight: '900', color: colors.text }}>
            {formatDateBR(group.dateISO)}
          </Text>
          {group.operations.map((operation) => {
            const summary = operationSummary(operation);
            return (
              <Card key={operation.id}>
                <Text style={styles.muted}>
                  {operation.demo ? 'Demonstração • ' : ''}
                  {operation.status === 'active' ? 'Em andamento' : 'Finalizada'} • início{' '}
                  {timeBR(operation.startedAt)}
                  {operation.finishedAt ? ` • fim ${timeBR(operation.finishedAt)}` : ''}
                </Text>
                <Text style={{ fontSize: 16, color: colors.text }}>
                  {summary.delivered} entregue(s) • {summary.notDelivered} não entregue(s)
                  {summary.pending > 0 ? ` • ${summary.pending} pendente(s)` : ''}
                </Text>
                <Text style={{ fontSize: 24, fontWeight: '900', color: colors.primary }}>
                  Total recebido: {formatBRL(summary.totalReceivedCents)}
                </Text>
                {summary.notReceivedCents > 0 && (
                  <Text style={{ fontSize: 15, color: colors.danger, fontWeight: '700' }}>
                    Não recebido (não entregues): {formatBRL(summary.notReceivedCents)}
                  </Text>
                )}

                {summary.byCarrier.map((row) => (
                  <View key={row.carrier} style={{ gap: 2, paddingVertical: 4 }}>
                    <CarrierChip carrier={row.carrier} />
                    <Text style={{ fontSize: 15, color: colors.text }}>
                      Lidos {row.read} • Entregues {row.delivered} • Não entregues{' '}
                      {row.notDelivered}
                    </Text>
                    <Text style={styles.muted}>
                      Subtotal {formatBRL(row.subtotalCents)}
                      {row.notReceivedCents > 0
                        ? ` • não recebido ${formatBRL(row.notReceivedCents)}`
                        : ''}
                    </Text>
                  </View>
                ))}

                {operation.packages
                  .filter((p) => p.status === 'problem')
                  .map((pkg) => (
                    <View key={pkg.id} style={styles.warning}>
                      <Text style={styles.warningText}>
                        {pkg.lotCode ?? pkg.code} — {pkg.carrier}: {pkg.problem?.reason}.{' '}
                        {pkg.problem?.instruction}
                      </Text>
                    </View>
                  ))}

                {operation.demo && (
                  <BigButton label="Remover demonstração" variant="ghost" onPress={removeDemo} />
                )}
              </Card>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}
