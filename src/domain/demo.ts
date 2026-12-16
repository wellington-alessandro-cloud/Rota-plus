// Rota de demonstração em Joinville/SC — dados fictícios, claramente
// identificados e removíveis. Coordenadas aproximadas dos bairros/ruas.

import { carrierKey } from './carriers';
import { createOperation } from './operation';
import { newId, todayISO } from './types';
import type { Coordinates, Operation, PackageSize, Pkg } from './types';

/** Ponto de partida genérico da demonstração (Jardim Paraíso, Joinville). */
export const DEMO_ORIGIN: Coordinates = { lat: -26.2405, lng: -48.8695 };

interface DemoStop {
  address: string;
  neighborhood: string;
  size: PackageSize;
  carrier: string;
  coords: Coordinates;
}

const DEMO_STOPS: DemoStop[] = [
  { address: 'Rua Tuiuti, 1000', neighborhood: 'Jardim Paraíso', size: 'P', carrier: 'Mercado Livre', coords: { lat: -26.252, lng: -48.885 } },
  { address: 'Rua Iririú, 1500', neighborhood: 'Iririú', size: 'M', carrier: 'Amazon', coords: { lat: -26.268, lng: -48.815 } },
  { address: 'Rua Albano Schmidt, 3000', neighborhood: 'Comasa', size: 'P', carrier: 'Shopee', coords: { lat: -26.275, lng: -48.795 } },
  { address: 'Rua Dona Francisca, 3000', neighborhood: 'Saguaçu', size: 'G', carrier: '99 Entregas', coords: { lat: -26.285, lng: -48.855 } },
  { address: 'Rua Dona Francisca, 3000', neighborhood: 'Saguaçu', size: 'M', carrier: 'Transportadora local', coords: { lat: -26.285, lng: -48.855 } },
  { address: 'Rua Doutor João Colin, 995', neighborhood: 'América', size: 'M', carrier: 'Mercado Livre', coords: { lat: -26.295, lng: -48.855 } },
  { address: 'Rua XV de Novembro, 500', neighborhood: 'Centro', size: 'M', carrier: 'Amazon', coords: { lat: -26.304, lng: -48.846 } },
  { address: 'Rua Ministro Calógeras, 1000', neighborhood: 'Centro', size: 'P', carrier: 'Shopee', coords: { lat: -26.31, lng: -48.85 } },
  { address: 'Rua São Paulo, 2000', neighborhood: 'Floresta', size: 'G', carrier: 'Mercado Livre', coords: { lat: -26.325, lng: -48.855 } },
  { address: 'Rua Florianópolis, 1500', neighborhood: 'Guanabara', size: 'M', carrier: 'Amazon', coords: { lat: -26.33, lng: -48.84 } },
  { address: 'Rua Monsenhor Gercino, 2000', neighborhood: 'Itaum', size: 'P', carrier: '99 Entregas', coords: { lat: -26.335, lng: -48.83 } },
  { address: 'Rua Santa Catarina, 1500', neighborhood: 'Floresta', size: 'M', carrier: 'Shopee', coords: { lat: -26.34, lng: -48.86 } },
  { address: 'Rua Fátima, 1000', neighborhood: 'Fátima', size: 'P', carrier: 'Transportadora local', coords: { lat: -26.35, lng: -48.845 } },
];

const DEMO_VALUES: Record<string, number> = {
  'Mercado Livre': 950,
  Amazon: 825,
  Shopee: 600,
  '99 Entregas': 700,
  'Transportadora local': 800,
};

export function createDemoOperation(): Operation {
  const operation = createOperation(todayISO(), true);
  const carrierValues: Record<string, number> = {};
  for (const [carrier, cents] of Object.entries(DEMO_VALUES)) {
    carrierValues[carrierKey(carrier)] = cents;
  }
  const packages: Pkg[] = DEMO_STOPS.map((stop, idx) => ({
    id: newId('demo'),
    code: `DEMO-${String(idx + 1).padStart(2, '0')}`,
    carrier: stop.carrier,
    address: stop.address,
    neighborhood: stop.neighborhood,
    city: 'Joinville',
    size: stop.size,
    valueCents: DEMO_VALUES[stop.carrier] ?? 0,
    status: 'pending',
    coords: stop.coords,
    countedInLimit: false,
    createdAt: new Date().toISOString(),
    demo: true,
  }));
  return { ...operation, packages, carrierValues };
}
