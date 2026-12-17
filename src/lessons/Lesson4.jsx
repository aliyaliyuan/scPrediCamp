import LiveLesson, { DATA, cellOptions, num } from '../LiveLesson.jsx'
import { TrainingReplay, useJson } from '../Replay.jsx'

const EPI = 'epigenomics/Gene_epigenomics_sample.csv'

const STARTER = `import pandas as pd
import ctpred_lite as ct

# 1. The trained ctPred model for this cell type
model = ct.load(MODEL)
print("layers:", ct.describe(model))

# 2. Reference-genome Enformer features for the sample genes (lesson 3)
features = pd.read_csv(EPIGENOMICS)
features["predicted"] = ct.predict(model, features)

# 3. Observed expression: each gene's mean pseudobulk count over donors
pseudobulk = pd.read_csv(PSEUDOBULK, sep="\\t", index_col="gene_name")
table = features.join(pseudobulk.mean(axis=1).rename("observed"), on="gene_name")

# Which chromosomes the model trained on, and which it never saw
SPLIT = {"chr7": "valid", "chr11": "valid", "chr14": "valid",
         "chr5": "test", "chr12": "test", "chr20": "test"}
table["split"] = table["chromo"].map(SPLIT).fillna("train")

# Do genes the model ranks high also rank high in the cells? (Spearman)
rho = table["predicted"].rank().corr(table["observed"].rank())
print(f"Spearman correlation over {len(table)} sample genes: {rho:.2f}")

results = table[["gene_name", "chromo", "split", "predicted", "observed"]]
results = results.sort_values("predicted", ascending=False)
`

const selectors = (m) => [{ id: 'cell', label: 'Cell type', options: cellOptions(m) }]

const prepare = ({ cell }) => {
  const f = { model: `ctpred/scPred_${cell}.npz`, epi: EPI, pb: `training/pseudobulk_${cell}.tsv` }
  return {
    files: Object.values(f).map((url) => ({ url, path: `/data/${url}` })),
    globals: { MODEL: `/data/${f.model}`, EPIGENOMICS: `/data/${f.epi}`, PSEUDOBULK: `/data/${f.pb}` },
    banner: `Trained model: scPred_${cell}.pt (exported to .npz for the browser)`,
    outName: `ctPred predictions, ${cell.replaceAll('_', ' ')}`,
  }
}

const columns = [
  { key: 'gene_name' },
  { key: 'chromo' },
  { key: 'split' },
  { key: 'predicted', fmt: num(2), bar: true },
  { key: 'observed', fmt: num(1) },
]

const isHit = (r) => r.split !== 'train'

const checkpoint = (rows) => {
  const n = rows.filter(isHit).length
  return {
    question: 'How many of the sample genes sit on chromosomes the model did not train on (validation or test)?',
    answer: n,
    right: `Correct. ${n} genes are on chromosome 11, a validation chromosome. None of the sample genes are on a test chromosome.`,
    hint: 'Not quite. Count the rows where split is not "train".',
  }
}

const scripts = [{ label: 'ctPred/ctPred.py', url: 'scripts/ctPred.py' }]

const CELLS = ['Periportal_Hepatocyte', 'LSEC', 'Keratin']

function GenomeWide() {
  const { data } = useJson(`${DATA}/replay/ctpred_reference_eval.json`)
  if (!data) return null
  return (
    <figure className="fig">
      <div className="recorded">
        {CELLS.filter((c) => data[c]).map((c) => (
          <div className="stat" key={c}>
            <b>{data[c].test.spearman.toFixed(2)}</b>
            <span>{c.replaceAll('_', ' ')}: test chromosomes, {data[c].test.genes.toLocaleString()} genes (training chromosomes: {data[c].train.spearman.toFixed(2)})</span>
          </div>
        ))}
      </div>
      <figcaption>
        The same comparison as the live code, over every gene in the genome: Spearman correlation
        between each liver model's prediction from the reference genome and the observed mean
        pseudobulk count. Genes on test chromosomes score about as well as genes the model trained
        on, so the models are not just memorising.
      </figcaption>
    </figure>
  )
}

export default function Lesson4(props) {
  return (
    <LiveLesson {...props} starter={STARTER} selectors={selectors} prepare={prepare} columns={columns}
      isHit={isHit} checkpoint={checkpoint} scripts={scripts}
      replay={<TrainingReplay file="ctpred_training_Activated_Monocytes.json" />}>
      <p>
        ctPred is a small neural network. It reads the 5,313 Enformer features of a gene (lesson 3)
        and predicts how highly that gene is expressed in one cell type. Training it takes a GPU
        or a few minutes of CPU on the full genome, so this lesson replays a recorded run, then
        lets you run a trained liver model in your browser.
      </p>
      <dl className="io">
        <dt>Script</dt><dd><code>{props.lesson.file}</code> (in scPrediXcan: <code>ctPred_train.py</code> with <code>ctPred_train.json</code>)</dd>
        <dt>Input</dt><dd>One training table per cell type from lesson 3: 5,313 features and a percentile per gene</dd>
        <dt>Output</dt><dd>A trained model, <code>scPred_&lt;cell&gt;.pt</code></dd>
      </dl>
      <dl className="terms">
        <dt>Network</dt><dd>5,313 inputs, four hidden layers of 64 units (ReLU, 5% dropout), one output.</dd>
        <dt>Loss</dt><dd>Mean squared error between predicted and observed percentile.</dd>
        <dt>Optimiser</dt><dd>Adam, learning rate 9e-5, weight decay 5e-4, batches of 1,000 genes, 100 epochs.</dd>
        <dt>Split</dt><dd>By chromosome. Validation: chr7, 11, 14. Test: chr5, 12, 20. Training: the rest.</dd>
      </dl>
      <p>
        Genes are split by chromosome, not at random. Neighbouring genes share regulatory DNA,
        so a random split would let the model see near-copies of its test genes. After every epoch the script checks the validation loss and saves the
        model whenever it improves.
      </p>
      <ol className="steps">
        <li>Press Play on the recorded run. Watch both losses fall and level off.</li>
        <li>Choose a cell type and press Run to use a trained liver model on the sample genes.</li>
        <li>Compare predicted and observed. Try all three cell types.</li>
      </ol>
      <p>
        With 35 genes, the correlation from the live code moves a lot between cell types. The
        recorded numbers below come from the whole genome and are the ones to trust.
      </p>
      <GenomeWide />
      <p className="fine">
        The recorded run trains on the example IbG table for Activated Monocytes in the ATLAS
        folder (6,453 genes on chromosomes 1 and 10 to 15). It used the training functions in
        scPrediXcan's <code>ctPred_utils.py</code> on CPU, with the split and settings above.
        Recording script: <code>scripts/record_ctpred_training.py</code>. The three liver
        models in the live code are the trained ATLAS models; their output is on their own scale,
        so the lesson compares ranks. In the saved models the three 64 × 64 hidden layers have
        identical weights, because the code adds the same layer object three times.
      </p>
    </LiveLesson>
  )
}
