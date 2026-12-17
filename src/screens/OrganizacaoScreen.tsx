import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';

import { BigButton, Card, CarrierChip, colors, styles } from '../components/ui';
import { canReorganize, groupByLot } from '../domain/lots';
import { removePackage, replaceOperation } from '../domain/operation';
import { moveStopKey } from '../domain/route';
import { todayISO } from '../domain/types';
import type { ScreenProps } from '../navigation';
import { reorganizeByRoute, routeView } from '../state/operationHelpers';
import { useStore } from '../state/store';

export default function OrganizacaoScreen({ go }: ScreenProps) {
  const { state, update, location } = useStore();
  const [checking, setChecking] = useState<number | null>(null);
  const today = todayISO();
  const operation = state.operations.find((op) => op.status === 'active' && op.dateISO === today);

  const view = useMemo(
    () => (operation ? routeView(operation, location) : null),
    [operation, location],
  );

  if (!operation || operation.packages.length === 0) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Text style={styles.title}>Organização</Text>
        <Text style={styles.subtitle}>Nenhum pacote na operação de hoje ainda.</Text>
        <BigButton label="Ler pacotes" onPress={() => go('ler')} />
      </ScrollView>
    );
  }

  const pending = operation.packages.filter((p) => p.status === 'pending');
  const lots = groupByLot(pending);
  const showReorganize = canReorganize(operation.packages);
  const checkList = [...pending].sort((a, b) =>
    (a.lotCode ?? '').localeCompare(b.lotCode ?? '', 'pt-BR', { numeric: true }),
  );

  const doReorganize = () => {
    let transitionsText = '';
    update((s) => {
      const op = s.operations.find((o) => o.id === operation.id)!;
      const result = reorganizeByRoute(s, op, location);
      transitionsText = result.transitions
        .map((t) => `${t.from} → ${t.to}`)
        .join('\n');
      return result.state;
    });
    Alert.alert(
      'Reorganizado',
      transitionsText
        ? `Mova os pacotes assim:\n${transitionsText}`
        : 'Os lotes já estavam na melhor posição.',
    );
  };

  const moveStop = (key: string, direction: -1 | 1) => {
    update((s) => {
      const op = s.operations.find((o) => o.id === operation.id)!;
      const currentOrder =
        op.manualStopOrder ?? routeView(op, location).stops.map((stop) => stop.key);
      const nextOrder = moveStopKey(currentOrder, key, direction);
      return replaceOperation(s, { ...op, manualStopOrder: nextOrder });
    });
  };

  const remove = (packageId: string, code: string) => {
    Alert.alert('Remover pacote?', `O pacote ${code} sai da operação e não consome o limite do dia.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Remover',
        style: 'destructive',
        onPress: () => update((s) => removePackage(s, operation.id, packageId)),
      },
    ]);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Organização</Text>
      <Text style={styles.subtitle}>
        {view?.optimized
          ? `Rota ordenada para economizar tempo e combustível${view.totalKm ? ` • cerca de ${view.totalKm.toFixed(1).replace('.', ',')} km em linha reta entre paradas` : ''}.`
          : 'Ordem manual das paradas. Use as setas para ajustar.'}
      </Text>

      <BigButton
        label={pending.length > 0 ? 'Iniciar rota' : 'Rota concluída'}
        onPress={() => go('navegacao')}
      />

      {showReorganize && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            O Lote A terminou e o banco do passageiro está livre.
          </Text>
          <View style={{ height: 10 }} />
          <BigButton label="Mover B para o banco do passageiro" onPress={doReorganize} />
        </View>
      )}

      {checking !== null && checkList[checking] ? (
        <Card>
          <Text style={styles.muted}>
            Conferência {checking + 1} de {checkList.length}
          </Text>
          <Text style={{ fontSize: 30, fontWeight: '900', color: colors.primary }}>
            Confira {checkList[checking].lotCode ?? '—'}
          </Text>
          <CarrierChip carrier={checkList[checking].carrier} />
          <Text style={{ fontSize: 17, color: colors.text }}>
            {checkList[checking].address} — {checkList[checking].neighborhood}
          </Text>
          <Text style={styles.muted}>Código {checkList[checking].code} • Tamanho {checkList[checking].size}</Text>
          <BigButton
            label={checking + 1 < checkList.length ? 'Está certo, próximo' : 'Conferência concluída'}
            onPress={() => setChecking(checking + 1 < checkList.length ? checking + 1 : null)}
          />
          <BigButton label="Sair da conferência" variant="ghost" onPress={() => setChecking(null)} />
        </Card>
      ) : (
        <BigButton label="Conferir organização" variant="secondary" onPress={() => setChecking(0)} />
      )}

      {lots.map((group) => (
        <Card key={group.lot}>
          <View style={styles.row}>
            <Text style={{ fontSize: 34, fontWeight: '900', color: colors.primary }}>{group.lot}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>
                Lote {group.lot} — {group.location}
              </Text>
              <Text style={styles.muted}>
                {group.packages.length} pacote(s) • ocupação {group.volumeUsed}/{group.volumeMax}
              </Text>
            </View>
          </View>
          {group.packages.map((pkg) => (
            <View key={pkg.id} style={[styles.row, { paddingVertical: 6 }]}>
              <Text style={{ fontSize: 18, fontWeight: '900', color: colors.text, minWidth: 44 }}>
                {pkg.lotCode}
              </Text>
              <View style={{ flex: 1, gap: 2 }}>
                <CarrierChip carrier={pkg.carrier} />
                <Text style={{ fontSize: 15, color: colors.text }}>
                  {pkg.address} — {pkg.neighborhood}
                </Text>
                <Text style={styles.muted}>
                  {pkg.recipient ? `${pkg.recipient} • ` : ''}Código {pkg.code} • {pkg.size}
                </Text>
              </View>
              <Pressable onPress={() => remove(pkg.id, pkg.code)} hitSlop={10}>
                <Text style={{ color: colors.danger, fontWeight: '800' }}>Remover</Text>
              </Pressable>
            </View>
          ))}
        </Card>
      ))}

      <Card>
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>Sequência de paradas</Text>
        {view?.stops.map((stop, idx) => (
          <View key={stop.key} style={[styles.row, { paddingVertical: 6 }]}>
            <Text style={{ fontSize: 17, fontWeight: '900', color: colors.primary, minWidth: 30 }}>
              {idx + 1}
            </Text>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, color: colors.text }}>
                {stop.address} — {stop.neighborhood}
              </Text>
              <Text style={styles.muted}>
                {stop.packages.map((p) => `${p.lotCode ?? ''} ${p.carrier}`).join(' • ')}
              </Text>
            </View>
            {!view.optimized && (
              <>
                <Pressable onPress={() => moveStop(stop.key, -1)} hitSlop={8}>
                  <Text style={{ fontSize: 22, color: colors.primary }}>↑</Text>
                </Pressable>
                <Pressable onPress={() => moveStop(stop.key, 1)} hitSlop={8}>
                  <Text style={{ fontSize: 22, color: colors.primary }}>↓</Text>
                </Pressable>
              </>
            )}
          </View>
        ))}
      </Card>

      <BigButton label="Reorganizar lotes pela rota" variant="ghost" onPress={doReorganize} />
    </ScrollView>
  );
}
