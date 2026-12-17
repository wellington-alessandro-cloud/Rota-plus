// Regras da operação: cadastro, limite diário, valor uma vez por
// transportadora, duplicidade, conclusão e relatório por transportadora.
// Funções puras: recebem o estado e devolvem um novo estado.

import { carrierKey } from './carriers';
import {
  FREE_ALERT_1,
  FREE_ALERT_2,
  FREE_DAILY_LIMIT,
  PROBLEM_INSTRUCTION,
  newId,
  todayISO,
} from './types';
import type {
  AppState,
  Coordinates,
  Operation,
  PackageSize,
  Pkg,
} from './types';

export function emptyState(): AppState {
  return {
    profile: {
      driverName: '',
      vehicleName: '',
      plate: '',
      mapPreference: 'ask',
      plan: 'free',
      onboarded: false,
    },
    operations: [],
    dailyCounts: {},
    learnedCarrierPatterns: [],
  };
}

export function createOperation(dateISO: string = todayISO(), demo = false): Operation {
  return {
    id: newId('op'),
    dateISO,
    startedAt: new Date().toISOString(),
    status: 'active',
    packages: [],
    carrierValues: {},
    demo,
  };
}

/** Operação ativa de hoje; cria uma nova se não houver. */
export function ensureActiveOperation(state: AppState): { state: AppState; operation: Operation } {
  const today = todayISO();
  const existing = state.operations.find(
    (op) => op.status === 'active' && op.dateISO === today,
  );
  if (existing) return { state, operation: existing };
  const operation = createOperation(today);
  return {
    state: { ...state, operations: [operation, ...state.operations] },
    operation,
  };
}

export function replaceOperation(state: AppState, operation: Operation): AppState {
  return {
    ...state,
    operations: state.operations.map((op) => (op.id === operation.id ? operation : op)),
  };
}

export interface NewPackageInput {
  code: string;
  carrier: string;
  recipient?: string;
  address: string;
  neighborhood: string;
  city: string;
  cep?: string;
  size: PackageSize;
  coords?: Coordinates;
  /** Valor por entrega (centavos). Obrigatório só na 1ª vez da transportadora. */
  valueCents?: number;
  demo?: boolean;
}

export type AddPackageResult =
  | { ok: true; state: AppState; pkg: Pkg; alert?: 'alert40' | 'alert45' }
  | { ok: false; error: 'duplicate' | 'limit' | 'needs-value' | 'invalid'; message: string };

function normalizeCode(code: string): string {
  return code.trim().toUpperCase().replace(/[\s-]/g, '');
}

/** true se a caixinha de valor deve aparecer para esta transportadora. */
export function needsValuePrompt(operation: Operation, carrier: string): boolean {
  return !(carrierKey(carrier) in operation.carrierValues);
}

export function dailyCount(state: AppState, dateISO: string = todayISO()): number {
  return state.dailyCounts[dateISO] ?? 0;
}

export function addPackage(
  state: AppState,
  operationId: string,
  input: NewPackageInput,
): AddPackageResult {
  const operation = state.operations.find((op) => op.id === operationId);
  if (!operation) return { ok: false, error: 'invalid', message: 'Operação não encontrada.' };
  if (!input.code.trim() || !input.carrier.trim() || !input.address.trim()) {
    return { ok: false, error: 'invalid', message: 'Preencha código, transportadora e endereço.' };
  }

  // Duplicidade: mesmo código na operação não entra de novo nem consome limite.
  const code = normalizeCode(input.code);
  if (operation.packages.some((p) => normalizeCode(p.code) === code)) {
    return {
      ok: false,
      error: 'duplicate',
      message: `O pacote ${input.code.trim()} já foi cadastrado nesta operação.`,
    };
  }

  // Valor: pedido uma única vez por transportadora em cada operação.
  const key = carrierKey(input.carrier);
  const knownValue = operation.carrierValues[key];
  if (knownValue === undefined && input.valueCents === undefined) {
    return {
      ok: false,
      error: 'needs-value',
      message: `Quanto a ${input.carrier.trim()} paga por entrega?`,
    };
  }
  const valueCents = knownValue ?? input.valueCents ?? 0;

  // Limite do plano grátis: 50 pacotes cadastrados por dia, somando operações.
  const today = todayISO();
  const countToday = dailyCount(state, today);
  const isFree = state.profile.plan === 'free';
  if (isFree && countToday >= FREE_DAILY_LIMIT) {
    return {
      ok: false,
      error: 'limit',
      message: `Limite do plano grátis atingido: ${FREE_DAILY_LIMIT} pacotes hoje.`,
    };
  }

  const pkg: Pkg = {
    id: newId('pkg'),
    code: input.code.trim(),
    carrier: input.carrier.trim(),
    recipient: input.recipient?.trim() || undefined,
    address: input.address.trim(),
    neighborhood: input.neighborhood.trim(),
    city: input.city.trim(),
    cep: input.cep?.trim() || undefined,
    size: input.size,
    valueCents,
    status: 'pending',
    coords: input.coords,
    countedInLimit: isFree,
    createdAt: new Date().toISOString(),
    demo: input.demo,
  };

  const nextOperation: Operation = {
    ...operation,
    packages: [...operation.packages, pkg],
    carrierValues:
      knownValue === undefined
        ? { ...operation.carrierValues, [key]: valueCents }
        : operation.carrierValues,
  };

  const nextCount = countToday + 1;
  const nextState: AppState = {
    ...replaceOperation(state, nextOperation),
    dailyCounts: { ...state.dailyCounts, [today]: nextCount },
  };

  const alert =
    isFree && nextCount === FREE_ALERT_1
      ? 'alert40'
      : isFree && nextCount === FREE_ALERT_2
        ? 'alert45'
        : undefined;

  return { ok: true, state: nextState, pkg, alert };
}

/** Remove pacote cadastrado por erro; devolve o consumo do limite diário. */
export function removePackage(state: AppState, operationId: string, packageId: string): AppState {
  const operation = state.operations.find((op) => op.id === operationId);
  const pkg = operation?.packages.find((p) => p.id === packageId);
  if (!operation || !pkg) return state;
  const nextOperation: Operation = {
    ...operation,
    packages: operation.packages.filter((p) => p.id !== packageId),
  };
  let nextState = replaceOperation(state, nextOperation);
  if (pkg.countedInLimit) {
    const day = operation.dateISO;
    nextState = {
      ...nextState,
      dailyCounts: {
        ...nextState.dailyCounts,
        [day]: Math.max(0, (nextState.dailyCounts[day] ?? 0) - 1),
      },
    };
  }
  return nextState;
}

/** Corrige o valor de uma transportadora (acesso discreto, sem campo visível). */
export function setCarrierValue(
  state: AppState,
  operationId: string,
  carrier: string,
  valueCents: number,
): AppState {
  const operation = state.operations.find((op) => op.id === operationId);
  if (!operation) return state;
  const key = carrierKey(carrier);
  const nextOperation: Operation = {
    ...operation,
    carrierValues: { ...operation.carrierValues, [key]: valueCents },
    packages: operation.packages.map((p) =>
      carrierKey(p.carrier) === key ? { ...p, valueCents } : p,
    ),
  };
  return replaceOperation(state, nextOperation);
}

export function markDelivered(state: AppState, operationId: string, packageId: string): AppState {
  return updatePackage(state, operationId, packageId, (p) => ({ ...p, status: 'delivered' }));
}

export type MarkProblemResult =
  | { ok: true; state: AppState }
  | { ok: false; message: string };

/** Não entregue exige justificativa da lista e foto da etiqueta ou do local. */
export function markProblem(
  state: AppState,
  operationId: string,
  packageId: string,
  reason: string,
  photoUri: string,
): MarkProblemResult {
  if (!reason.trim()) return { ok: false, message: 'Escolha a justificativa.' };
  if (!photoUri.trim()) {
    return { ok: false, message: 'Tire uma foto da etiqueta ou do local de destino.' };
  }
  const nextState = updatePackage(state, operationId, packageId, (p) => ({
    ...p,
    status: 'problem',
    problem: {
      reason: reason.trim(),
      photoUri,
      instruction: PROBLEM_INSTRUCTION,
      registeredAt: new Date().toISOString(),
    },
  }));
  return { ok: true, state: nextState };
}

function updatePackage(
  state: AppState,
  operationId: string,
  packageId: string,
  fn: (pkg: Pkg) => Pkg,
): AppState {
  const operation = state.operations.find((op) => op.id === operationId);
  if (!operation) return state;
  return replaceOperation(state, {
    ...operation,
    packages: operation.packages.map((p) => (p.id === packageId ? fn(p) : p)),
  });
}

export function finishOperation(state: AppState, operationId: string): AppState {
  const operation = state.operations.find((op) => op.id === operationId);
  if (!operation) return state;
  return replaceOperation(state, {
    ...operation,
    status: 'finished',
    finishedAt: new Date().toISOString(),
  });
}

export interface CarrierReportRow {
  carrier: string;
  read: number;
  delivered: number;
  notDelivered: number;
  /** Soma só dos entregues (centavos). Nunca chamar de lucro. */
  subtotalCents: number;
  /** Valor dos não entregues, que não entra no total (centavos). */
  notReceivedCents: number;
}

export function carrierReport(operation: Operation): CarrierReportRow[] {
  const rows = new Map<string, CarrierReportRow>();
  for (const pkg of operation.packages) {
    const key = carrierKey(pkg.carrier);
    const row =
      rows.get(key) ??
      ({
        carrier: pkg.carrier,
        read: 0,
        delivered: 0,
        notDelivered: 0,
        subtotalCents: 0,
        notReceivedCents: 0,
      } satisfies CarrierReportRow);
    row.read += 1;
    if (pkg.status === 'delivered') {
      row.delivered += 1;
      row.subtotalCents += pkg.valueCents;
    } else if (pkg.status === 'problem') {
      row.notDelivered += 1;
      row.notReceivedCents += pkg.valueCents;
    }
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.carrier.localeCompare(b.carrier, 'pt-BR'));
}

export interface OperationSummary {
  total: number;
  delivered: number;
  notDelivered: number;
  pending: number;
  /** Total recebido: somente pacotes entregues (centavos). */
  totalReceivedCents: number;
  notReceivedCents: number;
  byCarrier: CarrierReportRow[];
}

export function operationSummary(operation: Operation): OperationSummary {
  const byCarrier = carrierReport(operation);
  return {
    total: operation.packages.length,
    delivered: operation.packages.filter((p) => p.status === 'delivered').length,
    notDelivered: operation.packages.filter((p) => p.status === 'problem').length,
    pending: operation.packages.filter((p) => p.status === 'pending').length,
    totalReceivedCents: byCarrier.reduce((s, r) => s + r.subtotalCents, 0),
    notReceivedCents: byCarrier.reduce((s, r) => s + r.notReceivedCents, 0),
    byCarrier,
  };
}

/** Histórico agrupado por data da rota, mais recente primeiro. */
export function historyByDate(
  operations: Operation[],
): Array<{ dateISO: string; operations: Operation[] }> {
  const byDate = new Map<string, Operation[]>();
  for (const op of operations) {
    const list = byDate.get(op.dateISO) ?? [];
    list.push(op);
    byDate.set(op.dateISO, list);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([dateISO, ops]) => ({
      dateISO,
      operations: [...ops].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    }));
}
