"""Helpers for verify_pipeline.sh: prepare inputs, then compare the real pipeline with the lesson code.

  python verify_compare.py prep-l3    SAMPLE WORK
  python verify_compare.py prep-multi SAMPLE WORK OLINK_MAP
  python verify_compare.py compare    SAMPLE WORK ATLAS
"""
import csv
import glob
import os
import sys
import warnings

warnings.filterwarnings("ignore")
import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "public", "py"))
import postprocess_lite as pp  # noqa: E402
import preprocess_lite as pre  # noqa: E402
import spredixcan_lite as sp  # noqa: E402

CELLS = ["Periportal_Hepatocyte", "LSEC", "Keratin"]
FILLERS = ["var_g", "pred_perf_r2", "pred_perf_pval", "pred_perf_qval", "n_snps_used", "n_snps_in_cov", "n_snps_in_model"]
verdicts = []


def report(stage, status, detail):
    verdicts.append((stage, status, detail))
    print(f"  [{status}] {stage}: {detail}")


def lesson_pseudobulk(S):
    cells = pd.read_csv(f"{S}/atlas/cells_Periportal_Hepatocyte_sample.csv")
    genes = list(pd.read_csv(f"{S}/atlas/genes_sample.csv")["feature_name"])
    return pre.pseudobulk(cells, genes, log=lambda *a: None)


def prep_l3(S, W):
    """Write the lesson's pseudobulk the way ctPred_preprocess.py reads it (R write.table, ctrl_ donors),
    and the feature table in the same layout as Gene_epigenomics_v0.csv (leading index column)."""
    pb = lesson_pseudobulk(S)
    pb.to_csv(f"{W}/l3/pb_lesson.csv", index=False)
    r = pb.rename(columns={c: f"ctrl_{c}" for c in pb.columns if c != "gene_name"})
    r.index = [str(i + 1) for i in range(len(r))]
    path = f"{W}/l3/ibg/pseudobulk_Periportal_Hepatocyte.tsv"
    r.to_csv(path, sep=" ", quoting=csv.QUOTE_NONNUMERIC)
    lines = open(path).read().split("\n")
    lines[0] = lines[0].split(" ", 1)[1]          # R leaves the row-name column out of the header
    open(path, "w").write("\n".join(lines))
    pd.read_csv(f"{S}/epigenomics/Gene_epigenomics_sample.csv").to_csv(f"{W}/l3/epi_realformat.csv")


def prep_multi(S, W, olink_map):
    """A made-up S-PrediXcan result for IL-12 (OID21327, encoded by IL12A on chr3 and IL12B on chr5)."""
    from math import erfc, sqrt
    os.makedirs(f"{W}/multi/out/Test_cell", exist_ok=True)
    named = [("ENSG00000168811", "IL12A", "3", 159988835), ("ENSG00000113302", "IL12B", "5", 159314780),
             ("ENSG00000000001", "NEAR_A", "3", 160500000), ("ENSG00000000002", "NEAR_B", "5", 158400000),
             ("ENSG00000000003", "FAR5", "5", 120000000), ("ENSG00000000004", "OTHER", "12", 5000000),
             ("ENSG00000000005", "NOPOS", None, None)]
    # 300 unrelated genes so that the qvalue package has enough tests to estimate pi0
    fill = [(f"ENSG9{i:010d}", f"FILL{i}", "12", i * 100000 + 1) for i in range(300)]
    rows = named + fill
    rng = np.random.default_rng(2)
    z = np.r_[rng.normal(0, 4, len(named)), rng.normal(0, 1.5, len(fill))]
    out = pd.DataFrame({"gene": [r[0] + ".1" for r in rows], "gene_name": [r[1] for r in rows], "zscore": z,
                        "effect_size": 0.1, "pvalue": [erfc(abs(v) / sqrt(2)) for v in z]})
    for c in FILLERS:
        out[c] = 1
    out.to_csv(f"{W}/multi/out/Test_cell/ukb_OID21327_Test_predixcan_output.csv", index=False)
    pd.DataFrame([(r[0], r[2], r[3], r[3] + 1000, r[1]) for r in rows if r[3]],
                 columns=["ensembl_gene_id", "chromosome_name", "transcription_start_site", "transcript_end",
                          "external_gene_name"]).to_csv(f"{W}/multi/mapped_genes.txt", sep="\t", index=False)
    om = pd.read_csv(olink_map, sep="\t")
    om[om.OlinkID == "OID21327"][["OlinkID", "UniProt", "Assay", "ensembl_id", "chr", "gene_start", "gene_end"]] \
        .to_csv(f"{W}/multi/mapped_proteins.txt", sep="\t", index=False)


def same_text(a, b):
    norm = lambda s: s.fillna("NA").astype(str).str.replace(r"\.0$", "", regex=True)
    return bool((norm(a) == norm(b)).all())


def compare(S, W, ATLAS):
    print()
    # ---- lesson 2
    pb_new = glob.glob(f"{W}/pb/pseudobulk_Periportal_Hepatocyte.tsv")
    if pb_new:
        mine = pd.read_csv(pb_new[0], sep="\t").set_index("gene_name")
        real = pd.read_csv(f"{ATLAS}/pseudobulk/pseudobulk_Periportal_Hepatocyte.tsv", sep="\t").set_index("gene_name")
        mine.columns = [f"ctrl_{c}" for c in mine.columns]
        g, d = mine.index.intersection(real.index), mine.columns.intersection(real.columns)
        diff = mine.loc[g, d] - real.loc[g, d]
        nbad = int((diff != 0).any(axis=1).sum())
        report("Lesson 2 pseudobulk vs ATLAS/pseudobulk", "PASS" if nbad <= 10 else "FAIL",
               f"{len(g) - nbad:,} of {len(g):,} shared genes identical for all {len(d)} donors; "
               f"{len(real.index.difference(mine.index))} genes only in the ATLAS table (gene filter differs)")
    else:
        report("Lesson 2 pseudobulk vs ATLAS/pseudobulk", "SKIP", "run with --atlas to include")

    # ---- lesson 3
    real_l3 = glob.glob(f"{W}/l3/out/*_merged.csv")
    if real_l3:
        real = pd.read_csv(real_l3[0])
        lesson = pre.ctpred_input(pd.read_csv(f"{S}/epigenomics/Gene_epigenomics_sample.csv"),
                                  pd.read_csv(f"{W}/l3/pb_lesson.csv"))
        j = real.merge(lesson[["gene_name", "percentile"]], on="gene_name", suffixes=("_real", "_lesson"))
        ok = len(j) == len(lesson) and np.allclose(j.percentile_real, j.percentile_lesson, equal_nan=True)
        report("Lesson 3 percentiles vs ctPred_preprocess.py", "PASS" if ok else "FAIL",
               f"{len(j)} genes, percentiles identical: {ok}")
        nfeat = sum(c.startswith("feature_") for c in real.columns)
        report("Lesson 3 feature columns", "PASS" if nfeat == 5313 else "WARN",
               f"ctPred_preprocess.py wrote {nfeat} feature columns (lesson: 5313)"
               + ("" if nfeat == 5313 else "; it keeps only columns named feature_*, but Gene_epigenomics_v0.csv names them 0..5312"))
    else:
        report("Lesson 3 vs ctPred_preprocess.py", "FAIL", "no output from ctPred_preprocess.py")

    # ---- lesson 5 input: ctPred predictions
    worst, n = 0.0, 0
    for c in CELLS:
        f = f"{W}/l5/{c}_predictions.csv"
        if not os.path.exists(f):
            continue
        mine = pd.read_csv(f).set_index("NAME")
        real = pd.read_csv(f"{ATLAS}/exp_csv/{c}_predictions.csv", index_col=0).loc[mine.index, mine.columns]
        worst, n = max(worst, float(np.abs(mine.values - real.values).max())), n + 1
    report("Sample .h5 files -> ctPred predictions vs ATLAS/exp_csv", "PASS" if n == 3 and worst < 1e-6 else "FAIL",
           f"{n} cell types, max |difference| = {worst:.1e}")

    # ---- lesson 6
    w_lite = w_full = 0.0
    files = sorted(glob.glob(f"{W}/spx/*_cell/*.csv"))
    for f in files:
        cell = os.path.basename(os.path.dirname(f))[:-5]
        oid = os.path.basename(f).split("_")[1]
        real = pd.read_csv(f).set_index("gene")
        full = pd.read_csv(f"{S}/expected/{os.path.basename(f)}").set_index("gene")
        m = f"{S}/models/{cell}/filtered_db/predict_db_Model_training_filtered"
        lite = sp.run(glob.glob(f"{S}/gwas/*_{oid}_*.gz")[0], m + ".db", m + ".txt.gz", log=lambda *a: None).set_index("gene")
        w_lite = max(w_lite, float((real.zscore - lite.zscore.reindex(real.index)).abs().max()))
        w_full = max(w_full, float((real.zscore - full.zscore.reindex(real.index)).abs().max()))
    report("Lesson 6 MetaXcan on sample vs full-genome run", "PASS" if len(files) == 6 and w_full < 1e-9 else "FAIL",
           f"{len(files)} runs, max |dz| = {w_full:.1e}")
    report("Lesson 6 lesson code vs MetaXcan", "PASS" if len(files) == 6 and w_lite < 1e-5 else "FAIL",
           f"max |dz| = {w_lite:.1e}")

    # ---- lesson 7
    bad = []
    for c in CELLS:
        try:
            b, p, t = pp.combine(f"{W}/spx", c, log=lambda *a: None)
        except FileNotFoundError:
            bad.append(c); continue
        for mine, rf in [(b, f"merged_significant_results_bcorr_{c}.tsv"), (p, f"merged_significant_results_p05_{c}.tsv")]:
            try:
                r = pd.read_csv(f"{W}/filtered/{rf}", sep="\t")
            except FileNotFoundError:
                bad.append(rf); continue
            k = ["olink_id", "gene"]
            r, mine = r.sort_values(k).reset_index(drop=True), mine.sort_values(k).reset_index(drop=True)
            if list(r.columns) != list(mine.columns) or len(r) != len(mine) or not (r[k].values == mine[k].values).all() \
                    or (len(r) and np.abs(r.zscore - mine.zscore).max() > 1e-9):
                bad.append(rf)
    report("Lesson 7 vs 02format_output.R", "PASS" if not bad else "FAIL",
           "same rows, columns and values for all 3 cell types" if not bad else f"differs: {bad}")

    # ---- lesson 8
    def lesson8(out_base, genes, prots):
        a = pp.annotate(pp.load_outputs(out_base), pd.read_csv(genes, sep="\t"), pd.read_csv(prots, sep="\t"))
        a["qvalue"] = pp.fdr_by_cell_type(a)
        return a

    for name, rdir, out_base, genes, prots in [
        ("sample", f"{W}/repo8", f"{W}/spx", f"{S}/mapping/mapped_genes.txt", f"{S}/mapping/mapped_proteins.txt"),
        ("IL-12 two-gene test", f"{W}/multi/repo", f"{W}/multi/out", f"{W}/multi/mapped_genes.txt", f"{W}/multi/mapped_proteins.txt"),
    ]:
        rf = glob.glob(f"{rdir}/mapping/annotated/*.txt.gz")
        if not rf:
            report(f"Lesson 8 labels ({name}) vs 03mapping.R", "FAIL", "03mapping.R produced no output"); continue
        r = pd.concat(pd.read_csv(f, sep="\t") for f in rf)
        a = lesson8(out_base, genes, prots)
        j = r.merge(a, on=["olink_id", "ensembl_id", "cell_type"], suffixes=("_R", "_L"))
        ok = len(j) == len(r) == len(a) and all(same_text(j[c + "_R"], j[c + "_L"]) for c in ["acting", "cis_category", "protein_ensembl_id"])
        report(f"Lesson 8 cis/trans labels ({name}) vs 03mapping.R", "PASS" if ok else "FAIL",
               f"{len(j)} gene-protein tests, acting / cis_category / matched protein gene identical: {ok}")
        if name == "sample":
            ratio = (j.qvalue_R / j.qvalue_L).groupby(j.cell_type).agg(["min", "max"])
            const = bool(((ratio["max"] - ratio["min"]) < 1e-9).all())
            pi0 = ", ".join(f"{c} {v:.2f}" for c, v in ratio["min"].items())
            report("Lesson 8 FDR vs 03mapping.R q-values", "PASS" if const else "FAIL",
                   f"R q-value = pi0 x lesson BH exactly, per cell type (pi0: {pi0}); "
                   f"FDR<0.05 rows: R {int((j.qvalue_R < 0.05).sum())}, lesson {int((j.qvalue_L < 0.05).sum())}")

    print("\nSummary")
    for s in ["PASS", "WARN", "FAIL", "SKIP"]:
        print(f"  {s}: {sum(v[1] == s for v in verdicts)}")
    sys.exit(1 if any(v[1] == "FAIL" for v in verdicts) else 0)


if __name__ == "__main__":
    cmd, args = sys.argv[1], sys.argv[2:]
    {"prep-l3": prep_l3, "prep-multi": prep_multi, "compare": compare}[cmd](*args)
