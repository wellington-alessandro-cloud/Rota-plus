// Busca de endereço por CEP via ViaCEP (gratuito, sem chave).
// Falha de rede ou CEP inexistente retorna null e nunca trava o cadastro.

export interface CepAddress {
  street: string;
  neighborhood: string;
  city: string; // "Cidade - UF"
  cep: string;
}

type FetchFn = (url: string) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export async function lookupCep(
  cep: string,
  fetchFn: FetchFn = (url) => fetch(url),
): Promise<CepAddress | null> {
  const digits = cep.replace(/\D/g, '');
  if (digits.length !== 8) return null;
  try {
    const response = await fetchFn(`https://viacep.com.br/ws/${digits}/json/`);
    if (!response.ok) return null;
    const data = (await response.json()) as Record<string, unknown>;
    if (data.erro) return null;
    const street = typeof data.logradouro === 'string' ? data.logradouro : '';
    const neighborhood = typeof data.bairro === 'string' ? data.bairro : '';
    const cityName = typeof data.localidade === 'string' ? data.localidade : '';
    const uf = typeof data.uf === 'string' ? data.uf : '';
    if (!cityName) return null;
    return {
      street,
      neighborhood,
      city: uf ? `${cityName} - ${uf}` : cityName,
      cep: `${digits.slice(0, 5)}-${digits.slice(5)}`,
    };
  } catch {
    return null;
  }
}
