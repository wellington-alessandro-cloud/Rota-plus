// Detecção inicial da transportadora pelo código/texto da etiqueta e cor automática.
// Sem seção "Empresas", sem escolha de cor pelo usuário: o app decide.

const PATTERNS: Array<{ carrier: string; test: RegExp }> = [
  { carrier: 'Mercado Livre', test: /mercado\s*livre|mercado\s*envios|^(MLB|MELI|ML)[-\s]?\d/i },
  { carrier: 'Amazon', test: /amazon|^TBA\d/i },
  { carrier: 'Shopee', test: /shopee|shopee\s*express|^SPX|^BR\d{10,}$/i },
  { carrier: '99 Entregas', test: /^99\b|99\s*entregas/i },
  { carrier: 'Correios', test: /correios|^[A-Z]{2}\d{9}[A-Z]{2}$/i },
  { carrier: 'Loggi', test: /loggi/i },
  { carrier: 'Jadlog', test: /jadlog/i },
  { carrier: 'Total Express', test: /total\s*express/i },
  { carrier: 'Azul Cargo', test: /azul\s*cargo/i },
  { carrier: 'Magalu Entregas', test: /magalu|magazine\s*luiza/i },
];

/**
 * Tenta identificar a transportadora a partir do código lido ou de um texto
 * colado da etiqueta. Retorna null quando não reconhece — a tela pede só o
 * nome, uma vez, sem tela de cadastro.
 */
export function detectCarrier(codeOrText: string): string | null {
  const text = codeOrText.trim();
  if (!text) return null;
  for (const { carrier, test } of PATTERNS) {
    if (test.test(text)) return carrier;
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
