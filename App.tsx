import { StatusBar } from 'expo-status-bar';
import React, { useState } from 'react';
import { Pressable, SafeAreaView, Text, View } from 'react-native';

import { Loading, colors } from './src/components/ui';
import type { Tab } from './src/navigation';
import HistoricoScreen from './src/screens/HistoricoScreen';
import InicioScreen from './src/screens/InicioScreen';
import LerPacotesScreen from './src/screens/LerPacotesScreen';
import NavegacaoScreen from './src/screens/NavegacaoScreen';
import OrganizacaoScreen from './src/screens/OrganizacaoScreen';
import PerfilScreen from './src/screens/PerfilScreen';
import { StoreProvider, useStore } from './src/state/store';

const TABS: Array<{ tab: Tab; label: string }> = [
  { tab: 'inicio', label: 'Início' },
  { tab: 'ler', label: 'Ler' },
  { tab: 'organizacao', label: 'Organização' },
  { tab: 'navegacao', label: 'Navegação' },
  { tab: 'historico', label: 'Histórico' },
  { tab: 'perfil', label: 'Perfil' },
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
        <View
          style={{
            flexDirection: 'row',
            borderTopWidth: 1,
            borderTopColor: colors.border,
            backgroundColor: '#FFFFFF',
            paddingBottom: 6,
            paddingTop: 6,
          }}
        >
          {TABS.map(({ tab: itemTab, label }) => (
            <Pressable
              key={itemTab}
              onPress={() => setTab(itemTab)}
              style={{ flex: 1, alignItems: 'center', paddingVertical: 8 }}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: activeTab === itemTab ? '900' : '600',
                  color: activeTab === itemTab ? colors.primary : colors.muted,
                }}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
    );
}
