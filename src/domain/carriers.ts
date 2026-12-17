// Detecção inicial da transportadora pelo código/texto da etiqueta e cor automática.
// Sem seção "Empresas", sem escolha de cor pelo usuário: o app decide.
// Padrões conservadores: nome da transportadora no texto do QR ou prefixo
// conhecido do código. Código genérico sem prefixo NÃO é chutado — a tela
// pede o nome uma vez, com botões rápidos de um toque.
// Aprendizado: ao confirmar manualmente a transportadora de um código não
// reconhecido, o app salva a assinatura desse código (prefixo alfabético +
// comprimento + estrutura letras/dígitos) e reconhece os próximos sozinho.
// Código numérico genérico (sem prefixo de 2+ letras) tem confiança baixa:
// só automatiza depois de 2 confirmações de códigos distintos, para não
// confundir transportadoras que usam só números de mesmo comprimento.

import type { LearnedCarrierPattern } from './types';

/** Transportadoras dos botões rápidos (um toque) quando não reconhecemos. */
export const QUICK_CARRIERS = [
  'Mercado Livre',
  'Shopee',
  'Amazon',
  'Correios',
  'Loggi',
  'Jadlog',
  'Total Express',
  'Magalu Entregas',
  '99 Entregas',
  'Outra',
] as const;

const NAME_PATTERNS: Array<{ carrier: string; test: RegExp }> = [
  { carrier: 'Mercado Livre', test: /mercado\s*(livre|envios)|mercadolivre/i },
  { carrier: 'Shopee', test: /shopee/i },
  { carrier: 'Amazon', test: /amazon/i },
  { carrier: 'Correios', test: /correios|sedex|pac\b/i },
  { carrier: 'Loggi', test: /loggi/i },
  { carrier: 'Jadlog', test: /jadlog/i },
  { carrier: 'Total Express', test: /total\s*express/i },
  { carrier: 'Azul Cargo', test: /azul\s*cargo/i },
  { carrier: 'Magalu Entregas', test: /magalu|magazine\s*luiza/i },
  { carrier: '99 Entregas', test: /99\s*entregas|99entregas/i },
  { carrier: 'iFood', test: /ifood/i },
  { carrier: 'Keeta', test: /keeta/i },
  { carrier: 'J&T Express', test: /j\s*&\s*t\s*express|jt\s*express/i },
  { carrier: 'Sequoia', test: /sequoia/i },
  { carrier: 'Braspress', test: /braspress/i },
  { carrier: 'Anjun', test: /anjun/i },
  { carrier: 'Cainiao', test: /cainiao|aliexpress/i },
  { carrier: 'Shein', test: /shein/i },
];

// Prefixos de código de rastreio (aplicados ao código sem espaços/hífens).
const CODE_PATTERNS: Array<{ carrier: string; test: RegExp }> = [
  // Mercado Livre / Mercado Envios: MLB..., MELI...
  { carrier: 'Mercado Livre', test: /^(MLB|MELI)\d/i },
  // Amazon Logistics: TBA + dígitos
  { carrier: 'Amazon', test: /^TBA\d{6,}$/i },
  // Shopee Express: SPXBR... / SPX... ; Shopee: BR + 12+ dígitos
  { carrier: 'Shopee', test: /^SPX(BR)?\d/i },
  { carrier: 'Shopee', test: /^BR\d{12,}$/i },
  // Correios padrão S10: 2 letras + 9 dígitos + 2 letras (ex.: AA123456789BR)
  { carrier: 'Correios', test: /^[A-Z]{2}\d{9}[A-Z]{2}$/i },
  // J&T Express Brasil: JT + dígitos/letras
  { carrier: 'J&T Express', test: /^JT\d{8,}$/i },
  // Cainiao/AliExpress: LP + dígitos
  { carrier: 'Cainiao', test: /^LP\d{10,}$/i },
  // Azul Cargo AWB começa com 577
  { carrier: 'Azul Cargo', test: /^577\d{8,}$/ },
];

/** Normaliza um código para assinatura: maiúsculas, sem espaços/hífens. */
export function normalizeCode(code: string): string {
  return (code ?? '').trim().toUpperCase().replace(/[\s-]/g, '');
}

export interface CodeSignature {
  prefix: string;
  length: number;
  structure: string;
  confidence: 'high' | 'low';
}

/**
 * Extrai a assinatura conservadora de um código, ou null se ele não serve
 * para aprendizado (curto demais ou com caracteres fora de letras/dígitos).
 * Ex.: "SPXBR1234567890" -> prefixo "SPXBR", 15, "L5D10", confiança alta.
 * "123456789012" -> prefixo "", 12, "D12", confiança baixa.
 */
export function codeSignature(code: string): CodeSignature | null {
  const normalized = normalizeCode(code);
  if (normalized.length < 6 || !/^[A-Z0-9]+$/.test(normalized)) return null;
  const prefix = normalized.match(/^[A-Z]+/)?.[0] ?? '';
  const structure = normalized.replace(/[A-Z]+|\d+/g, (run) =>
    /^\d+$/.test(run) ? `D${run.length}` : `L${run.length}`,
  );
  return {
    prefix,
    length: normalized.length,
    structure,
    confidence: prefix.length >= 2 ? 'high' : 'low',
  };
}

function signatureMatches(pattern: LearnedCarrierPattern, code: string): boolean {
  const sig = codeSignature(code);
  return (
    sig !== null &&
    sig.prefix === pattern.prefix &&
    sig.length === pattern.length &&
    sig.structure === pattern.structure
  );
}

/** Padrão aprendido já pode automatizar? Alta: sim. Baixa: 2+ confirmações. */
export function isPatternActive(pattern: LearnedCarrierPattern): boolean {
  return pattern.confidence === 'high' || pattern.confirmations >= 2;
}

/**
 * Aprende (ou reforça) o padrão de um código cuja transportadora o
 * entregador confirmou manualmente. Não aprende quando um padrão conhecido
 * já reconhece o código (nada a aprender, ou conflito com a confirmação),
 * nem conta o mesmo código duas vezes. Padrão igual confirmado para outra
 * transportadora fica ambíguo e para de automatizar (ver detectCarrier).
 */
export function learnCarrierPattern(
  patterns: LearnedCarrierPattern[] | undefined,
  code: string,
  carrier: string,
): LearnedCarrierPattern[] {
  const current = patterns ?? [];
  const name = carrier.trim();
  const normalized = normalizeCode(code);
  const sig = codeSignature(normalized);
  if (!name || !sig) return current;
  if (detectCarrier(normalized) !== null) return current;

  const sameSignature = (p: LearnedCarrierPattern) =>
    p.prefix === sig.prefix && p.length === sig.length && p.structure === sig.structure;
  const existing = current.find(
    (p) => sameSignature(p) && carrierKey(p.carrier) === carrierKey(name),
  );
  if (existing) {
    if (existing.sampleCodes.includes(normalized)) return current;
    return current.map((p) =>
      p === existing
        ? {
            ...p,
            confirmations: p.confirmations + 1,
            sampleCodes: [...p.sampleCodes, normalized].slice(-3),
          }
        : p,
    );
  }
  return [
    ...current,
    {
      carrier: name,
      prefix: sig.prefix,
      length: sig.length,
      structure: sig.structure,
      confidence: sig.confidence,
      confirmations: 1,
      sampleCodes: [normalized],
      learnedAt: new Date().toISOString(),
    },
  ];
}

/**
 * Tenta identificar a transportadora a partir do código lido ou do texto
 * do QR da etiqueta: primeiro os padrões conhecidos, depois os aprendidos
 * por confirmação manual. Retorna null quando não reconhece (ou quando um
 * padrão aprendido ficou ambíguo entre duas transportadoras) — a tela pede
 * só o nome, uma vez, com botões rápidos, sem tela de cadastro.
 */
export function detectCarrier(
  codeOrText: string,
  learned: LearnedCarrierPattern[] = [],
): string | null {
  const text = (codeOrText ?? '').trim();
  if (!text) return null;
  for (const { carrier, test } of NAME_PATTERNS) {
    if (test.test(text)) return carrier;
  }
  // Código isolado: remove espaços/hífens e testa prefixos conhecidos.
  // Também testa tokens dentro de um texto maior (ex.: QR com vários campos).
  const tokens = text.split(/[\s,;|]+/).filter(Boolean);
  for (const token of [text, ...tokens]) {
    const code = token.replace(/[\s-]/g, '');
    for (const { carrier, test } of CODE_PATTERNS) {
      if (test.test(code)) return carrier;
    }
  }
  // Padrões aprendidos: só os ativos e sem ambiguidade entre transportadoras.
  const matched = new Set<string>();
  for (const token of [text, ...tokens]) {
    for (const pattern of learned) {
      if (isPatternActive(pattern) && signatureMatches(pattern, token)) {
        matched.add(pattern.carrier);
      }
    }
  }
  return matched.size === 1 ? [...matched][0] : null;
}

const KNOWN_COLORS: Record<string, string> = {
  'mercado livre': '#B58900',
  amazon: '#E47911',
  shopee: '#EE4D2D',
  '99 entregas': '#C9A227',
  correios: '#1B4F9C',
  loggi: '#00A6A6',
  jadlog: '#C8102E',
  'total express': '#5B2D90',
  'azul cargo': '#0033A0',
  'magalu entregas': '#0086FF',
  ifood: '#EA1D2C',
  keeta: '#FFC400',
  'j&t express': '#D32F2F',
  sequoia: '#2E7D32',
  braspress: '#1565C0',
  anjun: '#6A1B9A',
  cainiao: '#FF6A00',
  shein: '#111111',
};

const PALETTE = [
  '#0E7C3E', '#7C3AED', '#DB2777', '#2563EB', '#D97706',
  '#0891B2', '#65A30D', '#9333EA', '#C026D3', '#0F766E',
];

/** Cor automática e estável por transportadora (mesmo nome = mesma cor). */
export function carrierColor(carrier: string): string {
  const key = carrier.trim().toLowerCase();
  if (KNOWN_COLORS[key]) return KNOWN_COLORS[key];
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}

/** Normaliza o nome para comparar transportadoras sem duplicar por caixa/espaço. */
export function carrierKey(carrier: string): string {
  return carrier.trim().toLowerCase().replace(/\s+/g, ' ');
}
