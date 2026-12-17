// Tipos centrais do domínio do Rota+.
// Este arquivo não importa nada de React Native: a lógica é testável isolada.

export type PackageSize = 'P' | 'M' | 'G';

export type PackageStatus = 'pending' | 'delivered' | 'problem';

export type MapPreference = 'ask' | 'rota' | 'waze' | 'google' | 'apple';

export type Plan = 'free' | 'paid-demo';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface ProblemInfo {
  reason: string;
  photoUri: string;
  /** Orientação exibida ao motorista após registrar o problema. */
  instruction: string;
  registeredAt: string;
}

export interface Pkg {
  id: string;
  code: string;
  carrier: string;
  /** Quem recebe o pacote (v0.2; opcional p/ compatibilidade). */
  recipient?: string;
  address: string;
  neighborhood: string;
  city: string;
  cep?: string;
  size: PackageSize;
  /** Valor pago por esta entrega, em centavos. */
  valueCents: number;
  status: PackageStatus;
  coords?: Coordinates;
  /** Código de posição no veículo, ex.: "A1", "B3". */
  lotCode?: string;
  /** Letra do lote atual, ex.: "A". */
  lot?: string;
  /** Se este cadastro consumiu o limite diário do plano grátis. */
  countedInLimit: boolean;
  problem?: ProblemInfo;
  createdAt: string;
  demo?: boolean;
}

export interface Operation {
  id: string;
  /** Data da rota no formato yyyy-mm-dd (data local). */
  dateISO: string;
  startedAt: string;
  finishedAt?: string;
  status: 'active' | 'finished';
  packages: Pkg[];
  /** Valor por entrega de cada transportadora nesta operação (centavos). */
  carrierValues: Record<string, number>;
  /** Ordem manual das paradas (chaves de endereço), quando usada. */
  manualStopOrder?: string[];
  demo?: boolean;
}

export interface Profile {
  driverName: string;
  vehicleName: string;
  plate: string;
  mapPreference: MapPreference;
  plan: Plan;
  onboarded: boolean;
}

/**
 * Padrão de código aprendido quando o entregador confirma manualmente a
 * transportadora de um código não reconhecido. Assinatura conservadora:
 * prefixo alfabético inicial + comprimento total + estrutura letras/dígitos.
 * Sem seção "Empresas" visível: fica só no estado, o app decide.
 */
export interface LearnedCarrierPattern {
  carrier: string;
  /** Prefixo alfabético inicial do código ('' em código numérico puro). */
  prefix: string;
  /** Comprimento total do código normalizado (sem espaços/hífens). */
  length: number;
  /** Estrutura em blocos, ex.: "L5D10", "L2D9L2", "D12". */
  structure: string;
  /** 'high': prefixo com 2+ letras, automatiza na 1ª confirmação.
   *  'low': numérico/genérico, só automatiza após 2 confirmações distintas. */
  confidence: 'high' | 'low';
  /** Códigos distintos que confirmaram este padrão. */
  confirmations: number;
  /** Amostras (máx. 3) para não contar o mesmo pacote duas vezes. */
  sampleCodes: string[];
  learnedAt: string;
}

export interface AppState {
  profile: Profile;
  operations: Operation[];
  /** Pacotes cadastrados por dia (yyyy-mm-dd), somando todas as operações. */
  dailyCounts: Record<string, number>;
  /** Padrões de código aprendidos por confirmação manual (opcional p/
   *  compatibilidade com estados salvos antes desta versão). */
  learnedCarrierPatterns?: LearnedCarrierPattern[];
}

export const FREE_DAILY_LIMIT = 50;
export const FREE_ALERT_1 = 40;
export const FREE_ALERT_2 = 45;

/** Capacidade de cada banco/zona: no máximo 10 pacotes e volume total 10. */
export const LOT_MAX_PACKAGES = 10;
export const LOT_MAX_VOLUME = 10;
export const SIZE_VOLUME: Record<PackageSize, number> = { P: 1, M: 2, G: 3 };

export const PROBLEM_REASONS = [
  'Cliente ausente',
  'Endereço não encontrado',
  'Endereço incompleto ou errado',
  'Cliente recusou o pacote',
  'Local fechado',
  'Área de risco / sem acesso',
  'Outro motivo',
] as const;

export const PROBLEM_INSTRUCTION =
  'Deposite o pacote ao cliente em local seguro e registre foto, ou devolva ao local de coleta.';

export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateBR(dateISO: string): string {
  const [y, m, d] = dateISO.split('-');
  return `${d}/${m}/${y}`;
}

export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

let idCounter = 0;
export function newId(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;
}
