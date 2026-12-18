import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import React, { useRef, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { LabelOcr } from '../components/LabelOcr';
import { BigButton, Card, CarrierChip, Field, colors, styles } from '../components/ui';
import {
  QUICK_CARRIERS,
  codeSignature,
  detectCarrier,
  isPatternActive,
  learnCarrierPattern,
} from '../domain/carriers';
import { lookupCep } from '../domain/cep';
import { formatCep, parseLabel } from '../domain/label';
import { lotLocation } from '../domain/lots';
import { addPackage, ensureActiveOperation, replaceOperation } from '../domain/operation';
import type { PackageSize } from '../domain/types';
import type { ScreenProps } from '../navigation';
import { placeUnassigned } from '../state/operationHelpers';
import { useStore } from '../state/store';

function parseMoneyToCents(text: string): number | null {
  const normalized = text.replace(/[^\d,.-]/g, '').replace('.', '').replace(',', '.');
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.round(value * 100);
}

export default function LerPacotesScreen({ go }: ScreenProps) {
  const { state, update, location } = useStore();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanning, setScanning] = useState(false);
  const scanLock = useRef(false);

  const [code, setCode] = useState('');
  const [carrier, setCarrier] = useState('');
  const [recipient, setRecipient] = useState('');
  const [cep, setCep] = useState('');
  const [address, setAddress] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [city, setCity] = useState('Joinville');
  const [size, setSize] = useState<PackageSize>('P');

  const [valueModal, setValueModal] = useState(false);
  const [valueText, setValueText] = useState('');
  const [paywall, setPaywall] = useState(false);
  const [placement, setPlacement] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ocrBase64, setOcrBase64] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [showPaste, setShowPaste] = useState(false);

  // CEP completo (8 dígitos): completa rua/bairro/cidade via ViaCEP.
  // Só preenche o que estiver vazio ou for o padrão; falha não trava nada.
  const fillFromCep = async (cepText: string) => {
    const found = await lookupCep(cepText);
    if (!found) return;
    if (found.street) {
      setAddress((current) =>
        current.trim() === '' || !/\d/.test(current)
          ? current.trim() && !current.startsWith(found.street)
            ? `${found.street}, ${current.trim()}`
            : found.street
          : current,
      );
    }
    if (found.neighborhood) {
      setNeighborhood((current) => (current.trim() === '' ? found.neighborhood : current));
    }
    setCity((current) =>
      current.trim() === '' || current.trim() === 'Joinville' ? found.city : current,
    );
  };

  const onCepChange = (text: string) => {
    const formatted = formatCep(text);
    setCep(formatted);
    if (formatted.replace(/\D/g, '').length === 8) void fillFromCep(formatted);
  };

  // Aplica dados extraídos (QR, OCR da foto ou texto colado) aos campos.
  const applyLabelText = (raw: string, source: 'scan' | 'ocr' | 'paste') => {
    const parsed = parseLabel(raw);
    const learned = state.learnedCarrierPatterns ?? [];
    const detected =
      parsed.carrier ?? detectCarrier(raw, learned) ?? detectCarrier(parsed.code, learned);
    // OCR/texto colado não deve trocar um código já escaneado por outro.
    if (source === 'scan' || !code.trim()) setCode(parsed.code);
    if (detected) setCarrier(detected);
    if (parsed.recipient) setRecipient(parsed.recipient);
    if (parsed.address) setAddress(parsed.address);
    if (parsed.neighborhood) setNeighborhood(parsed.neighborhood);
    if (parsed.city) setCity(parsed.city);
    if (parsed.cep) {
      setCep(parsed.cep);
      void fillFromCep(parsed.cep);
    }
    setNotice(
      parsed.structured
        ? 'Dados da etiqueta preenchidos. Confira receptor e endereço antes de adicionar.'
        : source === 'scan'
          ? 'Código lido. Ele não traz endereço: toque em Fotografar etiqueta para ler nome e endereço.'
          : 'Não consegui extrair nome/endereço desse texto. Confira a foto ou complete manualmente (o CEP ajuda).',
    );
    return parsed;
  };

  const photographLabel = async () => {
    const permissionResult = await ImagePicker.requestCameraPermissionsAsync();
    if (!permissionResult.granted) {
      Alert.alert('Câmera não autorizada', 'Sem a câmera, cole o texto da etiqueta ou cadastre manualmente.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.7,
      base64: true,
      allowsEditing: true,
    });
    if (result.canceled) return;
    const base64 = result.assets[0]?.base64;
    if (!base64) {
      setNotice('Não consegui usar essa foto. Tente de novo ou cole o texto da etiqueta.');
      setShowPaste(true);
      return;
    }
    setOcrBase64(base64);
  };

  const onOcrDone = (text: string | null) => {
    setOcrBase64(null);
    if (!text) {
      setNotice('A leitura da foto falhou (foto borrada ou sem internet). Tente outra foto ou cole o texto da etiqueta.');
      setShowPaste(true);
      return;
    }
    setOcrText(text);
    applyLabelText(text, 'ocr');
  };

  const onScanned = ({ data }: { data: string }) => {
    if (scanLock.current) return;
    scanLock.current = true;
    setScanning(false);
    applyLabelText(data, 'scan');
    setTimeout(() => {
      scanLock.current = false;
    }, 800);
  };

  // Confirmação manual ensina o app: salva a assinatura do código para
  // reconhecer os próximos da mesma transportadora automaticamente.
  const learnFromConfirmation = (confirmedCarrier: string) => {
    if (!code.trim() || !confirmedCarrier.trim()) return;
    const before = state.learnedCarrierPatterns ?? [];
    const after = learnCarrierPattern(before, code, confirmedCarrier);
    if (after === before) return;
    update((s) => ({
      ...s,
      learnedCarrierPatterns: learnCarrierPattern(
        s.learnedCarrierPatterns,
        code,
        confirmedCarrier,
      ),
    }));
    const sig = codeSignature(code);
    const pattern = after[after.length - 1];
    setNotice(
      sig?.confidence === 'high' || (pattern && isPatternActive(pattern))
        ? `Aprendi: códigos assim serão ${confirmedCarrier.trim()} automaticamente.`
        : `Anotado. Como este código é só números, confirmo mais uma vez no próximo pacote da ${confirmedCarrier.trim()} e aí reconheço sozinho.`,
    );
  };

  const submit = (valueCents?: number) => {
    let resultMessage: string | null = null;
    const learnedNow =
      learnCarrierPattern(state.learnedCarrierPatterns, code, carrier) !==
      (state.learnedCarrierPatterns ?? []);
    update((s) => {
      const ensured = ensureActiveOperation(s);
      const result = addPackage(ensured.state, ensured.operation.id, {
        code,
        carrier,
        recipient,
        address,
        neighborhood,
        city,
        cep,
        size,
        valueCents,
      });
      if (!result.ok) {
        resultMessage = result.error;
        if (result.error === 'needs-value') setValueModal(true);
        else if (result.error === 'limit') setPaywall(true);
        else if (!carrier.trim() || !address.trim()) {
          Alert.alert(
            'Falta pouco',
            !address.trim()
              ? 'Falta o endereço. Fotografe a etiqueta que eu leio nome e endereço para você.'
              : 'Falta a transportadora. Toque em uma opção ou fotografe a etiqueta.',
            [
              { text: 'Fotografar etiqueta', onPress: () => void photographLabel() },
              { text: 'Completar manualmente', style: 'cancel' },
            ],
          );
        } else Alert.alert('Não entrou', result.message);
        return ensured.state;
      }
      // Posiciona no veículo e mostra onde colocar.
      const op = result.state.operations.find((o) => o.id === ensured.operation.id)!;
      const placed = placeUnassigned(op, location);
      const pkg = placed.packages.find((p) => p.id === result.pkg.id);
      if (pkg?.lot && pkg.lotCode) {
        setPlacement(
          `COLOQUE NO LOTE ${pkg.lot} — ${lotLocation(pkg.lot)} • Posição ${pkg.lotCode}`,
        );
      }
      setNotice(
        result.alert === 'alert40'
          ? 'Plano grátis: 40 pacotes hoje, faltam 10.'
          : result.alert === 'alert45'
            ? 'Plano grátis: 45 pacotes hoje, faltam 5.'
            : null,
      );
      setCode('');
      setRecipient('');
      setCep('');
      setAddress('');
      setNeighborhood('');
      setValueModal(false);
      setValueText('');
      setOcrText('');
      setPasteText('');
      return replaceOperation(
        {
          ...result.state,
          learnedCarrierPatterns: learnCarrierPattern(
            result.state.learnedCarrierPatterns,
            code,
            carrier,
          ),
        },
        placed,
      );
    });
    void resultMessage;
  };

  const confirmValue = () => {
    const cents = parseMoneyToCents(valueText);
    if (cents === null) {
      Alert.alert('Valor inválido', 'Digite o valor pago por entrega, ex.: 8,50');
      return;
    }
    submit(cents);
  };

  const activatePaidDemo = () => {
    update((s) => ({ ...s, profile: { ...s.profile, plan: 'paid-demo' } }));
    setPaywall(false);
    Alert.alert('Plano pago (demonstração)', 'Limite removido para teste. Nenhum pagamento real foi feito.');
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Ler pacotes</Text>
      <Text style={styles.subtitle}>
        Escaneie o código e fotografe a etiqueta: o app identifica a transportadora e lê nome e endereço.
      </Text>

      {placement && (
        <View style={[styles.card, { backgroundColor: colors.primary, borderColor: colors.primary }]}>
          <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '900', lineHeight: 27 }}>
            {placement}
          </Text>
        </View>
      )}
      {notice && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>{notice}</Text>
        </View>
      )}

      {scanning ? (
        <Card>
          <View style={{ height: 300, borderRadius: 14, overflow: 'hidden' }}>
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{
                barcodeTypes: ['qr', 'code128', 'code39', 'ean13', 'ean8', 'upc_a', 'upc_e', 'itf14', 'pdf417', 'aztec', 'datamatrix'],
              }}
              onBarcodeScanned={onScanned}
            />
          </View>
          <BigButton label="Cancelar leitura" variant="ghost" onPress={() => setScanning(false)} />
        </Card>
      ) : (
        <>
        <BigButton
          label="Escanear código da etiqueta"
          onPress={async () => {
            if (!permission?.granted) {
              const result = await requestPermission();
              if (!result.granted) {
                Alert.alert(
                  'Câmera não autorizada',
                  'Sem a câmera, cadastre o pacote manualmente nos campos abaixo.',
                );
                return;
              }
            }
            setScanning(true);
          }}
        />
        <BigButton
          label="Fotografar etiqueta (nome e endereço)"
          variant="secondary"
          onPress={() => void photographLabel()}
        />
        </>
      )}

      {code.trim() !== '' && address.trim() === '' && !scanning && (
        <View style={styles.warning}>
          <Text style={styles.warningText}>
            Código lido{carrier.trim() ? ` (${carrier.trim()})` : ''}. Falta o endereço:
          </Text>
          <BigButton label="Fotografar etiqueta agora" onPress={() => void photographLabel()} />
        </View>
      )}

      <Card>
        <Field label="Código do pacote" value={code} onChangeText={setCode} placeholder="Código de barras ou QR" autoCapitalize="characters" />
        <Field label="Transportadora" value={carrier} onChangeText={setCarrier} placeholder="Ex.: Amazon, Shopee, Mercado Livre" />
        {carrier.trim() !== '' ? (
          <CarrierChip carrier={carrier.trim()} />
        ) : (
          <>
            <Text style={styles.muted}>
              Não reconheci a transportadora pelo código. Toque em uma — é uma vez só:
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {QUICK_CARRIERS.map((option) => (
                <Pressable
                  key={option}
                  onPress={() => {
                    if (option === 'Outra') {
                      setNotice('Digite o nome da transportadora no campo acima.');
                    } else {
                      setCarrier(option);
                      learnFromConfirmation(option);
                    }
                  }}
                  style={{
                    minHeight: 44,
                    paddingHorizontal: 14,
                    borderRadius: 999,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: 1.5,
                    borderColor: colors.primary,
                    backgroundColor: '#FFFFFF',
                  }}
                >
                  <Text style={{ fontSize: 15, fontWeight: '800', color: colors.primary }}>
                    {option}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
        <Field label="Receptor" value={recipient} onChangeText={setRecipient} placeholder="Quem recebe o pacote" autoCapitalize="words" />
        <Field label="CEP" value={cep} onChangeText={onCepChange} placeholder="Ex.: 89201-000 (completa o endereço)" keyboardType="numeric" />
        <Field label="Endereço" value={address} onChangeText={setAddress} placeholder="Rua e número" />
        <Field label="Bairro" value={neighborhood} onChangeText={setNeighborhood} placeholder="Bairro" />
        <Field label="Cidade" value={city} onChangeText={setCity} placeholder="Cidade" />
        <Text style={styles.fieldLabel}>Tamanho do pacote</Text>
        <View style={styles.row}>
          {(['P', 'M', 'G'] as PackageSize[]).map((option) => (
            <Pressable
              key={option}
              onPress={() => setSize(option)}
              style={{
                flex: 1,
                minHeight: 52,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 1.5,
                borderColor: size === option ? colors.primary : colors.border,
                backgroundColor: size === option ? colors.primary : '#FFFFFF',
              }}
            >
              <Text style={{ fontSize: 18, fontWeight: '900', color: size === option ? '#FFFFFF' : colors.text }}>
                {option}
              </Text>
            </Pressable>
          ))}
        </View>
      </Card>

      {ocrText !== '' && (
        <Card>
          <Text style={styles.fieldLabel}>Texto lido da etiqueta (confira)</Text>
          <Text style={styles.muted}>{ocrText}</Text>
        </Card>
      )}

      {showPaste ? (
        <Card>
          <Field
            label="Colar texto da etiqueta"
            value={pasteText}
            onChangeText={setPasteText}
            placeholder="Cole aqui o texto copiado da etiqueta (Live Text do iPhone)"
            multiline
            autoCapitalize="sentences"
          />
          <BigButton
            label="Usar este texto"
            variant="secondary"
            onPress={() => {
              if (pasteText.trim()) applyLabelText(pasteText, 'paste');
            }}
          />
        </Card>
      ) : (
        <BigButton
          label="Colar texto da etiqueta"
          variant="ghost"
          onPress={() => setShowPaste(true)}
        />
      )}

      <BigButton label="Adicionar pacote" onPress={() => submit()} />
      <BigButton label="Ver organização" variant="secondary" onPress={() => go('organizacao')} />

      {ocrBase64 && (
        <LabelOcr
          base64={ocrBase64}
          onDone={onOcrDone}
          onCancel={() => setOcrBase64(null)}
        />
      )}

      <Modal visible={valueModal} transparent animationType="slide">
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 14 }}>
            <Text style={{ fontSize: 20, fontWeight: '900', color: colors.text }}>
              Quanto a {carrier.trim()} paga por entrega?
            </Text>
            <Text style={styles.muted}>
              Perguntamos uma única vez por transportadora nesta operação. Depois fica registrado sem ocupar a tela.
            </Text>
            <Field label="Valor por entrega (R$)" value={valueText} onChangeText={setValueText} placeholder="Ex.: 8,50" keyboardType="decimal-pad" />
            <BigButton label="Salvar e adicionar" onPress={confirmValue} />
            <BigButton label="Cancelar" variant="ghost" onPress={() => setValueModal(false)} />
          </View>
        </View>
      </Modal>

      <Modal visible={paywall} transparent animationType="slide">
        <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 14 }}>
            <Text style={{ fontSize: 22, fontWeight: '900', color: colors.text }}>
              Limite do plano grátis atingido
            </Text>
            <Text style={styles.subtitle}>
              Você já cadastrou 50 pacotes hoje. No plano pago, esse limite deixa de existir:
              quantos pacotes quiser por rota ou dia de trabalho.
            </Text>
            <BigButton label="Ativar plano pago (demonstração)" onPress={activatePaidDemo} />
            <BigButton label="Agora não" variant="ghost" onPress={() => setPaywall(false)} />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}
