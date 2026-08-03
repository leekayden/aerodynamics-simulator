"use client"

import { useMemo } from "react"
import { type AeroResult, type SimInput, sampleCurves, pressureDistribution } from "@/lib/aero"

const W = 320
const H = 190
const PAD = { l: 40, r: 12, t: 16, b: 30 }

function scaleX(v: number, min: number, max: number) {
  return PAD.l + ((v - min) / (max - min)) * (W - PAD.l - PAD.r)
}
function scaleY(v: number, min: number, max: number) {
  return PAD.t + (1 - (v - min) / (max - min)) * (H - PAD.t - PAD.b)
}

function ChartFrame({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <h3 className="mb-1 text-xs font-semibold text-foreground">{title}</h3>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={title}>
        {children}
      </svg>
    </div>
  )
}

export function LiftCurve({ input, res }: { input: Omit<SimInput, "aoaDeg">; res: AeroResult }) {
  const { cl } = useMemo(() => sampleCurves(input), [input])
  const aMin = -6
  const aMax = 22
  const yMin = -0.4
  const yMax = Math.max(2, res.clMax + 0.3)

  const path = cl.map((p, i) => `${i ? "L" : "M"}${scaleX(p.x, aMin, aMax).toFixed(1)},${scaleY(p.y, yMin, yMax).toFixed(1)}`).join(" ")
  const stallX = scaleX(res.stallAngle, aMin, aMax)
  const curX = scaleX(res.aoaDeg, aMin, aMax)
  const curY = scaleY(res.cl, yMin, yMax)

  return (
    <ChartFrame title="Graph 1 — Lift Coefficient vs AOA">
      <Axes xLabel="AOA (deg)" yLabel="CL" xMin={aMin} xMax={aMax} yMin={yMin} yMax={yMax} xTicks={[-5, 0, 5, 10, 15, 20]} yTicks={[0, 0.5, 1, 1.5, 2]} />
      <line x1={stallX} y1={PAD.t} x2={stallX} y2={H - PAD.b} stroke="rgba(230,80,70,0.5)" strokeDasharray="3 3" />
      <text x={stallX + 3} y={PAD.t + 10} fontSize="9" fill="rgba(240,120,110,0.9)">stall</text>
      <path d={path} fill="none" stroke="var(--color-primary)" strokeWidth={2} />
      <circle cx={curX} cy={curY} r={4} fill={res.stalled ? "#e63c32" : "#5fd08a"} stroke="#0e1626" strokeWidth={1.5} />
    </ChartFrame>
  )
}

export function DragCurve({ input, res }: { input: Omit<SimInput, "aoaDeg">; res: AeroResult }) {
  const { cd } = useMemo(() => sampleCurves(input), [input])
  const aMin = -6
  const aMax = 22
  const yMin = 0
  const yMax = Math.max(0.3, res.cd + 0.05)

  const path = cd.map((p, i) => `${i ? "L" : "M"}${scaleX(p.x, aMin, aMax).toFixed(1)},${scaleY(Math.min(p.y, yMax), yMin, yMax).toFixed(1)}`).join(" ")
  const curX = scaleX(res.aoaDeg, aMin, aMax)
  const curY = scaleY(Math.min(res.cd, yMax), yMin, yMax)

  return (
    <ChartFrame title="Graph 2 — Drag Coefficient vs AOA">
      <Axes xLabel="AOA (deg)" yLabel="CD" xMin={aMin} xMax={aMax} yMin={yMin} yMax={yMax} xTicks={[-5, 0, 5, 10, 15, 20]} yTicks={[0, 0.1, 0.2, 0.3]} />
      <path d={path} fill="none" stroke="#f5a046" strokeWidth={2} />
      <circle cx={curX} cy={curY} r={4} fill={res.stalled ? "#e63c32" : "#f5a046"} stroke="#0e1626" strokeWidth={1.5} />
    </ChartFrame>
  )
}

export function LiftDragRatioCurve({ input, res }: { input: Omit<SimInput, "aoaDeg">; res: AeroResult }) {
  const { cl, cd } = useMemo(() => sampleCurves(input), [input])
  const aMin = -6
  const aMax = 22

  const ratio = cl.map((p, i) => ({ x: p.x, y: p.y / Math.max(0.05, cd[i]?.y ?? 0.05) }))
  const yValues = ratio.map((p) => p.y)
  const yMin = Math.min(-4, ...yValues, res.cl / Math.max(0.05, res.cd) - 0.5)
  const yMax = Math.max(16, ...yValues, res.cl / Math.max(0.05, res.cd) + 0.5)

  const path = ratio
    .map((p, i) => `${i ? "L" : "M"}${scaleX(p.x, aMin, aMax).toFixed(1)},${scaleY(p.y, yMin, yMax).toFixed(1)}`)
    .join(" ")
  const curX = scaleX(res.aoaDeg, aMin, aMax)
  const curY = scaleY(res.cl / Math.max(0.05, res.cd), yMin, yMax)
  const maxPoint = ratio.reduce((best, point) => (point.y > best.y ? point : best), ratio[0])
  const maxX = scaleX(maxPoint.x, aMin, aMax)
  const maxY = scaleY(maxPoint.y, yMin, yMax)

  return (
    <ChartFrame title="Graph 4 — Lift/Drag Ratio vs AOA">
      <Axes
        xLabel="AOA (deg)"
        yLabel="L/D"
        xMin={aMin}
        xMax={aMax}
        yMin={yMin}
        yMax={yMax}
        xTicks={[-5, 0, 5, 10, 15, 20]}
        yTicks={[0, 2, 4, 6, 8, 10]}
      />
      <line x1={curX} y1={PAD.t} x2={curX} y2={H - PAD.b} stroke="rgba(95,208,138,0.55)" strokeDasharray="3 3" />
      <text x={curX + 3} y={PAD.t + 10} fontSize="9" fill="rgba(120,235,170,0.9)">current AOA</text>
      <line x1={maxX} y1={PAD.t} x2={maxX} y2={H - PAD.b} stroke="rgba(255,225,120,0.35)" strokeDasharray="2 2" />
      <text x={maxX + 3} y={H - PAD.b - 4} fontSize="8" fill="rgba(255,225,120,0.9)">peak</text>
      <path d={path} fill="none" stroke="#7fb2ff" strokeWidth={2} />
      <circle cx={curX} cy={curY} r={4} fill={res.stalled ? "#e63c32" : "#5fd08a"} stroke="#0e1626" strokeWidth={1.5} />
      <circle cx={maxX} cy={maxY} r={3.5} fill="#ffdf77" stroke="#0e1626" strokeWidth={1.2} />
    </ChartFrame>
  )
}

export function CpGraph({ res }: { res: AeroResult }) {
  const cp = useMemo(() => pressureDistribution(res, 60), [res])
  const xMin = 0
  const xMax = 1
  // Cp axis inverted (negative up), which is the aerodynamic convention.
  const cpMin = -3.5
  const cpMax = 1.2

  const upper = cp.map((p, i) => `${i ? "L" : "M"}${scaleX(p.x, xMin, xMax).toFixed(1)},${scaleY(p.upper, cpMin, cpMax).toFixed(1)}`).join(" ")
  const lower = cp.map((p, i) => `${i ? "L" : "M"}${scaleX(p.x, xMin, xMax).toFixed(1)},${scaleY(p.lower, cpMin, cpMax).toFixed(1)}`).join(" ")

  const zeroY = scaleY(0, cpMin, cpMax)
  const minX = scaleX(res.minPressureX, xMin, xMax)
  const sepX = scaleX(res.separationX, xMin, xMax)

  return (
    <ChartFrame title="Graph 3 — Pressure Coefficient Distribution">
      <AxesCp cpMin={cpMin} cpMax={cpMax} />
      {/* zero line */}
      <line x1={PAD.l} y1={zeroY} x2={W - PAD.r} y2={zeroY} stroke="rgba(200,220,245,0.2)" />
      {/* min pressure marker */}
      <line x1={minX} y1={PAD.t} x2={minX} y2={H - PAD.b} stroke="rgba(255,225,120,0.5)" strokeDasharray="3 3" />
      <text x={minX + 2} y={PAD.t + 9} fontSize="8" fill="rgba(255,225,120,0.9)">min p</text>
      {/* separation marker */}
      {res.separation > 0.05 && (
        <>
          <line x1={sepX} y1={PAD.t} x2={sepX} y2={H - PAD.b} stroke="rgba(235,100,70,0.6)" strokeDasharray="2 2" />
          <text x={sepX + 2} y={H - PAD.b - 4} fontSize="8" fill="rgba(240,130,100,0.9)">sep</text>
        </>
      )}
      <path d={upper} fill="none" stroke="#2a72e6" strokeWidth={2} />
      <path d={lower} fill="none" stroke="#e63838" strokeWidth={2} />
      <text x={W - PAD.r - 60} y={PAD.t + 10} fontSize="8" fill="#7fb2ff">upper (suction)</text>
      <text x={W - PAD.r - 60} y={PAD.t + 22} fontSize="8" fill="#ff9a9a">lower</text>
    </ChartFrame>
  )
}

function Axes({
  xLabel,
  yLabel,
  xMin,
  xMax,
  yMin,
  yMax,
  xTicks,
  yTicks,
}: {
  xLabel: string
  yLabel: string
  xMin: number
  xMax: number
  yMin: number
  yMax: number
  xTicks: number[]
  yTicks: number[]
}) {
  return (
    <g>
      <line x1={PAD.l} y1={H - PAD.b} x2={W - PAD.r} y2={H - PAD.b} stroke="rgba(200,220,245,0.35)" />
      <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={H - PAD.b} stroke="rgba(200,220,245,0.35)" />
      {xTicks.map((t) => {
        const x = scaleX(t, xMin, xMax)
        return (
          <g key={`x${t}`}>
            <line x1={x} y1={H - PAD.b} x2={x} y2={H - PAD.b + 4} stroke="rgba(200,220,245,0.35)" />
            <text x={x} y={H - PAD.b + 15} fontSize="8" fill="rgba(200,220,245,0.6)" textAnchor="middle">{t}</text>
          </g>
        )
      })}
      {yTicks.map((t) => {
        const y = scaleY(t, yMin, yMax)
        return (
          <g key={`y${t}`}>
            <line x1={PAD.l - 4} y1={y} x2={PAD.l} y2={y} stroke="rgba(200,220,245,0.35)" />
            <text x={PAD.l - 6} y={y + 3} fontSize="8" fill="rgba(200,220,245,0.6)" textAnchor="end">{t}</text>
          </g>
        )
      })}
      <text x={(W + PAD.l) / 2} y={H - 4} fontSize="8" fill="rgba(200,220,245,0.6)" textAnchor="middle">{xLabel}</text>
      <text x={10} y={(H) / 2} fontSize="8" fill="rgba(200,220,245,0.6)" textAnchor="middle" transform={`rotate(-90 10 ${H / 2})`}>{yLabel}</text>
    </g>
  )
}

function AxesCp({ cpMin, cpMax }: { cpMin: number; cpMax: number }) {
  const ticks = [1, 0, -1, -2, -3]
  return (
    <g>
      <line x1={PAD.l} y1={H - PAD.b} x2={W - PAD.r} y2={H - PAD.b} stroke="rgba(200,220,245,0.35)" />
      <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={H - PAD.b} stroke="rgba(200,220,245,0.35)" />
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const x = scaleX(t, 0, 1)
        return (
          <g key={`x${t}`}>
            <line x1={x} y1={H - PAD.b} x2={x} y2={H - PAD.b + 4} stroke="rgba(200,220,245,0.35)" />
            <text x={x} y={H - PAD.b + 15} fontSize="8" fill="rgba(200,220,245,0.6)" textAnchor="middle">{t}</text>
          </g>
        )
      })}
      {ticks.map((t) => {
        const y = scaleY(t, cpMin, cpMax)
        return (
          <g key={`y${t}`}>
            <line x1={PAD.l - 4} y1={y} x2={PAD.l} y2={y} stroke="rgba(200,220,245,0.35)" />
            <text x={PAD.l - 6} y={y + 3} fontSize="8" fill="rgba(200,220,245,0.6)" textAnchor="end">{t}</text>
          </g>
        )
      })}
      <text x={(W + PAD.l) / 2} y={H - 4} fontSize="8" fill="rgba(200,220,245,0.6)" textAnchor="middle">chord fraction x/c</text>
      <text x={10} y={H / 2} fontSize="8" fill="rgba(200,220,245,0.6)" textAnchor="middle" transform={`rotate(-90 10 ${H / 2})`}>Cp</text>
    </g>
  )
}
