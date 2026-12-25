# scPrediCamp handoff

Interactive course on the scPrediXcan pipeline. React 18 + Vite 5 static site; the live lessons
run real Python in the browser with Pyodide 0.26.4. Live at
https://aliyaliyuan.github.io/scPrediCamp/. Every push to `main` deploys through
`.github/workflows/pages.yml`.

## Status (December 2026)

All 9 lessons are built.

| Lesson | Mode | What it does |
|---|---|---|
| 1 | Read | Summary of the two scPrediXcan papers (PDFs in `public/papers`), figures, 5-question quiz |
| 2, 3 | Live | Pseudobulk; Enformer features and the ctPred training table |
| 4 | Replay + live | Recorded ctPred training curve; the trained liver models run in numpy on sample genes |
| 5 | Replay + live | Recorded PredictDb Nextflow timeline; `predict_h5.py` in numpy; the model `.db` |
| 6, 7, 8 | Live | S-PrediXcan; combine and filter; cis/trans labels and per-cell-type FDR |
| 9 | Live | Regional plot (GWAS SNPs, gene results, gene track) |

`docs/verification.md` (shown at `#verification`) records the check of every lesson against
the real pipeline: 10 of 10 checks passed, and the numpy ctPred matches PyTorch to 7.6e-06.

## Layout

- `src/lessons.js`: course outline. `src/built.js`: lessons that open. `src/lessons/LessonN.jsx`.
- `src/LiveLesson.jsx`: shared live-lesson layout. Props: `starter` (Python that leaves a
  DataFrame `results`), `prepare` (files, globals), `columns`, `checkpoint` (integer answer),
  `extras` (more DataFrames to export), `plot`, `replay`.
- `src/Replay.jsx`: replay players. `src/Helix.jsx`: welcome-page DNA (canvas).
- `src/pyodide.js`: loads Pyodide and `public/py/*_lite.py`. Add any new module to `MODULES`.
- `public/sample_data/`: everything the lessons load. `replay/` and `ctpred/` were written by
  the scripts in `scripts/` from data on the lab server (`~/ATLAS`, `~/Liver`).
- `public/brand/`: logo, mascot, favicon.

## Conventions

- Look: black, cyan `#5fe3e9`, teal `#417273` / `#4e8080`, white. Lesson pages keep the
  scPrediXcan name; the site and the welcome page say scPrediCamp (owner's choice).
- Replays must come from real recorded runs, never simulated numbers. Say where each one came from.
- Lesson text: short, plain sentences. Name the real script each lesson mirrors.
- Commit and push only when the owner asks.

## Working on it

```
npm ci
npm run dev        # http://localhost:5173
npm run build      # to dist/
```

To test Pyodide without the jsDelivr CDN: `VITE_PYODIDE_BASE=./pyodide/ npm run build`, then
copy a Pyodide 0.26.4 "full" release into `dist/pyodide/`.

If a deploy fails with `No artifacts named "github-pages"`, it is a GitHub timing glitch:
re-run the failed job.

## Open questions (owner to decide)

1. **Percentile rule.** Lesson 3 follows the repo's `ctPred_preprocess.py` (0 to 100, missing
   genes left blank). The older `IbG.py` / `peri_preprocess.py` and the example IbG table use
   0 to 1 with missing genes set to 0, as in the paper. Which is canonical?
2. **Feature scaling.** `ctPred_utils.py` standardises features before training, but
   `predict_h5.py` feeds raw features. The ATLAS predictions are on a 0 to 55 scale, not a
   percentile. S-PrediXcan z-scores are unaffected, but confirm how the ATLAS models were trained.
3. PlasmaXcan's `ctPred/ctPred.py` saves the final model; `ctPred_utils.py` keeps the best one.
4. PlasmaXcan's `ctPred_preprocess.py` keeps only `feature_*` columns, so it drops every feature
   from a table whose columns are numbered `0` to `5312`.
5. UKB-PPP file `IL12A_IL12B_P29459_P29460_OID21327.1_v1_Oncology_combined.gz` was never run
   (the `*_OID21327_*` glob misses it), and `oids.txt` lists OID21327 twice.

## Not reproducible without the lab server

`scripts/verify_pipeline.sh`, `record_ctpred_training.py`, `evaluate_ctpred_reference.py`,
`export_ctpred_weights.py` and `export_nextflow_trace.py` need the server data (trained models,
atlas, Geuvadis `.h5` files, Nextflow traces). Their outputs are already committed, so the site
itself needs nothing from the server.
