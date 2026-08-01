"use client"

import { useEffect, useMemo, useRef } from "react"
import {
  type AeroResult,
  type WingCondition,
  type Vec2,
  buildAirfoil,
  buildFlowField,
  rotateForAoa,
  pressureDistribution,
  velocityRatio,
} from "@/lib/aero"

interface WingCanvasProps {
  res: AeroResult
  condition: WingCondition
  flaps: boolean
  showStreamlines: boolean
  showPressure: boolean
  showBoundaryLayer: boolean
  showVectors: boolean
  showGradients: boolean
}

// ---- world <-> screen mapping ----
const X0 = -0.85
const X1 = 2.35
const WORLD_W = X1 - X0

interface Mapping {
  scale: number
  ox: number
  oy: number
}

function toScreen(p: Vec2, m: Mapping) {
  return { x: m.ox + p.x * m.scale, y: m.oy - p.y * m.scale }
}

// Boundary-layer thickness (chord units) at a chord fraction. It grows from
// the leading edge toward the trailing edge and thickens with separation and
// a contaminated surface, exaggerated so the shear layer is clearly visible.
function blThickness(
  xf: number,
  side: 1 | -1,
  separation: number,
  separationX: number,
  contaminated: boolean,
) {
  let t = 0.012 + 0.055 * Math.pow(xf, 0.7)
  if (contaminated) t *= 1.5
  if (side === 1 && separation > 0.05 && xf > separationX) {
    t += 0.14 * separation * ((xf - separationX) / (1 - separationX + 0.001))
  }
  return t
}

// ---- color helpers ----
function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t
}

function mixRgb(c1: number[], c2: number[], t: number) {
  return `rgb(${Math.round(lerp(c1[0], c2[0], t))}, ${Math.round(
    lerp(c1[1], c2[1], t),
  )}, ${Math.round(lerp(c1[2], c2[2], t))})`
}

const SLOW = [40, 110, 230]
const MED = [40, 190, 100]
const FAST = [235, 70, 55]

function speedColor(ratio: number, alpha = 1) {
  const t = Math.min(1, Math.max(0, (ratio - 0.45) / (1.75 - 0.45)))
  let rgb: number[]
  if (t < 0.5) rgb = [lerp(SLOW[0], MED[0], t * 2), lerp(SLOW[1], MED[1], t * 2), lerp(SLOW[2], MED[2], t * 2)]
  else rgb = [lerp(MED[0], FAST[0], (t - 0.5) * 2), lerp(MED[1], FAST[1], (t - 0.5) * 2), lerp(MED[2], FAST[2], (t - 0.5) * 2)]
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${alpha})`
}

const P_HIGH = [225, 55, 55] // high pressure -> red
const P_MID = [225, 225, 230]
const P_LOW = [45, 115, 235] // low pressure -> blue

function pressureColor(cp: number) {
  // cp from +1 (high) to about -3 (low)
  const t = Math.min(1, Math.max(0, (cp + 2.6) / (1 + 2.6)))
  if (t > 0.5) return mixRgb(P_MID, P_HIGH, (t - 0.5) * 2)
  return mixRgb(P_LOW, P_MID, t * 2)
}

function wakeVortices(teWorld: Vec2, res: AeroResult, time: number): WakeVortex[] {
  const wakeStrength = Math.max(0, res.separation * 0.95 + Math.max(0, res.cl) * 0.06 - 0.04)
  if (wakeStrength <= 0.02) return []

  const count = res.separation > 0.12 ? 4 : 3
  const vortices: WakeVortex[] = []

  for (let i = 0; i < count; i++) {
    const phase = time * 1.2 - i * 0.85
    const spin = i % 2 === 0 ? 1 : -1
    const shed = 0.5 + 0.5 * Math.sin(phase)
    vortices.push({
      x: teWorld.x + 0.12 + i * 0.22 + 0.05 * shed,
      y: teWorld.y + (i % 2 === 0 ? 0.08 : -0.07) * (0.7 + wakeStrength) + 0.03 * Math.sin(phase * 1.6),
      strength: wakeStrength * (0.95 - i * 0.16) * spin,
      radius: 0.06 + i * 0.02 + 0.05 * wakeStrength,
      phase,
    })
  }

  return vortices
}

function wakeVectorAt(point: Vec2, vortices: WakeVortex[]) {
  let x = 0
  let y = 0
  for (const vortex of vortices) {
    const dx = point.x - vortex.x
    const dy = point.y - vortex.y
    const r2 = dx * dx + dy * dy + vortex.radius * vortex.radius
    const falloff = Math.exp(-r2 / (vortex.radius * 2.1))
    x += ((-vortex.strength * dy) / r2) * 0.04 * falloff
    y += ((vortex.strength * dx) / r2) * 0.04 * falloff
  }
  return { x, y }
}

interface Particle {
  x: number
  y: number
  age: number
  life: number
}

interface BlParticle {
  xf: number // chord fraction 0..1
  side: 1 | -1 // upper / lower
  h: number // height fraction within the boundary layer (0 = wall, 1 = edge)
  phase: number
}

interface WakeVortex {
  x: number
  y: number
  strength: number
  radius: number
  phase: number
}

export function WingCanvas(props: WingCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const particlesRef = useRef<Particle[]>([])
  const blRef = useRef<BlParticle[]>([])
  const rafRef = useRef<number>(0)
  const timeRef = useRef(0)

  const geometry = useMemo(() => buildAirfoil(props.flaps), [props.flaps])
  const field = useMemo(() => buildFlowField(props.res), [props.res])
  const cp = useMemo(() => pressureDistribution(props.res, 60), [props.res])

  // Rotated geometry (world coords) recomputed when aoa/flaps change.
  const rotated = useMemo(() => {
    const aoa = props.res.aoaDeg
    return {
      upper: geometry.upper.map((p) => rotateForAoa(p, aoa)),
      lower: geometry.lower.map((p) => rotateForAoa(p, aoa)),
      camber: geometry.camberLine.map((p) => rotateForAoa(p, aoa)),
      outline: geometry.outline.map((p) => rotateForAoa(p, aoa)),
    }
  }, [geometry, props.res.aoaDeg])

  // Precomputed streamlines for structure (faint background lines).
  const streamlines = useMemo(() => {
    const lines: Vec2[][] = []
    const seeds: number[] = []
    for (let y = -0.75; y <= 0.75; y += 0.12) seeds.push(y)
    for (const y0 of seeds) {
      const pts: Vec2[] = [{ x: X0, y: y0 }]
      let p = { x: X0, y: y0 }
      const dt = 0.012
      for (let i = 0; i < 900; i++) {
        const v1 = field.velocity(p.x, p.y)
        const mid = { x: p.x + v1.x * dt * 0.5, y: p.y + v1.y * dt * 0.5 }
        const v2 = field.velocity(mid.x, mid.y)
        p = { x: p.x + v2.x * dt, y: p.y + v2.y * dt }
        if (p.x > X1 || Math.abs(p.y) > 1.2) break
        pts.push(p)
      }
      lines.push(pts)
    }
    return lines
  }, [field])

  // keep the latest scene in a ref so the raf loop reads current values
  const sceneRef = useRef<{
    res: AeroResult
    rotated: typeof rotated
    field: typeof field
    streamlines: typeof streamlines
    cp: typeof cp
    props: WingCanvasProps
  }>(null)

  sceneRef.current = { res: props.res, rotated, field, streamlines, cp, props }

  // init particle pools once
  useEffect(() => {
    const parts: Particle[] = []
    for (let i = 0; i < 260; i++) {
      parts.push({
        x: X0 + Math.random() * WORLD_W,
        y: -0.85 + Math.random() * 1.7,
        age: Math.random() * 100,
        life: 120 + Math.random() * 120,
      })
    }
    particlesRef.current = parts

    const bl: BlParticle[] = []
    // Seed rakes across the chord, each with a spread of heights so the
    // velocity gradient (slow near the wall, fast at the edge) is visible.
    for (let i = 0; i < 240; i++) {
      const side: 1 | -1 = i % 6 === 0 ? -1 : 1
      bl.push({
        xf: Math.random(),
        side,
        h: Math.random(),
        phase: Math.random() * Math.PI * 2,
      })
    }
    blRef.current = bl
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current!
    if (!canvas) return
    const ctx = canvas.getContext("2d")!
    if (!ctx) return

    let mapping: Mapping = { scale: 100, ox: 0, oy: 0 }

    // interpolate a rotated upper/lower point + outward normal at chord fraction
    function surfacePoint(xf: number, side: 1 | -1) {
      const arr = side === 1 ? sceneRef.current!.rotated.upper : sceneRef.current!.rotated.lower
      const n = arr.length
      // arr is ordered by increasing local x (cosine spaced); approximate index by xf
      const idxF = xf * (n - 1)
      const i0 = Math.max(0, Math.min(n - 2, Math.floor(idxF)))
      const t = idxF - i0
      const a = arr[i0]
      const b = arr[i0 + 1]
      const pos = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) }
      const tang = { x: b.x - a.x, y: b.y - a.y }
      const len = Math.hypot(tang.x, tang.y) || 1
      // outward normal (upper: +, lower: -). Rotate tangent 90deg.
      let nx = -tang.y / len
      let ny = tang.x / len
      if (side === 1 && ny < 0) {
        nx = -nx
        ny = -ny
      }
      if (side === -1 && ny > 0) {
        nx = -nx
        ny = -ny
      }
      return { pos, normal: { x: nx, y: ny } }
    }

    function draw() {
      const scene = sceneRef.current!
      const { res, rotated, field, streamlines, props: p } = scene
      const t = timeRef.current

      // size / DPI
      const cssW = canvas.clientWidth || 900
      const cssH = canvas.clientHeight || 480
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr)
        canvas.height = Math.round(cssH * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const scale = cssW / WORLD_W
      mapping = { scale, ox: -X0 * scale, oy: cssH * 0.52 }
      const m = mapping

      // background
      ctx.clearRect(0, 0, cssW, cssH)
      ctx.fillStyle = "#0e1626"
      ctx.fillRect(0, 0, cssW, cssH)

      // faint grid
      ctx.strokeStyle = "rgba(120,150,190,0.06)"
      ctx.lineWidth = 1
      for (let gx = 0; gx <= cssW; gx += 40) {
        ctx.beginPath()
        ctx.moveTo(gx, 0)
        ctx.lineTo(gx, cssH)
        ctx.stroke()
      }
      for (let gy = 0; gy <= cssH; gy += 40) {
        ctx.beginPath()
        ctx.moveTo(0, gy)
        ctx.lineTo(cssW, gy)
        ctx.stroke()
      }

      // ---- faint precomputed streamlines ----
      if (p.showStreamlines) {
        ctx.lineWidth = 1
        ctx.strokeStyle = "rgba(150,180,210,0.14)"
        for (const line of streamlines) {
          ctx.beginPath()
          for (let i = 0; i < line.length; i++) {
            const s = toScreen(line[i], m)
            if (i === 0) ctx.moveTo(s.x, s.y)
            else ctx.lineTo(s.x, s.y)
          }
          ctx.stroke()
        }
      }

      // ---- separation region shading ----
      if (res.separation > 0.02) {
        const sepStart = rotateForAoa({ x: res.separationX, y: 0 }, res.aoaDeg)
        const te = rotated.upper[rotated.upper.length - 1]
        const ss = toScreen(sepStart, m)
        const st = toScreen(te, m)
        ctx.save()
        ctx.fillStyle = `rgba(235, 90, 60, ${0.05 + 0.14 * res.separation})`
        ctx.beginPath()
        ctx.ellipse(
          (ss.x + st.x) / 2 + 30 * res.separation,
          st.y - 26 * res.separation,
          70 + 120 * res.separation,
          22 + 55 * res.separation,
          0,
          0,
          Math.PI * 2,
        )
        ctx.fill()
        ctx.restore()
      }

      // ---- moving flow particles ----
      if (p.showStreamlines) {
        const teWorld = rotated.upper[rotated.upper.length - 1]
        const wake = wakeVortices(teWorld, res, t)
        const parts = particlesRef.current
        const dt = 0.02
        for (const pt of parts) {
          const v = field.velocity(pt.x, pt.y)
          const wakeV = wakeVectorAt(pt, wake)
          const speed = Math.hypot(v.x, v.y)
          const prev = { x: pt.x, y: pt.y }
          pt.x += (v.x + wakeV.x) * dt
          pt.y += (v.y + wakeV.y) * dt
          pt.age += 1
          if (pt.x > X1 || Math.abs(pt.y) > 1.15 || pt.age > pt.life || speed < 0.03) {
            pt.x = X0 + Math.random() * 0.1
            pt.y = -0.85 + Math.random() * 1.7
            pt.age = 0
            pt.life = 120 + Math.random() * 140
            continue
          }
          const a = toScreen(prev, m)
          const b = toScreen(pt, m)
          ctx.strokeStyle = speedColor(speed, 0.9)
          ctx.lineWidth = 2
          ctx.lineCap = "round"
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(b.x, b.y)
          ctx.stroke()
        }
      }

      // ---- airfoil body ----
      ctx.beginPath()
      rotated.outline.forEach((pp2, i) => {
        const s = toScreen(pp2, m)
        if (i === 0) ctx.moveTo(s.x, s.y)
        else ctx.lineTo(s.x, s.y)
      })
      ctx.closePath()
      ctx.fillStyle = "#1c2740"
      ctx.fill()

      // ---- pressure coloring on the surface ----
      if (p.showPressure) {
        const cpPts = scene.cp
        const drawSurface = (side: 1 | -1) => {
          for (let i = 0; i < cpPts.length - 1; i++) {
            const xf0 = cpPts[i].x
            const xf1 = cpPts[i + 1].x
            const cpv = side === 1 ? cpPts[i].upper : cpPts[i].lower
            const s0 = surfacePoint(xf0, side)
            const s1 = surfacePoint(xf1, side)
            const a = toScreen(s0.pos, m)
            const b = toScreen(s1.pos, m)
            ctx.strokeStyle = pressureColor(cpv)
            ctx.lineWidth = 5
            ctx.lineCap = "round"
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(b.x, b.y)
            ctx.stroke()
          }
        }
        drawSurface(1)
        drawSurface(-1)

        // pressure arrows (suction pulls out, high pressure pushes in)
        const step = 8
        for (let i = 2; i < cpPts.length - 2; i += step) {
          for (const side of [1, -1] as const) {
            const cpv = side === 1 ? cpPts[i].upper : cpPts[i].lower
            const sp = surfacePoint(cpPts[i].x, side)
            const a = toScreen(sp.pos, m)
            const mag = Math.min(26, Math.abs(cpv) * 20)
            const dir = cpv < 0 ? 1 : -1 // suction outward, pressure inward
            const ex = a.x + sp.normal.x * mag * dir
            const ey = a.y - sp.normal.y * mag * dir
            ctx.strokeStyle = cpv < 0 ? "rgba(90,150,240,0.8)" : "rgba(230,80,80,0.85)"
            ctx.lineWidth = 1.5
            ctx.beginPath()
            ctx.moveTo(a.x, a.y)
            ctx.lineTo(ex, ey)
            ctx.stroke()
            // arrow head
            const ang = Math.atan2(ey - a.y, ex - a.x)
            ctx.beginPath()
            ctx.moveTo(ex, ey)
            ctx.lineTo(ex - 4 * Math.cos(ang - 0.4), ey - 4 * Math.sin(ang - 0.4))
            ctx.moveTo(ex, ey)
            ctx.lineTo(ex - 4 * Math.cos(ang + 0.4), ey - 4 * Math.sin(ang + 0.4))
            ctx.stroke()
          }
        }
      }

      // outline stroke
      ctx.beginPath()
      rotated.outline.forEach((pp2, i) => {
        const s = toScreen(pp2, m)
        if (i === 0) ctx.moveTo(s.x, s.y)
        else ctx.lineTo(s.x, s.y)
      })
      ctx.closePath()
      ctx.strokeStyle = "rgba(200,220,245,0.55)"
      ctx.lineWidth = 1.2
      ctx.stroke()

      // contaminated-wing surface roughness marks
      if (p.condition === "contaminated") {
        ctx.fillStyle = "rgba(220,235,255,0.5)"
        for (let i = 4; i < rotated.upper.length - 4; i += 4) {
          const s = toScreen(rotated.upper[i], m)
          ctx.beginPath()
          ctx.arc(s.x, s.y - 1.5, 1.3, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // ---- boundary layer: thickness band + shear-profile particles ----
      if (p.showBoundaryLayer) {
        const t = timeRef.current
        const contaminated = p.condition === "contaminated"

        // Translucent band showing the boundary-layer thickness on each side.
        const drawBand = (side: 1 | -1) => {
          const N = 40
          ctx.beginPath()
          for (let i = 0; i <= N; i++) {
            const xf = i / N
            const sp = surfacePoint(Math.min(0.999, Math.max(0.001, xf)), side)
            const s = toScreen(sp.pos, m)
            if (i === 0) ctx.moveTo(s.x, s.y)
            else ctx.lineTo(s.x, s.y)
          }
          for (let i = N; i >= 0; i--) {
            const xf = i / N
            const sp = surfacePoint(Math.min(0.999, Math.max(0.001, xf)), side)
            const th = blThickness(xf, side, res.separation, res.separationX, contaminated)
            const ex = sp.pos.x + sp.normal.x * th
            const ey = sp.pos.y + sp.normal.y * th
            const s = toScreen({ x: ex, y: ey }, m)
            ctx.lineTo(s.x, s.y)
          }
          ctx.closePath()
          ctx.fillStyle = side === 1 ? "rgba(90,190,255,0.12)" : "rgba(90,190,255,0.07)"
          ctx.fill()
        }
        drawBand(1)
        drawBand(-1)

        // Particles distributed through the layer. Speed scales with height
        // (no-slip at the wall -> freestream at the edge) so the shear is
        // obvious; the flow stalls and rolls up in the separated region.
        for (const bp of blRef.current) {
          const separated = bp.side === 1 && bp.xf > res.separationX && res.separation > 0.05
          const adverse = bp.side === 1 && bp.xf > res.minPressureX
          const heightFac = 0.12 + 0.88 * bp.h // no-slip near the wall
          let speedFac = 1
          if (adverse) speedFac = 0.6
          if (separated) speedFac = 0.18
          bp.xf += 0.006 * speedFac * heightFac * (res.speedKt / 120)
          if (bp.xf > 1) {
            bp.xf = 0.01 + Math.random() * 0.04
            bp.h = Math.random()
          }
          const th = blThickness(bp.xf, bp.side, res.separation, res.separationX, contaminated)
          const sp = surfacePoint(Math.min(0.999, bp.xf), bp.side)
          let off = th * bp.h
          if (separated) {
            off += Math.sin(t * 6 + bp.phase + bp.xf * 18) * 0.03 * res.separation
          } else if (adverse && res.nearStall) {
            off += Math.sin(t * 5 + bp.phase) * 0.008
          }
          const wx = sp.pos.x + sp.normal.x * off
          const wy = sp.pos.y + sp.normal.y * off
          const s = toScreen({ x: wx, y: wy }, m)
          const r = separated ? 2.2 : 1.1 + heightFac * 1.3
          ctx.fillStyle = separated
            ? "rgba(235,120,80,0.92)"
            : `rgba(${Math.round(90 + 90 * heightFac)}, ${Math.round(200 + 20 * heightFac)}, 255, ${0.45 + 0.5 * heightFac})`
          ctx.beginPath()
          ctx.arc(s.x, s.y, r, 0, Math.PI * 2)
          ctx.fill()
        }

        // Label
        const midU = surfacePoint(0.55, 1)
        const th = blThickness(0.55, 1, res.separation, res.separationX, contaminated)
        const lp = toScreen(
          { x: midU.pos.x + midU.normal.x * (th + 0.08), y: midU.pos.y + midU.normal.y * (th + 0.08) },
          m,
        )
        ctx.fillStyle = "rgba(150,215,255,0.9)"
        ctx.font = "11px ui-sans-serif, system-ui"
        ctx.fillText("boundary layer (slow near skin → fast at edge)", lp.x - 60, lp.y)
      }

      // ---- adverse / favourable gradient labels + min-pressure marker ----
      if (p.showGradients) {
        const minP = rotateForAoa({ x: res.minPressureX, y: 0 }, res.aoaDeg)
        // find upper surface point at minPressureX
        const mp = surfacePoint(res.minPressureX, 1)
        const s = toScreen(mp.pos, m)
        ctx.fillStyle = "rgba(255,225,120,0.95)"
        ctx.beginPath()
        ctx.arc(s.x, s.y - 6, 3.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = "rgba(255,225,120,0.95)"
        ctx.font = "11px ui-sans-serif, system-ui"
        ctx.fillText("min pressure", s.x - 24, s.y - 14)

        // favourable arrow (LE -> min): accelerating
        const leU = surfacePoint(0.06, 1)
        const a = toScreen(leU.pos, m)
        drawArrow(ctx, a.x, a.y - 22, s.x - 8, s.y - 22, "rgba(120,210,255,0.9)")
        ctx.fillStyle = "rgba(160,220,255,0.9)"
        ctx.fillText("favourable ↓p", (a.x + s.x) / 2 - 30, s.y - 30)

        // adverse arrow (min -> TE): decelerating
        const teU = surfacePoint(0.96, 1)
        const b = toScreen(teU.pos, m)
        drawArrow(ctx, s.x + 8, s.y - 22, b.x, b.y - 22, "rgba(235,120,90,0.95)")
        ctx.fillStyle = "rgba(240,150,120,0.95)"
        ctx.fillText("adverse ↑p", (s.x + b.x) / 2 - 24, b.y - 30)
        void minP
      }

      // ---- lift & drag vectors ----
      if (p.showVectors) {
        const acWorld = rotateForAoa({ x: 0.25, y: 0 }, res.aoaDeg)
        const ac = toScreen(acWorld, m)
        const liftLen = Math.min(150, 18 + res.liftN / 500)
        // lift acts perpendicular to freestream (up); drag along freestream (downstream)
        drawArrow(ctx, ac.x, ac.y, ac.x, ac.y - liftLen, "rgba(80,220,140,0.95)", 3)
        ctx.fillStyle = "rgba(120,235,170,0.95)"
        ctx.font = "bold 13px ui-sans-serif, system-ui"
        ctx.fillText("LIFT", ac.x + 8, ac.y - liftLen + 4)

        const dragLen = Math.min(140, 14 + res.dragN / 30)
        drawArrow(ctx, ac.x, ac.y, ac.x + dragLen, ac.y, "rgba(245,160,70,0.95)", 3)
        ctx.fillStyle = "rgba(245,180,110,0.95)"
        ctx.fillText("DRAG", ac.x + dragLen - 10, ac.y - 8)
      }

      // ---- downwash indicator behind wing ----
      if (p.showVectors) {
        const teWorld = rotated.upper[rotated.upper.length - 1]
        for (let i = 1; i <= 3; i++) {
          const wx = teWorld.x + i * 0.28
          const start = toScreen({ x: wx, y: 0.12 }, m)
          const downAmt = 26 * Math.max(0.15, res.cl) * 0.5
          drawArrow(ctx, start.x, start.y, start.x, start.y + downAmt, "rgba(150,200,255,0.7)", 2)
        }
        const lbl = toScreen({ x: teWorld.x + 0.5, y: -0.55 }, m)
        ctx.fillStyle = "rgba(160,200,255,0.85)"
        ctx.font = "11px ui-sans-serif, system-ui"
        ctx.fillText("downwash", lbl.x - 20, lbl.y)
      }

      // ---- wake vortices / eddies ----
      if (p.showVectors && res.separation > 0.02) {
        const teWorld = rotated.upper[rotated.upper.length - 1]
        const wake = wakeVortices(teWorld, res, t)
        for (const vortex of wake) {
          const s = toScreen(vortex, m)
          const r = Math.max(10, vortex.radius * m.scale * 1.35)
          const isPositive = vortex.strength > 0
          ctx.save()
          ctx.strokeStyle = isPositive ? "rgba(120,190,255,0.36)" : "rgba(255,145,105,0.38)"
          ctx.fillStyle = isPositive ? "rgba(120,190,255,0.18)" : "rgba(255,145,105,0.18)"
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.arc(s.x, s.y, r, vortex.phase, vortex.phase + Math.PI * 1.55)
          ctx.stroke()
          ctx.beginPath()
          ctx.arc(s.x, s.y, r * 0.44, 0, Math.PI * 2)
          ctx.fill()
          ctx.restore()
        }
        const label = toScreen({ x: teWorld.x + 0.88, y: -0.06 }, m)
        ctx.fillStyle = "rgba(185,210,245,0.88)"
        ctx.font = "11px ui-sans-serif, system-ui"
        ctx.fillText("wake vortices / eddies", label.x - 34, label.y)
      }

      // ---- velocity legend ----
      drawLegend(ctx, cssW)

      // stall banner
      if (res.stalled) {
        ctx.fillStyle = "rgba(230,60,50,0.92)"
        ctx.font = "bold 15px ui-sans-serif, system-ui"
        ctx.fillText("STALL — flow separated", 16, 26)
      } else if (res.nearStall) {
        ctx.fillStyle = "rgba(240,180,70,0.95)"
        ctx.font = "bold 14px ui-sans-serif, system-ui"
        ctx.fillText("Approaching stall", 16, 26)
      }

      timeRef.current += 0.016
      rafRef.current = requestAnimationFrame(draw)
    }

    rafRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafRef.current)
  }, [])

  return (
    <canvas
      ref={canvasRef}
      className="h-full w-full rounded-lg"
      role="img"
      aria-label="Animated airfoil showing airflow streamlines, pressure distribution, boundary layer, wake vortices, and lift and drag vectors"
    />
  )
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width = 2,
) {
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = width
  ctx.lineCap = "round"
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  const ang = Math.atan2(y2 - y1, x2 - x1)
  const h = 7 + width
  ctx.beginPath()
  ctx.moveTo(x2, y2)
  ctx.lineTo(x2 - h * Math.cos(ang - 0.42), y2 - h * Math.sin(ang - 0.42))
  ctx.lineTo(x2 - h * Math.cos(ang + 0.42), y2 - h * Math.sin(ang + 0.42))
  ctx.closePath()
  ctx.fill()
}

function drawLegend(ctx: CanvasRenderingContext2D, cssW: number) {
  const w = 150
  const h = 10
  const x = cssW - w - 16
  const y = 18
  const grad = ctx.createLinearGradient(x, 0, x + w, 0)
  grad.addColorStop(0, "rgb(40,110,230)")
  grad.addColorStop(0.5, "rgb(40,190,100)")
  grad.addColorStop(1, "rgb(235,70,55)")
  ctx.fillStyle = grad
  ctx.fillRect(x, y, w, h)
  ctx.strokeStyle = "rgba(255,255,255,0.3)"
  ctx.lineWidth = 1
  ctx.strokeRect(x, y, w, h)
  ctx.fillStyle = "rgba(220,230,245,0.85)"
  ctx.font = "10px ui-sans-serif, system-ui"
  ctx.fillText("slower", x, y + h + 12)
  ctx.fillText("faster", x + w - 26, y + h + 12)
  ctx.fillText("Flow velocity", x, y - 4)
}
