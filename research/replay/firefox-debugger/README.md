# Firefox WASM debugger replay

These scripts replay the ten embedding queries used in the original comparison.
See the [2026-12-03 finding addendum](../../results/FINDING_firefox_wasm_slowdown.md#addendum-2026-12-03)
for the measured results. The reference machine was an Apple M2 MacBook Air
running macOS 26.5.1 on AC power with Low Power Mode off. Timings will vary by
machine. The shell instructions use Mozilla's macOS build. Run the commands
from the repository root with Node.js 22, Bash, `curl`, `shasum`, `tar` and
`unzip`.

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
The Playwright and SpiderMonkey drivers verify the full-file SHA-256 of
`research/queries/queries.jsonl` before using its first ten lines. The pinned
digest is `572915768dc59460edbc93fcdf6872714c1ec8d1694e4912bc7e089bc39290f7`.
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
in ms per embedding. From the final warm batch the page returns a SHA-256
digest of all 384 Float32 values for each of the ten embeddings, in query order.
The driver compares the complete `embeddingSha256` arrays and checks that both
browser runs load `ort-wasm-simd.wasm` with `crossOriginIsolated: false`. The
page requests four threads.

## Stock Firefox 142.0.1 control

The [stock run folder](stock-firefox-142.0.1/) contains the three raw JSON
records from 2026-12-03, plus [`auto.html`](stock-firefox-142.0.1/auto.html)
and [`collect.py`](stock-firefox-142.0.1/collect.py) for reruns. The recorded
page called `measure(queries, 4, true)` from the earlier replay. The published
capture page calls `measureReplay()` on the bundled replay page, using the
same ten queries, model, four-thread request and single-thread SIMD binary.
The new JSON names the thread request `requestedThreads` (the saved runs use
`reportedThreads`) and adds `embeddingSha256`. The historical files contain the
first three components of the final embedding.

On macOS, use the variables from the setup block above and Python 3.11 or
later. Prepare the assets and verify the [English macOS disk image](https://archive.mozilla.org/pub/firefox/releases/142.0.1/mac/en-US/Firefox%20142.0.1.dmg)
against [Mozilla's release manifest](https://archive.mozilla.org/pub/firefox/releases/142.0.1/SHA256SUMS).

```sh
bash "$replay/prepare.sh" "$assets" assets
stock="$(mktemp -d)"
dmg="$stock/Firefox 142.0.1.dmg"
app="$stock/Firefox.app"
curl -fsSL 'https://archive.mozilla.org/pub/firefox/releases/142.0.1/mac/en-US/Firefox%20142.0.1.dmg' -o "$dmg"
printf '%s  %s\n' de41866c94d064a20cd787d89203c5f646fe0278da13c44605733ce205680965 "$dmg" | shasum -a 256 -c -
mkdir "$stock/mount"
hdiutil attach -readonly -nobrowse -mountpoint "$stock/mount" "$dmg"
ditto "$stock/mount/Firefox.app" "$app"
hdiutil detach "$stock/mount"
codesign --verify --deep --strict "$app"
test "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$app/Contents/Info.plist")" = 142.0.1
```

Stop any other replay server on port 8765, then start the collector. For each
launch, keep Developer Tools closed and quit Firefox with Command-Q after the
page displays the saved JSON. The loop creates a fresh profile each time.

```sh
(
  python3 "$replay/stock-firefox-142.0.1/collect.py" "$assets" "$stock/results" &
  collector=$!
  trap 'kill "$collector"' EXIT
  url='http://127.0.0.1:8765/auto.html'
  curl -fsS --retry 5 --retry-connrefused "$url" -o /dev/null
  for run in 1 2 3; do
    profile="$(mktemp -d "$stock/profile.XXXXXX")"
    caffeinate -i "$app/Contents/MacOS/firefox" -profile "$profile" "$url"
  done
)
```

New `result-*.json` files are written under `$stock/results`. Check for
`webdriver: false`, `crossOriginIsolated: false`, four requested threads,
`ort-wasm-simd.wasm` and matching `embeddingSha256` arrays across the new runs.
Each timing array contains six warm batch means in ms per embedding. The
recorded stock runs had a median `pipelineMs` of 8.7 ms. See the
[finding addendum](../../results/FINDING_firefox_wasm_slowdown.md#stock-firefox-14201-control-2026-12-03)
for the individual values and the Playwright comparison.
