import LiveLesson, { cellOptions, fmtP, num } from '../LiveLesson.jsx'
import { PipelineReplay } from '../Replay.jsx'

const MODEL_DB = 'filtered_db/predict_db_Model_training_filtered.db'
const INDIVIDUALS = ['NA12830', 'HG00100', 'HG00334', 'NA18923', 'NA11892', 'NA19107', 'HG00150', 'NA18909', 'NA18868', 'NA20813']
const GENE = 'A1BG'

const STARTER = `import glob, os, sqlite3
import pandas as pd
import ctpred_lite as ct
import preprocess_lite as pre

# 1. Predict each person's expression from their own DNA (predict_h5.py)
model = ct.load(MODEL)
predicted = {}
for path in sorted(glob.glob(GEUVADIS + "/*.h5")):
    person = os.path.basename(path).removesuffix(".h5")
    predicted[person] = ct.predict(model, pre.read_h5_features(path))
predicted = pd.DataFrame(predicted)    # one row per gene, one column per person

# The .h5 files name each gene by its TSS region; map those to Ensembl IDs
tss = pd.read_csv(TSS_DICT).set_index("TSS_enformer_input")["ensembl_gene_id"]
predicted.index = predicted.index.map(tss)
print(predicted.iloc[:, :4].round(3))

# Do we get the same numbers as the recorded run over all 448 people?
recorded = pd.read_csv(RECORDED, index_col="NAME")
diff = (predicted - recorded.loc[predicted.index, predicted.columns]).abs().max().max()
print(f"largest difference from the recorded run: {diff:.1e}")

# 2. The SNP-weight models PredictDb trained on all 448 people's predictions
db = sqlite3.connect(MODEL_DB)
models = pd.read_sql("""select genename as gene_name, n_snps_in_window,
    "n.snps.in.model" as n_snps_in_model, rho_avg, "pred.perf.pval" as pred_perf_pval,
    gene from extra""", db)
models["spread"] = models["gene"].map(recorded.std(axis=1))

results = models.drop(columns="gene").sort_values("rho_avg", ascending=False)
`

const selectors = (m) => [{ id: 'cell', label: 'Cell type', options: cellOptions(m) }]

const prepare = ({ cell }) => {
  const f = {
    model: `ctpred/scPred_${cell}.npz`, tss: 'epigenomics/metadata_sample.csv',
    rec: `training/${cell}_predictions.csv`, db: `models/${cell}/${MODEL_DB}`,
  }
  const h5 = INDIVIDUALS.map((p) => ({ url: `geuvadis/${p}.h5`, path: `/data/geuvadis/${p}.h5` }))
  return {
    packages: ['h5py'],
    files: [...Object.values(f).map((url) => ({ url, path: `/data/${url}` })), ...h5],
    globals: { MODEL: `/data/${f.model}`, TSS_DICT: `/data/${f.tss}`, RECORDED: `/data/${f.rec}`, MODEL_DB: `/data/${f.db}`, GEUVADIS: '/data/geuvadis' },
    banner: `Predicting expression in ${INDIVIDUALS.length} Geuvadis individuals with scPred_${cell}.pt`,
    outName: `${cell}: filtered_db/predict_db_Model_training_filtered.db`,
  }
}

const columns = [
  { key: 'gene_name' },
  { key: 'n_snps_in_window', label: 'SNPs in window' },
  { key: 'n_snps_in_model', label: 'SNPs kept', bar: true },
  { key: 'rho_avg', fmt: num(2) },
  { key: 'pred_perf_pval', label: 'p (fit)', fmt: fmtP },
  { key: 'spread', label: 'sd across people', fmt: num(3) },
]

const isHit = (r) => r.gene_name === GENE

const checkpoint = (rows) => {
  const g = rows.find(isHit)
  return {
    question: `The elastic net for ${GENE} could choose from ${g.n_snps_in_window.toLocaleString()} SNPs within 1 Mb of the gene. How many did it keep?`,
    answer: g.n_snps_in_model,
    right: `Correct. It kept ${g.n_snps_in_model} SNPs and gave every other SNP a weight of zero.`,
    hint: `Not quite. Find ${GENE} in the table and read the "SNPs kept" column.`,
  }
}

const scripts = [
  { label: 'predict_h5.py', url: 'scripts/predict_h5.py' },
  { label: 'NEXTFLOW/run_batches.sh', url: 'scripts/run_batches.sh' },
]

export default function Lesson5(props) {
  return (
    <LiveLesson {...props} starter={STARTER} selectors={selectors} prepare={prepare} columns={columns}
      isHit={isHit} checkpoint={checkpoint} scripts={scripts}
      replay={<PipelineReplay cells={['Periportal_Hepatocyte', 'LSEC', 'Keratin']} />}>
      <p>
        A ctPred model predicts expression from DNA, but S-PrediXcan needs something else: a
        weight for each SNP. This lesson builds those weights in two steps.
      </p>
      <ol className="steps">
        <li>
          <strong>Predict.</strong> Run ctPred on the Enformer features of each of 448 Geuvadis
          people (<code>predict_h5.py</code>). Each person gets a predicted expression for every
          gene in this cell type. Their predictions differ only because their DNA differs.
        </li>
        <li>
          <strong>Train SNP weights.</strong> PredictDb fits an elastic net for each gene: the
          predicted expression in 448 people is the outcome, and their genotypes at SNPs within
          1 Mb of the gene are the inputs (<code>run_batches.sh</code> runs it with Nextflow).
        </li>
      </ol>
      <dl className="io">
        <dt>Scripts</dt><dd><code>predict_h5.py</code>, then <code>{props.lesson.file}</code></dd>
        <dt>Inputs</dt><dd>The trained ctPred model, 448 Geuvadis <code>.h5</code> files, and the same people's genotypes</dd>
        <dt>Output</dt><dd>A model database (<code>.db</code>) of SNP weights and a SNP covariance file, as used in lesson 6</dd>
      </dl>
      <dl className="terms">
        <dt>Elastic net</dt><dd>A regression that sets most SNP weights to exactly zero. Mixing parameter 0.5, chosen by cross-validation.</dd>
        <dt>rho_avg</dt><dd>Correlation between the fitted and the ctPred expression in held-out people, averaged over 3 folds.</dd>
        <dt>Filter</dt><dd>A gene keeps its model only if rho_avg &gt; 0.1 and the fit's p-value &lt; 0.05.</dd>
      </dl>
      <ol className="steps">
        <li>Press Play on the recorded Nextflow run. Most of the 12 hours goes to the 22 training jobs.</li>
        <li>Choose a cell type and press Run. The first part repeats <code>predict_h5.py</code> for 10 people.</li>
        <li>Read the model table, then answer the checkpoint.</li>
      </ol>
      <p className="fine">
        Sample data: 6 genes in 10 people for the prediction step, and the finished models for
        36 genes. The training step needs all 448 people's genotypes (22 GB), so it is shown as a
        recording: the task timings come from Nextflow's own trace file for the ATLAS run.
      </p>
    </LiveLesson>
  )
}
