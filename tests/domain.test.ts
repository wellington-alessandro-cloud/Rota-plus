import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  carrierColor,
  codeSignature,
  detectCarrier,
  learnCarrierPattern,
} from '../src/domain/carriers';
import { lookupCep } from '../src/domain/cep';
import {
  fetchDirections,
  formatDistance,
  formatDuration,
  osrmRouteUrl,
  parseOsrmRoute,
} from '../src/domain/directions';
import { cleanCity, parseLabel } from '../src/domain/label';
import { assignLots, canReorganize, groupByLot, reorganize } from '../src/domain/lots';
import {
  addPackage,
  dailyCount,
  emptyState,
  ensureActiveOperation,
  markDelivered,
  markProblem,
  needsValuePrompt,
  operationSummary,
  removePackage,
} from '../src/domain/operation';
import { groupStops, orderStops, routeDistanceKm } from '../src/domain/route';
import type { AppState, Pkg } from '../src/domain/types';

function stateWithOperation(): { state: AppState; opId: string } {
  const { state, operation } = ensureActiveOperation(emptyState());
  return { state, opId: operation.id };
}

function add(
  state: AppState,
  opId: string,
  code: string,
  carrier: string,
  valueCents?: number,
  address = `Rua ${code}, 100`,
) {
  return addPackage(state, opId, {
    code,
    carrier,
    address,
    neighborhood: 'Centro',
    city: 'Joinville',
    size: 'P',
    valueCents,
  });
}

function pkg(partial: Partial<Pkg> & { id: string; code: string }): Pkg {
  return {
    carrier: 'Amazon',
    address: `Rua ${partial.code}, 100`,
    neighborhood: 'Centro',
    city: 'Joinville',
    size: 'P',
    valueCents: 800,
    status: 'pending',
    countedInLimit: false,
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

describe('limite diário do plano grátis', () => {
  it('bloqueia o 51º pacote do dia somando operações', () => {
    let { state, opId } = stateWithOperation();
    for (let i = 1; i <= 50; i += 1) {
      const r = add(state, opId, `PKG${i}`, 'Amazon', i === 1 ? 800 : undefined);
      assert.equal(r.ok, true, `pacote ${i} deveria entrar`);
      if (r.ok) state = r.state;
    }
    assert.equal(dailyCount(state), 50);
    const blocked = add(state, opId, 'PKG51', 'Amazon');
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.equal(blocked.error, 'limit');
  });

  it('alerta aos 40 e 45 pacotes', () => {
    let { state, opId } = stateWithOperation();
    const alerts: string[] = [];
    for (let i = 1; i <= 46; i += 1) {
      const r = add(state, opId, `A${i}`, 'Shopee', i === 1 ? 600 : undefined);
      assert.equal(r.ok, true);
      if (r.ok) {
        state = r.state;
        if (r.alert) alerts.push(`${i}:${r.alert}`);
      }
    }
    assert.deepEqual(alerts, ['40:alert40', '45:alert45']);
  });

  it('duplicidade não consome limite nem entra de novo', () => {
    let { state, opId } = stateWithOperation();
    const first = add(state, opId, 'MLB123', 'Mercado Livre', 950);
    assert.equal(first.ok, true);
    if (first.ok) state = first.state;
    const dup = add(state, opId, 'mlb-123', 'Mercado Livre');
    assert.equal(dup.ok, false);
    if (!dup.ok) assert.equal(dup.error, 'duplicate');
    assert.equal(dailyCount(state), 1);
  });

  it('remover pacote cadastrado por erro devolve o limite', () => {
    let { state, opId } = stateWithOperation();
    const r = add(state, opId, 'X1', 'Amazon', 800);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    state = removePackage(r.state, opId, r.pkg.id);
    assert.equal(dailyCount(state), 0);
  });

  it('plano pago de demonstração não tem limite', () => {
    let { state, opId } = stateWithOperation();
    state = { ...state, profile: { ...state.profile, plan: 'paid-demo' } };
    for (let i = 1; i <= 55; i += 1) {
      const r = add(state, opId, `P${i}`, 'Amazon', i === 1 ? 800 : undefined);
      assert.equal(r.ok, true);
      if (r.ok) state = r.state;
    }
  });
});

describe('valor uma vez por transportadora', () => {
  it('pede valor só no primeiro pacote de cada transportadora', () => {
    let { state, opId } = stateWithOperation();
    // 1 Mercado Livre, 2 Amazon, 1 Shopee = 3 caixinhas
    const semValor = add(state, opId, 'ML1', 'Mercado Livre');
    assert.equal(semValor.ok, false);
    if (!semValor.ok) assert.equal(semValor.error, 'needs-value');

    let r = add(state, opId, 'ML1', 'Mercado Livre', 950);
    assert.equal(r.ok, true);
    if (r.ok) state = r.state;

    r = add(state, opId, 'AM1', 'Amazon', 825);
    assert.equal(r.ok, true);
    if (r.ok) state = r.state;

    // Segundo Amazon entra direto, sem valor e sem interrupção
    r = add(state, opId, 'AM2', 'Amazon');
    assert.equal(r.ok, true);
    if (r.ok) {
      state = r.state;
      assert.equal(r.pkg.valueCents, 825);
    }

    r = add(state, opId, 'SH1', 'Shopee', 600);
    assert.equal(r.ok, true);
    if (r.ok) state = r.state;

    const op = state.operations.find((o) => o.id === opId)!;
    assert.equal(needsValuePrompt(op, 'Amazon'), false);
    assert.equal(needsValuePrompt(op, 'Loggi'), true);
  });
});

describe('lotes e capacidade', () => {
  it('respeita 10 pacotes e volume 10 por banco, começando no A', () => {
    const packages = Array.from({ length: 12 }, (_, i) =>
      pkg({ id: `p${i}`, code: `C${i}`, size: 'M' }),
    );
    const assigned = assignLots(packages);
    const groups = groupByLot(assigned);
    // M = volume 2 → 5 por banco
    assert.equal(groups[0].lot, 'A');
    assert.equal(groups[0].packages.length, 5);
    assert.equal(groups[0].volumeUsed, 10);
    assert.equal(groups[0].location, 'Banco do passageiro');
    assert.equal(assigned[0].lotCode, 'A1');
    assert.equal(assigned[5].lotCode, 'B1');
    assert.equal(groups[2].packages.length, 2);
  });

  it('pacote G não estoura o volume do banco', () => {
    const packages = [
      pkg({ id: '1', code: 'G1', size: 'G' }),
      pkg({ id: '2', code: 'G2', size: 'G' }),
      pkg({ id: '3', code: 'G3', size: 'G' }),
      pkg({ id: '4', code: 'P1', size: 'P' }),
      pkg({ id: '5', code: 'P2', size: 'P' }),
    ];
    const assigned = assignLots(packages);
    // 3+3+3+1 = 10 no A; próximo P vai para o B
    assert.deepEqual(
      assigned.map((p) => p.lotCode),
      ['A1', 'A2', 'A3', 'A4', 'B1'],
    );
  });

  it('reorganiza B→A quando o lote A termina', () => {
    const packages = assignLots(
      Array.from({ length: 8 }, (_, i) => pkg({ id: `p${i}`, code: `C${i}`, size: 'M' })),
    );
    // A: p0..p4, B: p5..p7 — entrega todo o A
    const afterDelivery = packages.map((p) =>
      p.lot === 'A' ? { ...p, status: 'delivered' as const } : p,
    );
    assert.equal(canReorganize(afterDelivery), true);
    const pendingIds = afterDelivery.filter((p) => p.status === 'pending').map((p) => p.id);
    const { packages: reorganized, transitions } = reorganize(afterDelivery, pendingIds);
    const pending = reorganized.filter((p) => p.status === 'pending');
    assert.deepEqual(
      pending.map((p) => p.lotCode),
      ['A1', 'A2', 'A3'],
    );
    assert.deepEqual(
      transitions.map((t) => `${t.from}→${t.to}`),
      ['B1→A1', 'B2→A2', 'B3→A3'],
    );
  });
});

describe('paradas e ordenação', () => {
  it('agrupa pacotes do mesmo endereço em uma parada', () => {
    const packages = [
      pkg({ id: '1', code: 'A', carrier: '99 Entregas', address: 'Rua Dona Francisca, 3000', neighborhood: 'Saguaçu' }),
      pkg({ id: '2', code: 'B', carrier: 'Transportadora local', address: 'rua dona francisca 3000', neighborhood: 'Saguacu' }),
      pkg({ id: '3', code: 'C', address: 'Rua XV de Novembro, 500' }),
    ];
    const stops = groupStops(packages);
    assert.equal(stops.length, 2);
    assert.equal(stops[0].packages.length, 2);
  });

  it('ordena pelo caminho mais curto com coordenadas (NN + 2-opt)', () => {
    const origin = { lat: 0, lng: 0 };
    const packages = [
      pkg({ id: '1', code: 'LONGE', coords: { lat: 0.09, lng: 0 } }),
      pkg({ id: '2', code: 'PERTO', coords: { lat: 0.01, lng: 0 } }),
      pkg({ id: '3', code: 'MEIO', coords: { lat: 0.05, lng: 0.01 } }),
      pkg({ id: '4', code: 'MEIO2', coords: { lat: 0.05, lng: -0.01 } }),
    ];
    const { stops, optimized, totalKm } = orderStops(packages, origin);
    assert.equal(optimized, true);
    assert.equal(stops[0].packages[0].code, 'PERTO');
    assert.equal(stops[stops.length - 1].packages[0].code, 'LONGE');
    const naive = groupStops(packages);
    assert.ok((totalKm ?? Infinity) <= routeDistanceKm(origin, naive));
  });

  it('sem coordenadas, mantém ordem manual', () => {
    const packages = [pkg({ id: '1', code: 'A' }), pkg({ id: '2', code: 'B' })];
    const { stops, optimized } = orderStops(packages, undefined, [
      'rua b 100|centro|joinville',
      'rua a 100|centro|joinville',
    ]);
    assert.equal(optimized, false);
    assert.equal(stops[0].packages[0].code, 'B');
  });
});

describe('relatório por transportadora', () => {
  it('soma só entregues e separa valor não recebido', () => {
    let { state, opId } = stateWithOperation();
    const adds: Array<[string, string, number | undefined]> = [
      ['ML1', 'Mercado Livre', 950],
      ['AM1', 'Amazon', 825],
      ['AM2', 'Amazon', undefined],
      ['SH1', 'Shopee', 600],
    ];
    const ids: Record<string, string> = {};
    for (const [code, carrier, value] of adds) {
      const r = add(state, opId, code, carrier, value, `Rua ${code}, 10`);
      assert.equal(r.ok, true);
      if (r.ok) {
        state = r.state;
        ids[code] = r.pkg.id;
      }
    }
    // Amazon AM2 vale 825; ajusta cenário: não entregue de R$ 7,00 via valor próprio
    state = markDelivered(state, opId, ids.ML1);
    state = markDelivered(state, opId, ids.AM1);
    state = markDelivered(state, opId, ids.SH1);
    const problem = markProblem(state, opId, ids.AM2, 'Cliente ausente', 'file:///foto.jpg');
    assert.equal(problem.ok, true);
    if (problem.ok) state = problem.state;

    const op = state.operations.find((o) => o.id === opId)!;
    const summary = operationSummary(op);
    assert.equal(summary.delivered, 3);
    assert.equal(summary.notDelivered, 1);
    assert.equal(summary.totalReceivedCents, 950 + 825 + 600);
    assert.equal(summary.notReceivedCents, 825);
    const amazon = summary.byCarrier.find((r) => r.carrier === 'Amazon')!;
    assert.equal(amazon.read, 2);
    assert.equal(amazon.subtotalCents, 825);
  });

  it('problema exige justificativa e foto', () => {
    let { state, opId } = stateWithOperation();
    const r = add(state, opId, 'Z1', 'Amazon', 800);
    assert.equal(r.ok, true);
    if (!r.ok) return;
    state = r.state;
    assert.equal(markProblem(state, opId, r.pkg.id, '', 'file:///f.jpg').ok, false);
    assert.equal(markProblem(state, opId, r.pkg.id, 'Cliente ausente', '').ok, false);
    assert.equal(markProblem(state, opId, r.pkg.id, 'Cliente ausente', 'file:///f.jpg').ok, true);
  });
});

describe('transportadora automática', () => {
  it('detecta padrões conhecidos e cor é estável', () => {
    assert.equal(detectCarrier('MLB123456'), 'Mercado Livre');
    assert.equal(detectCarrier('TBA987654321'), 'Amazon');
    assert.equal(detectCarrier('BR123456789012'), 'Shopee');
    assert.equal(detectCarrier('AA123456789BR'), 'Correios');
    assert.equal(detectCarrier('XYZ-QUALQUER'), null);
    assert.equal(carrierColor('Entrega Rápida'), carrierColor('entrega rápida'));
  });
});

describe('parser da etiqueta escaneada (v0.2)', () => {
  it('extrai receptor e endereço de QR em JSON', () => {
    const parsed = parseLabel(JSON.stringify({
      codigo: 'MLB123456', transportadora: 'Mercado Livre',
      destinatario: 'Maria Silva', rua: 'Rua das Flores', numero: 123,
      bairro: 'Centro', cidade: 'Joinville', cep: '89201000',
    }));
    assert.equal(parsed.structured, true);
    assert.equal(parsed.code, 'MLB123456');
    assert.equal(parsed.recipient, 'Maria Silva');
    assert.equal(parsed.address, 'Rua das Flores, 123');
    assert.equal(parsed.neighborhood, 'Centro');
    assert.equal(parsed.city, 'Joinville');
    assert.equal(parsed.cep, '89201-000');
    assert.equal(parsed.carrier, 'Mercado Livre');
  });

  it('extrai de pares chave:valor', () => {
    const parsed = parseLabel('Nome: João Souza\nEndereço: Av. Brasil, 500\nBairro: América\nCEP: 89204-000');
    assert.equal(parsed.recipient, 'João Souza');
    assert.equal(parsed.address, 'Av. Brasil, 500');
    assert.equal(parsed.neighborhood, 'América');
    assert.equal(parsed.cep, '89204-000');
  });

  it('extrai de texto livre com CEP, rua e cidade/UF', () => {
    const parsed = parseLabel('Ana Paula Costa\nRua Tuiuti, 1000\nJardim Paraíso\nJoinville - SC\nCEP 89226-000\nBR123456789012');
    assert.equal(parsed.structured, true);
    assert.equal(parsed.recipient, 'Ana Paula Costa');
    assert.equal(parsed.address, 'Rua Tuiuti, 1000');
    assert.equal(parsed.city, 'Joinville - SC');
    assert.equal(parsed.cep, '89226-000');
    assert.equal(parsed.code, 'BR123456789012');
  });

  it('código de barras simples continua só código', () => {
    const parsed = parseLabel('TBA987654321');
    assert.equal(parsed.structured, false);
    assert.equal(parsed.code, 'TBA987654321');
    assert.equal(parsed.recipient, undefined);
    assert.equal(parsed.address, undefined);
  });

  it('receptor e CEP são salvos no pacote', () => {
    const { state, opId } = stateWithOperation();
    const r = addPackage(state, opId, {
      code: 'X9', carrier: 'Amazon', recipient: 'Maria Silva',
      address: 'Rua das Flores, 123', neighborhood: 'Centro',
      city: 'Joinville - SC', cep: '89201-000', size: 'P', valueCents: 800,
    });
    assert.equal(r.ok, true);
    if (r.ok) {
      assert.equal(r.pkg.recipient, 'Maria Silva');
      assert.equal(r.pkg.cep, '89201-000');
    }
  });

  it('ViaCEP completa endereço e falha de rede retorna null', async () => {
    const ok = await lookupCep('89201-000', async () => ({
      ok: true,
      json: async () => ({ logradouro: 'Rua do Príncipe', bairro: 'Centro', localidade: 'Joinville', uf: 'SC' }),
    }));
    assert.deepEqual(ok, {
      street: 'Rua do Príncipe', neighborhood: 'Centro',
      city: 'Joinville - SC', cep: '89201-000',
    });
    const offline = await lookupCep('89201000', async () => { throw new Error('sem rede'); });
    assert.equal(offline, null);
    assert.equal(await lookupCep('123', async () => ({ ok: true, json: async () => ({}) })), null);
  });
});

describe('detecção ampliada de transportadora (v0.2)', () => {
  it('reconhece prefixos reais de etiquetas brasileiras', () => {
    assert.equal(detectCarrier('MLB123456789'), 'Mercado Livre');
    assert.equal(detectCarrier('MELI123456'), 'Mercado Livre');
    assert.equal(detectCarrier('SPXBR123456789'), 'Shopee');
    assert.equal(detectCarrier('BR123456789012'), 'Shopee');
    assert.equal(detectCarrier('TBA123456789012'), 'Amazon');
    assert.equal(detectCarrier('AA123456789BR'), 'Correios');
    assert.equal(detectCarrier('JT1234567890'), 'J&T Express');
    assert.equal(detectCarrier('LP123456789012'), 'Cainiao');
  });

  it('reconhece o nome dentro do texto do QR', () => {
    assert.equal(detectCarrier('{"carrier":"Mercado Envios","id":"123"}'), 'Mercado Livre');
    assert.equal(detectCarrier('Shopee Express - coleta 42'), 'Shopee');
    assert.equal(detectCarrier('Entrega Loggi #998'), 'Loggi');
    assert.equal(detectCarrier('JADLOG unidade Joinville'), 'Jadlog');
    assert.equal(detectCarrier('Total Express TX998'), 'Total Express');
    assert.equal(detectCarrier('Magalu Entregas'), 'Magalu Entregas');
    assert.equal(detectCarrier('99 Entregas pedido 7'), '99 Entregas');
    assert.equal(detectCarrier('iFood pedido 1234'), 'iFood');
  });

  it('não chuta transportadora em código genérico', () => {
    assert.equal(detectCarrier('123456789012'), null);
    assert.equal(detectCarrier('XYZ-QUALQUER'), null);
    assert.equal(detectCarrier(''), null);
  });
});

describe('aprendizado de transportadora por confirmação manual', () => {
  it('extrai assinatura prefixo + comprimento + estrutura', () => {
    assert.deepEqual(codeSignature('XYZABC123456789'), {
      prefix: 'XYZABC', length: 15, structure: 'L6D9', confidence: 'high',
    });
    assert.deepEqual(codeSignature('123456789012'), {
      prefix: '', length: 12, structure: 'D12', confidence: 'low',
    });
    assert.equal(codeSignature('AB12'), null);
  });

  it('aprende após confirmação e reconhece o próximo código do mesmo padrão', () => {
    const learned = learnCarrierPattern([], 'XYZABC123456789', 'Entrega Rápida');
    assert.equal(learned.length, 1);
    assert.equal(detectCarrier('XYZABC987654321', learned), 'Entrega Rápida');
    // Sem o aprendizado, continua desconhecido.
    assert.equal(detectCarrier('XYZABC987654321'), null);
  });

  it('não reconhece padrão diferente (prefixo, comprimento ou estrutura)', () => {
    const learned = learnCarrierPattern([], 'XYZABC123456789', 'Entrega Rápida');
    assert.equal(detectCarrier('XYZABD123456789', learned), null);
    assert.equal(detectCarrier('XYZABC12345678', learned), null);
    assert.equal(detectCarrier('XYZABC12345678A', learned), null);
  });

  it('numérico genérico não automatiza na primeira confirmação; na segunda, sim', () => {
    let learned = learnCarrierPattern([], '123456789012', 'Loggi');
    assert.equal(detectCarrier('987654321098', learned), null);
    // Mesmo código de novo não conta como segunda confirmação.
    learned = learnCarrierPattern(learned, '123456789012', 'Loggi');
    assert.equal(detectCarrier('987654321098', learned), null);
    learned = learnCarrierPattern(learned, '555444333222', 'Loggi');
    assert.equal(detectCarrier('987654321098', learned), 'Loggi');
    assert.equal(detectCarrier('98765432109', learned), null);
  });

  it('não aprende código já reconhecido por padrão conhecido', () => {
    assert.deepEqual(learnCarrierPattern([], 'TBA123456789', 'Amazon'), []);
    assert.deepEqual(learnCarrierPattern([], 'TBA123456789', 'Shopee'), []);
  });

  it('padrão ambíguo entre duas transportadoras para de automatizar', () => {
    let learned = learnCarrierPattern([], 'XYZABC123456789', 'Entrega Rápida');
    learned = learnCarrierPattern(learned, 'XYZABC111222333', 'Outra Express');
    assert.equal(detectCarrier('XYZABC999888777', learned), null);
  });
});

describe('banco de padrões de transportadoras do Brasil', () => {
  it('reconhece Shopee Xpress BR + dígitos + letra final', () => {
    assert.equal(detectCarrier('BR123456789012E'), 'Shopee');
    assert.equal(detectCarrier('BR1234567890S'), 'Shopee');
    assert.equal(detectCarrier('SPXBR123456789'), 'Shopee');
  });

  it('reconhece Correios, Amazon, Loggi, Azul, J&T, Buslog e LATAM', () => {
    assert.equal(detectCarrier('AA123456789BR'), 'Correios');
    assert.equal(detectCarrier('TBA123456789012'), 'Amazon');
    assert.equal(detectCarrier('AM123456789LO'), 'Loggi');
    assert.equal(detectCarrier('LGI-ME123456789BR'), 'Loggi');
    assert.equal(detectCarrier('57712345678'), 'Azul Cargo');
    assert.equal(detectCarrier('AZL-AK12345678'), 'Azul Cargo');
    assert.equal(detectCarrier('8880001234567890'), 'J&T Express');
    assert.equal(detectCarrier('BUS12345678'), 'Buslog');
    assert.equal(detectCarrier('LTM12345678901'), 'LATAM Cargo');
    assert.equal(detectCarrier('95712345678'), 'LATAM Cargo');
    assert.equal(detectCarrier('SFX123456789BR'), 'Sequoia');
  });

  it('parser extrai nome/endereço de texto OCR de etiqueta Shopee', () => {
    const ocr = [
      'Shopee Xpress',
      'Destinatário: Maria Silva',
      'Rua das Flores, 123',
      'Bairro: Centro',
      'Joinville - SC',
      'CEP: 89201-000',
      'BR123456789012E',
    ].join('\n');
    const parsed = parseLabel(ocr);
    assert.equal(parsed.structured, true);
    assert.equal(parsed.recipient, 'Maria Silva');
    assert.equal(parsed.address, 'Rua das Flores, 123');
    assert.equal(parsed.neighborhood, 'Centro');
    assert.equal(parsed.city, 'Joinville - SC');
    assert.equal(parsed.cep, '89201-000');
    assert.equal(detectCarrier(ocr), 'Shopee');
    assert.equal(detectCarrier(parsed.code), 'Shopee');
  });

  it('parser aceita OCR sem vírgula no número e sem rótulo de nome', () => {
    const ocr = [
      'SPX',
      'Joao Pereira',
      'Avenida Brasil 1500',
      'Bairro America',
      'Joinville/SC',
      '89204000',
    ].join('\n');
    const parsed = parseLabel(ocr);
    assert.equal(parsed.recipient, 'Joao Pereira');
    assert.match(parsed.address ?? '', /Avenida Brasil/);
    assert.equal(parsed.cep, '89204-000');
  });
});

describe('mapa e rota (OSRM)', () => {
  it('monta a URL do OSRM com lng,lat e steps', () => {
    const url = osrmRouteUrl({ lat: -26.3, lng: -48.85 }, { lat: -26.25, lng: -48.83 });
    assert.match(url, /^https:\/\/router\.project-osrm\.org\/route\/v1\/driving\/-48\.85,-26\.3;-48\.83,-26\.25\?/);
    assert.match(url, /overview=full/);
    assert.match(url, /geometries=geojson/);
    assert.match(url, /steps=true/);
  });

  it('extrai distância, tempo, linha e instrução da resposta', () => {
    const route = parseOsrmRoute({
      routes: [
        {
          distance: 4321,
          duration: 780,
          geometry: { coordinates: [[-48.85, -26.3], [-48.84, -26.28], [-48.83, -26.25]] },
          legs: [
            {
              steps: [
                { name: 'Rua A', maneuver: { type: 'depart', modifier: 'straight' } },
                { name: 'Rua Dona Francisca', maneuver: { type: 'turn', modifier: 'right' } },
                { name: '', maneuver: { type: 'arrive' } },
              ],
            },
          ],
        },
      ],
    });
    assert.ok(route);
    assert.equal(route.distanceMeters, 4321);
    assert.equal(route.durationSeconds, 780);
    assert.deepEqual(route.points[0], { lat: -26.3, lng: -48.85 });
    assert.equal(route.instruction, 'Vire à direita na Rua Dona Francisca');
    assert.equal(formatDistance(4321), '4,3 km');
    assert.equal(formatDistance(350), '350 m');
    assert.equal(formatDuration(780), '13 min');
  });

  it('resposta inválida ou falha de rede retorna null (fallback)', async () => {
    assert.equal(parseOsrmRoute({ routes: [] }), null);
    assert.equal(parseOsrmRoute(null), null);
    const offline = await fetchDirections({ lat: 0, lng: 0 }, { lat: 1, lng: 1 }, async () => {
      throw new Error('sem rede');
    });
    assert.equal(offline, null);
  });
});

describe('limpeza de cidade/UF do OCR', () => {
  it('não monta cidade "BR - SP" nem UF inválida', () => {
    assert.equal(cleanCity('BR - SP'), undefined);
    assert.equal(cleanCity('Brasil - SP'), undefined);
    assert.equal(cleanCity('Joinville - XX'), undefined);
    assert.equal(cleanCity('BR'), undefined);
    assert.equal(cleanCity('Joinville - SC'), 'Joinville - SC');
    assert.equal(cleanCity('São Paulo - SP'), 'São Paulo - SP');
  });

  it('etiqueta com "BR - SP" não grava cidade errada (CEP completa)', () => {
    const ocr = [
      'Shopee Xpress',
      'Destinatário: Maria Silva',
      'Rua Dona Francisca, 1000',
      'Zona Industrial Norte, BR - SP',
      'CEP: 89219-600',
      'BR123456789012E',
    ].join('\n');
    const parsed = parseLabel(ocr);
    assert.equal(parsed.city, undefined);
    assert.equal(parsed.cep, '89219-600');
    assert.match(parsed.address ?? '', /Rua Dona Francisca/);
  });
});
