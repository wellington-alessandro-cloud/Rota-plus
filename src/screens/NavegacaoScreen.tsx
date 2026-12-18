import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Linking, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import RouteMap from '../components/RouteMap';
import { BigButton, Card, CarrierChip, colors, styles } from '../components/ui';
import { canReorganize, lotLocation } from '../domain/lots';
import {
  finishOperation,
  markDelivered,
  markProblem,
} from '../domain/operation';
import { haversineKm } from '../domain/route';
import { PROBLEM_REASONS, todayISO } from '../domain/types';
import type { MapPreference, Pkg } from '../domain/types';
import type { ScreenProps } from '../navigation';
import { reorganizeByRoute, routeView } from '../state/operationHelpers';
import { useStore } from '../state/store';

function externalMapUrl(app: Exclude<MapPreference, 'ask' | 'rota'>, address: string): string {
  const query = encodeURIComponent(address);
  switch (app) {
    case 'waze':
      return `https://waze.com/ul?q=${query}&navigate=yes`;
    case 'google':
      return `https://www.google.com/maps/dir/?api=1&destination=${query}`;
    case 'apple':
      return `http://maps.apple.com/?daddr=${query}`;
  }
}

export default function NavegacaoScreen({ go }: ScreenProps) {
  const { state, update, location, setLocation } = useStore();
  const [problemPkg, setProblemPkg] = useState<Pkg | null>(null);
  const [reason, setReason] = useState<string>('');
  const [photoUri, setPhotoUri] = useState<string>('');
  const [mapSheet, setMapSheet] = useState(false);
  const [internalGps, setInternalGps] = useState(false);
  const today = todayISO();
  const operation = state.operations.find((op) => op.status === 'active' && op.dateISO === today);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted' || cancelled) return;
      const pos = await Location.getCurrentPositionAsync({});
      if (!cancelled) {
        setLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      }
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [setLocation]);

  const view = useMemo(
    () => (operation ? routeView(operation, location) : null),
    [operation, location],
  );
  const nextStop = view?.stops[0];
  const pendingCount = operation?.packages.filter((p) => p.status === 'pending').length ?? 0;
  const doneCount = (operation?.packages.length ?? 0) - pendingCount;
  const showReorganize = operation ? canReorganize(operation.packages) : false;

  if (!operation || operation.packages.length === 0) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Text style={styles.title}>Navegação</Text>
        <Text style={styles.subtitle}>Cadastre pacotes para começar a rota.</Text>
        <BigButton label="Ler pacotes" onPress={() => go('ler')} />
      </ScrollView>
    );
  }

  if (!nextStop) {
    return (
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <Text style={styles.title}>Rota concluída</Text>
        <Text style={styles.subtitle}>
          Todas as paradas foram registradas. O resumo completo fica no Histórico.
        </Text>
        <BigButton
          label="Finalizar e ver no Histórico"
          onPress={() => {
            update((s) => finishOperation(s, operation.id));
            go('historico');
          }}
        />
      </ScrollView>
    );
  }

  const fullAddress = [nextStop.address, nextStop.neighborhood, nextStop.city]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(', ');
  const distanceKm =
    location && nextStop.coords ? haversineKm(location, nextStop.coords) : undefined;

  const openMap = async (app: MapPreference) => {
    setMapSheet(false);
    if (app === 'rota') {
      setInternalGps(true);
      return;
    }
    if (app === 'ask') return;
    const url = externalMapUrl(app, fullAddress);
    const supported = await Linking.canOpenURL(url).catch(() => false);
    if (supported) {
      await Linking.openURL(url);
    } else {
      Alert.alert('Não foi possível abrir o mapa', 'Verifique se o aplicativo está instalado.');
    }
  };

  const onNavigate = () => {
    const pref = state.profile.mapPreference;
    if (pref === 'ask') setMapSheet(true);
    else void openMap(pref);
  };

  const chooseMap = (app: MapPreference) => {
    update((s) => ({ ...s, profile: { ...s.profile, mapPreference: app } }));
    void openMap(app);
  };

  const deliverStop = () => {
    update((s) => {
      let next = s;
      for (const pkg of nextStop.packages) {
        next = markDelivered(next, operation.id, pkg.id);
      }
      return next;
    });
    setInternalGps(false);
  };

  const takePhoto = async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Câmera não autorizada', 'Autorize a câmera para fotografar a etiqueta ou o local.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({ quality: 0.6 });
    if (!result.canceled && result.assets[0]?.uri) {
      setPhotoUri(result.assets[0].uri);
    }
  };

  const confirmProblem = () => {
    if (!problemPkg) return;
    let error: string | null = null;
    update((s) => {
      const result = markProblem(s, operation.id, problemPkg.id, reason, photoUri);
      if (!result.ok) {
        error = result.message;
        return s;
      }
      return result.state;
    });
    if (error) {
      Alert.alert('Falta completar', error);
      return;
    }
    setProblemPkg(null);
    setReason('');
    setPhotoUri('');
    Alert.alert(
      'Pacote não entregue',
      'Deposite ao cliente em local seguro com foto ou devolva ao local de coleta.',
    );
  };

  const doReorganize = () => {
    let text = '';
    update((s) => {
      const op = s.operations.find((o) => o.id === operation.id)!;
      const result = reorganizeByRoute(s, op, location);
      text = result.transitions.map((t) => `${t.from} → ${t.to}`).join('\n');
      return result.state;
    });
    Alert.alert('Reorganizado', text || 'Lotes já estavam na melhor posição.');
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.muted}>
        Parada {doneCount + 1} de {operation.packages.length} pacotes • {pendingCount} pendente(s)
      </Text>

      {showReorganize && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>O Lote A terminou. Reorganize antes de seguir.</Text>
          <View style={{ height: 10 }} />
          <BigButton label="Mover B para o banco do passageiro" onPress={doReorganize} />
        </View>
      )}

      {internalGps ? (
        <>
          <RouteMap
            address={fullAddress}
            destinationCoords={nextStop.coords}
            destinationLabel={`${nextStop.packages[0]?.lotCode ?? 'Destino'} • ${nextStop.packages
              .map((pkg) => pkg.carrier)
              .join(' + ')}`}
            location={location}
            onLocation={setLocation}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <BigButton label="Waze" variant="secondary" onPress={() => void openMap('waze')} />
            </View>
            <View style={{ flex: 1 }}>
              <BigButton
                label="Google Maps"
                variant="secondary"
                onPress={() => void openMap('google')}
              />
            </View>
            {Platform.OS === 'ios' && (
              <View style={{ flex: 1 }}>
                <BigButton
                  label="Apple Maps"
                  variant="secondary"
                  onPress={() => void openMap('apple')}
                />
              </View>
            )}
          </View>
          <BigButton label="Sair do mapa" variant="ghost" onPress={() => setInternalGps(false)} />
        </>
      ) : (
        <Card>
          <Text style={styles.muted}>Próxima entrega</Text>
          {nextStop.packages.map((pkg) => (
            <View key={pkg.id} style={{ gap: 4, paddingVertical: 4 }}>
              <View style={styles.row}>
                <Text style={{ fontSize: 26, fontWeight: '900', color: colors.primary }}>
                  {pkg.lotCode ?? '—'}
                </Text>
                <CarrierChip carrier={pkg.carrier} />
              </View>
              <Text style={{ fontSize: 16, color: colors.text }}>
                Pegue o pacote {pkg.lotCode ?? ''} no {pkg.lot ? lotLocation(pkg.lot).toLowerCase() : 'veículo'}.
              </Text>
              {pkg.recipient ? (
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>
                  Entregar para {pkg.recipient}
                </Text>
              ) : null}
              <Text style={styles.muted}>Código {pkg.code} • Tamanho {pkg.size}</Text>
            </View>
          ))}
          <Text style={{ fontSize: 19, fontWeight: '800', color: colors.text }}>{fullAddress}</Text>
          {distanceKm !== undefined && (
            <Text style={styles.muted}>
              Cerca de {distanceKm.toFixed(1).replace('.', ',')} km da sua localização atual
            </Text>
          )}
        </Card>
      )}

      <BigButton label="Navegar" onPress={onNavigate} />
      <BigButton label="Entregue" variant="secondary" onPress={deliverStop} />
      {nextStop.packages.map((pkg) => (
        <BigButton
          key={pkg.id}
          label={`Problema — ${pkg.lotCode ?? pkg.code} (${pkg.carrier})`}
          variant="danger"
          onPress={() => {
            setProblemPkg(pkg);
            setReason('');
            setPhotoUri('');
          }}
        />
      ))}

      <Modal visible={mapSheet} transparent animationType="slide">
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 }}>
            <Text style={{ fontSize: 20, fontWeight: '900', color: colors.text }}>Abrir navegação em</Text>
            <BigButton label="GPS do Rota+ (mapa e rota)" onPress={() => chooseMap('rota')} />
            <BigButton label="Waze (aplicativo externo)" variant="secondary" onPress={() => chooseMap('waze')} />
            <BigButton label="Google Maps (aplicativo externo)" variant="secondary" onPress={() => chooseMap('google')} />
            {Platform.OS === 'ios' && (
              <BigButton label="Apple Maps (aplicativo externo)" variant="secondary" onPress={() => chooseMap('apple')} />
            )}
            <Text style={styles.muted}>A escolha fica salva no Perfil. Você pode trocar quando quiser.</Text>
            <BigButton label="Cancelar" variant="ghost" onPress={() => setMapSheet(false)} />
          </View>
        </View>
      </Modal>

      <Modal visible={problemPkg !== null} transparent animationType="slide">
        <ScrollView
          style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' }}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'flex-end' }}
        >
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 }}>
            <Text style={{ fontSize: 20, fontWeight: '900', color: colors.text }}>
              Pacote não entregue {problemPkg?.lotCode ?? ''}
            </Text>
            <Text style={styles.muted}>Escolha a justificativa e tire foto da etiqueta ou do local.</Text>
            {PROBLEM_REASONS.map((option) => (
              <Pressable key={option} onPress={() => setReason(option)} style={[styles.row, { paddingVertical: 6 }]}>
                <Text style={{ fontSize: 20, color: colors.primary }}>{reason === option ? '●' : '○'}</Text>
                <Text style={{ fontSize: 16, color: colors.text }}>{option}</Text>
              </Pressable>
            ))}
            {photoUri ? (
              <Image source={{ uri: photoUri }} style={{ height: 180, borderRadius: 14 }} />
            ) : null}
            <BigButton
              label={photoUri ? 'Tirar outra foto' : 'Fotografar etiqueta ou local'}
              variant="secondary"
              onPress={takePhoto}
            />
            <BigButton label="Registrar problema" variant="danger" onPress={confirmProblem} />
            <BigButton label="Cancelar" variant="ghost" onPress={() => setProblemPkg(null)} />
          </View>
        </ScrollView>
      </Modal>
    </ScrollView>
  );
}
