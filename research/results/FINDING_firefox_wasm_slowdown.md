# Finding: Firefox executes the same int8 WASM model ~9.4x slower than Chromium and WebKit

> The [2026-12-03 addendum](#addendum-2026-12-03) identifies the Playwright
> debugger as the cause of the reported embedding gap. The original report
> follows for the measurement record.

Measured 2026-08-11 on one machine (MacBook Air M2), same model artifact, same
library version, same thread setting, warm cache, N=20 repeats per cell with the
first discarded.

## The measurement

Query embedding latency (ms), warm cache, p50 across 190 measured queries:

| engine | 1k corpus | 10k corpus | min | max |
|---|---|---|---|---|
| Chromium 141.0.7390.37 | 8.1 | 8.3 | 6.5 | 34.0 |
| **Firefox 142.0.1** | **79.0** | **78.0** | **65.0** | 130.0 |
| WebKit 26.0 | 9.0 | 8.0 | 6.0 | 99.0 |

Ratios against Chromium at 10k: **Firefox 9.4x slower, WebKit 1.0x (identical)**.

Query embedding does not touch the corpus, which is why the figure is flat
across corpus sizes: it is one forward pass through the int8 model.

## This is not a measurement artifact

Three checks, because a 9x cross-engine difference is exactly the kind of claim
that is usually an instrumentation bug:

1. **Not the timer floor.** Firefox's 78 ms sits far above the 1 ms
   `performance.now()` clamp that invalidates the sub-millisecond *search*
   comparisons (`FINDING_timer_resolution.md`). The embedding comparison is
   unaffected.
2. **Not a different model or a scalar WASM fallback.** The obvious explanation
   would be Firefox falling back to a non-SIMD build. It does not: all three
   engines fetch the identical `ort-wasm-simd.wasm`, 2,359,124 bytes, confirmed
   by inspecting Resource Timing entries in each engine directly.
3. **Not an outlier or a warmup effect.** The whole distribution is shifted, not
   the tail: Firefox's *fastest* observed embedding (65 ms) is still 10x
   Chromium's fastest (6.5 ms). The warmup repeat is discarded and per-query CV
   is low in every engine (Firefox 0.026-0.032).

## What it means

For a browser-native retrieval deployment, the engine is a first-order
performance variable, larger in this workload than corpus size across the range
measured. A query that returns in 8 ms on Chromium and WebKit takes about 78 ms
on Firefox on the same hardware. That is still interactive, but it is an order of
magnitude, and it is invisible to any study that measures one engine and
generalises.

> Superseded by the [2026-12-03 addendum](#addendum-2026-12-03). The controlled
> replay establishes the Playwright debugger as the cause of the embedding gap.

The cause is not established here. Same SIMD binary, same machine, same model
rules out the cheap explanations, but attributing it to a specific difference in
WASM compilation, SIMD lowering, or threading would require profiling inside the
engine, which was not done. **State the measurement, not a mechanism.**

## Secondary caveat found alongside it

WebKit reports `encodedBodySize: 0` for the ONNX Runtime WASM binary, because
that file is served cross-origin from a CDN and WebKit does not expose sizes for
cross-origin responses lacking `Timing-Allow-Origin`. WebKit's
`model_transfer_bytes` is therefore **undercounted by ~2.36 MB** relative to
Chromium and Firefox (23,685,093 vs 26,044,171). The model files themselves are
served same-origin and are counted correctly in all three engines. Any
cross-engine transfer-bytes comparison must either add the known WASM size back
for WebKit or exclude the runtime binary from all three.

> Superseded for Firefox embedding latency by the
> [2026-12-03 addendum](#addendum-2026-12-03). The local-serving suggestion below
> applies to WebKit's transfer-byte accounting.

This is the same class of problem as the earlier transfer-bytes bug: the model
files were made same-origin to fix it, but the ONNX Runtime WASM binary still
loads from jsdelivr. Serving it locally too would close the gap.

## ADDENDUM (2026-12-03)

The published Firefox embedding numbers apply only to the automation harness.
Playwright Firefox revision 1495 (Firefox 142.0.1) attached Juggler's SpiderMonkey
`Debugger` to the page's main realm before ONNX Runtime compiled its WASM.
Firefox 142 defaults `allowUnobservedWasm` to `false`, so the attached debugger
observed WASM, forcing debug-instrumented baseline code and disabling the Ion
optimizing compiler. Playwright set `allowUnobservedWasm = true` starting in
Firefox revision 1540. Revision 1555 carries that fix.
[Juggler main-realm setup](https://github.com/microsoft/playwright/blob/v1.56.1/browser_patches/firefox/juggler/content/FrameTree.js#L556),
[debugger attachment](https://github.com/microsoft/playwright/blob/v1.56.1/browser_patches/firefox/juggler/content/Runtime.js#L310),
[Firefox 142 debugger default](https://hg.mozilla.org/releases/mozilla-release/file/FIREFOX_142_0_1_RELEASE/js/src/debugger/Debugger.cpp#l535),
[Firefox 142 compiler source](https://hg.mozilla.org/releases/mozilla-release/file/FIREFOX_142_0_1_RELEASE/js/src/wasm/WasmCompile.cpp#l246),
[Playwright revision 1540 fix](https://github.com/microsoft/playwright/commit/535d8f10cd5ab465260f331c180b773f5600d51a).

The original comparison requested four ONNX Runtime Web threads. The harness
served the page without cross-origin isolation, and all three browsers loaded
the single-thread SIMD binary, `ort-wasm-simd.wasm`. The recorded thread count
describes the request. [Original server](../harness/server.js),
[ONNX Runtime Web 1.14.0 binary selection](https://cdn.jsdelivr.net/npm/onnxruntime-web@1.14.0/lib/wasm/wasm-factory.ts).

### Controlled SpiderMonkey replay (2026-12-02)

On the M2 MacBook Air with macOS 26.5.1, the Firefox 142.0.1 SpiderMonkey shell
replayed the original ten queries with the same Transformers.js 2.17.2 bundle,
archived model and single-thread SIMD WASM binary in every condition. Two fresh
shell processes per condition each measured the first pass and six warm passes.
The ranges below span the two per-process medians, in ms per embedding.

| Debugger setting | Available WASM compiler tiers | First-pass p50 (ms) | Warm p50 (ms) |
|---|---|---:|---:|
| Detached | Baseline and Ion | 8.7 to 8.9 | 7.8 to 8.0 |
| Attached with the historical default | Debug-instrumented baseline | 77.7 to 78.1 | 78.5 to 85.1 |
| Attached with `allowUnobservedWasm = true` | Baseline and Ion | 8.7 to 9.3 | 7.8 to 8.0 |

Embedding checksums matched across all six processes. The direct ONNX session
also slowed with the historical setting. Ordinary baseline compilation forced
without a debugger gave a 14.8 ms warm median. This same-version replay isolates
the large slowdown to debugger instrumentation.

### Browser confirmation (2026-12-02)

On the same M2 MacBook Air, both Playwright Firefox builds replayed the same
page, ten queries and model. The runs requested four threads, reported
`crossOriginIsolated: false` and loaded `ort-wasm-simd.wasm`. The recorded
embedding outputs matched. Each value is one warm batch's mean `pipelineMs`
per embedding, in run order.

| Playwright Firefox revision | Firefox version | Six warm batches (ms per embedding) |
|---|---|---|
| 1495 | 142.0.1 | 86.2, 84.8, 85.7, 85.0, 85.4, 84.3 |
| 1555 | 157.0 | 9.1, 8.7, 8.4, 8.8, 8.4, 8.6 |

The browser comparison changes both the Firefox version and the Playwright
patches. The shell replay holds the Firefox version fixed and isolates the
debugger effect. The stock-browser control below also holds the Firefox
version fixed in the browser.

### Stock Firefox 142.0.1 control (2026-12-03)

Three launches of Mozilla's stock Firefox 142.0.1 on the same M2 MacBook Air
each used a fresh profile, with Developer Tools closed and no browser
automation attached. The macOS disk image matched Mozilla's published SHA-256,
the app signature verified and `CFBundleShortVersionString` was `142.0.1`.
The page itself started the replay, and `navigator.webdriver` was `false` in
every launch. [Release checksums](https://archive.mozilla.org/pub/firefox/releases/142.0.1/SHA256SUMS),
[replay instructions](../replay/firefox-debugger/README.md#stock-firefox-14201-control).

| Stock Firefox run | Six warm pipeline means (ms per embedding) | Six warm session means (ms per embedding) |
|---|---|---|
| [1](../replay/firefox-debugger/stock-firefox-142.0.1/run1.json) | 9.9, 9.6, 8.7, 8.4, 8.6, 8.3 | 8.7, 9.6, 8.2, 8.4, 8.2, 8 |
| [2](../replay/firefox-debugger/stock-firefox-142.0.1/run2.json) | 9.5, 8.6, 8.7, 8.8, 8.4, 9.6 | 8.6, 8.1, 8.3, 8.4, 8.2, 8.9 |
| [3](../replay/firefox-debugger/stock-firefox-142.0.1/run3.json) | 12, 8.8, 8.6, 8.6, 8.5, 8.7 | 8.6, 8.3, 8.6, 8, 8.3, 8.2 |

All three stock runs requested four threads, reported `crossOriginIsolated:
false` and loaded the single-thread SIMD binary `ort-wasm-simd.wasm`. The
three recorded embedding components were identical across runs. The 18 warm
pipeline batch means ranged from 8.3 to 12 ms per embedding. Their median of
8.7 ms falls within the fixed Playwright build's 8.4 to 9.1 ms range. The
same Firefox 142.0.1 version under Playwright revision 1495 took 84.3 to
86.2 ms. This completes the same-version browser control on the M2 and
confirms that the published Firefox embedding slowdown reflects the historical
automation harness.
