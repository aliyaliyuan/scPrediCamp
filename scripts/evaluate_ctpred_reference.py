"""Score the trained ATLAS ctPred models on the reference genome, genome-wide (Lesson 4).

For every gene: model(reference Enformer features) vs the observed mean pseudobulk count,
compared by rank (Spearman), separately for the train / validation / test chromosomes of
ctPred_train.json. Runs the exported .npz weights with numpy, like the lesson does.

    python scripts/evaluate_ctpred_reference.py ~/Liver/1111/Gene_epigenomics_v0.csv ~/ATLAS/pseudobulk \
        public/sample_data/ctpred public/sample_data/replay/ctpred_reference_eval.json Periportal_Hepatocyte LSEC Keratin
"""
import json, os, sys
import numpy as np
import pandas as pd

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "public", "py"))
import ctpred_lite as ct  # noqa: E402

epi_p, pb_dir, w_dir, out_p, cells = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4], sys.argv[5:]
SPLIT = {c: "valid" for c in ["chr11", "chr14", "chr7"]} | {c: "test" for c in ["chr12", "chr20", "chr5"]}
epi = pd.read_csv(epi_p, low_memory=False)
epi = epi.drop(columns=[c for c in epi.columns if c.startswith("Unnamed")])
epi = epi.rename(columns={c: f"feature_{c}" for c in epi.columns if c.isdigit()}).drop_duplicates("gene_name")
out = {}
for c in cells:
    pred = ct.predict(ct.load(f"{w_dir}/scPred_{c}.npz"), epi)
    obs = pd.read_csv(f"{pb_dir}/pseudobulk_{c}.tsv", sep="\t", index_col=0).mean(axis=1)
    d = pd.DataFrame({"gene_name": epi["gene_name"], "split": epi["chromo"].map(SPLIT).fillna("train"), "predicted": pred})
    d = d.join(obs.rename("observed"), on="gene_name", how="inner")
    out[c] = {s: {"genes": int(len(g)), "spearman": round(float(g["predicted"].rank().corr(g["observed"].rank())), 3)}
              for s, g in d.groupby("split")}
    print(c, out[c])
json.dump(out, open(out_p, "w"), indent=1)
