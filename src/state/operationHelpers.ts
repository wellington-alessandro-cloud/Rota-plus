// Ponte entre domínio e telas: ordem da rota + atribuição de lotes.

import { assignLots, lotLetter, reorganize } from '../domain/lots';
import type { ReorganizeTransition } from '../domain/lots';
import { replaceOperation } from '../domain/operation';
import { orderStops } from '../domain/route';
import type { Stop } from '../domain/route';
import { LOT_MAX_PACKAGES, LOT_MAX_VOLUME, SIZE_VOLUME } from '../domain/types';
import type { AppState, Coordinates, Operation, Pkg } from '../domain/types';

export interface RouteView {
  stops: Stop[];
  optimized: boolean;
  totalKm?: number;
  /** Pacotes pendentes na ordem das paradas. */
  orderedPending: Pkg[];
}

export function routeView(operation: Operation, origin?: Coordinates): RouteView {
  const pending = operation.packages.filter((p) => p.status === 'pending');
  const { stops, optimized, totalKm } = orderStops(pending, origin, operation.manualStopOrder);
  return {
    stops,
    optimized,
    totalKm,
    orderedPending: stops.flatMap((s) => s.packages),
  };
}

/**
 * Coloca pacotes pendentes ainda sem posição no primeiro lote com espaço
 * (respeitando 10 pacotes e volume 10), sem mexer nos já organizados.
 */
export function placeUnassigned(operation: Operation, origin?: Coordinates): Operation {
  const { orderedPending } = routeView(operation, origin);
  const unassigned = orderedPending.filter((p) => !p.lotCode);
  if (unassigned.length === 0) return operation;

  const pending = operation.packages.filter((p) => p.status === 'pending' && p.lot);
  const occupancy = new Map<string, { count: number; volume: number }>();
  for (const pkg of pending) {
    const occ = occupancy.get(pkg.lot!) ?? { count: 0, volume: 0 };
    occ.count += 1;
    occ.volume += SIZE_VOLUME[pkg.size];
    occupancy.set(pkg.lot!, occ);
  }

  const placements = new Map<string, { lot: string; lotCode: string }>();
  for (const pkg of unassigned) {
    let lotIndex = 0;
    for (;;) {
      const lot = lotLetter(lotIndex);
      const occ = occupancy.get(lot) ?? { count: 0, volume: 0 };
      if (
        occ.count < LOT_MAX_PACKAGES &&
        occ.volume + SIZE_VOLUME[pkg.size] <= LOT_MAX_VOLUME
      ) {
        occ.count += 1;
        occ.volume += SIZE_VOLUME[pkg.size];
        occupancy.set(lot, occ);
        placements.set(pkg.id, { lot, lotCode: `${lot}${occ.count}` });
        break;
      }
      lotIndex += 1;
    }
  }

  return {
    ...operation,
    packages: operation.packages.map((p) => {
      const placement = placements.get(p.id);
      return placement ? { ...p, ...placement } : p;
    }),
  };
}

/** Reatribui todos os lotes pendentes pela ordem atual da rota. */
export function reorganizeByRoute(
  state: AppState,
  operation: Operation,
  origin?: Coordinates,
): { state: AppState; transitions: ReorganizeTransition[] } {
  const { orderedPending } = routeView(operation, origin);
  const { packages, transitions } = reorganize(
    operation.packages,
    orderedPending.map((p) => p.id),
  );
  return {
    state: replaceOperation(state, { ...operation, packages }),
    transitions,
  };
}

/** Atribuição inicial completa (ex.: ao carregar a demonstração). */
export function assignAllLots(operation: Operation, origin?: Coordinates): Operation {
  const { orderedPending } = routeView(operation, origin);
  const rest = operation.packages.filter((p) => p.status !== 'pending');
  return { ...operation, packages: assignLots(orderedPending, rest) };
}
