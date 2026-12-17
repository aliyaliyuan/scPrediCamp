import { useEffect, useMemo, useRef, useState } from 'react'
import { DATA } from './LiveLesson.jsx'

/*
 Replays of recorded runs, for steps too big for a browser (a GPU or a 12-hour cluster job).
 Nothing here is simulated: every number comes from a JSON file written from the real run
 (scripts/record_ctpred_training.py, scripts/export_nextflow_trace.py).
*/

const ORANGE = '#f29b5a'

export function useJson(url) {
  const [data, setData] = useState(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    setData(null)
    fetch(url).then((r) => (r.ok ? r.json() : Promise.reject())).then(setData).catch(() => setErr(true))
  }, [url])
  return { data, err }
}

// Plays 0 -> 1 over `ms`. Returns [progress, play, playing].
function usePlayer(ms) {
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const raf = useRef(0)
  useEffect(() => () => cancelAnimationFrame(raf.current), [])
  const play = () => {
    cancelAnimationFrame(raf.current)
    const t0 = performance.now()
    setPlaying(true)
    const step = (now) => {
      const p = Math.min(1, (now - t0) / ms)
      setT(p)
      if (p < 1) raf.current = requestAnimationFrame(step)
      else setPlaying(false)
    }
    raf.current = requestAnimationFrame(step)
  }
  return [t, play, playing, () => { cancelAnimationFrame(raf.current); setPlaying(false); setT(1) }]
}

function ReplayBox({ title, children, controls }) {
  return (
    <div className="box">
      <div className="box-head"><span>{title}</span><span className="mode replay">Replay</span></div>
      {controls && <div className="controls">{controls}</div>}
      {children}
    </div>
  )
}

const hms = (s) => {
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h} h ${String(m).padStart(2, '0')} min` : m ? `${m} min` : `${Math.round(s)} s`
}

/* ---------- Lesson 4: one ctPred training run, epoch by epoch ---------- */

export function TrainingReplay({ file }) {
  const { data, err } = useJson(`${DATA}/replay/${file}`)
  const [t, play, playing, skip] = usePlayer(7000)
  const [hover, setHover] = useState(null)
  const logRef = useRef(null)
  const n = data ? data.train_loss.length : 0
  const shown = Math.round(t * n)

  // The script saves the model whenever validation loss improves.
  const saved = useMemo(() => {
    if (!data) return []
    let best = Infinity
    return data.valid_loss.map((v) => (v < best ? ((best = v), true) : false))
  }, [data])

  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight }, [shown])

  if (err) return <ReplayBox title="Recorded training run"><pre className="log">Could not load the recorded run.</pre></ReplayBox>
  if (!data) return <ReplayBox title="Recorded training run"><pre className="log">Loading ...</pre></ReplayBox>

  const W = 600, H = 260, L = 48, R = 70, T = 24, B = 36
  const ymax = Math.ceil(Math.max(data.train_loss[0], data.valid_loss[0]) * 20) / 20
  const yt = Array.from({ length: Math.round(ymax / 0.05) + 1 }, (_, i) => i * 0.05)
  const x = (i) => L + (i / (n - 1)) * (W - L - R)
  const y = (v) => T + (1 - v / ymax) * (H - T - B)
  const path = (arr) => arr.slice(0, Math.max(shown, 1)).map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')
  const last = Math.max(shown - 1, 0)
  const h = hover ?? (shown ? last : null)

  const onMove = (e) => {
    if (!shown) return
    const r = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    setHover(Math.max(0, Math.min(shown - 1, Math.round(((px - L) / (W - L - R)) * (n - 1)))))
  }

  const lines = data.train_loss.slice(0, shown).map((tl, i) =>
    `epoch ${String(i + 1).padStart(3)}   train ${tl.toFixed(4)}   valid ${data.valid_loss[i].toFixed(4)}${saved[i] ? '   saved' : ''}`)
  if (shown === n) {
    lines.push('', `Test chromosomes (${data.split.test_set.join(', ')}): ${data.split_genes.test} genes`,
      `  Pearson r  ${data.test_final_model.pearson.toFixed(3)}`,
      `  Spearman   ${data.test_final_model.spearman.toFixed(3)}`,
      `Finished in ${data.seconds_cpu} s on CPU.`)
  }

  return (
    <ReplayBox title="Recorded training run" controls={<>
      <button className="pill small" type="button" onClick={play} disabled={playing}>{shown ? 'Replay' : 'Play'}</button>
      {playing && <button className="link" type="button" onClick={skip}>Skip to the end</button>}
      <span className="fine">{data.input} · {data.genes_used.toLocaleString()} genes · {data.epochs} epochs</span>
    </>}>
      <div className="replay-chart">
        <p className="readout" aria-live="polite">
          {h == null ? 'Press Play to watch the losses fall.' :
            <>Epoch <b>{h + 1}</b> · train <b>{data.train_loss[h].toFixed(4)}</b> · validation <b style={{ color: ORANGE }}>{data.valid_loss[h].toFixed(4)}</b></>}
        </p>
        <svg viewBox={`0 0 ${W} ${H}`} className="svgchart" role="img"
          aria-label={`Loss curve: training loss falls from ${data.train_loss[0]} to ${data.train_loss[n - 1]}, validation loss from ${data.valid_loss[0]} to ${data.valid_loss[n - 1]}`}
          onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {yt.map((v) => (
            <g key={v}>
              <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="gridline" />
              <text x={L - 8} y={y(v) + 4} className="axl" textAnchor="end">{v.toFixed(2)}</text>
            </g>
          ))}
          {[1, 25, 50, 75, 100].filter((e) => e <= n).map((e) => (
            <text key={e} x={x(e - 1)} y={H - B + 18} className="axl" textAnchor="middle">{e}</text>
          ))}
          <text x={(L + W - R) / 2} y={H - 4} className="axl" textAnchor="middle">epoch</text>
          <text x={L - 8} y={T - 12} className="axl" textAnchor="end">MSE</text>
          {shown > 0 && <>
            <path d={path(data.valid_loss)} fill="none" stroke={ORANGE} strokeWidth="2" strokeDasharray="6 4" />
            <path d={path(data.train_loss)} fill="none" stroke="var(--cyan)" strokeWidth="2" />
            <text x={x(last) + 6} y={y(data.train_loss[last]) + 12} className="dlab">train</text>
            <text x={x(last) + 6} y={y(data.valid_loss[last]) - 6} className="dlab">validation</text>
          </>}
          {h != null && <>
            <line x1={x(h)} x2={x(h)} y1={T} y2={H - B} className="crosshair" />
            <circle cx={x(h)} cy={y(data.train_loss[h])} r="4" fill="var(--cyan)" stroke="var(--panel)" strokeWidth="2" />
            <circle cx={x(h)} cy={y(data.valid_loss[h])} r="4" fill={ORANGE} stroke="var(--panel)" strokeWidth="2" />
          </>}
          <rect x={L} y={T} width={W - L - R} height={H - T - B} fill="transparent" />
        </svg>
        <p className="legend-inline">
          <span><i className="sw" style={{ background: 'var(--cyan)' }} />training loss (solid)</span>
          <span><i className="sw dash" style={{ borderColor: ORANGE }} />validation loss (dashed)</span>
        </p>
      </div>
      <pre className="log short" ref={logRef}>{lines.length ? lines.join('\n') : 'Press Play.'}</pre>
      <details className="tableview pad">
        <summary>Show every epoch as a table</summary>
        <div className="tablewrap">
          <table>
            <thead><tr><th>epoch</th><th>train loss</th><th>validation loss</th><th className="text">model saved</th></tr></thead>
            <tbody>{data.train_loss.map((tl, i) => (
              <tr key={i}><td>{i + 1}</td><td>{tl.toFixed(4)}</td><td>{data.valid_loss[i].toFixed(4)}</td><td className="text">{saved[i] ? 'yes' : ''}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </ReplayBox>
  )
}

/* ---------- Lesson 5: the PredictDb Nextflow run, as a timeline ---------- */

const STAGE = (name) => name.split(':')[0]
const STAGE_LABEL = { PREPROCESS: 'Prepare inputs', TRAIN_MODEL: 'Elastic net, one job per chromosome', CREATE_DB: 'Build and filter the database' }

export function PipelineReplay({ cells }) {
  const [cell, setCell] = useState(cells[0])
  const { data, err } = useJson(`${DATA}/replay/nextflow_${cell}.json`)
  const [t, play, playing, skip] = usePlayer(9000)
  const [hover, setHover] = useState(null)
  const logRef = useRef(null)

  const tasks = useMemo(() => {
    if (!data) return []
    const order = ['PREPROCESS', 'TRAIN_MODEL', 'CREATE_DB']
    let job = 0
    return data.tasks
      .map((k) => ({ ...k, stage: STAGE(k.name), step: k.name.split(':')[1].split(' ')[0] }))
      .sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage) || a.start - b.start)
      .map((k) => (k.stage === 'TRAIN_MODEL' ? { ...k, step: `training job ${++job}` } : k))
  }, [data])

  const now = data ? t * data.wall_seconds : 0
  const events = useMemo(() => tasks.flatMap((k) => [
    { at: k.start, text: `start   ${k.step}` },
    { at: k.start + k.seconds, text: `done    ${k.step}  (${hms(k.seconds)}, peak memory ${k.peak_rss})` },
  ]).sort((a, b) => a.at - b.at), [tasks])
  const shownEvents = events.filter((e) => e.at <= now)
  useEffect(() => { if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight }, [shownEvents.length])

  const controls = (
    <>
      <label htmlFor="nf-cell">Cell type
        <select id="nf-cell" value={cell} disabled={playing} onChange={(e) => { setCell(e.target.value); skip() }}>
          {cells.map((c) => <option key={c} value={c}>{c.replaceAll('_', ' ')}</option>)}
        </select>
      </label>
      <button className="pill small" type="button" onClick={play} disabled={playing || !data}>{t > 0 ? 'Replay' : 'Play'}</button>
      {playing && <button className="link" type="button" onClick={skip}>Skip to the end</button>}
    </>
  )
  if (err) return <ReplayBox title="Recorded Nextflow run" controls={controls}><pre className="log">Could not load the recorded run.</pre></ReplayBox>
  if (!data) return <ReplayBox title="Recorded Nextflow run" controls={controls}><pre className="log">Loading ...</pre></ReplayBox>

  const W = 600, L = 8, R = 8, T = 6, rowH = 7, gapStage = 14, B = 26
  const stages = ['PREPROCESS', 'TRAIN_MODEL', 'CREATE_DB']
  let yy = T
  const ypos = {}
  stages.forEach((s) => {
    yy += 14
    tasks.forEach((k, i) => { if (k.stage === s) { ypos[i] = yy; yy += rowH + 2 } })
    yy += gapStage - 2
  })
  const H = yy + B
  const xs = (s) => L + (s / data.wall_seconds) * (W - L - R)
  const hours = Array.from({ length: Math.floor(data.wall_seconds / 3600) + 1 }, (_, i) => i).filter((h) => h % 2 === 0)
  const hk = hover != null ? tasks[hover] : null
  const done = t >= 1

  return (
    <ReplayBox title="Recorded Nextflow run" controls={controls}>
      <div className="replay-chart">
        <p className="readout" aria-live="polite">
          {hk ? <><b>{hk.step}</b> · started at {hms(hk.start)} · ran {hms(hk.seconds)} · peak memory {hk.peak_rss}</>
            : t > 0 ? <>Elapsed <b>{hms(now)}</b> of {hms(data.wall_seconds)}</> : `Started ${data.started.slice(0, 16)}. Press Play to replay it.`}
        </p>
        <svg viewBox={`0 0 ${W} ${H}`} className="svgchart" role="img"
          aria-label={`Timeline of ${tasks.length} Nextflow tasks over ${hms(data.wall_seconds)}`}>
          {hours.map((h) => (
            <g key={h}>
              <line x1={xs(h * 3600)} x2={xs(h * 3600)} y1={T} y2={H - B} className="gridline" />
              <text x={xs(h * 3600)} y={H - B + 16} className="axl" textAnchor="middle">{h} h</text>
            </g>
          ))}
          {stages.map((s) => {
            const first = tasks.findIndex((k) => k.stage === s)
            return <text key={s} x={L} y={ypos[first] - 4} className="axl stage">{STAGE_LABEL[s]}</text>
          })}
          {tasks.map((k, i) => {
            if (k.start > now) return null
            const end = Math.min(k.start + k.seconds, now)
            return (
              <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <rect x={xs(k.start)} y={ypos[i] - 2} width={Math.max(xs(k.start + k.seconds) - xs(k.start), 4)} height={rowH + 4} fill="transparent" />
                <rect x={xs(k.start)} y={ypos[i]} width={Math.max(xs(end) - xs(k.start), 3)} height={rowH} rx="2"
                  fill={k.stage === 'TRAIN_MODEL' ? 'var(--cyan)' : 'var(--cyan-dim)'} opacity={hover === i ? 1 : 0.85} />
              </g>
            )
          })}
          {t > 0 && t < 1 && <line x1={xs(now)} x2={xs(now)} y1={T} y2={H - B} className="crosshair" />}
        </svg>
      </div>
      <pre className="log short" ref={logRef}>{shownEvents.length ? shownEvents.map((e) => `[${hms(e.at).padStart(13)}]  ${e.text}`).join('\n') : 'Press Play.'}</pre>
      {done && (
        <div className="stats pad">
          <div className="stat"><b>{data.genes_predicted.toLocaleString()}</b><span>genes with predicted expression in {data.individuals} people</span></div>
          <div className="stat"><b>{data.genes_in_filtered_db.toLocaleString()}</b><span>genes with a model that passed the filter</span></div>
          <div className="stat"><b>{hms(data.wall_seconds)}</b><span>from first to last task</span></div>
        </div>
      )}
      <details className="tableview pad">
        <summary>Show every task as a table</summary>
        <div className="tablewrap">
          <table>
            <thead><tr><th className="text">task</th><th>started after</th><th>ran for</th><th>peak memory</th></tr></thead>
            <tbody>{tasks.map((k, i) => (
              <tr key={i}><td className="text">{k.step}</td><td>{hms(k.start)}</td><td>{hms(k.seconds)}</td><td>{k.peak_rss}</td></tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </ReplayBox>
  )
}
