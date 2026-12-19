/**
 * The page loaded by the hidden engine WebView.
 *
 * The engine must run in a Web Worker inside the WebView (React Native's JS
 * runtime has no Worker). The page creates a tiny bootstrap worker from a Blob,
 * transfers it the WebAssembly bytes and the engine script, replaces the
 * worker's `fetch` so the engine's own "download the .wasm" step is answered
 * from those bytes, then evaluates the engine. Nothing touches the network.
 *
 * Page → React Native messages are JSON: {t:'booted'} | {t:'line', l} | {t:'error', m}.
 * React Native → page: `window.__engineSend(uciLine)` via injectJavaScript.
 */

/** Escapes a value for safe embedding inside an inline <script>. */
function scriptLiteral(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

const WORKER_BOOTSTRAP = [
  'self.onmessage = function (e) {',
  '  var d = e.data;',
  '  self.onmessage = null;',
  '  var wasm = d.wasm;',
  '  self.fetch = function () {',
  "    return Promise.resolve(new Response(wasm.slice(0), { status: 200, headers: { 'Content-Type': 'application/wasm' } }));",
  '  };',
  '  try { (0, eval)(d.js); } catch (err) { postMessage("__error__ engine eval: " + err); }',
  '};',
].join('\n');

export function buildEngineHostHtml(engineJs: string, wasmBase64: string): string {
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body>
<script>
(function () {
  var RN = window.ReactNativeWebView;
  window.__engineLog = [];
  function send(o) {
    var s = JSON.stringify(o);
    if (RN) RN.postMessage(s); else window.__engineLog.push(o);
  }
  window.onerror = function (m) { send({ t: 'error', m: 'page: ' + m }); };
  var worker = null;
  window.__engineSend = function (line) { if (worker) worker.postMessage(String(line)); };
  try {
    var bin = atob(${scriptLiteral(wasmBase64)});
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (typeof WebAssembly !== 'object') throw new Error('WebAssembly is not available');
    var url = URL.createObjectURL(new Blob([${scriptLiteral(WORKER_BOOTSTRAP)}], { type: 'application/javascript' }));
    worker = new Worker(url);
    worker.onmessage = function (e) {
      var line = String(e.data);
      if (line.indexOf('__error__ ') === 0) send({ t: 'error', m: line.slice(10) });
      else send({ t: 'line', l: line });
    };
    worker.onerror = function (e) {
      send({ t: 'error', m: 'worker: ' + (e && e.message ? e.message : 'error') });
      if (e && e.preventDefault) e.preventDefault();
    };
    worker.postMessage({ js: ${scriptLiteral(engineJs)}, wasm: bytes.buffer }, [bytes.buffer]);
    send({ t: 'booted' });
  } catch (err) {
    send({ t: 'error', m: 'boot: ' + (err && err.message ? err.message : String(err)) });
  }
})();
</script>
</body></html>`;
}
