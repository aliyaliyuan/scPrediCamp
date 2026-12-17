import { useEffect, useRef } from 'react'

/*
 The welcome-screen DNA: a vertical ball-and-stick ladder at the right edge, turning about
 its own vertical axis (after the mm.mov mockup).

 Each rung sits at a fixed height. As the molecule turns, a rung's two ends sit at
 ±radius × cos(angle) from the centre line, so rungs shrink to a dot where the strands cross
 and grow to full length in between. Drawn on a canvas in a 1920 x 1080 design space, scaled
 to the screen height and anchored to the right edge. Holds still for reduced-motion users.
*/

const BLUE = '#5fe3e9' // the cyan of "Camp"; the whole layer is faded in CSS (.helix opacity)
const CX = 1690          // centre line, design px
const RADIUS = 172       // half the longest rung
const BALL = 34          // ball radius
const STICK = 18         // stick thickness
const GAP = 90           // vertical distance between rungs
const TWIST = 0.36       // radians between neighbouring rungs (about 17 rungs per turn)
const SPEED = 2.5        // radians per second, measured from mm.mov (crossings drift down ~7 rungs/s)

function draw(ctx, phase, height) {
  ctx.clearRect(-4000, -4000, 12000, 12000)
  ctx.fillStyle = BLUE
  ctx.strokeStyle = BLUE
  ctx.lineWidth = STICK
  ctx.lineCap = 'butt'
  for (let k = -1; k * GAP < height + GAP; k++) {
    const y = k * GAP + GAP / 2
    const half = RADIUS * Math.cos(k * TWIST - phase)
    const a = CX - half, b = CX + half
    if (Math.abs(half) > BALL) {
      ctx.beginPath(); ctx.moveTo(a, y); ctx.lineTo(b, y); ctx.stroke()
    }
    ctx.beginPath(); ctx.arc(a, y, BALL, 0, 2 * Math.PI); ctx.fill()
    ctx.beginPath(); ctx.arc(b, y, BALL, 0, 2 * Math.PI); ctx.fill()
  }
}

export default function Helix() {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let raf = 0
    let height = 1080 // visible height in design px
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const w = canvas.clientWidth, h = canvas.clientHeight
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
      const s = Math.min(h / 1080, w / 900) // fill the height (narrower on phones), against the right edge
      ctx.setTransform(s * dpr, 0, 0, s * dpr, (w - 1920 * s) * dpr, 0)
      height = h / s
    }
    const frame = (now) => { draw(ctx, (now / 1000) * SPEED, height); raf = requestAnimationFrame(frame) }
    fit()
    if (still) draw(ctx, 0.4, height)
    else raf = requestAnimationFrame(frame)
    const onResize = () => { fit(); if (still) draw(ctx, 0.4, height) }
    window.addEventListener('resize', onResize)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize) }
  }, [])
  return <canvas ref={ref} className="helix" aria-hidden="true" />
}
