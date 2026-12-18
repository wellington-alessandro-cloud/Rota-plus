# Rota+ — app v0.3 (leitura de etiqueta)

Várias transportadoras, uma rota só: o entregador escaneia os pacotes, o app
identifica a transportadora, organiza os lotes no carro (A no banco do
passageiro, B/C em seguida), ordena as paradas para economizar tempo e
combustível e fecha o relatório por transportadora no Histórico.

Versão **local-first**: tudo fica salvo no celular. Sem backend, sem login,
sem sincronização e sem pagamentos reais nesta etapa.

## Stack

- React Native 0.88 + Expo SDK 58 + TypeScript (Android e iPhone)
- Navegação simples por abas (sem biblioteca extra)
- Persistência local com AsyncStorage
- Câmera/leitura de código com `expo-camera`
- Localização com `expo-location`
- Foto de problema com `expo-image-picker`

## Como rodar no iPhone (Expo Go)

Pré-requisitos: Node.js instalado no computador e o app **Expo Go** no iPhone,
com computador e celular na mesma rede Wi-Fi.

```bash
cd ~/workspace/goals/prot-tipo-do-rota/app/rota-plus
npx expo install expo-camera expo-location expo-image-picker @react-native-async-storage/async-storage
npx expo start
```

Depois, abra a câmera do iPhone, aponte para o QR Code que aparece no
terminal e toque na notificação para abrir no Expo Go.

No Android é o mesmo comando; o QR Code é lido de dentro do Expo Go.

> Se a rede bloquear a conexão, use `npx expo start --tunnel`.

## Comandos

```bash
npm start          # inicia o Metro/Expo
npm run typecheck  # verificação de tipos (tsc --noEmit)
npm test           # testes automatizados do domínio
```

## O que funciona (v0.2 + leitura de etiqueta v0.3)

1. **Perfil** simples no primeiro uso (nome, veículo, placa, mapa preferido);
   depois o app abre direto no Início.
2. **Início** enxuto: botão grande Iniciar/Continuar rota no topo, veículo
   selecionado, Ler pacotes, próxima entrega e contador do plano grátis.
3. **Ler pacotes**: leitura de código de barras/QR pela câmera e cadastro
   manual; transportadora detectada por padrões do código (Mercado Livre,
   Amazon, Shopee, 99 Entregas, Correios etc.) com correção manual discreta e
   cor automática — sem seção "Empresas" e sem escolha de cor. **Novidade
   v0.2:** campo **Receptor** e campo **CEP**; quando o QR da etiqueta traz
   dados estruturados (JSON, pares chave:valor ou texto com CEP/rua/nome), o
   app preenche receptor, endereço, bairro, cidade e CEP automaticamente, e
   ao digitar o CEP completo ele completa rua/bairro/cidade via ViaCEP
   (falha de rede não trava o cadastro manual). O receptor aparece na
   navegação ("Entregar para …") e na organização. **Aprendizado de
   transportadora:** quando o entregador confirma manualmente a
   transportadora de um código não reconhecido (botão rápido ou nome
   digitado), o app salva a assinatura desse código — prefixo alfabético
   inicial + comprimento total + estrutura letras/dígitos (ex.: `XYZABC` +
   15 + `L6D9`) — e os próximos códigos com a mesma assinatura são
   reconhecidos automaticamente na leitura, sem seção "Empresas" visível.
   Regra anti-erro: código só de números (sem prefixo de 2+ letras) tem
   confiança baixa e só passa a automatizar depois de **2 confirmações de
   códigos distintos**, porque várias transportadoras usam números de mesmo
   comprimento; se o mesmo padrão for confirmado para duas transportadoras,
   ele fica ambíguo e para de automatizar.
4. **Valor uma vez por transportadora**: a caixinha de valor aparece só no
   primeiro pacote de cada transportadora na operação; os próximos entram
   direto, sem campo poluindo a tela.
5. **Plano grátis**: máximo de 50 pacotes cadastrados por dia somando
   operações, alertas aos 40/45 e bloqueio do 51º com tela do plano pago
   (demonstração, sem pagamento real). Duplicidade não consome o limite e
   pacote removido por erro devolve o consumo.
6. **Organização (LoadMap™)**: instrução grande "COLOQUE NO LOTE A — Banco do
   passageiro • Posição A1", lotes A/B/C com no máximo 10 pacotes e volume 10
   por banco (P=1, M=2, G=3), conferência guiada por posição e reorganização
   em um toque quando o A termina (B→A, mostrando as transições).
7. **Rota econômica**: pacotes do mesmo endereço viram uma parada só; com
   coordenadas, a ordem usa vizinho mais próximo + melhoria 2-opt; sem
   coordenadas, ordem manual com setas para reordenar.
8. **Navegação**: próxima parada com transportadora, endereço, código e onde
   pegar o pacote; localização real com permissão; botões grandes Navegar,
   Entregue e Problema. O **GPS do Rota+ abre mapa de verdade dentro do
   app** (Apple Maps no iPhone) com a rota viária desenhada até a parada,
   distância, tempo estimado e próxima instrução, acompanhando a posição
   com botão de recentrar; Waze/Google Maps/Apple Maps continuam como
   opção, com a preferência salva.
9. **Problema**: exige justificativa da lista e foto da etiqueta ou do local;
   alerta para depositar em local seguro com foto ou devolver à coleta.
   Não entregue não entra no total e aparece como valor não recebido.
10. **Histórico**: agrupado por data da rota, com o resumo somente aqui —
    entregues, não entregues, total recebido e relatório por transportadora.
11. **Demonstração de Joinville**: rota fictícia com 13 pacotes de várias
    transportadoras, claramente identificada e removível no Histórico.

## Limitações reais (honestas)

- **Sem backend/login/sincronização**: os dados vivem só neste celular.
- **OCR da etiqueta no Expo Go (v0.3)**: o botão "Fotografar etiqueta"
  lê nome e endereço impressos com Tesseract.js (português) rodando numa
  WebView no próprio aparelho, sem chave de API; só os arquivos do motor
  são baixados de CDN, então a primeira leitura precisa de internet e a
  foto precisa estar nítida e enquadrada. A leitura **preenche direto só
  os campos necessários** (receptor, endereço, bairro, cidade/UF, CEP,
  transportadora/código) com um aviso curto — sem lista do texto lido
  poluindo a tela; os campos seguem editáveis porque OCR erra,
  principalmente em etiqueta amassada ou com pouca luz. Só se a leitura
  falhar aparece o campo para colar o texto copiado pelo Live Text do
  iPhone. Cidade/UF duvidosas do OCR (ex.: "BR - SP") são descartadas e
  o CEP completa via ViaCEP. Importante: o
  código de barras sozinho NÃO contém endereço nem nome do cliente; ele
  só identifica o pacote e, pelo padrão do código, a transportadora
  (banco de padrões do Brasil em `src/domain/carriers.ts`: Shopee Xpress
  BR+dígitos+letra, Correios S10, Amazon TBA, Loggi AM...LO/LGI-ME,
  Azul 577, LATAM 957/LTM, Buslog, J&T 888000/JT, Sequoia, Cainiao LP
  etc.). Formatos fracos/genéricos não são chutados: dependem do nome
  lido na etiqueta ou do aprendizado por confirmação.
- **Geocodificação no mapa**: o GPS do Rota+ localiza o endereço da
  parada pelo geocodificador do aparelho; a ordenação automática da rota
  inteira continua valendo só para pacotes com coordenadas salvas
  (demonstração) — sem coordenadas, a ordem das paradas é manual.
- **Mapa real, tempo sem trânsito**: a rota viária vem do OSRM público
  (gratuito, sem chave), que não conhece trânsito em tempo real; o tempo
  exibido é estimativa de fluxo livre e está rotulado assim. Sem
  internet, o mapa mostra linha reta tracejada até o destino. Para
  trânsito ao vivo, Waze/Google Maps seguem como opção.
- **Sem integrações oficiais** com Mercado Livre, Amazon, Shopee etc.
- **Sem pagamentos**: o plano pago é apenas uma demonstração interna.
- Fora do mapa, distâncias são estimativas em linha reta (haversine); no
  mapa, a distância é a da rota viária do OSRM.

## Estrutura

```
App.tsx                  # abas e abertura (Perfil no 1º uso, depois Início)
src/domain/              # regras puras e testáveis (sem React Native)
  types.ts               # tipos, limites e constantes
  carriers.ts            # detecção e cor automática da transportadora
  label.ts               # parser do QR (JSON/chave:valor/texto com CEP)
  cep.ts                 # busca de endereço por CEP (ViaCEP)
  route.ts               # paradas, haversine, vizinho mais próximo + 2-opt
  lots.ts                # lotes A/B/C, capacidade e reorganização
  operation.ts           # cadastro, limite diário, valor 1x, relatório
  demo.ts                # rota de demonstração de Joinville
src/state/               # estado global + persistência local
src/screens/             # Perfil, Início, Ler, Organização, Navegação, Histórico
src/components/ui.tsx    # botões grandes, cartões, campos
tests/domain.test.ts     # testes automatizados das regras
```

## Próximos passos sugeridos

1. Instalar as dependências e testar no iPhone via Expo Go com o kit de
   teste com entregadores reais.
2. Geocodificação de endereços brasileiros (endereço → coordenadas) para a
   ordenação econômica valer para pacotes reais.
3. Leitura assistida da etiqueta (OCR do endereço/transportadora) além do
   código de barras.
4. Roteirização viária com trânsito (OpenStreetMap/Valhalla ou SDK comercial)
   e navegação curva a curva dentro do Rota+.
5. Backend com login, sincronização offline e plano pago de verdade.
