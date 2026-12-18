import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

import { Loading, colors } from './src/components/ui';
import type { Tab } from './src/navigation';
import HistoricoScreen from './src/screens/HistoricoScreen';
import InicioScreen from './src/screens/InicioScreen';
import LerPacotesScreen from './src/screens/LerPacotesScreen';
import NavegacaoScreen from './src/screens/NavegacaoScreen';
import OrganizacaoScreen from './src/screens/OrganizacaoScreen';
import PerfilScreen from './src/screens/PerfilScreen';
import { StoreProvider, useStore } from './src/state/store';

// Barra inferior no padrão do protótipo aprovado: superfície escura,
// ícone + rótulo curto em uma linha, ativo em verde. Sem quebra de palavra.
const TABS: Array<{
  tab: Tab;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconActive: keyof typeof Ionicons.glyphMap;
}> = [
  { tab: 'inicio', label: 'Início', icon: 'home-outline', iconActive: 'home' },
  { tab: 'ler', label: 'Ler', icon: 'barcode-outline', iconActive: 'barcode' },
  { tab: 'organizacao', label: 'Lotes', icon: 'cube-outline', iconActive: 'cube' },
  { tab: 'navegacao', label: 'Rota', icon: 'navigate-outline', iconActive: 'navigate' },
  { tab: 'historico', label: 'Histórico', icon: 'time-outline', iconActive: 'time' },
  { tab: 'perfil', label: 'Perfil', icon: 'person-outline', iconActive: 'person' },
];

function Shell() {
  const { state, loaded } = useStore();
  const [tab, setTab] = useState<Tab>('inicio');

  if (!loaded) return <Loading label="Abrindo o Rota+…" />;

  // Primeiro uso: Perfil simples. Depois, abre direto no Início.
  const activeTab: Tab = state.profile.onboarded ? tab : 'perfil';

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <StatusBar style="dark" />
      <View style={{ flex: 1 }}>
        {activeTab === 'inicio' && <InicioScreen go={setTab} />}
        {activeTab === 'ler' && <LerPacotesScreen go={setTab} />}
        {activeTab === 'organizacao' && <OrganizacaoScreen go={setTab} />}
        {activeTab === 'navegacao' && <NavegacaoScreen go={setTab} />}
        {activeTab === 'historico' && <HistoricoScreen go={setTab} />}
        {activeTab === 'perfil' && <PerfilScreen go={setTab} />}
      </View>
      {state.profile.onboarded && (
        <View style={barStyles.bar}>
          {TABS.map(({ tab: itemTab, label, icon, iconActive }) => {
            const active = activeTab === itemTab;
            return (
              <Pressable
                key={itemTab}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
                onPress={() => setTab(itemTab)}
                style={({ pressed }) => [barStyles.item, pressed && barStyles.pressed]}
              >
                <View style={[barStyles.pill, active && barStyles.pillActive]}>
                  <Ionicons
                    name={active ? iconActive : icon}
                    size={24}
                    color={active ? '#22C55E' : '#A7B3AB'}
                  />
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[barStyles.label, active && barStyles.labelActive]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </SafeAreaView>
  );
}

const barStyles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: '#161C22',
    borderTopWidth: 1,
    borderTopColor: '#2A343D',
    paddingTop: 8,
    paddingBottom: 8,
    paddingHorizontal: 4,
  },
  item: {
    flex: 1,
    minHeight: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  pressed: { opacity: 0.75 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 3,
    borderRadius: 999,
  },
  pillActive: { backgroundColor: 'rgba(34,197,94,0.16)' },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#A7B3AB',
    textAlign: 'center',
  },
  labelActive: { color: '#22C55E', fontWeight: '900' },
});

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}
