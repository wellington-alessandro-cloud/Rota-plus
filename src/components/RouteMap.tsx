// Mapa real do Rota+ com a rota viária até a próxima parada.
// iOS: Apple Maps (sem chave). Rota: OSRM público (sem chave, sem
// trânsito em tempo real). Sem rede, desenha linha reta tracejada.

import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';

import {
  fetchDirections,
  formatDistance,
  formatDuration,
  type RouteDirections,
} from '../domain/directions';
import { haversineKm } from '../domain/route';
import type { Coordinates } from '../domain/types';
import { colors } from './ui';

interface Props {
  /** Endereço completo da parada (para geocodificar se faltar coords). */
  address: string;
  /** Coordenadas conhecidas do pacote, quando existirem. */
  destinationCoords?: Coordinates;
  /** Rótulo do destino, ex.: "A2 • Shopee". */
  destinationLabel: string;
  location?: Coordinates;
  onLocation: (coords: Coordinates) => void;
}

export default function RouteMap({
  address,
  destinationCoords,
  destinationLabel,
  location,
  onLocation,
}: Props) {
  const mapRef = useRef<MapView | null>(null);
  const [geocoded, setGeocoded] = useState<Coordinates | undefined>(undefined);
  const destination = destinationCoords ?? geocoded;
  const [directions, setDirections] = useState<RouteDirections | null>(null);
  const [routeFailed, setRouteFailed] = useState(false);
  const [geocodeFailed, setGeocodeFailed] = useState(false);
  const lastFetch = useRef<{ at: number; from: Coordinates } | null>(null);

  // Destino: coordenadas do pacote ou geocodificação do endereço.
  useEffect(() => {
    if (destinationCoords) return;
    let cancelled = false;
    Location.geocodeAsync(address)
      .then((results) => {
        if (cancelled) return;
        const first = results[0];
        if (first) setGeocoded({ lat: first.latitude, lng: first.longitude });
        else setGeocodeFailed(true);
      })
      .catch(() => {
        if (!cancelled) setGeocodeFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [address, destinationCoords]);

  // Posição atual acompanhada enquanto o mapa está aberto.
  useEffect(() => {
    let subscription: Location.LocationSubscription | undefined;
    let cancelled = false;
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted' || cancelled) return;
      subscription = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, distanceInterval: 10 },
        (pos) => onLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      );
      if (cancelled) subscription.remove();
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [onLocation]);

  // Rota viária: busca ao abrir e atualiza se andar bastante.
  useEffect(() => {
    if (!location || !destination) return;
    const last = lastFetch.current;
    const movedKm = last ? haversineKm(last.from, location) : Infinity;
    if (last && movedKm < 0.25 && Date.now() - last.at < 60_000) return;
    lastFetch.current = { at: Date.now(), from: location };
    let cancelled = false;
    fetchDirections(location, destination).then((result) => {
      if (cancelled) return;
      if (result) {
        setDirections(result);
        setRouteFailed(false);
      } else {
        setRouteFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [location, destination]);

  // Enquadra a rota inteira quando ela chega.
  useEffect(() => {
    if (!directions || directions.points.length < 2) return;
    mapRef.current?.fitToCoordinates(
      directions.points.map((p) => ({ latitude: p.lat, longitude: p.lng })),
      { edgePadding: { top: 90, right: 40, bottom: 40, left: 40 }, animated: true },
    );
  }, [directions]);

  const recenter = () => {
    if (!location) return;
    mapRef.current?.animateCamera(
      { center: { latitude: location.lat, longitude: location.lng }, zoom: 16 },
      { duration: 600 },
    );
  };

  if (geocodeFailed && !destination) {
    return (
      <View style={styles.fallback}>
        <Ionicons name="location-outline" size={36} color={colors.muted} />
        <Text style={styles.fallbackText}>
          Não consegui localizar esse endereço no mapa. Confira o endereço ou abra no Waze/Google
          Maps abaixo.
        </Text>
      </View>
    );
  }

  if (!destination) {
    return (
      <View style={styles.fallback}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.fallbackText}>Localizando o endereço no mapa…</Text>
      </View>
    );
  }

  const straightLine =
    location && !directions
      ? [
          { latitude: location.lat, longitude: location.lng },
          { latitude: destination.lat, longitude: destination.lng },
        ]
      : null;

  return (
    <View style={styles.wrap}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        showsUserLocation
        showsMyLocationButton={false}
        initialRegion={{
          latitude: destination.lat,
          longitude: destination.lng,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        }}
      >
        <Marker
          coordinate={{ latitude: destination.lat, longitude: destination.lng }}
          title={destinationLabel}
          description={address}
          pinColor={colors.primary}
        />
        {directions && (
          <Polyline
            coordinates={directions.points.map((p) => ({
              latitude: p.lat,
              longitude: p.lng,
            }))}
            strokeColor={colors.primary}
            strokeWidth={6}
          />
        )}
        {straightLine && (
          <Polyline
            coordinates={straightLine}
            strokeColor={colors.muted}
            strokeWidth={4}
            lineDashPattern={[8, 8]}
          />
        )}
      </MapView>

      <View style={styles.banner}>
        {directions ? (
          <>
            <Text style={styles.instruction} numberOfLines={2}>
              {directions.instruction}
            </Text>
            <Text style={styles.meta}>
              {formatDistance(directions.distanceMeters)} • cerca de{' '}
              {formatDuration(directions.durationSeconds)} (sem trânsito)
            </Text>
          </>
        ) : (
          <Text style={styles.instruction}>
            {routeFailed
              ? 'Rota viária indisponível agora — linha reta até o destino.'
              : location
                ? 'Traçando a rota…'
                : 'Aguardando sua localização…'}
          </Text>
        )}
        <Text style={styles.meta} numberOfLines={1}>
          {destinationLabel} • {address}
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Recentrar na minha localização"
        onPress={recenter}
        style={({ pressed }) => [styles.recenter, pressed && { opacity: 0.85 }]}
      >
        <Ionicons name="locate" size={24} color={colors.primaryDark} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 440,
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#E8EEE9',
  },
  banner: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(11,14,17,0.92)',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 2,
  },
  instruction: { color: '#FFFFFF', fontSize: 19, fontWeight: '900', lineHeight: 24 },
  meta: { color: '#A7B3AB', fontSize: 14, fontWeight: '700' },
  recenter: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  fallback: {
    minHeight: 220,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  fallbackText: {
    color: colors.muted,
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 22,
  },
});
