import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Modal, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';

import { BigButton, colors, styles } from './ui';

// OCR da foto da etiqueta dentro do Expo Go, sem chave de API: uma
// WebView roda o Tesseract.js (português) carregado de CDN público.
// A foto (base64) nunca sai do aparelho para um serviço de OCR — só os
// arquivos do motor são baixados. Precisa de internet na primeira
// leitura e de foto nítida; o texto lido é mostrado para conferência.

const TESSERACT_CDN = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';

function ocrHtml(base64: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<script src="${TESSERACT_CDN}"></script>
<script>
  function send(payload) {
    window.ReactNativeWebView.postMessage(JSON.stringify(payload));
  }
  (async () => {
    try {
      const result = await Tesseract.recognize(
        'data:image/jpeg;base64,${base64}',
        'por',
        { logger: (m) => {
            if (m.status === 'recognizing text') {
              send({ type: 'progress', progress: m.progress });
            }
          } }
      );
      send({ type: 'done', text: result.data.text || '' });
    } catch (e) {
      send({ type: 'error', message: String(e && e.message ? e.message : e) });
    }
  })();
</script></body></html>`;
}

export function LabelOcr({
  base64,
  onDone,
  onCancel,
}: {
  base64: string;
  onDone: (text: string | null) => void;
  onCancel: () => void;
}) {
  const finished = useRef(false);
  const [progress, setProgress] = React.useState(0);

  const finish = (text: string | null) => {
    if (finished.current) return;
    finished.current = true;
    onDone(text);
  };

  useEffect(() => {
    const timer = setTimeout(() => finish(null), 90000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Modal visible transparent animationType="slide">
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            padding: 20,
            gap: 14,
          }}
        >
          <Text style={{ fontSize: 20, fontWeight: '900', color: colors.text }}>
            Lendo a etiqueta…
          </Text>
          <Text style={styles.muted}>
            Reconhecendo nome e endereço da foto. Pode levar alguns segundos
            {progress > 0 ? ` (${Math.round(progress * 100)}%)` : ''}.
          </Text>
          <ActivityIndicator size="large" color={colors.primary} />
          <View style={{ height: 2, overflow: 'hidden', opacity: 0.01 }}>
            <WebView
              originWhitelist={['*']}
              source={{ html: ocrHtml(base64) }}
              javaScriptEnabled
              domStorageEnabled
              onMessage={(event) => {
                try {
                  const data = JSON.parse(event.nativeEvent.data) as {
                    type?: string;
                    text?: string;
                    progress?: number;
                  };
                  if (data.type === 'progress' && typeof data.progress === 'number') {
                    setProgress(data.progress);
                  } else if (data.type === 'done') {
                    finish((data.text ?? '').trim() || null);
                  } else if (data.type === 'error') {
                    finish(null);
                  }
                } catch {
                  finish(null);
                }
              }}
              onError={() => finish(null)}
            />
          </View>
          <BigButton label="Cancelar leitura" variant="ghost" onPress={onCancel} />
        </View>
      </View>
    </Modal>
  );
}
