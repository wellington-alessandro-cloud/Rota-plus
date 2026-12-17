// Detecção inicial da transportadora pelo código/texto da etiqueta e cor automática.
// Sem seção "Empresas", sem escolha de cor pelo usuário: o app decide.
// Padrões conservadores: nome da transportadora no texto do QR ou prefixo
// conhecido do código. Código genérico sem prefixo NÃO é chutado — a tela
// pede o nome uma vez, com botões rápidos de um toque.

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

/**
 * Tenta identificar a transportadora a partir do código lido ou do texto
 * do QR da etiqueta. Retorna null quando não reconhece — a tela pede só o
 * nome, uma vez, com botões rápidos, sem tela de cadastro.
 */
export function detectCarrier(codeOrText: string): string | null {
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
  return null;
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
