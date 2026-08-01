"use client"

import type { WingCondition } from "@/lib/aero"

interface Toggles {
  showStreamlines: boolean
  showPressure: boolean
  showBoundaryLayer: boolean
  showVectors: boolean
  showGradients: boolean
}

interface ControlPanelProps {
  aoaDeg: number
  speedKt: number
  condition: WingCondition
  flaps: boolean
  toggles: Toggles
  onAoa: (v: number) => void
  onSpeed: (v: number) => void
  onCondition: (v: WingCondition) => void
  onFlaps: (v: boolean) => void
  onToggle: (key: keyof Toggles) => void
}

const AOA_MARKS = [-5, 0, 5, 10, 15, 20]

export function ControlPanel(props: ControlPanelProps) {
  return (
    <div className="flex flex-col gap-6">
      {/* AOA */}
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <label htmlFor="aoa" className="text-sm font-medium text-foreground">
            Angle of Attack
          </label>
          <span className="font-mono text-sm text-primary">{props.aoaDeg.toFixed(0)}&deg;</span>
        </div>
        <input
          id="aoa"
          type="range"
          min={-5}
          max={20}
          step={1}
          value={props.aoaDeg}
          onChange={(e) => props.onAoa(Number(e.target.value))}
          className="w-full accent-(--color-primary)"
        />
        <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
          {AOA_MARKS.map((m) => (
            <span key={m}>{m}&deg;</span>
          ))}
        </div>
      </div>

      {/* Airspeed */}
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <label htmlFor="speed" className="text-sm font-medium text-foreground">
            Airspeed
          </label>
          <span className="font-mono text-sm text-primary">{props.speedKt.toFixed(0)} kt</span>
        </div>
        <input
          id="speed"
          type="range"
          min={50}
          max={200}
          step={5}
          value={props.speedKt}
          onChange={(e) => props.onSpeed(Number(e.target.value))}
          className="w-full accent-(--color-primary)"
        />
        <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
          <span>50 kt</span>
          <span>200 kt</span>
        </div>
      </div>

      {/* Wing condition */}
      <div>
        <span className="mb-2 block text-sm font-medium text-foreground">Wing Surface</span>
        <div className="grid grid-cols-2 gap-2">
          <SegButton active={props.condition === "smooth"} onClick={() => props.onCondition("smooth")}>
            Smooth
          </SegButton>
          <SegButton
            active={props.condition === "contaminated"}
            onClick={() => props.onCondition("contaminated")}
          >
            Contaminated
          </SegButton>
        </div>
      </div>

      {/* Flaps */}
      <div>
        <span className="mb-2 block text-sm font-medium text-foreground">Flaps</span>
        <div className="grid grid-cols-2 gap-2">
          <SegButton active={!props.flaps} onClick={() => props.onFlaps(false)}>
            Retracted
          </SegButton>
          <SegButton active={props.flaps} onClick={() => props.onFlaps(true)}>
            Extended
          </SegButton>
        </div>
      </div>

      {/* Layers */}
      <div>
        <span className="mb-2 block text-sm font-medium text-foreground">Visualisation Layers</span>
        <div className="flex flex-col gap-1.5">
          <LayerToggle label="Streamlines & velocity" on={props.toggles.showStreamlines} onClick={() => props.onToggle("showStreamlines")} />
          <LayerToggle label="Surface pressure" on={props.toggles.showPressure} onClick={() => props.onToggle("showPressure")} />
          <LayerToggle label="Boundary layer simulation" on={props.toggles.showBoundaryLayer} onClick={() => props.onToggle("showBoundaryLayer")} />
          <LayerToggle label="Lift / drag / downwash" on={props.toggles.showVectors} onClick={() => props.onToggle("showVectors")} />
          <LayerToggle label="Pressure gradients" on={props.toggles.showGradients} onClick={() => props.onToggle("showGradients")} />
        </div>
      </div>
    </div>
  )
}

function SegButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md border px-3 py-2 text-sm transition-colors ${
        active
          ? "border-primary bg-primary/15 text-primary"
          : "border-border bg-secondary text-muted-foreground hover:text-foreground"
      }`}
    >
      {children}
    </button>
  )
}

function LayerToggle({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className="flex items-center justify-between rounded-md px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-secondary"
    >
      <span>{label}</span>
      <span
        className={`ml-2 flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
          on ? "bg-primary" : "bg-muted"
        }`}
      >
        <span
          className={`h-4 w-4 rounded-full bg-background transition-transform ${on ? "translate-x-4" : "translate-x-0"}`}
        />
      </span>
    </button>
  )
}
