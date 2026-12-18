// Parser do conteúdo da etiqueta: QR/código escaneado, texto de OCR da
// foto da etiqueta ou texto colado (Live Text). Quando há dados
// estruturados (JSON, pares chave:valor ou texto com CEP/rua/nome),
// extraímos receptor e endereço para preencher a tela. Código de barras
// simples continua sendo só código (+ transportadora): ele não contém
// endereço nem nome do cliente.

export interface ParsedLabel {
  code: string;
  recipient?: string;
  address?: string;
  neighborhood?: string;
  city?: string;
  cep?: string;
  carrier?: string;
  /** true quando algo além do código foi extraído. */
  structured: boolean;
}

const CEP_RE = /\b(\d{5})-?(\d{3})\b/;

export function formatCep(digits: string): string {
  const d = digits.replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

const VALID_UF = new Set([
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA',
  'PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
]);

/**
 * Cidade confiável ou undefined. OCR de etiqueta costuma gerar lixo como
 * "BR - SP" (país lido como cidade): nesses casos omitimos cidade/UF e
 * deixamos o CEP completar via ViaCEP, em vez de gravar cidade errada.
 */
export function cleanCity(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const text = value.trim().replace(/\s+/g, ' ');
  const match = text.match(/^(.+?)\s*[-/]\s*([A-Za-z]{2})$/);
  const name = (match ? match[1] : text).trim();
  const uf = match?.[2].toUpperCase();
  if (uf && !VALID_UF.has(uf)) return undefined;
  // Nome de cidade de verdade: 3+ letras, não é país/UF solta nem rua.
  if (!/^[\p{L}][\p{L} .'-]{2,}$/u.test(name)) return undefined;
  if (/^(br|brasil|brazil)$/i.test(name)) return undefined;
  if (/^(rua|av|avenida|travessa|alameda|estrada|rodovia|praça|beco|bairro|cep)\b/i.test(name)) {
    return undefined;
  }
  return uf ? `${name} - ${uf}` : name;
}

function clean(value: unknown): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  const text = String(value).trim().replace(/\s+/g, ' ');
  return text ? text : undefined;
}

function pick(obj: Record<string, unknown>, keys: string[]): string | undefined {
  const lower = new Map(Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v]));
  for (const key of keys) {
    const value = clean(lower.get(key.toLowerCase()));
    if (value) return value;
  }
  return undefined;
}

function fromObject(obj: Record<string, unknown>, raw: string): ParsedLabel | null {
  const nested = [obj, ...(Object.values(obj).filter(
    (v): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v),
  ) as Record<string, unknown>[])];
  const find = (keys: string[]) => {
    for (const o of nested) {
      const v = pick(o, keys);
      if (v) return v;
    }
    return undefined;
  };

  const street = find(['rua', 'logradouro', 'street', 'endereco', 'endereço', 'address', 'addressLine']);
  const number = find(['numero', 'número', 'number', 'num']);
  const address = street
    ? number && !street.includes(number)
      ? `${street}, ${number}`
      : street
    : undefined;
  const cepRaw = find(['cep', 'zip', 'zipcode', 'postalCode', 'codigoPostal']);
  const cepMatch = cepRaw?.match(CEP_RE) ?? raw.match(CEP_RE);

  const parsed: ParsedLabel = {
    code:
      find(['codigo', 'código', 'code', 'tracking', 'trackingCode', 'id', 'pedido', 'orderId', 'shipmentId']) ??
      raw.trim(),
    recipient: find(['receptor', 'destinatario', 'destinatário', 'recipient', 'nome', 'name', 'cliente', 'receiver']),
    address,
    neighborhood: find(['bairro', 'neighborhood', 'district']),
    city: cleanCity(find(['cidade', 'city', 'municipio', 'município'])),
    cep: cepMatch ? formatCep(cepMatch[0]) : undefined,
    carrier: find(['transportadora', 'carrier', 'empresa', 'platform', 'plataforma']),
    structured: false,
  };
  parsed.structured = Boolean(
    parsed.recipient || parsed.address || parsed.neighborhood || parsed.city || parsed.cep,
  );
  return parsed.structured || parsed.code !== raw.trim() ? parsed : null;
}

function fromKeyValues(text: string): ParsedLabel | null {
  const obj: Record<string, unknown> = {};
  for (const part of text.split(/[\n;|]+/)) {
    const m = part.match(/^\s*([\p{L} ]{2,30})\s*[:=]\s*(.+)$/u);
    if (m) obj[m[1].trim()] = m[2].trim();
  }
  return Object.keys(obj).length >= 2 ? fromObject(obj, text) : null;
}

const CARRIER_WORDS =
  /shopee|spx|amazon|mercado|correios|loggi|jadlog|total express|magalu|azul cargo|latam|buslog|sequoia|braspress|anjun|cainiao|aliexpress|shein|ifood|keeta|j&t|destinat|remetente|entrega|coleta/i;

function fromFreeText(text: string): ParsedLabel | null {
  const cepMatch = text.match(CEP_RE);
  // Rua/Av./Travessa etc. seguida de nome e número (com ou sem vírgula,
  // como o OCR costuma ler: "Rua das Flores 123").
  const streetMatch = text.match(
    /\b(Rua|Av\.?|Avenida|Travessa|Alameda|Estrada|Rodovia|Praça|Beco)\s+[^,;\n|]+?,?\s+\d+[A-Za-z]?\b/i,
  );
  if (!cepMatch && !streetMatch) return null;

  const lines = text.split(/[\n;|]+/).map((l) => l.trim()).filter(Boolean);
  // Rótulos típicos da etiqueta/OCR: "Destinatário: Maria Silva".
  const labeled = (labels: string) => {
    const m = text.match(new RegExp(`(?:${labels})\\s*[:\\-]\\s*([^\\n;|]+)`, 'i'));
    return m?.[1].trim().replace(/\s+/g, ' ');
  };
  // Nome provável: rótulo explícito ou primeira linha só com
  // letras/espaços, sem dígitos, sem ser rua nem nome de transportadora.
  const recipient =
    labeled('destinat[aá]rio|receptor|cliente|nome') ??
    lines.find(
      (l) =>
        /^[\p{L}][\p{L} .'-]{4,60}$/u.test(l) &&
        !/^(rua|av|avenida|travessa|alameda|estrada|rodovia|praça|beco|cep|bairro|cidade)\b/i.test(l) &&
        !CARRIER_WORDS.test(l) &&
        l.split(' ').length >= 2,
    );
  // Cidade/UF no formato "Joinville - SC" ou "Joinville/SC".
  const cityMatch = text.match(/([\p{L}][\p{L} ]{2,40}?)\s*[-/]\s*([A-Z]{2})\b/u);
  // Bairro após "Bairro" ou entre a rua e o CEP, quando rotulado.
  const neighborhoodMatch = text.match(/bairro\s*[:\-]?\s*([^,;\n|]+)/i);
  // Código provável: token alfanumérico longo fora do CEP.
  const codeMatch = text
    .replace(CEP_RE, ' ')
    .match(/\b(?=[A-Z0-9-]*\d)[A-Z]{2,}[- ]?\d[\w-]{4,}\b/i);

  return {
    code: codeMatch ? codeMatch[0].replace(/\s/g, '') : text.trim(),
    recipient,
    address: streetMatch?.[0].trim(),
    neighborhood: neighborhoodMatch?.[1].trim(),
    city: cityMatch ? cleanCity(`${cityMatch[1].trim()} - ${cityMatch[2]}`) : undefined,
    cep: cepMatch ? formatCep(cepMatch[0]) : undefined,
    structured: true,
  };
}

/** Interpreta o conteúdo bruto escaneado. Nunca lança erro. */
export function parseLabel(raw: string): ParsedLabel {
  const text = (raw ?? '').trim();
  if (!text) return { code: '', structured: false };

  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const json: unknown = JSON.parse(text);
      const obj = Array.isArray(json) ? json[0] : json;
      if (obj && typeof obj === 'object') {
        const parsed = fromObject(obj as Record<string, unknown>, text);
        if (parsed) return parsed;
      }
    } catch {
      // QR malformado: segue para as outras tentativas.
    }
  }

  const kv = fromKeyValues(text);
  const free = fromFreeText(text);
  if (kv && free) {
    // OCR costuma misturar rótulos e texto livre: combina os dois,
    // preferindo o campo rotulado quando existe.
    return {
      code: free.code !== text ? free.code : kv.code,
      recipient: kv.recipient ?? free.recipient,
      address: kv.address ?? free.address,
      neighborhood: kv.neighborhood ?? free.neighborhood,
      city: kv.city ?? free.city,
      cep: kv.cep ?? free.cep,
      carrier: kv.carrier ?? free.carrier,
      structured: true,
    };
  }
  return kv ?? free ?? { code: text, structured: false };
}
