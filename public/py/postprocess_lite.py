"""Post-processing for the tutorial, ported from the pipeline's R scripts.

combine()   <- spredixcan/02format_output.R   merge one cell type's outputs, filter by p-value
annotate()  <- spredixcan/03mapping.R         add gene/protein positions, label cis and trans
fdr_by_cell_type()  Benjamini-Hochberg FDR within each cell type (03mapping.R uses Storey
            q-values from the R qvalue package, which equal BH x pi0; see the function)
"""
import glob
import os
import re

import numpy as np
import pandas as pd

KEEP = ["gene", "gene_name", "zscore", "effect_size", "pvalue", "var_g", "pred_perf_r2",
        "pred_perf_pval", "pred_perf_qval", "n_snps_used", "n_snps_in_cov", "n_snps_in_model"]
OUT = ["gene", "gene_name", "olink_id", "gwas_pop", "db_pop", "cell_type"] + KEEP[2:]


def _oid(path):
    return re.search(r"OID\d+(\.\d+)?", os.path.basename(path)).group(0)


def combine(out_base, cell_type, gwas_pop="EUR", db_pop="EUR", log=print):
    """Merge every S-PrediXcan output of one cell type.

    Returns (bonferroni, p05, thresholds): genes passing each file's own Bonferroni
    threshold (0.05 / genes tested in that file), genes with p < 0.05, and the thresholds.
    """
    files = sorted(glob.glob(os.path.join(out_base, f"{cell_type}_cell", "*.csv")))
    log(f"Number of files found: {len(files)}\n")
    if not files:
        raise FileNotFoundError(f"no output files found for {cell_type}")
    bonf, p05, thresholds = [], [], []
    for f in files:
        df = pd.read_csv(f)
        threshold = 0.05 / len(df)
        log(f"Processing: {os.path.basename(f)[:-4]}")
        log(f"  Genes: {len(df)} | Threshold: {threshold:.3e}\n")
        thresholds.append({"OLINK_ID": _oid(f), "GWAS_POP": gwas_pop, "DB_POP": db_pop,
                           "CELL_TYPE": cell_type, "N_GENES": len(df), "THRESHOLD": threshold})
        base = df[KEEP].assign(olink_id=_oid(f), gwas_pop=gwas_pop, db_pop=db_pop, cell_type=cell_type)[OUT]
        bonf.append(base[base["pvalue"] < threshold])
        p05.append(base[base["pvalue"] < 0.05])
    bonf, p05 = pd.concat(bonf, ignore_index=True), pd.concat(p05, ignore_index=True)
    log("========== SUMMARY ==========")
    log(f"Total files processed: {len(files)}")
    log(f"Bonferroni significant genes: {len(bonf)}")
    log(f"P < 0.05 genes: {len(p05)}")
    return bonf, p05, pd.DataFrame(thresholds)


def load_outputs(out_base):
    """Every *_predixcan_output.csv under out_base/<cell>_cell/, stacked into one table."""
    parts = []
    for f in sorted(glob.glob(os.path.join(out_base, "*_cell", "*_predixcan_output.csv"))):
        cell = os.path.basename(os.path.dirname(f))[: -len("_cell")]
        df = pd.read_csv(f)
        parts.append(df.assign(olink_id=_oid(f), cell_type=cell,
                               ensembl_gene_id=df["gene"].str.replace(r"\..*", "", regex=True)))
    return pd.concat(parts, ignore_index=True)


def annotate(results, mapped_genes, mapped_proteins, window=1_000_000):
    """Label each gene-protein association, as 03mapping.R does.

    cis   = the gene is one of the genes that encode the protein ("same", matched by
            Ensembl ID), or starts within `window` bases of one ("different")
    trans = anything else; left blank when a position is unknown
    A protein encoded by several genes (e.g. IL12A_IL12B) counts as cis if the gene is near
    ANY of them; the positions reported are those of the matching or nearest protein gene.
    """
    genes = mapped_genes.rename(columns={"chromosome_name": "gene_chr", "transcription_start_site": "gene_tss",
                                         "transcript_end": "gene_stop"})[["ensembl_gene_id", "gene_chr", "gene_tss", "gene_stop"]]
    prot = mapped_proteins.rename(columns={"OlinkID": "olink_id", "UniProt": "uniprot", "Assay": "cds_name",
                                           "ensembl_id": "protein_ensembl_id", "chr": "protein_chr",
                                           "gene_start": "protein_tss", "gene_end": "protein_stop"})
    prot = prot[["olink_id", "uniprot", "cds_name", "protein_ensembl_id", "protein_chr", "protein_tss", "protein_stop"]].drop_duplicates()
    # chromosomes as text before merging: a gene without coordinates would otherwise turn 3 into 3.0
    genes = genes.assign(gene_chr=genes["gene_chr"].astype(str))
    prot = prot.assign(protein_chr=prot["protein_chr"].astype(str))
    t = results.reset_index(drop=True).rename_axis("rid").reset_index()
    t = t.merge(genes, on="ensembl_gene_id", how="left")
    # one row per (test, coding gene of the protein); score each, keep the best per test
    t = t.merge(prot, on="olink_id", how="left")
    same_chr = t["gene_chr"].notna() & t["protein_chr"].notna() & (t["gene_chr"] == t["protein_chr"])
    t["same"] = t["protein_ensembl_id"].notna() & (t["ensembl_gene_id"] == t["protein_ensembl_id"])
    t["dist"] = (t["gene_tss"] - t["protein_tss"]).abs().where(same_chr)
    t["near"] = t["dist"].notna() & (t["dist"] <= window)
    t = t.sort_values(["rid", "same", "near", "dist"], ascending=[True, False, False, True], na_position="last")
    t = t.drop_duplicates("rid").sort_values("rid")
    cis = t["same"] | t["near"]
    known = t["gene_chr"].notna() & t["protein_chr"].notna()
    t["acting"] = np.where(cis, "cis", np.where(known, "trans", None))
    t["cis_category"] = np.where(cis, np.where(t["same"], "same", "different"), None)
    return t[["olink_id", "uniprot", "ensembl_gene_id", "gene_name", "cds_name", "protein_ensembl_id", "gene_chr",
              "protein_chr", "gene_tss", "protein_tss", "gene_stop", "protein_stop", "zscore", "effect_size",
              "pvalue", "cell_type", "acting", "cis_category"]].rename(columns={"ensembl_gene_id": "ensembl_id"}).reset_index(drop=True)


def fdr_by_cell_type(table):
    """BH FDR computed separately within each cell type, as 03mapping.R does with q-values.

    03mapping.R's Storey q-value equals this BH value times pi0, the estimated share of
    tests with no real effect (pi0 <= 1), so the pipeline's q-values are never larger.
    """
    return table.groupby("cell_type")["pvalue"].transform(lambda p: pd.Series(bh_fdr(p), index=p.index))


def bh_fdr(pvalues):
    """Benjamini-Hochberg adjusted p-values (same as R's p.adjust(method="BH"))."""
    p = np.asarray(pvalues, dtype=float)
    q = np.full(p.shape, np.nan)
    ok = ~np.isnan(p)
    order = np.argsort(p[ok])
    ranked = p[ok][order] * ok.sum() / np.arange(1, ok.sum() + 1)
    adj = np.minimum.accumulate(ranked[::-1])[::-1].clip(max=1)
    out = np.empty(ok.sum()); out[order] = adj
    q[ok] = out
    return q
