// Organização física dos pacotes no veículo (LoadMap™).
// Lote A sempre no banco do passageiro; cada banco: máx. 10 pacotes e volume 10
// (P=1, M=2, G=3). Quando o A termina, reorganiza: B→A e os seguintes avançam.

import { LOT_MAX_PACKAGES, LOT_MAX_VOLUME, SIZE_VOLUME } from './types';
import type { Pkg } from './types';

export function lotLetter(index: number): string {
  // A, B, C, ... Z, AA, AB...
  let n = index;
  let letter = '';
  do {
    letter = String.fromCharCode(65 + (n % 26)) + letter;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return letter;
}

export function lotLocation(lot: string): string {
  switch (lot) {
    case 'A':
      return 'Banco do passageiro';
    case 'B':
      return 'Banco traseiro';
    case 'C':
      return 'Porta-malas';
    default:
      return `Zona ${lot}`;
  }
}

export interface LotGroup {
  lot: string;
  location: string;
  packages: Pkg[];
  volumeUsed: number;
  volumeMax: number;
}

/**
 * Atribui lote/posição aos pacotes pendentes seguindo a ordem da rota
 * (pacotes já ordenados por parada). Pacotes entregues/com problema mantêm o
 * código que tinham. Retorna novos objetos, sem mutar a entrada.
 */
export function assignLots(orderedPending: Pkg[], others: Pkg[] = []): Pkg[] {
  const result: Pkg[] = [];
  let lotIndex = 0;
  let countInLot = 0;
  let volumeInLot = 0;

  for (const pkg of orderedPending) {
    const volume = SIZE_VOLUME[pkg.size];
    const fits =
      countInLot < LOT_MAX_PACKAGES && volumeInLot + volume <= LOT_MAX_VOLUME;
    if (!fits && countInLot > 0) {
      lotIndex += 1;
      countInLot = 0;
      volumeInLot = 0;
    }
    const lot = lotLetter(lotIndex);
    countInLot += 1;
    volumeInLot += volume;
    result.push({ ...pkg, lot, lotCode: `${lot}${countInLot}` });
  }
  return [...result, ...others];
}

export function groupByLot(packages: Pkg[]): LotGroup[] {
  const byLot = new Map<string, Pkg[]>();
  for (const pkg of packages) {
    if (!pkg.lot) continue;
    const list = byLot.get(pkg.lot) ?? [];
    list.push(pkg);
    byLot.set(pkg.lot, list);
  }
  return [...byLot.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([lot, pkgs]) => ({
      lot,
      location: lotLocation(lot),
      packages: [...pkgs].sort((a, b) =>
        (a.lotCode ?? '').localeCompare(b.lotCode ?? '', 'pt-BR', { numeric: true }),
      ),
      volumeUsed: pkgs.reduce((sum, p) => sum + SIZE_VOLUME[p.size], 0),
      volumeMax: LOT_MAX_VOLUME,
    }));
}

/** true quando não há pacote pendente no lote A e ainda há pendentes depois. */
export function canReorganize(packages: Pkg[]): boolean {
  const pending = packages.filter((p) => p.status === 'pending');
  const pendingInA = pending.some((p) => p.lot === 'A');
  const pendingLater = pending.some((p) => p.lot && p.lot !== 'A');
  return !pendingInA && pendingLater;
}

export interface ReorganizeTransition {
  packageId: string;
  code: string;
  from: string;
  to: string;
}

export interface ReorganizeResult {
  packages: Pkg[];
  transitions: ReorganizeTransition[];
}

/**
 * Move os lotes pendentes uma posição para frente (B→A, C→B...), preservando
 * a ordem da rota e respeitando a capacidade de cada banco. Devolve as
 * transições para a tela mostrar "antigo B1 → agora A1".
 */
export function reorganize(packages: Pkg[], orderedPendingIds: string[]): ReorganizeResult {
  const byId = new Map(packages.map((p) => [p.id, p]));
  const orderedPending = orderedPendingIds
    .map((id) => byId.get(id))
    .filter((p): p is Pkg => Boolean(p) && p!.status === 'pending');
  const rest = packages.filter((p) => p.status !== 'pending');
  const reassigned = assignLots(orderedPending, rest);
  const transitions: ReorganizeTransition[] = [];
  for (const pkg of reassigned) {
    const before = byId.get(pkg.id);
    if (before?.lotCode && pkg.lotCode && before.lotCode !== pkg.lotCode) {
      transitions.push({
        packageId: pkg.id,
        code: pkg.code,
        from: before.lotCode,
        to: pkg.lotCode,
      });
    }
  }
  return { packages: reassigned, transitions };
}
