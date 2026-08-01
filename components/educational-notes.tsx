"use client"

import type { AeroResult } from "@/lib/aero"

export function LiftExplanation() {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <h3 className="text-sm font-semibold text-foreground">How the wing makes lift</h3>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-md border border-border bg-secondary/50 p-3">
          <div className="text-xs font-semibold text-[#7fb2ff]">Pressure difference</div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Low pressure develops above the wing and higher pressure below it.
          </p>
        </div>
        <div className="rounded-md border border-border bg-secondary/50 p-3">
          <div className="text-xs font-semibold text-[#5fd08a]">Flow turning</div>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            The wing turns the airflow downward, leaving downwash behind it.
          </p>
        </div>
      </div>
      <p className="mt-3 text-sm leading-relaxed text-foreground">
        The wing generates lift by creating a pressure distribution that accelerates and turns airflow
        downward. The resulting pressure difference produces an upward force on the wing.
      </p>
    </div>
  )
}

export function GradientExplanation({ res }: { res: AeroResult }) {
  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <h3 className="text-sm font-semibold text-foreground">Adverse pressure gradient &amp; the boundary layer</h3>
      <ol className="mt-3 space-y-2 text-xs leading-relaxed text-muted-foreground">
        <li>
          <span className="font-semibold text-[#7fb2ff]">1. Favourable gradient</span> — from the leading
          edge to the suction peak the pressure decreases and the flow accelerates.
        </li>
        <li>
          <span className="font-semibold text-[#ffe178]">2. Minimum pressure point</span> — the point of
          highest velocity and lowest pressure over the upper surface.
        </li>
        <li>
          <span className="font-semibold text-[#f0967a]">3. Adverse gradient</span> — beyond the peak the
          pressure rises again and the flow decelerates. The boundary layer must fight this rising
          pressure.
        </li>
      </ol>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        As angle of attack increases, the adverse pressure gradient strengthens, the boundary layer slows,
        and the flow becomes unstable near the trailing edge.
      </p>
      {res.stalled && (
        <div className="mt-3 rounded-md border border-destructive/50 bg-destructive/10 p-3">
          <p className="text-xs font-semibold leading-relaxed text-destructive">
            Boundary layer can no longer overcome the adverse pressure gradient. The airflow separates from
            the upper surface. Lift decreases while drag increases.
          </p>
        </div>
      )}
    </div>
  )
}
