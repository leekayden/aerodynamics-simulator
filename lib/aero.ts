// Educational wing-aerodynamics model.
// Realism is prioritised over CFD accuracy: the equations are simplified,
// physically-motivated approximations designed to teach lift, AOA, pressure
// distribution, boundary-layer behaviour, adverse pressure gradients and stall.

export type WingCondition = "smooth" | "contaminated"

export interface SimInput {
  aoaDeg: number
  speedKt: number
  condition: WingCondition
  flaps: boolean
  boundaryLayer: boolean
}

export interface AeroResult {
  aoaDeg: number
  speedKt: number
  cl: number
  cd: number
  clMax: number
  liftN: number
  dragN: number
  stallAngle: number
  aoaZeroLift: number
  /** 0 = fully attached (separation at trailing edge), 1 = fully separated */
  separation: number
  /** chord fraction (0..1) where the upper-surface flow separates */
  separationX: number
  /** chord fraction (0..1) of the minimum-pressure (suction peak) point */
  minPressureX: number
  stalled: boolean
  nearStall: boolean
}

// ---- Reference values (arbitrary but consistent teaching units) ----
const RHO = 1.225 // kg/m^3 air density at sea level
const WING_AREA = 16 // m^2 (light aircraft-ish reference area)
const KT_TO_MS = 0.514444

export function ktToMs(kt: number) {
  return kt * KT_TO_MS
}

interface Config {
  clAlpha: number // lift-curve slope, per degree
  aoaZeroLift: number // deg
  stallAngle: number // deg
  cd0: number // parasite drag
  k: number // induced drag factor
  postStallDrop: number // CL lost per degree past stall
}

function config({ condition, flaps }: SimInput): Config {
  let clAlpha = 0.1
  let aoaZeroLift = -2
  let stallAngle = 16
  let cd0 = 0.012
  let k = 0.05
  const postStallDrop = 0.06

  if (flaps) {
    // Flaps add camber: more negative zero-lift angle, higher CLmax,
    // but they stall a little earlier and add drag.
    aoaZeroLift -= 5
    stallAngle -= 2
    cd0 += 0.03
  }

  if (condition === "contaminated") {
    // Surface roughness/ice thickens the boundary layer -> earlier stall,
    // slightly lower lift slope and more drag.
    stallAngle -= 4
    clAlpha *= 0.92
    cd0 += 0.02
  }

  return { clAlpha, aoaZeroLift, stallAngle, cd0, k, postStallDrop }
}

function smoothstep(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

export function computeAero(input: SimInput): AeroResult {
  const { aoaDeg, speedKt, boundaryLayer } = input
  const cfg = config(input)
  const { clAlpha, aoaZeroLift, stallAngle, cd0, k, postStallDrop } = cfg

  const clMax = clAlpha * (stallAngle - aoaZeroLift)

  // Lift coefficient: linear until stall, then a post-stall decline.
  let cl: number
  if (!boundaryLayer) {
    cl = clAlpha * (aoaDeg - aoaZeroLift)
  } else if (aoaDeg <= stallAngle) {
    // Slight rounding of the curve as it approaches the peak.
    const linear = clAlpha * (aoaDeg - aoaZeroLift)
    const roundBlend = smoothstep((aoaDeg - (stallAngle - 4)) / 4)
    cl = linear - roundBlend * 0.08 * clMax
  } else {
    const over = aoaDeg - stallAngle
    cl = clMax - 0.08 * clMax - postStallDrop * over
    cl = Math.max(cl, 0.15 * clMax)
  }

  // Drag: parasite + induced (parabolic polar), with a sharp rise past stall.
  let cd = cd0 + k * cl * cl
  if (boundaryLayer && aoaDeg > stallAngle) {
    const over = aoaDeg - stallAngle
    cd += 0.012 * over + 0.0016 * over * over
  }

  const v = ktToMs(speedKt)
  const q = 0.5 * RHO * v * v // dynamic pressure
  const liftN = q * WING_AREA * cl
  const dragN = q * WING_AREA * cd

  // Separation: begins to creep forward from the trailing edge a few degrees
  // before stall, then advances rapidly once stalled.
  let separation = 0.03 + 0.002 * Math.max(0, aoaDeg - 2)
  if (boundaryLayer) {
    const sepStart = stallAngle - 6
    if (aoaDeg > sepStart) {
      const preStall = smoothstep((aoaDeg - sepStart) / 6) * 0.35
      const postStall =
        aoaDeg > stallAngle ? smoothstep((aoaDeg - stallAngle) / 6) * 0.55 : 0
      separation = Math.min(0.9, separation + preStall + postStall)
    }
  }
  const separationX = 1 - separation

  // Suction peak marches toward the leading edge as AOA increases.
  const minPressureX = Math.max(0.04, 0.28 - 0.011 * Math.max(0, aoaDeg - aoaZeroLift))

  const stalled = boundaryLayer ? aoaDeg > stallAngle : false
  const nearStall = boundaryLayer ? !stalled && aoaDeg > stallAngle - 3 : false

  return {
    aoaDeg,
    speedKt,
    cl,
    cd,
    clMax,
    liftN,
    dragN,
    stallAngle,
    aoaZeroLift,
    separation,
    separationX,
    minPressureX,
    stalled,
    nearStall,
  }
}

// Sample the full CL and CD curves across the AOA range for the graphs.
export function sampleCurves(input: Omit<SimInput, "aoaDeg">) {
  const cl: { x: number; y: number }[] = []
  const cd: { x: number; y: number }[] = []
  for (let a = -6; a <= 22; a += 0.5) {
    const r = computeAero({ ...input, aoaDeg: a })
    cl.push({ x: a, y: r.cl })
    cd.push({ x: a, y: r.cd })
  }
  return { cl, cd }
}

// ---------------------------------------------------------------------------
// Pressure-coefficient (Cp) distribution model.
// Returns Cp along the chord for upper and lower surfaces. Cp = 1 at the
// stagnation point; strongly negative Cp = suction (low pressure).
// ---------------------------------------------------------------------------
export interface CpPoint {
  x: number
  upper: number
  lower: number
}

export function pressureDistribution(res: AeroResult, steps = 60): CpPoint[] {
  const cl = res.cl
  const peakX = res.minPressureX
  // Suction-peak magnitude grows with lift.
  const peak = -(0.6 + 1.9 * Math.max(cl, 0))

  // Plateau value in a separated region (roughly constant, mildly negative).
  const plateau = -0.25 - 0.15 * res.separation

  const cpUpperClean = (x: number) => {
    if (x <= peakX) {
      const t = x / peakX
      return 1 + (peak - 1) * smoothstep(t)
    }
    const t = (x - peakX) / (1 - peakX)
    // Pressure recovery toward the trailing edge (adverse gradient region).
    return peak + (0.12 - peak) * Math.pow(t, 0.75)
  }

  const points: CpPoint[] = []
  for (let i = 0; i <= steps; i++) {
    const x = i / steps
    let upper = cpUpperClean(x)
    // Flatten the pressure downstream of the separation point.
    if (x > res.separationX) {
      upper = plateau
    }
    // Lower surface: stagnation near LE then mild positive pressure.
    let lower: number
    if (x < 0.05) {
      lower = 1 - x / 0.05 * (1 - (0.15 + 0.25 * Math.max(cl, 0)))
    } else {
      const t = (x - 0.05) / 0.95
      const base = 0.15 + 0.25 * Math.max(cl, 0)
      lower = base * (1 - 0.6 * t)
    }
    points.push({ x, upper, lower })
  }
  return points
}

// Local velocity ratio from Cp (incompressible Bernoulli): V/Vinf = sqrt(1 - Cp)
export function velocityRatio(cp: number) {
  return Math.sqrt(Math.max(0, 1 - cp))
}

// Static pressure readout (gauge, relative to freestream static) in Pa:
// p - p_inf = Cp * q
export function gaugePressure(cp: number, speedKt: number) {
  const v = ktToMs(speedKt)
  const q = 0.5 * RHO * v * v
  return cp * q
}

// ---------------------------------------------------------------------------
// Airfoil geometry (NACA 4-digit, 2412 by default) with optional flap deflection.
// Coordinates are in chord units: leading edge at (0,0), trailing edge at (1,0).
// y is "up".
// ---------------------------------------------------------------------------
export interface Vec2 {
  x: number
  y: number
}

const NACA = { m: 0.02, p: 0.4, t: 0.12 }

function thickness(x: number) {
  const t = NACA.t
  return (
    5 *
    t *
    (0.2969 * Math.sqrt(x) -
      0.126 * x -
      0.3516 * x * x +
      0.2843 * x * x * x -
      0.1015 * x * x * x * x)
  )
}

function camber(x: number) {
  const { m, p } = NACA
  if (x < p) {
    return (m / (p * p)) * (2 * p * x - x * x)
  }
  return (m / ((1 - p) * (1 - p))) * (1 - 2 * p + 2 * p * x - x * x)
}

export interface AirfoilGeometry {
  upper: Vec2[]
  lower: Vec2[]
  camberLine: Vec2[]
  /** ordered outline (upper LE->TE then lower TE->LE) for filling */
  outline: Vec2[]
}

const FLAP_HINGE = 0.7

function deflectFlap(p: Vec2, flapRad: number): Vec2 {
  if (p.x <= FLAP_HINGE || flapRad === 0) return p
  // Rotate the aft section downward about the hinge point.
  const hy = camber(FLAP_HINGE)
  const dx = p.x - FLAP_HINGE
  const dy = p.y - hy
  // Positive deflection = trailing edge down (y decreases).
  const c = Math.cos(flapRad)
  const s = Math.sin(flapRad)
  return {
    x: FLAP_HINGE + dx * c + dy * s,
    y: hy - dx * s + dy * c,
  }
}

export function buildAirfoil(flaps: boolean, steps = 80): AirfoilGeometry {
  const flapRad = flaps ? (18 * Math.PI) / 180 : 0
  const upper: Vec2[] = []
  const lower: Vec2[] = []
  const camberLine: Vec2[] = []

  for (let i = 0; i <= steps; i++) {
    // cosine spacing for finer LE resolution
    const beta = (Math.PI * i) / steps
    const x = (1 - Math.cos(beta)) / 2
    const yt = thickness(x)
    const yc = camber(x)
    upper.push(deflectFlap({ x, y: yc + yt }, flapRad))
    lower.push(deflectFlap({ x, y: yc - yt }, flapRad))
    camberLine.push(deflectFlap({ x, y: yc }, flapRad))
  }

  const outline = [...upper, ...[...lower].reverse()]
  return { upper, lower, camberLine, outline }
}

// Rotate a point by AOA about the quarter-chord (pivot at x=0.25).
// Freestream is horizontal (+x); positive AOA tilts the leading edge up.
export function rotateForAoa(p: Vec2, aoaDeg: number): Vec2 {
  const a = (-aoaDeg * Math.PI) / 180 // clockwise in y-up frame => nose up
  const px = 0.25
  const py = 0
  const dx = p.x - px
  const dy = p.y - py
  const c = Math.cos(a)
  const s = Math.sin(a)
  return {
    x: px + dx * c - dy * s,
    y: py + dx * s + dy * c,
  }
}

// ---------------------------------------------------------------------------
// Potential-flow velocity field used for streamline integration.
// Superposition of freestream + bound vortex (lift) + source/sink (thickness).
// Returns velocity in world (chord) units, y-up.
// ---------------------------------------------------------------------------
export interface FlowField {
  velocity: (x: number, y: number) => Vec2
  separationRegion: (x: number, y: number) => number // 0..1 how "separated"
}

export function buildFlowField(res: AeroResult, U = 1): FlowField {
  const cl = res.cl
  // Clockwise circulation produces lift (faster over the top).
  const gamma = -0.5 * cl * U
  const vortex = rotateForAoa({ x: 0.25, y: 0 }, res.aoaDeg)
  const source = rotateForAoa({ x: 0.0, y: 0 }, res.aoaDeg)
  const sink = rotateForAoa({ x: 1.0, y: 0 }, res.aoaDeg)
  const Q = 0.16 * U // thickness source strength

  const sepPoint = rotateForAoa({ x: res.separationX, y: 0.06 }, res.aoaDeg)

  const velocity = (x: number, y: number): Vec2 => {
    let u = U
    let v = 0

    // bound vortex
    {
      const dx = x - vortex.x
      const dy = y - vortex.y
      const r2 = dx * dx + dy * dy + 0.004
      u += (-gamma / (2 * Math.PI)) * (dy / r2)
      v += (gamma / (2 * Math.PI)) * (dx / r2)
    }
    // source (LE)
    {
      const dx = x - source.x
      const dy = y - source.y
      const r2 = dx * dx + dy * dy + 0.004
      u += (Q / (2 * Math.PI)) * (dx / r2)
      v += (Q / (2 * Math.PI)) * (dy / r2)
    }
    // sink (TE)
    {
      const dx = x - sink.x
      const dy = y - sink.y
      const r2 = dx * dx + dy * dy + 0.004
      u += (-Q / (2 * Math.PI)) * (dx / r2)
      v += (-Q / (2 * Math.PI)) * (dy / r2)
    }
    // Persistent downwash: the lifting wing turns the flow downward behind
    // the trailing edge (the reaction that produces lift). This makes the
    // induced downward deflection of the passing particles clearly visible.
    {
      const behind = x - sink.x
      const ramp = smoothstep((behind + 0.2) / 0.5)
      v -= 0.24 * Math.max(0, cl) * ramp
    }

    // In the separated wake, momentum is lost: damp the flow and add a slow
    // recirculating eddy so streamlines stagnate/roll up.
    const sep = separationRegion(x, y)
    if (sep > 0) {
      u *= 1 - 0.85 * sep
      v *= 1 - 0.85 * sep
      const dx = x - sepPoint.x
      const dy = y - sepPoint.y
      const r2 = dx * dx + dy * dy + 0.02
      const swirl = 0.25 * sep
      u += -swirl * (dy / r2) * 0.05
      v += swirl * (dx / r2) * 0.05
    }

    return { x: u, y: v }
  }

  const separationRegion = (x: number, y: number): number => {
    if (res.separation <= 0.02) return 0
    // Region above the rear upper surface, growing with separation.
    const sx = sepPoint.x
    const sy = sepPoint.y
    if (x < sx) return 0
    const along = Math.min(1, (x - sx) / (1.1 - sx + 0.001))
    const thickness = 0.05 + 0.35 * res.separation * (0.3 + along)
    const dist = y - sy
    if (dist < -0.02 || dist > thickness) return 0
    const edge = smoothstep(1 - Math.abs(dist - thickness / 2) / (thickness / 2 + 0.001))
    return res.separation * edge
  }

  return { velocity, separationRegion }
}
