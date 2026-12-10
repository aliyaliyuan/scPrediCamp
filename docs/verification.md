# Verification: the lessons against the real pipeline

Every live lesson runs a short Python port of a pipeline step in your browser. To check that the
ports teach the same thing the real pipeline does, the real scripts were run on the same sample
data, and each stage was compared with the lesson code.

- **Date:** 10 December 2026
- **Code version:** scPrediCamp commit `b6ae83a`
- **Where:** the lab server that ran the full liver analysis
- **Result:** 9 checks passed, 1 warning, 0 failed

## What was compared

| Lesson | Lesson code | Compared against |
|---|---|---|
| 2. Pseudobulk | `preprocess_lite.pseudobulk`, `pseudobulk_from_h5ad.py` | The pseudobulk table used to train the Periportal Hepatocyte model (full atlas, 68 donors) |
| 3. Epigenomic features | `preprocess_lite.ctpred_input` | The repository's `ctPred_preprocess.py`, run on the same inputs |
| 3 to 5. Predictions | The sample Geuvadis `.h5` files | The trained ctPred models, compared with the recorded predictions for the same 10 people |
| 6. S-PrediXcan | `spredixcan_lite.py` | MetaXcan `SPrediXcan.py` through `01run_predixcan.py`, and the original full-genome run |
| 7. Combine and filter | `postprocess_lite.combine` | `02format_output.R` |
| 8. cis and trans | `postprocess_lite.annotate`, `fdr_by_cell_type` | `03mapping.R`, on the sample and on a made-up protein encoded by two genes (IL-12) |

Lessons 4 and 5 (training ctPred and fitting SNP models) were not rerun: training needs all of
about 19,000 genes, not a sample. Instead, the trained models were checked to turn the sample
`.h5` files into exactly the predictions recorded in the full run.

## Results

| Stage | Result | Detail |
|---|---|---|
| Lesson 2 pseudobulk | PASS | 16,780 of 16,784 shared genes identical for all 68 donors; 221 low-count genes appear only in the original table (its gene filter differs) |
| Lesson 3 percentiles | PASS | Identical for all 35 sample genes |
| Lesson 3 feature columns | WARN | `ctPred_preprocess.py` wrote 0 of 5,313 feature columns (see Findings) |
| Sample `.h5` files to ctPred predictions | PASS | 3 cell types × 6 genes × 10 people, maximum difference 0 |
| Lesson 6, MetaXcan on the sample vs the full-genome run | PASS | 6 runs, maximum difference in z-score 3.6e-15 |
| Lesson 6, lesson code vs MetaXcan | PASS | Maximum difference in z-score 7.3e-07 |
| Lesson 7 vs `02format_output.R` | PASS | Same rows, columns and values for all 3 cell types |
| Lesson 8 labels, sample | PASS | 216 gene-protein tests; cis/trans, cis category and matched protein gene identical |
| Lesson 8 labels, IL-12 two-gene test | PASS | 307 gene-protein tests; identical |
| Lesson 8 FDR | PASS | The pipeline's q-value equals the lesson's BH value × π0 exactly, within each cell type |

## Spot check

Plasma A1BG (OID30771) in Periportal Hepatocytes, top 5 genes. The three z-score columns come
from three independent runs.

| Gene | z, real pipeline on the sample | z, original full-genome run | z, lesson code |
|---|---|---|---|
| A1BG | 18.452 | 18.452 | 18.452 |
| SNX17 | -13.1258 | -13.1258 | -13.1258 |
| EIF2B4 | -13.0747 | -13.0747 | -13.0747 |
| PPM1G | 11.1043 | 11.1043 | 11.1043 |
| KRTCAP3 | -10.7272 | -10.7272 | -10.7272 |

## Findings

**FDR in lesson 8.** The pipeline uses Storey q-values (R package `qvalue`); the lesson uses
Benjamini-Hochberg. Within each cell type they differ by one number, π0, the estimated share of
tests with no real effect: q = π0 × BH. On the sample, π0 was 1.00 for Periportal Hepatocyte, 0.53
for LSEC and 0.72 for Keratin, so the pipeline called 115 rows significant at FDR < 0.05 and the
lesson called 110.

**Feature columns in `ctPred_preprocess.py`.** The script keeps only columns named `feature_*`,
but the reference feature table names them `0` to `5312`, so its output has no features. The
lesson code renames the columns first and keeps all 5,313. If you run the script yourself, rename
the columns to `feature_0` ... `feature_5312` first.

**Pseudobulk.** Four genes (PDE8B, KYAT1, PDE4C, C4orf36) have slightly higher counts in the
lesson's version, most likely because one gene symbol maps to two Ensembl IDs. The original table
also keeps 221 extra low-count genes.

**A bug the check caught.** When any gene lacked coordinates, the lesson 8 code read chromosome
"3" as "3.0", so nearby genes were labelled trans. The sample data has no such genes; the two-gene
test exposed it, and it was fixed before this run.

## Run it yourself

On a machine with the pipeline installed (MetaXcan, R with `data.table`, `qvalue` and `argparse`,
the trained ctPred models and the pipeline scripts):

```
bash scripts/verify_pipeline.sh            # about 1 minute
bash scripts/verify_pipeline.sh --atlas    # also re-pseudobulks the full atlas, about 10 minutes more
```

It prints PASS, WARN or FAIL for each stage. Paths can be changed with environment variables; see
the top of `scripts/verify_pipeline.sh`.
