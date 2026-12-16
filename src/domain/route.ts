// Agrupamento por endereço (paradas) e ordenação econômica da rota.
// Com coordenadas: vizinho mais próximo + melhoria 2-opt simples.
// Sem coordenadas: mantém a ordem manual definida pelo entregador.

import type { Coordinates, Pkg } from './types';

export interface Stop {
  /** Chave normalizada do endereço. */
  key: string;
  address: string;
  neighborhood: string;
  city: string;
  coords?: Coordinates;
  packages: Pkg[];
}

export function normalizeAddressPart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function stopKeyOf(pkg: Pick<Pkg, 'address' | 'neighborhood' | 'city'>): string {
  return [
    normalizeAddressPart(pkg.address),
    normalizeAddressPart(pkg.neighborhood),
    normalizeAddressPart(pkg.city),
  ].join('|');
}

/** Agrupa pacotes do mesmo endereço em uma única parada. */
export function groupStops(packages: Pkg[]): Stop[] {
  const byKey = new Map<string, Stop>();
  for (const pkg of packages) {
    const key = stopKeyOf(pkg);
    const existing = byKey.get(key);
    if (existing) {
      existing.packages.push(pkg);
      if (!existing.coords && pkg.coords) existing.coords = pkg.coords;
    } else {
      byKey.set(key, {
        key,
        address: pkg.address,
        neighborhood: pkg.neighborhood,
        city: pkg.city,
        coords: pkg.coords,
        packages: [pkg],
      });
    }
  }
  return [...byKey.values()];
}

export function haversineKm(a: Coordinates, b: Coordinates): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function routeDistanceKm(origin: Coordinates, stops: Stop[]): number {
  let total = 0;
  let current = origin;
  for (const stop of stops) {
    if (!stop.coords) continue;
    total += haversineKm(current, stop.coords);
    current = stop.coords;
  }
  return total;
}

function nearestNeighbor(origin: Coordinates, stops: Stop[]): Stop[] {
  const remaining = [...stops];
  const ordered: Stop[] = [];
  let current = origin;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    remaining.forEach((stop, idx) => {
      if (!stop.coords) return;
      const d = haversineKm(current, stop.coords);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    const [next] = remaining.splice(bestIdx, 1);
    ordered.push(next);
    if (next.coords) current = next.coords;
  }
  return ordered;
}

/** Melhoria 2-opt para caminho aberto a partir da origem (sem voltar ao início). */
export function twoOpt(origin: Coordinates, stops: Stop[]): Stop[] {
  const route = [...stops];
  if (route.length < 3) return route;
  let improved = true;
  let guard = 0;
  while (improved && guard < 50) {
    improved = false;
    guard += 1;
    for (let i = 0; i < route.length - 1; i += 1) {
      for (let j = i + 1; j < route.length; j += 1) {
        const candidate = [
          ...route.slice(0, i),
          ...route.slice(i, j + 1).reverse(),
          ...route.slice(j + 1),
        ];
        if (routeDistanceKm(origin, candidate) < routeDistanceKm(origin, route) - 1e-9) {
          route.splice(0, route.length, ...candidate);
          improved = true;
        }
      }
    }
  }
  return route;
}

export interface OrderedRoute {
  stops: Stop[];
  /** true quando a ordem veio do cálculo por coordenadas. */
  optimized: boolean;
  totalKm?: number;
}

/**
 * Ordena as paradas pendentes. Se todas tiverem coordenadas e houver origem,
 * otimiza (vizinho mais próximo + 2-opt). Senão, respeita a ordem manual
 * salva; paradas novas entram no fim, na ordem de cadastro.
 */
export function orderStops(
  packages: Pkg[],
  origin?: Coordinates,
  manualStopOrder?: string[],
): OrderedRoute {
  const stops = groupStops(packages);
  const allHaveCoords = stops.every((s) => s.coords);
  if (origin && allHaveCoords && stops.length > 0) {
    const optimized = twoOpt(origin, nearestNeighbor(origin, stops));
    return { stops: optimized, optimized: true, totalKm: routeDistanceKm(origin, optimized) };
  }
  if (manualStopOrder && manualStopOrder.length > 0) {
    const rank = new Map(manualStopOrder.map((key, idx) => [key, idx]));
    const sorted = [...stops].sort(
      (a, b) => (rank.get(a.key) ?? Number.MAX_SAFE_INTEGER) - (rank.get(b.key) ?? Number.MAX_SAFE_INTEGER),
    );
    return { stops: sorted, optimized: false };
  }
  return { stops, optimized: false };
}

/** Move uma parada na ordem manual e devolve a nova lista de chaves. */
export function moveStopKey(order: string[], key: string, direction: -1 | 1): string[] {
  const idx = order.indexOf(key);
  const target = idx + direction;
  if (idx < 0 || target < 0 || target >= order.length) return [...order];
  const next = [...order];
  [next[idx], next[target]] = [next[target], next[idx]];
  return next;
}
