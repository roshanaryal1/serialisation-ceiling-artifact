# A Serialisation Ceiling in Browser-Native Semantic Retrieval

[![CI](https://github.com/roshanaryal1/serialisation-ceiling-artifact/actions/workflows/ci.yml/badge.svg)](https://github.com/roshanaryal1/serialisation-ceiling-artifact/actions/workflows/ci.yml)
[![Code: MIT](https://img.shields.io/badge/code-MIT-green.svg)](LICENSE)
[![Data: CC BY 4.0](https://img.shields.io/badge/data-CC%20BY%204.0-lightgrey.svg)](LICENSE-DATA)

Research artifact for **"A Serialisation Ceiling in Browser-Native Semantic
Retrieval: Mechanism, Prediction, and Remedy"** by Roshan Aryal: the browser
harness, corpus generator, raw run records, pre-registrations and analysis code.

| | |
|---|---|
| Venue | 4th International Conference on Smart Sustainable Development (SSD 2026), Auckland. Accepted and presented 26 November 2026; proceedings to be published by Atlantis Press (Springer Nature) |
| Status | Presented 26 November 2026; in production for the proceedings (camera-ready submitted 10 November 2026). The manuscript is not included here; cite the proceedings version once published |
| Release | `v1.0.0` matches the camera-ready |

## The finding in one paragraph

Browser-native semantic search usually ships precomputed vectors to the browser
as one JSON file. In Chromium/V8 that pattern fails between **61,000 and
67,000 documents**, because the JSON text exceeds the engine's maximum string
length (536,870,888 characters), not because the device runs out of memory.
The boundary is predictable as `string limit ÷ bytes per document` (66,434).
Sharding the JSON removes the failure but keeps the parse cost; a binary
`Float32Array` artifact removes both and is 5.19× smaller uncompressed
(2.35× smaller than Brotli-compressed JSON).

![Study design](research/results/figures/fig0_study_design.png)

*Figure 1 of the paper: build-time variables, the two deployment modes, and where
each research question is answered.*

## Headline results

| Result | Value | Where |
|---|---|---|
| Chromium/V8 boundary (bisection) | 61,000 works, 67,000 fails | `research/results/ceiling_probe.json` |
| Predicted boundary | 66,434 documents | `research/results/string_limit_probe.json` |
| Fetch + parse at 10,000 documents | JSON 200.3 ms [196.1, 206.9]; Float32 binary 20.7 ms [19.9, 21.5]. Point values are the sum of per-stage medians, as reported in the paper; brackets are the 95% bootstrap CI of the median per-run total | `research/analysis/serialization_total_ci.py` |
| Remedy arms at 100,000 documents | monolithic JSON 0/20; sharded JSON 20/20; binary 20/20 | `research/analysis/serialization_remedy_summary.py` |
| Firefox / WebKit, 110,000-document probe | both parse it, as their higher limits predict | `research/results/ceiling_probe_{firefox,webkit}.json` |

The published Firefox embedding slowdown reflects the debugger attached by the
historical Playwright build. See the [2026-12-03 finding addendum](research/results/FINDING_firefox_wasm_slowdown.md#addendum-2026-12-03)
and the [replay instructions](research/replay/firefox-debugger/README.md).

![Cold start decomposition](research/results/figures/fig2_cold_start_decomposition.png)

*Figure 2 of the paper: Chromium cold start by component on a 1.6 Mbps throttled
profile. Transfer of the vectors artifact dominates at 10,000 documents.*

Retrieval quality is deliberately **not** reported: the pre-registered
relevance-judgement reliability threshold failed (Cohen's kappa 0.512 against
a 0.70 bar; see `research/queries/ADJUDICATION_OUTCOME.md`).

## Reproduce

The two checks below run in CI on every push and need only Python's standard
library and the committed data:

```sh
python3 research/analysis/serialization_total_ci.py      # Section 5.2 medians and CIs
python3 research/analysis/serialization_remedy_summary.py # the five pre-registered predictions
```

The harness requires Node.js 20.9 or later. Use Python 3.11 for the locked
install, which was verified on macOS arm64. The lock's NumPy 1.26.4 has no
wheels for Python 3.13 or newer. The published baseline metadata records
Python 3.14.4. See `research/PROVENANCE.md` for details.

If you already have a `research/.venv`, move it aside before creating a
fresh one. Installing the new lock into an existing venv leaves behind
packages removed from the lock, including `requests` and `urllib3`.

Install the harness dependencies and regenerate the tables and figures:

```sh
npm ci
python3.11 -m venv research/.venv
research/.venv/bin/python -m pip install -r research/requirements.lock.txt \
  "matplotlib>=3.8,<4.0" "pillow>=13.0.0"
FAILURE_THRESHOLD_N=2 bash research/analysis/run_all.sh   # regenerate the results tables and figures
research/.venv/bin/python3 research/analysis/make_design_figure.py   # the study-design figure
```

The committed `cells.csv` was classified with the desktop failure threshold
N = 2, as in `research/harness/_final_warm_run.sh`; no committed label depends
on N (see `research/MEASUREMENT_PLAN.md`, ADDENDUM 3). Without
`FAILURE_THRESHOLD_N`, cells stay unclassified. Cells with fewer than 2
measured repeats are left out and logged.

The PDF comparison used the `v1.0.0` and current Python locks in separate
environments. Install `matplotlib==3.11.2` and `pillow==13.0.0` after
installing each lock so the tag's older Pillow pin is upgraded. Run both
figure scripts from the same checkout with the same `SOURCE_DATE_EPOCH`.
The two reruns produced byte-identical PDFs in that rendering environment.
The committed PDFs identify Matplotlib 3.11.1 and record their original
creation timestamps.

Large artifacts (corpora, vectors, model mirror) are not committed; regenerate
them as described in `research/harness/RUNBOOK.md` and check them against
`research/PROVENANCE.md`. The main matrix was measured on an Apple M2 MacBook
Air (8 GB) with Playwright's Chromium 141, Firefox 142 and WebKit 26 builds
(exact versions in `research/PROVENANCE.md`). The later remedy and
network-conditions experiments record Chromium 153.0.8010.12 in their files
under `research/results/processed/`. The pinned Playwright 1.64.1 downloads
newer builds (Chromium 156), so a fresh install does not recreate the measured
browsers.

## Layout

| Path | What |
|---|---|
| `research/harness/` | Browser harness, static server, experiment runners |
| `research/corpus/` | Corpus generator and vector conversion scripts |
| `research/queries/` | Query sets |
| `research/baseline/` | FP32 reference baseline |
| `research/analysis/` | Summaries, confidence intervals, figures |
| `research/results/` | Raw run records, processed results, pre-registrations, figures |
| `research/MEASUREMENT_PLAN.md` | Measurement plan |
| `research/PROVENANCE.md` | Hashes of every regenerable artifact |

Some notes refer to planning documents that are not part of this public copy.

## Citation

See [`CITATION.cff`](CITATION.cff), or use GitHub's "Cite this repository".

## License

Code: [MIT](LICENSE). Run records, results, queries and figures:
[CC BY 4.0](LICENSE-DATA).
