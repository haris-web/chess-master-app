import {
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ComponentType,
  type Ref,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';

import { buildEngineHostHtml } from '@/features/engine/engineHostHtml';
import { ENGINE_JS, ENGINE_WASM_BASE64 } from '@/features/engine/generated/stockfishAssets';
import { stockfishBridge } from '@/features/engine/stockfishService';

interface WebViewHandle {
  injectJavaScript: (script: string) => void;
}

// react-native-webview 14 declares `class WebView<P = undefined>` with props
// `WebViewProps & P`, which TypeScript 6 reduces to `never`. Same component, usable types.
const EngineWebView = WebView as unknown as ComponentType<
  WebViewProps & { ref?: Ref<WebViewHandle> }
>;

const BASE_URL = 'https://engine.chessmaster.local/';

/**
 * Hidden 1×1 WebView that runs Stockfish in a Web Worker. Mounted once in the
 * root layout for the life of the app; the WebView itself is created when the
 * engine starts and recreated (new key) when the engine manager restarts it.
 * The page is inline and makes no network requests.
 */
export function EngineHost() {
  const generation = useSyncExternalStore(
    stockfishBridge.subscribe,
    stockfishBridge.getGeneration,
    stockfishBridge.getGeneration,
  );
  const ref = useRef<WebViewHandle>(null);
  const started = generation > 0;
  // Built lazily on first start (~2.5 MB string) and reused for restarts.
  const html = useMemo(
    () => (started ? buildEngineHostHtml(ENGINE_JS, ENGINE_WASM_BASE64) : ''),
    [started],
  );

  useEffect(() => {
    if (generation === 0) return;
    const handle = { inject: (code: string) => ref.current?.injectJavaScript(code) };
    stockfishBridge.attach(handle);
    return () => stockfishBridge.detach(handle);
  }, [generation]);

  if (generation === 0) return null;
  return (
    <View style={styles.host} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <EngineWebView
        key={generation}
        ref={ref}
        source={{ html, baseUrl: BASE_URL }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled={false}
        allowFileAccess={false}
        cacheEnabled={false}
        setSupportMultipleWindows={false}
        onShouldStartLoadWithRequest={(req) =>
          req.url.startsWith(BASE_URL) ||
          req.url.startsWith('about:') ||
          req.url.startsWith('blob:')
        }
        onMessage={(e: WebViewMessageEvent) => stockfishBridge.onMessage(e.nativeEvent.data)}
        onError={(e) => stockfishBridge.onError(`WebView load error: ${e.nativeEvent.description}`)}
        onRenderProcessGone={() => stockfishBridge.onError('WebView renderer process gone')}
        onContentProcessDidTerminate={() =>
          stockfishBridge.onError('WebView content process ended')
        }
        style={styles.webview}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
  },
  webview: { width: 1, height: 1, backgroundColor: 'transparent' },
});
