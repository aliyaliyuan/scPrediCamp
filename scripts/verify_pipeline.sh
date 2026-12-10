#!/bin/bash
# Runs the REAL pipeline scripts on the tutorial's sample data, then compares every stage
# with what the in-browser lesson code produces (scripts/verify_compare.py prints the verdicts).
#
#   bash scripts/verify_pipeline.sh            # stages 3-8, about 1 minute
#   bash scripts/verify_pipeline.sh --atlas    # also re-pseudobulk the full h5ad (lesson 2), ~10 more minutes
#
# Needs the lab server: MetaXcan, R (data.table, qvalue, argparse), the conda envs below,
# the trained ctPred models and the ATLAS pipeline scripts. Override any path with an env var.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
S="$HERE/public/sample_data"
ATLAS="${ATLAS:-$HOME/ATLAS}"
SPX="${SPX:-$ATLAS/spredixcan}"                       # 01run_predixcan.py, 02format_output.R, 03mapping.R
CTPRED_MODELS="${CTPRED_MODELS:-$ATLAS/ctPred_model}"   # scPred_<cell>.pt
PREDICT_H5="${PREDICT_H5:-$HOME/scPrediXcan/Scripts/ctPred/predict_h5.py}"
TSS_DICT="${TSS_DICT:-$HOME/Liver/NEXTFLOW/coding_gene_biomart_TSS_dictionary.csv}"
OLINK_MAP="${OLINK_MAP:-/home/claudia/ukbio/olink_protein_map_3k_v1.tsv}"
CONDA_BASE="${CONDA_BASE:-$HOME/anaconda3}"
RSCRIPT="${RSCRIPT:-/usr/bin/Rscript}"
CELLS=(Periportal_Hepatocyte LSEC Keratin)
OIDS=(OID30771 OID30236)
WORK="${WORK:-$(mktemp -d)}"
echo "Working folder: $WORK"
PY_SC="${PY_SC:-$CONDA_BASE/envs/scPrediXcan/bin/python}"    # torch, anndata, h5py
PY_MX="${PY_MX:-$CONDA_BASE/envs/imlabtools/bin/python}"     # MetaXcan (numpy 1.23, pandas 1.5)
step() { echo; echo "== $*"; }

step "Lesson 3: the repo's ctPred_preprocess.py on the lesson's pseudobulk"
mkdir -p "$WORK/l3/ibg" "$WORK/l3/out"
python3 "$HERE/scripts/verify_compare.py" prep-l3 "$S" "$WORK"
sed -e "s#^epi = .*#epi = '$WORK/l3/epi_realformat.csv'#" \
    -e "s#^ibg_dir = .*#ibg_dir = '$WORK/l3/ibg/'#" \
    -e "s#^output_dir = .*#output_dir = '$WORK/l3/out/'#" \
    -e "s#/home/aliya/Liver/batch1/metadata.csv#$S/epigenomics/metadata_sample.csv#" \
    "$HERE/public/scripts/ctPred_preprocess.py" > "$WORK/l3/ctPred_preprocess_sample.py"
"$PY_SC" "$WORK/l3/ctPred_preprocess_sample.py" > "$WORK/l3/run.log" 2>&1 || echo "  ctPred_preprocess.py failed, see $WORK/l3/run.log"

step "Lesson 5 input: trained ctPred models on the 10 sample Geuvadis .h5 files"
mkdir -p "$WORK/l5"
for c in "${CELLS[@]}"; do
  (cd "$(dirname "$PREDICT_H5")" && "$PY_SC" -W ignore "$PREDICT_H5" \
     --model_path "$CTPRED_MODELS/scPred_$c.pt" --input_folder "$S/geuvadis" \
     --output_path "$WORK/l5/${c}_predictions.csv" --ref_csv "$TSS_DICT" > "$WORK/l5/$c.log" 2>&1) \
     || echo "  predict_h5.py failed for $c, see $WORK/l5/$c.log"
done

step "Lesson 6: MetaXcan S-PrediXcan (01run_predixcan.py) on the sample GWAS and models"
mkdir -p "$WORK/spx" "$WORK/tmp"
for oid in "${OIDS[@]}"; do for c in "${CELLS[@]}"; do
  (PYTHONNOUSERSITE=1 "$PY_MX" "$SPX/01run_predixcan.py" --oid "$oid" --cell "$c" \
     --out_dir "$WORK/spx/${c}_cell" --gwas_dir "$S/gwas" --model_dir "$S/models" --tmp_dir "$WORK/tmp" \
     > "$WORK/spx/${oid}_$c.log" 2>&1) || echo "  S-PrediXcan failed: $oid $c"
done; done

step "Lesson 7: 02format_output.R"
for c in "${CELLS[@]}"; do
  "$RSCRIPT" "$SPX/02format_output.R" --cell_type "$c" --out_base "$WORK/spx" --filtered_dir "$WORK/filtered" > "$WORK/02_$c.log" 2>&1 \
    || echo "  02format_output.R failed for $c"
done

step "Lesson 8: 03mapping.R on the sample, and on a made-up two-gene protein (IL-12)"
mkdir -p "$WORK/repo8"
REPO="$WORK/repo8" OUT_BASE="$WORK/spx" "$RSCRIPT" "$SPX/03mapping.R" --cell_type "${CELLS[@]}" \
  --mapped_genes "$S/mapping/mapped_genes.txt" > "$WORK/03.log" 2>&1 || echo "  03mapping.R failed, see $WORK/03.log"
python3 "$HERE/scripts/verify_compare.py" prep-multi "$S" "$WORK" "$OLINK_MAP"
mkdir -p "$WORK/multi/repo"
REPO="$WORK/multi/repo" OUT_BASE="$WORK/multi/out" "$RSCRIPT" "$SPX/03mapping.R" --cell_type Test \
  --mapped_genes "$WORK/multi/mapped_genes.txt" > "$WORK/03_multi.log" 2>&1 || echo "  03mapping.R (IL-12 test) failed"

if [[ "${1:-}" == "--atlas" ]]; then
  step "Lesson 2: pseudobulk_from_h5ad.py on the full atlas (Periportal Hepatocyte)"
  ("$PY_SC" "$HERE/public/scripts/pseudobulk_from_h5ad.py" --h5ad "$ATLAS/hlica_eb7c9548.h5ad" \
     --out "$WORK/pb" --cell-types "Periportal Hepatocyte" > "$WORK/pb.log" 2>&1) || echo "  pseudobulk_from_h5ad.py failed"
fi

step "Comparing"
python3 "$HERE/scripts/verify_compare.py" compare "$S" "$WORK" "$ATLAS"
