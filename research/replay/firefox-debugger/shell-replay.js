const [mode, queryFile] = scriptArgs;
if (!['detached', 'legacy', 'patched', 'baseline'].includes(mode) || !queryFile) {
  throw new Error('Pass a debugger mode and the path to research/queries/queries.jsonl');
}
const querySha256 = '572915768dc59460edbc93fcdf6872714c1ec8d1694e4912bc7e089bc39290f7';
const quotedQueryFile = "'" + queryFile.replaceAll("'", "'\\''") + "'";
if (os.system(`test "$(shasum -a 256 < ${quotedQueryFile})" = '${querySha256}  -'`) !== 0) {
  throw new Error('Query file SHA-256 mismatch: ' + queryFile);
}
const content = newGlobal({newCompartment: true});
const observer = new Debugger();
if (mode === 'legacy' || mode === 'patched') {
  if (mode === 'patched') observer.allowUnobservedWasm = true;
  observer.addDebuggee(content);
}

content.mode = mode;
content.querySource = read(queryFile);
content.evaluate(`(${runReplay})()`);
drainJobQueue();

async function runReplay() {
  try {
    const compileMode = wasmCompileMode();
    const expectedMode = ['legacy', 'baseline'].includes(mode) ? 'baseline' : 'baseline+ion';
    if (compileMode !== expectedMode) throw new Error('Unexpected WASM compiler mode: ' + compileMode);

    // Supply the browser APIs used by the bundle and mirror the unisolated page.
    const fetched = [];
    globalThis.self = globalThis.window = globalThis;
    globalThis.SharedArrayBuffer = undefined;
    globalThis.WebAssembly.instantiateStreaming = undefined;
    globalThis.console ??= {};
    console.log ??= print;
    console.warn ??= print;
    console.error ??= print;
    globalThis.TextDecoder ??= class {
      decode(bytes) {
        return decodeURIComponent(Array.from(bytes, byte => '%' + byte.toString(16).padStart(2, '0')).join(''));
      }
    };
    globalThis.fetch = async url => {
      const path = String(url);
      fetched.push(path);
      const bytes = read(path, 'binary');
      return {ok: true, status: 200, arrayBuffer: async () => bytes.buffer};
    };
    load('transformers-shell.js');

    const {pipeline, env} = transformers;
    const queries = querySource.trim().split('\n').slice(0, 10).map(line => JSON.parse(line).text);
    if (queries.length !== 10) throw new Error('Expected ten queries');
    const requestedThreads = 4;
    env.allowRemoteModels = false;
    env.localModelPath = './models/';
    env.backends.onnx.wasm.wasmPaths = './';
    env.backends.onnx.wasm.numThreads = requestedThreads;
    env.backends.onnx.wasm.simd = true;
    const extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', {quantized: true});
    const wasm = fetched.filter(path => path.endsWith('.wasm'));
    if (wasm.length !== 1 || !wasm[0].endsWith('ort-wasm-simd.wasm')) {
      throw new Error('Unexpected WASM binary: ' + wasm.join(', '));
    }

    const inputs = queries.map(query => extractor.tokenizer(query, {padding: true, truncation: true}));
    const session = extractor.model.session;
    const firstPass = [];
    const pipelineMs = [];
    const sessionMs = [];
    const checksums = [];
    for (let round = 0; round <= 6; round++) {
      for (const query of queries) {
        const start = performance.now();
        const embedding = await extractor(query, {pooling: 'mean', normalize: true});
        const data = new Float32Array(embedding.data);
        let normSquared = 0;
        for (const value of data) normSquared += value * value;
        for (let i = 0; i < data.length; i++) data[i] /= Math.sqrt(normSquared);
        const elapsed = performance.now() - start;
        if (data.length !== 384 || !data.every(Number.isFinite) || Math.abs(normSquared - 1) > 1e-5) {
          throw new Error('Unexpected embedding');
        }
        if (round === 0) {
          firstPass.push(elapsed);
          checksums.push(new Int32Array(data.buffer)
            .reduce((hash, word) => Math.imul(hash ^ word, 16777619), 2166136261) >>> 0);
        } else {
          pipelineMs.push(elapsed);
        }
      }
      if (round === 0) continue;
      for (const input of inputs) {
        const start = performance.now();
        const output = await session.run(input);
        sessionMs.push(performance.now() - start);
        if (output.last_hidden_state.dims.at(-1) !== 384) throw new Error('Unexpected session output');
      }
    }

    const p50 = values => {
      const sorted = values.slice().sort((left, right) => left - right);
      const middle = sorted.length / 2;
      return (sorted[middle - 1] + sorted[middle]) / 2;
    };
    print(JSON.stringify({
      mode, compileMode, requestedThreads, wasm, checksums,
      firstPassP50Ms: p50(firstPass), warmPipelineP50Ms: p50(pipelineMs), warmSessionP50Ms: p50(sessionMs),
    }));
  } catch (error) {
    print(String(error));
    print(error.stack);
    quit(1);
  }
}
