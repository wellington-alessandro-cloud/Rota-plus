import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';

import { BigButton, Card, Field, colors, styles } from '../components/ui';
import type { ScreenProps } from '../navigation';
import { useStore } from '../state/store';
import type { MapPreference } from '../domain/types';

const MAP_OPTIONS: Array<{ value: MapPreference; label: string }> = [
  { value: 'ask', label: 'Perguntar ao tocar em Navegar' },
  { value: 'rota', label: 'GPS do Rota+ (tela interna)' },
  { value: 'waze', label: 'Waze' },
  { value: 'google', label: 'Google Maps' },
  { value: 'apple', label: 'Apple Maps' },
];

export default function PerfilScreen({ go }: ScreenProps) {
  const { state, update, resetAll } = useStore();
  const profile = state.profile;
  const [driverName, setDriverName] = useState(profile.driverName);
  const [vehicleName, setVehicleName] = useState(profile.vehicleName);
  const [plate, setPlate] = useState(profile.plate);
  const [mapPreference, setMapPreference] = useState<MapPreference>(profile.mapPreference);

  const save = () => {
    update((s) => ({
      ...s,
      profile: {
        ...s.profile,
        driverName: driverName.trim(),
        vehicleName: vehicleName.trim(),
        plate: plate.trim().toUpperCase(),
        mapPreference,
        onboarded: true,
      },
    }));
    go('inicio');
  };

  const togglePlanDemo = () => {
    update((s) => ({
      ...s,
      profile: {
        ...s.profile,
        plan: s.profile.plan === 'free' ? 'paid-demo' : 'free',
      },
    }));
  };

  const confirmReset = () => {
    Alert.alert(
      'Apagar tudo?',
      'Isso apaga perfil, operações e histórico salvos neste celular.',
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Apagar', style: 'destructive', onPress: resetAll },
      ],
    );
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{profile.onboarded ? 'Perfil' : 'Bem-vindo ao Rota+'}</Text>
      <Text style={styles.subtitle}>
        Várias transportadoras, uma rota só — economizando tempo e combustível.
      </Text>

      <Card>
        <Field label="Seu nome" value={driverName} onChangeText={setDriverName} placeholder="Ex.: Wellington" />
        <Field label="Veículo da operação" value={vehicleName} onChangeText={setVehicleName} placeholder="Ex.: Onix prata" />
        <Field label="Placa" value={plate} onChangeText={setPlate} placeholder="ABC1D23" autoCapitalize="characters" />
      </Card>

      <Card>
        <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>Mapa ao navegar</Text>
        {MAP_OPTIONS.map((option) => (
          <Pressable
            key={option.value}
            onPress={() => setMapPreference(option.value)}
            style={[styles.row, { paddingVertical: 8 }]}
          >
            <Text style={{ fontSize: 20, color: colors.primary }}>
              {mapPreference === option.value ? '●' : '○'}
            </Text>
            <Text style={{ fontSize: 16, color: colors.text }}>{option.label}</Text>
          </Pressable>
        ))}
      </Card>

      <Card>
        <Text style={{ fontSize: 16, fontWeight: '800', color: colors.text }}>
          Plano: {profile.plan === 'free' ? 'Grátis (50 pacotes/dia)' : 'Pago — demonstração'}
        </Text>
        <Text style={styles.muted}>
          {profile.plan === 'free'
            ? 'No plano pago o limite de pacotes deixa de existir.'
            : 'Modo de teste interno: sem limite e sem pagamento real.'}
        </Text>
        <BigButton
          label={profile.plan === 'free' ? 'Ativar plano pago (demonstração)' : 'Voltar ao plano grátis'}
          variant="secondary"
          onPress={togglePlanDemo}
        />
      </Card>

      <BigButton label={profile.onboarded ? 'Salvar e voltar ao Início' : 'Começar'} onPress={save} />

      {profile.onboarded && (
        <BigButton label="Apagar todos os dados deste celular" variant="ghost" onPress={confirmReset} />
      )}
      <View style={{ height: 8 }} />
    </ScrollView>
  );
}
