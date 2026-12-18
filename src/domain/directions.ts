// Rota viária via OSRM público (sem chave): URL, leitura da resposta e
// instrução simples em pt-BR. Sem trânsito em tempo real — o tempo é
// estimativa de fluxo livre e a tela rotula isso.

import type { Coordinates } from './types';

export interface RouteDirections {
  /** Linha da rota (lat/lng) para desenhar no mapa. */
  points: Coordinates[];
  distanceMeters: number;
  durationSeconds: number;
  /** Próxima instrução simples, ex.: "Vire à direita na Rua X". */
  instruction: string;
}

export function osrmRouteUrl(origin: Coordinates, destination: Coordinates): string {
  const from = `${origin.lng},${origin.lat}`;
  const to = `${destination.lng},${destination.lat}`;
  return (
    `https://router.project-osrm.org/route/v1/driving/${from};${to}` +
    '?overview=full&geometries=geojson&steps=true'
  );
}

interface OsrmStep {
  name?: string;
  maneuver?: { type?: string; modifier?: string };
}

function instructionOf(step: OsrmStep | undefined): string {
  if (!step?.maneuver) return 'Siga pela rota indicada no mapa';
  const { type, modifier } = step.maneuver;
  const street = step.name?.trim() ? ` na ${step.name.trim()}` : '';
  switch (type) {
    case 'depart':
      return `Siga em frente${street}`;
    case 'arrive':
      return 'Você chegou ao destino';
    case 'turn':
    case 'end of road':
    case 'fork':
      if (modifier?.includes('left')) return `Vire à esquerda${street}`;
      if (modifier?.includes('right')) return `Vire à direita${street}`;
      if (modifier === 'uturn') return 'Faça o retorno quando for seguro';
      return `Siga em frente${street}`;
    case 'roundabout':
    case 'rotary':
      return `Entre na rotatória${street}`;
    case 'merge':
      return `Entre na via${street}`;
    case 'on ramp':
      return `Pegue o acesso${street}`;
    case 'off ramp':
      return `Pegue a saída${street}`;
    case 'continue':
    case 'new name':
      return `Continue em frente${street}`;
    default:
      return `Siga pela rota${street}`;
  }
}

/** Lê a resposta do OSRM. Retorna null se não houver rota válida. */
export function parseOsrmRoute(data: unknown): RouteDirections | null {
  if (!data || typeof data !== 'object') return null;
  const routes = (data as { routes?: unknown }).routes;
  if (!Array.isArray(routes) || routes.length === 0) return null;
  const route = routes[0] as {
    distance?: unknown;
    duration?: unknown;
    geometry?: { coordinates?: unknown };
    legs?: { steps?: OsrmStep[] }[];
  };
  const coords = route.geometry?.coordinates;
  if (!Array.isArray(coords) || coords.length < 2) return null;
  const points: Coordinates[] = [];
  for (const pair of coords) {
    if (!Array.isArray(pair) || typeof pair[0] !== 'number' || typeof pair[1] !== 'number') {
      return null;
    }
    points.push({ lat: pair[1], lng: pair[0] });
  }
  const steps = route.legs?.[0]?.steps ?? [];
  // Primeira instrução útil: pula o "depart" se houver manobra seguinte.
  const step = steps.length > 1 ? steps[1] : steps[0];
  return {
    points,
    distanceMeters: typeof route.distance === 'number' ? route.distance : 0,
    durationSeconds: typeof route.duration === 'number' ? route.duration : 0,
    instruction: instructionOf(step),
  };
}

type FetchFn = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

/** Busca a rota viária. Falha de rede/serviço retorna null (fallback). */
export async function fetchDirections(
  origin: Coordinates,
  destination: Coordinates,
  fetchFn: FetchFn = (url) => fetch(url),
): Promise<RouteDirections | null> {
  try {
    const response = await fetchFn(osrmRouteUrl(origin, destination));
    if (!response.ok) return null;
    return parseOsrmRoute(await response.json());
  } catch {
    return null;
  }
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1).replace('.', ',')} km`;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
