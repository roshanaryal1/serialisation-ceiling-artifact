# Changelog

## Unreleased

- The paper is published in the SSD 2026 proceedings (Atlantis Press,
  12 December 2026, pp. 20-35, doi:10.2991/978-94-6239-899-3_3). README,
  `CITATION.cff` and `.zenodo.json` now cite the published version.
- Added a [2026-12-03 correction](research/results/FINDING_firefox_wasm_slowdown.md#addendum-2026-12-03)
  tracing the published Firefox embedding slowdown to the debugger in the
  historical Playwright build. The embedding comparison requested four threads
  and loaded the single-thread SIMD WASM binary in all three browsers. The
  [replay](research/replay/firefox-debugger/README.md) includes the same-version
  SpiderMonkey control, the old and fixed Playwright Firefox builds, and
  [three stock Firefox 142.0.1 runs](research/replay/firefox-debugger/stock-firefox-142.0.1/)
  without browser automation. The stock runs had a median warm pipeline batch
  mean of 8.7 ms per embedding, within the fixed build's 8.4 to 9.1 ms range.
- Re-running `run_all.sh` now reproduces the committed `cells.csv` and
  `queries.csv` byte for byte. `results/raw/` also holds a Chromium shipped
  5,000-document cold cell with a single measured repeat, which the committed
  tables leave out; `analyse.py` now leaves out cells with fewer than 2
  measured repeats and logs them. The README passes `FAILURE_THRESHOLD_N=2`,
  the value the committed labels used. MEASUREMENT_PLAN.md ADDENDUM 3 records
  both, and shows that no committed label depends on N. No committed number,
  table or figure changes.
- Updated security-sensitive dependency pins. Python lock:
  sentence-transformers 3.4.1 to 5.6.0, transformers 4.57.6 to 5.10.4,
  huggingface-hub 0.36.2 to 1.33.0, certifi to 2026.11.20, filelock to
  4.3.1, setuptools to 84.2.1. Pillow, requests and urllib3 are no longer
  in the baseline lock. The figure scripts still need Pillow through
  Matplotlib, so the README's figure step and `research/requirements.txt`
  require `pillow>=13.0.0`. The loose requirements also floor certifi,
  filelock, huggingface-hub, setuptools and torch at the locked versions.
  They exclude torch 2.14.x because GHSA-v32g-mr63-3j83 was fixed in
  2.15.0. The install instructions use a fresh Python 3.11 environment.
  npm: scoped overrides move sharp to 0.35.5 under @xenova/transformers
  and protobufjs to 7.6.6 under onnx-proto; the measured library
  (@xenova/transformers 2.17.2) is unchanged.
- Reproducibility checked after the change, old lock against new on
  macOS arm64 and Python 3.11, with Matplotlib 3.11.2 and Pillow 13.0.0
  for the figures:
  - CI's headline medians, bootstrap intervals and the five HELD
    predictions match.
  - `run_all.sh` plus `make_design_figure.py`, run from the same path:
    `processed/cells.csv`, `processed/queries.csv`,
    `processed/quality_fp32_10k.json` and the four PNG figures are
    byte-identical between the two runs. The four PDF figures differ only
    in Matplotlib's `/CreationDate` timestamp, and are byte-identical when
    both runs set the same `SOURCE_DATE_EPOCH`. The comparison used one
    rendering environment for both runs. The committed PDFs identify
    Matplotlib 3.11.1 and record their original creation timestamps.
  - `all-MiniLM-L6-v2` embeddings of the 250 queries and of the
    regenerated `corpus_1000.jsonl` are bit-identical (max abs difference
    0.0), and the top-50 lists match the committed
    `baseline/dense_top50_corpus_1000.json`.
  - Python token ids are unchanged on the 250 queries and on the
    100-document tokenisation parity sample, so the Python and JS parity
    in `research/baseline/TOKENIZATION_PARITY.md` still holds.
- Tag `v1.0.0` preserves the original artifact and its lockfiles. The
  pinned Playwright 1.64.1 downloads Chromium 156.0.8078.4 for a fresh run.
  The paper's main matrix ran on
  Playwright's Chromium 141.0.7390.37 (build 1194; all main-matrix builds
  are in `research/PROVENANCE.md`). The remedy experiment with the five
  pre-registered predictions and the network-conditions experiment record
  Chromium 153.0.8010.12 in
  `research/results/processed/serialization_remedy_experiment.json` and
  `research/results/processed/network_conditions_experiment.json`. The
  baseline meta files record Python 3.14.4, for which the lock's NumPy
  1.26.4 has no wheel; `research/PROVENANCE.md` has the details.

## 1.0.0 (2026-11-14)

- First tagged release, matching the camera-ready paper submitted on
  10 November 2026.
- README with study design and cold-start figures, headline results and a
  reproduce section.
- CI that recomputes the Section 5.2 medians and bootstrap intervals and
  re-checks the five pre-registered remedy predictions from committed data.
- CITATION.cff, a CC BY 4.0 data licence and Zenodo metadata.
