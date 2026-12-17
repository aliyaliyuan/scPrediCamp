import { useState } from 'react'
import LiveLesson, { cellOptions, fmtP, num, proteinOptions } from '../LiveLesson.jsx'

const STARTER = `import numpy as np
import pandas as pd

start, end = REGION

# 1. GWAS: every SNP in the window, with -log10(p). Very strong signals are stored
#    as p = 0, so cap them at 1e-300 before taking the log.
gwas = pd.read_csv(GWAS_FILE, sep="\\t")
snps = gwas[(gwas["CHROM"] == CHROM) & gwas["GENPOS"].between(start, end)]
snps = snps.assign(pos=snps["GENPOS"], logp=-np.log10(snps["Pvalue"].clip(lower=1e-300)))[["ID", "pos", "logp"]]
top = snps.loc[snps["logp"].idxmax()]
print(f"{len(snps)} GWAS SNPs in the window. Strongest at {CHROM}:{int(top.pos):,}, p = {10 ** -top.logp:.1e}")

# 2. S-PrediXcan: every gene in the window, placed at its position
twas = pd.read_csv(OUTPUT)
genes = pd.read_csv(MAPPED_GENES, sep="\\t")
locus = twas.merge(genes, left_on="gene", right_on="ensembl_gene_id")
locus = locus[(locus["chromosome_name"].astype(str) == CHROM.removeprefix("chr"))
              & locus["transcription_start_site"].between(start, end)]

# 3. Same threshold as lesson 6: Bonferroni over all genes tested
threshold = 0.05 / len(twas)
locus["significant"] = locus["pvalue"] < threshold
print(f"{locus['significant'].sum()} of {len(locus)} genes in the window pass p < {threshold:.1e}")

results = locus.rename(columns={"transcription_start_site": "tss", "transcript_end": "end"})
results = results[["gene_name", "tss", "end", "zscore", "pvalue", "significant"]].sort_values("tss")
results["threshold"] = threshold
`

const selectors = (m) => [
  { id: 'oid', label: 'Protein', options: proteinOptions(m) },
  { id: 'locus', label: 'Locus', options: m.loci.map((l) => ({ value: l.anchor, label: `${l.anchor} (${l.chr})` })) },
  { id: 'cell', label: 'Cell type', options: cellOptions(m) },
]

const prepare = ({ oid, locus, cell }, m) => {
  const L = m.loci.find((l) => l.anchor === locus)
  const out = `ukb_${oid}_${cell}_predixcan_output.csv`
  const f = { gwas: `gwas/${m.oids[oid]}`, out: `expected/${out}`, genes: 'mapping/mapped_genes.txt' }
  return {
    files: Object.values(f).map((url) => ({ url, path: `/data/${url}` })),
    globals: { GWAS_FILE: `/data/${f.gwas}`, OUTPUT: `/data/${f.out}`, MAPPED_GENES: `/data/${f.genes}`, CHROM: L.chr, REGION: m.regions[L.chr] },
    banner: `Regional plot: ${m.oids[oid].split('_')[0]} (${oid}), ${locus} locus on ${L.chr}, ${cell.replaceAll('_', ' ')}`,
    outName: `${locus} locus, ${cell.replaceAll('_', ' ')}`,
  }
}

const columns = [
  { key: 'gene_name' },
  { key: 'tss', label: 'TSS (GRCh38)', fmt: (v) => v.toLocaleString() },
  { key: 'zscore', fmt: num(2), bar: true },
  { key: 'pvalue', fmt: fmtP },
]

const isHit = (r) => r.significant

const checkpoint = (rows) => {
  const n = rows.filter(isHit).length
  return {
    question: 'How many genes in this window pass the Bonferroni threshold?',
    answer: n,
    right: n > 1
      ? `Correct. ${n} genes pass. Neighbouring genes share SNPs in linkage disequilibrium, so one GWAS signal can light up several of them.`
      : `Correct. ${n === 1 ? 'One gene passes' : 'No gene passes'} here. Try another locus or protein.`,
    hint: 'Not quite. Count the genes drawn in cyan, or the highlighted rows in the table.',
  }
}

const GWS = -Math.log10(5e-8)

function RegionalPlot({ rows, snps }) {
  const [hover, setHover] = useState(null)
  if (!snps || !snps.length) return null
  const W = 600, L = 44, R = 10
  // Zoom to the genes, with 150 kb either side, inside the GWAS window
  const ends = rows.flatMap((r) => [r.tss, r.end])
  const smin = Math.min(...snps.map((s) => s.pos)), smax = Math.max(...snps.map((s) => s.pos))
  const xmin = Math.max(smin, Math.min(...ends) - 150000), xmax = Math.min(smax, Math.max(...ends) + 150000)
  const inView = snps.filter((s) => s.pos >= xmin && s.pos <= xmax)
  const x = (p) => L + ((p - xmin) / (xmax - xmin)) * (W - L - R)
  const n = rows.length

  // Top panel: GWAS SNPs
  const T1 = 10, H1 = 150
  const ymax1 = Math.max(10, Math.ceil(Math.max(...inView.map((s) => s.logp)) / 10) * 10)
  const y1 = (v) => T1 + (1 - Math.min(v, ymax1) / ymax1) * H1

  // Middle panel: S-PrediXcan genes at their TSS
  const T2 = T1 + H1 + 34, H2 = 110
  const logp = (p) => (p > 0 ? -Math.log10(p) : 300)
  const ymax2 = Math.max(5, Math.ceil(Math.max(...rows.map((r) => logp(r.pvalue))) / 5) * 5)
  const y2 = (v) => T2 + (1 - Math.min(v, ymax2) / ymax2) * H2
  const thr = rows.length ? -Math.log10(rows[0].threshold) : null

  // Bottom: gene track, labels staggered over three rows
  const T3 = T2 + H2 + 30
  const H = T3 + 26 + 3 * 13 + 18
  const mb = (p) => (p / 1e6).toFixed(1)
  const ticks = Array.from({ length: 5 }, (_, i) => xmin + (i / 4) * (xmax - xmin))
  const hv = hover != null ? rows[hover] : null

  // Gene labels: significant genes first, each in the first of three rows where it fits.
  // A gene with no room keeps its bar; point at it to read its name.
  const placed = [[], [], []]
  const labelRow = {}
  const order = rows.map((r, i) => i).sort((a, b) => Number(rows[b].significant) - Number(rows[a].significant))
  for (const i of order) {
    const r = rows[i]
    const c = x((r.tss + r.end) / 2), w = r.gene_name.length * 6 + 8
    const k = placed.findIndex((row) => row.every(([a, b]) => c + w / 2 < a || c - w / 2 > b))
    if (k >= 0) { placed[k].push([c - w / 2, c + w / 2]); labelRow[i] = k }
  }

  return (
    <div className="box">
      <div className="box-head"><span>Regional plot</span><span>{inView.length.toLocaleString()} SNPs shown · {n} genes</span></div>
      <div className="replay-chart">
        <p className="readout" aria-live="polite">
          {hv ? <><b>{hv.gene_name}</b> · TSS {hv.tss.toLocaleString()} · z = <b>{hv.zscore.toFixed(2)}</b> · p = <b>{fmtP(hv.pvalue)}</b>{hv.significant ? ' · passes Bonferroni' : ''}</>
            : 'Point at a gene to read its result.'}
        </p>
        <svg viewBox={`0 0 ${W} ${H}`} className="svgchart" role="img"
          aria-label={`GWAS SNPs and S-PrediXcan genes across ${mb(xmin)} to ${mb(xmax)} Mb`}>
          <text x={L} y={T1 - 1} className="axl stage">GWAS, one dot per SNP</text>
          {[0, ymax1 / 2, ymax1].map((v) => (
            <g key={`a${v}`}>
              <line x1={L} x2={W - R} y1={y1(v)} y2={y1(v)} className="gridline" />
              <text x={L - 6} y={y1(v) + 4} className="axl" textAnchor="end">{v}</text>
            </g>
          ))}
          <line x1={L} x2={W - R} y1={y1(GWS)} y2={y1(GWS)} stroke="var(--muted)" strokeDasharray="4 4" />
          <text x={L + 4} y={y1(GWS) - 4} className="axl">p = 5e-8</text>
          {inView.map((s, i) => (
            <circle key={i} cx={x(s.pos)} cy={y1(s.logp)} r={s.logp >= GWS ? 1.8 : 1.4}
              fill={s.logp >= GWS ? 'var(--cyan)' : 'var(--cyan-dim)'} opacity={s.logp >= GWS ? 0.9 : 0.45} />
          ))}
          <text x={10} y={T1 + H1 / 2} className="axl" transform={`rotate(-90 10 ${T1 + H1 / 2})`} textAnchor="middle">−log10 p</text>

          <text x={L} y={T2 - 8} className="axl stage">S-PrediXcan, one bar per gene</text>
          {[0, ymax2 / 2, ymax2].map((v) => (
            <g key={`b${v}`}>
              <line x1={L} x2={W - R} y1={y2(v)} y2={y2(v)} className="gridline" />
              <text x={L - 6} y={y2(v) + 4} className="axl" textAnchor="end">{v}</text>
            </g>
          ))}
          {thr != null && <>
            <line x1={L} x2={W - R} y1={y2(thr)} y2={y2(thr)} stroke="var(--muted)" strokeDasharray="4 4" />
            <text x={L + 4} y={y2(thr) - 4} className="axl">Bonferroni</text>
          </>}
          {rows.map((r, i) => (
            <g key={r.gene_name} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={x(r.tss) - 7} y={T2} width="14" height={H2} fill="transparent" />
              <line x1={x(r.tss)} x2={x(r.tss)} y1={y2(0)} y2={y2(logp(r.pvalue))}
                stroke={r.significant ? 'var(--cyan)' : 'var(--muted)'} strokeWidth={hover === i ? 4 : 3} strokeLinecap="round" />
              <circle cx={x(r.tss)} cy={y2(logp(r.pvalue))} r="4" fill={r.significant ? 'var(--cyan)' : 'var(--muted)'} stroke="var(--panel)" strokeWidth="2" />
            </g>
          ))}
          <text x={10} y={T2 + H2 / 2} className="axl" transform={`rotate(-90 10 ${T2 + H2 / 2})`} textAnchor="middle">−log10 p</text>

          <line x1={L} x2={W - R} y1={T3 - 8} y2={T3 - 8} className="gridline" />
          {rows.map((r, i) => {
            const a = x(Math.min(r.tss, r.end)), b = x(Math.max(r.tss, r.end))
            const row = labelRow[i]
            return (
              <g key={`g${r.gene_name}`} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={a} y={T3 + (i % 3) * 5} width={Math.max(b - a, 2)} height="4" rx="2"
                  fill={r.significant ? 'var(--cyan)' : 'var(--muted)'} opacity={hover === i ? 1 : 0.8} />
                {row != null && <text x={(a + b) / 2} y={T3 + 26 + row * 13} textAnchor="middle" className={r.significant ? 'glab sig' : 'glab'}>{r.gene_name}</text>}
              </g>
            )
          })}
          {ticks.map((p) => (
            <text key={p} x={x(p)} y={H - 6} className="axl" textAnchor="middle">{mb(p)} Mb</text>
          ))}
        </svg>
        <p className="legend-inline">
          <span><i className="sw dot" style={{ background: 'var(--cyan)' }} />passes the threshold</span>
          <span><i className="sw dot" style={{ background: 'var(--muted)' }} />does not</span>
          <span>Dashed lines: genome-wide GWAS (5e-8) and Bonferroni for the genes</span>
        </p>
      </div>
    </div>
  )
}

const plot = (rows, extras) => <RegionalPlot rows={rows} snps={extras.snps} />

export default function Lesson9(props) {
  return (
    <LiveLesson {...props} starter={STARTER}
      selectors={selectors} prepare={prepare} columns={columns} isHit={isHit} checkpoint={checkpoint}
      extras={['snps']} plot={plot}>
      <p>
        A table of z-scores hides where the genes are. A regional plot puts the GWAS and the
        S-PrediXcan results on the same stretch of chromosome, so you can see whether a gene's
        association comes from the same SNPs as the GWAS peak.
      </p>
      <dl className="io">
        <dt>Shown with</dt><dd>{props.lesson.file}</dd>
        <dt>Inputs</dt><dd>The GWAS file for one protein, the S-PrediXcan output for one cell type, and gene positions</dd>
        <dt>Output</dt><dd>A three-panel plot: GWAS SNPs, gene results, and the genes themselves</dd>
      </dl>
      <ol className="steps">
        <li>Keep the defaults and press Run: A1BG protein, A1BG locus. Is the protein's own gene the tallest bar?</li>
        <li>Switch the locus to NRBP1 on chromosome 2. This region is far from the A1BG gene, so any signal here is trans.</li>
        <li>Change the cell type. The GWAS panel stays the same; only the gene bars move.</li>
      </ol>
      <p>
        When several neighbouring genes all pass, S-PrediXcan alone cannot say which one is
        causal: their predicted expression is built from overlapping SNPs. Extra evidence helps
        here, such as which gene is expressed in the cell type, colocalisation, or the gene's
        known biology.
      </p>
      <p className="fine">
        Sample data: three windows of about 2 to 3 Mb cut from each GWAS file, with 12 genes per
        window. Positions are GRCh38. The threshold is 0.05 divided by all genes tested for this
        protein and cell type, as in lesson 6.
      </p>
    </LiveLesson>
  )
}
