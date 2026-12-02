# Firefox WASM debugger replay

These scripts replay the ten embedding queries used in the original comparison.
See the [2026-12-03 finding addendum](../../results/FINDING_firefox_wasm_slowdown.md#addendum-2026-12-03)
for the measured results. The reference machine was an Apple M2 MacBook Air
running macOS 26.5.1 on AC power with Low Power Mode off. Timings will vary by
machine. The shell instructions use Mozilla's macOS build. Run the commands
from the repository root with Node.js 22 or later, Bash, `curl`, `shasum`,
`tar` and `unzip`.

```sh
set -euo pipefail
replay="$PWD/research/replay/firefox-debugger"
assets="$(mktemp -d)"
queries="$PWD/research/queries/queries.jsonl"
```

[`prepare.sh`](prepare.sh) fetches Transformers.js 2.17.2, the single-thread
SIMD binary from ONNX Runtime Web 1.14.0, and the model and tokenizer files from
a [pinned model revision](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9).
The script contains SHA-256 pins for those files, both Playwright npm archives
and Mozilla's [SpiderMonkey shell archive](https://archive.mozilla.org/pub/firefox/releases/142.0.1/SHA256SUMS).
The committed input is the first ten lines of `research/queries/queries.jsonl`,
whose full-file SHA-256 is `572915768dc59460edbc93fcdf6872714c1ec8d1694e4912bc7e089bc39290f7`.
The temporary directory holds all downloads and may be deleted after the replay.

## Same-version SpiderMonkey control

```sh
bash "$replay/prepare.sh" "$assets" shell
(
  cd "$assets"
  for pass in 1 2; do
    for mode in detached legacy patched; do
      caffeinate -i ./jsshell142/js "$replay/shell-replay.js" "$mode" "$queries"
    done
  done
  caffeinate -i ./jsshell142/js --wasm-compiler=baseline "$replay/shell-replay.js" baseline "$queries"
)
```

Each invocation starts a fresh Firefox 142.0.1 SpiderMonkey shell. Expect
`baseline+ion` for `detached` and `patched`, and `baseline` for `legacy` and
ordinary `baseline`. The ten per-query embedding checksums should agree across
conditions. The legacy attachment is the slow condition. Each reported p50 is
over individual query timings within one process.

## Playwright browser comparison

```sh
bash "$replay/prepare.sh" "$assets" browser
caffeinate -i node "$replay/replay.mjs" "$assets" browser
```

The Playwright installers resolve the platform-specific Firefox archives from
the [1.56.1 manifest](https://github.com/microsoft/playwright/blob/v1.56.1/packages/playwright-core/browsers.json)
(revision 1495, Firefox 142.0.1) and the
[1.64.1 manifest](https://github.com/microsoft/playwright/blob/v1.64.1/packages/playwright-core/browsers.json)
(revision 1555, Firefox 157.0). The driver checks the Firefox revisions and
versions. Each run reports six warm batch means in `pipelineMs` and `sessionMs`,
in ms per embedding, plus a SHA-256 of the final embedding. The driver checks
that the two final embeddings match and that both browser runs load
`ort-wasm-simd.wasm` with `crossOriginIsolated: false`. The page requests four
threads.

## Stock Firefox 142.0.1 control

```sh
bash "$replay/prepare.sh" "$assets" assets
caffeinate -i node "$replay/replay.mjs" "$assets" serve
```

Download the [English macOS release of Firefox 142.0.1](https://archive.mozilla.org/pub/firefox/releases/142.0.1/mac/en-US/Firefox%20142.0.1.dmg)
(SHA-256 `de41866c94d064a20cd787d89203c5f646fe0278da13c44605733ce205680965`).
Use an isolated profile and confirm the browser version. Open the loopback URL
printed by the server and select **Run replay** with Developer Tools closed
and no automation attached. Save the version and JSON output alongside the
automated results. The stock-browser result remains open.
