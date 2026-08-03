"use client"

import { useEffect, useMemo, useState } from "react"
import { type WingCondition, computeAero } from "@/lib/aero"
import { WingCanvas } from "@/components/wing-canvas"
import { ControlPanel } from "@/components/control-panel"
import { Readouts, BernoulliPanel } from "@/components/readouts"
import { LiftExplanation, GradientExplanation } from "@/components/educational-notes"
import { LiftCurve, DragCurve, CpGraph, LiftDragRatioCurve } from "@/components/graphs"

interface Toggles {
  showStreamlines: boolean
  showPressure: boolean
  showBoundaryLayer: boolean
  showVectors: boolean
  showGradients: boolean
}

interface SavedSimulatorState {
  aoaDeg: number
  speedKt: number
  condition: WingCondition
  flaps: boolean
  toggles: Toggles
}

const STORAGE_KEY = "aerodynamics-simulator-state"
const DEFAULT_TOGGLES: Toggles = {
  showStreamlines: true,
  showPressure: true,
  showBoundaryLayer: true,
  showVectors: true,
  showGradients: true,
}

function loadSavedState(): SavedSimulatorState | null {
  if (typeof window === "undefined") return null
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<SavedSimulatorState>
    return {
      aoaDeg: typeof parsed.aoaDeg === "number" ? parsed.aoaDeg : 6,
      speedKt: typeof parsed.speedKt === "number" ? parsed.speedKt : 120,
      condition: parsed.condition === "contaminated" ? "contaminated" : "smooth",
      flaps: typeof parsed.flaps === "boolean" ? parsed.flaps : false,
      toggles: { ...DEFAULT_TOGGLES, ...(parsed.toggles ?? {}) },
    }
  } catch {
    return null
  }
}

function saveState(state: SavedSimulatorState) {
  if (typeof window === "undefined") return
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
}

export function WingSimulator() {
  const [aoaDeg, setAoa] = useState(6)
  const [speedKt, setSpeed] = useState(120)
  const [condition, setCondition] = useState<WingCondition>("smooth")
  const [flaps, setFlaps] = useState(false)
  const [toggles, setToggles] = useState<Toggles>(DEFAULT_TOGGLES)
  const [hasLoadedState, setHasLoadedState] = useState(false)

  useEffect(() => {
    const loaded = loadSavedState()
    if (loaded) {
      setAoa(loaded.aoaDeg)
      setSpeed(loaded.speedKt)
      setCondition(loaded.condition)
      setFlaps(loaded.flaps)
      setToggles(loaded.toggles)
    }
    setHasLoadedState(true)
  }, [])

  useEffect(() => {
    if (!hasLoadedState) return
    saveState({ aoaDeg, speedKt, condition, flaps, toggles })
  }, [aoaDeg, speedKt, condition, flaps, toggles, hasLoadedState])

  const res = useMemo(
    () => computeAero({ aoaDeg, speedKt, condition, flaps, boundaryLayer: toggles.showBoundaryLayer }),
    [aoaDeg, speedKt, condition, flaps, toggles.showBoundaryLayer],
  )
  const curveInput = useMemo(
    () => ({ speedKt, condition, flaps, boundaryLayer: toggles.showBoundaryLayer }),
    [speedKt, condition, flaps, toggles.showBoundaryLayer],
  )

  const toggle = (key: keyof Toggles) => setToggles((t) => ({ ...t, [key]: !t[key] }))

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <header className="mb-6">
        <h1 className="text-balance text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          Wing Aerodynamics Simulator
        </h1>
        <p className="mt-1 max-w-2xl text-pretty text-sm leading-relaxed text-muted-foreground">
          Explore lift, angle of attack, pressure distribution, boundary-layer behaviour, adverse
          pressure gradients and stall. Adjust the controls and watch the airflow respond in real time.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        {/* main column */}
        <div className="flex flex-col gap-4 lg:order-1">
          <div className="aspect-video w-full overflow-hidden rounded-lg border border-border bg-[#0e1626]">
            <WingCanvas
              res={res}
              condition={condition}
              flaps={flaps}
              showStreamlines={toggles.showStreamlines}
              showPressure={toggles.showPressure}
              showBoundaryLayer={toggles.showBoundaryLayer}
              showVectors={toggles.showVectors}
              showGradients={toggles.showGradients}
            />
          </div>

          <Readouts res={res} />

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <LiftCurve input={curveInput} res={res} />
            <DragCurve input={curveInput} res={res} />
            <LiftDragRatioCurve input={curveInput} res={res} />
            <CpGraph res={res} />
          </div>
        </div>

        {/* controls sidebar */}
        <aside className="lg:order-2">
          <div className="rounded-lg border border-border bg-card p-4 lg:sticky lg:top-6">
            <ControlPanel
              aoaDeg={aoaDeg}
              speedKt={speedKt}
              condition={condition}
              flaps={flaps}
              toggles={toggles}
              onAoa={setAoa}
              onSpeed={setSpeed}
              onCondition={setCondition}
              onFlaps={setFlaps}
              onToggle={toggle}
            />
          </div>
        </aside>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <BernoulliPanel res={res} />
        <LiftExplanation />
      </div>
      <div className="mt-4">
        <GradientExplanation res={res} />
      </div>
    </div>
  )
}
