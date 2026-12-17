import { useEffect, useRef } from 'react'

/*
 The welcome-screen double helix, turning slowly about its own axis.

 Drawn on a canvas in a 1920 x 1080 design space (scaled to cover the screen, anchored to
 the right so the helix stays in view on narrow screens). The axis is a gentle curve from the
 top of the screen to the bottom-right corner, as in the mockup. Each frame the two strands
 are placed at ±radius × sin(angle) across the axis, so they cross over and the rungs shorten
 and lengthen as it turns. The back half is drawn first, then the rungs, then the front half.
*/

const CYAN = '#5fe3e9'
const RUNG = '#4e8080'
const TURNS = 1.55          // helical turns along the visible length
const RADIUS = 175          // half the distance between the strands, design px
const STRAND = 46           // strand width
const RUNG_W = 30
const RUNGS = 30
const SPEED = 0.35          // radians per second
const STEPS = 220

// Quadratic Bezier axis: top centre -> bottom-right corner
const P0 = [520, -260], P1 = [1700, 330], P2 = [1720, 1340]
function axis(t) {
  const u = 1 - t
  const x = u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0]
  const y = u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1]
  const dx = 2 * u * (P1[0] - P0[0]) + 2 * t * (P2[0] - P1[0])
  const dy = 2 * u * (P1[1] - P0[1]) + 2 * t * (P2[1] - P1[1])
  const n = Math.hypot(dx, dy)
  return [x, y, -dy / n, dx / n]
}
const AX = Array.from({ length: STEPS + 1 }, (_, i) => axis(i / STEPS))

function draw(ctx, phase, sway) {
  ctx.clearRect(-2000, -2000, 6000, 6000)
  const pt = (i, s) => {
    const [x, y, nx, ny] = AX[i]
    const a = (2 * Math.PI * TURNS * i) / STEPS + phase + (s < 0 ? Math.PI : 0)
    const off = RADIUS * Math.sin(a)
    return { x: x + nx * off + sway, y: y + ny * off, z: Math.cos(a) }
  }
  const A = AX.map((_, i) => pt(i, 1)), B = AX.map((_, i) => pt(i, -1))

  const strand = (P, front) => {
    ctx.strokeStyle = CYAN
    ctx.lineWidth = STRAND
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.beginPath()
    let open = false
    for (let i = 0; i < STEPS; i++) {
      const isFront = P[i].z + P[i + 1].z >= 0
      if (isFront === front) {
        if (!open) { ctx.moveTo(P[i].x, P[i].y); open = true }
        ctx.lineTo(P[i + 1].x, P[i + 1].y)
      } else open = false
    }
    ctx.stroke()
  }
  // back halves of the strands, then the rungs, then the front halves
  strand(A, false); strand(B, false)
  ctx.strokeStyle = RUNG
  ctx.lineWidth = RUNG_W
  ctx.lineCap = 'butt'
  for (let k = 1; k < RUNGS; k++) {
    const i = Math.round((k / RUNGS) * STEPS)
    const a = A[i], b = B[i]
    const len = Math.hypot(a.x - b.x, a.y - b.y)
    if (len < STRAND * 1.2) continue
    const f = (STRAND / 2) / len // stop at the strand edges
    ctx.beginPath()
    ctx.moveTo(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f)
    ctx.lineTo(b.x - (b.x - a.x) * f, b.y - (b.y - a.y) * f)
    ctx.stroke()
  }
  strand(A, true); strand(B, true)
}

export default function Helix() {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth, h = canvas.clientHeight
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      const s = Math.max(w / 1920, h / 1080) // cover, anchored to the right edge
      ctx.setTransform(s * dpr, 0, 0, s * dpr, (w - 1920 * s) * dpr, ((h - 1080 * s) / 2) * dpr)
    }
    const frame = (now) => {
      const t = now / 1000
      draw(ctx, t * SPEED, 18 * Math.sin(t * 0.4))
      raf = requestAnimationFrame(frame)
    }
    fit()
    if (still) draw(ctx, 0.6, 0)
    else raf = requestAnimationFrame(frame)
    const onResize = () => { fit(); if (still) draw(ctx, 0.6, 0) }
    window.addEventListener('resize', onResize)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize) }
  }, [])
  return <canvas ref={ref} className="helix" aria-hidden="true" />
}
