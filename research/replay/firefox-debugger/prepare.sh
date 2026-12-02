#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 2 || ! $2 =~ ^(assets|browser|shell)$ ]]; then
  echo 'Usage: bash prepare.sh ASSET_DIR {assets|browser|shell}' >&2
  exit 2
fi

mkdir -p "$1"
assets=$(cd "$1" && pwd)
scratch=$(mktemp -d "$assets/.fetch.XXXXXX")
trap 'rm -rf "$scratch"' EXIT

verify() {
  printf '%s  %s\n' "$1" "$2" | shasum -a 256 -c -
}

fetch() {
  local url=$1 digest=$2 file=$3
  if [[ -f "$file" ]] && verify "$digest" "$file"; then
    return
  fi
  mkdir -p "$(dirname "$file")"
  curl -fsSL --retry 2 "$url" -o "$scratch/download"
  verify "$digest" "$scratch/download"
  mv "$scratch/download" "$file"
}

model='Xenova/all-MiniLM-L6-v2'
hub="https://huggingface.co/$model/resolve/751bff37182d3f1213fa05d7196b954e230abad9"
model_dir="$assets/models/$model"
fetch "$hub/config.json" 7135149f7cffa1a573466c6e4d8423ed73b62fd2332c575bf738a0d033f70df7 "$model_dir/config.json"
fetch "$hub/tokenizer.json" da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0 "$model_dir/tokenizer.json"
fetch "$hub/tokenizer_config.json" 9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3 "$model_dir/tokenizer_config.json"
fetch "$hub/onnx/model_quantized.onnx" afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1 "$model_dir/onnx/model_quantized.onnx"
fetch 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.js' \
  3d4c537f5c2cc169834058bde11d5d25fea910f00d92a32ec979b833461bb3b4 "$assets/transformers.js"
fetch 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.14.0/dist/ort-wasm-simd.wasm' \
  9bd07bababc65f53d061f457233eeae501be7ceb8a2adb9eef52d87fe776d865 "$assets/ort-wasm-simd.wasm"

install_firefox() {
  local version=$1 digest=$2
  local package_dir="$assets/playwright-core-$version"
  local staged_dir="$scratch/playwright-core-$version"
  fetch "https://registry.npmjs.org/playwright-core/-/playwright-core-$version.tgz" \
    "$digest" "$scratch/playwright-core-$version.tgz"
  mkdir "$staged_dir"
  tar -xzf "$scratch/playwright-core-$version.tgz" --strip-components=1 -C "$staged_dir"
  node - "$staged_dir" "$package_dir" <<'JS'
const { execFileSync } = require('node:child_process');
const { renameSync } = require('node:fs');
const [staged, target] = process.argv.slice(2);
try {
  renameSync(staged, target);
} catch (error) {
  if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error;
  // A complete matching package can be reused if another invocation published it first.
  execFileSync('diff', ['-qr', staged, target], {stdio: 'inherit'});
}
JS
  PLAYWRIGHT_BROWSERS_PATH="$assets/browsers/$version" node "$package_dir/cli.js" install firefox
}

case "$2" in
  browser)
    install_firefox 1.56.1 fa648e5442796d4160c68dcfc3914ed5224f147852264993e6376e29f0228238
    install_firefox 1.64.1 3af03703c967c95037454f2283f709d53ce804a4776d4219d319f5bbcc2a0185
    ;;
  shell)
    fetch 'https://archive.mozilla.org/pub/firefox/releases/142.0.1/jsshell/jsshell-mac.zip' \
      a128d23755f6da61b81c7c9d8a16e02ff47cb6db829d68e2b29e4f8b765f11d9 "$scratch/jsshell.zip"
    unzip -oq "$scratch/jsshell.zip" -d "$assets/jsshell142"
    sed '/^\/\*\{6\}\/ export {/c\
globalThis.transformers = {pipeline: __webpack_exports__pipeline, env: __webpack_exports__env};
' "$assets/transformers.js" > "$scratch/transformers-shell.js"
    mv "$scratch/transformers-shell.js" "$assets/transformers-shell.js"
    ;;
esac
