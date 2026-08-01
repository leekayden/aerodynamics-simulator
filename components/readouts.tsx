"use client"

import {
  type AeroResult,
  pressureDistribution,
  velocityRatio,
  gaugePressure,
  ktToMs,
} from "@/lib/aero"

function fmtForce(n: number) {
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(1)} kN`
  return `${n.toFixed(0)} N`
}

export function Readouts({ res }: { res: AeroResult }) {
  const items = [
    { label: "Angle of Attack", value: `${res.aoaDeg.toFixed(0)}°` },
    { label: "Lift Coefficient (CL)", value: res.cl.toFixed(2) },
    { label: "Drag Coefficient (CD)", value: res.cd.toFixed(3) },
    { label: "Lift Force", value: fmtForce(res.liftN) },
    { label: "Drag Force", value: fmtForce(res.dragN) },
  ]

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      {items.map((it) => (
        <div key={it.label} className="rounded-lg border border-border bg-card px-3 py-2">
          <div className="text-[11px] leading-tight text-muted-foreground">{it.label}</div>
          <div className="mt-1 font-mono text-lg text-foreground">{it.value}</div>
        </div>
      ))}
      <div
        className={`rounded-lg border px-3 py-2 ${
          res.stalled
            ? "border-destructive bg-destructive/15"
            : res.nearStall
              ? "border-[#e0b040] bg-[#e0b040]/15"
              : "border-border bg-card"
        }`}
      >
        <div className="text-[11px] leading-tight text-muted-foreground">Stall Status</div>
        <div
          className={`mt-1 font-mono text-lg ${
            res.stalled ? "text-destructive" : res.nearStall ? "text-[#e6c15a]" : "text-[#5fd08a]"
          }`}
        >
          {res.stalled ? "STALLED" : res.nearStall ? "NEAR" : "ATTACHED"}
        </div>
      </div>
    </div>
  )
}

// Bernoulli demonstration: compare a point on the upper (suction) surface
// with a point on the lower surface.
export function BernoulliPanel({ res }: { res: AeroResult }) {
  const cp = pressureDistribution(res, 60)
  // upper suction-peak point
  const upperPt = cp.reduce((min, p) => (p.upper < min.upper ? p : min), cp[0])
  // representative lower point mid-chord
  const lowerPt = cp[Math.round(cp.length * 0.4)]

  const vInf = ktToMs(res.speedKt)
  const upperV = velocityRatio(upperPt.upper) * vInf
  const lowerV = velocityRatio(lowerPt.lower) * vInf
  const upperP = gaugePressure(upperPt.upper, res.speedKt)
  const lowerP = gaugePressure(lowerPt.lower, res.speedKt)

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <h3 className="text-sm font-semibold text-foreground">Bernoulli: velocity &harr; pressure</h3>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div className="rounded-md bg-[#2a72e6]/10 p-3">
          <div className="text-xs font-medium text-[#7fb2ff]">Upper surface (suction peak)</div>
          <div className="mt-1 font-mono text-sm text-foreground">{upperV.toFixed(1)} m/s</div>
          <div className="text-xs text-muted-foreground">faster flow</div>
          <div className="mt-1 font-mono text-sm text-[#7fb2ff]">{upperP.toFixed(0)} Pa</div>
          <div className="text-xs text-muted-foreground">lower pressure</div>
        </div>
        <div className="rounded-md bg-[#e63838]/10 p-3">
          <div className="text-xs font-medium text-[#ff9a9a]">Lower surface</div>
          <div className="mt-1 font-mono text-sm text-foreground">{lowerV.toFixed(1)} m/s</div>
          <div className="text-xs text-muted-foreground">slower flow</div>
          <div className="mt-1 font-mono text-sm text-[#ff9a9a]">+{lowerP.toFixed(0)} Pa</div>
          <div className="text-xs text-muted-foreground">higher pressure</div>
        </div>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        Higher velocity over the upper surface contributes to lower pressure. This pressure difference
        is one part of lift generation.
      </p>
    </div>
  )
}
