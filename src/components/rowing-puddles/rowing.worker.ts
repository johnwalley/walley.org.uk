import { Fluid, type FlowFrame } from './fluid'
import { GPURowingFluid, GPU_BATCH_LIMIT } from './fluid.gpu'
import { DEFAULT_ROWING, DEFAULT_STROKE_RATE, RowingStroke } from './rowing'

export type RowingCommand =
  { type: 'running'; value: boolean } | { type: 'restart'; revision: number }

export type RowingUpdate =
  | { type: 'frame'; revision: number; step: number; frame: FlowFrame }
  | { type: 'reset'; revision: number }
  | { type: 'error'; revision: number }

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<RowingCommand>) => void) | null
  postMessage: (message: RowingUpdate, transfer?: Transferable[]) => void
}

const stroke = new RowingStroke(DEFAULT_ROWING, DEFAULT_STROKE_RATE)
const viscosity = 0.05
let gpu: GPURowingFluid | null = null
let cpu: Fluid | null = null
let step = 0
let revision = 0
let running = false
let initializing = false
let gpuUnavailable = false
let previousTime = performance.now()
let credit = 0

function resetClock() {
  previousTime = performance.now()
  credit = 0
}

function prepareCPU() {
  cpu = new Fluid(stroke.width, true)
  cpu.setViscosity(viscosity)
}

async function initialize() {
  initializing = true
  const requestedRevision = revision
  try {
    if (!gpuUnavailable) {
      const result = await GPURowingFluid.create(stroke.width)
      if (revision !== requestedRevision) {
        result.destroy()
        return
      }
      gpu = result
    } else {
      prepareCPU()
    }
  } catch {
    if (revision !== requestedRevision) return
    gpuUnavailable = true
    prepareCPU()
  } finally {
    if (revision === requestedRevision) {
      initializing = false
      resetClock()
    }
  }
}

function publishFrame(frame: FlowFrame) {
  const transfer = [
    ...new Set([
      frame.velocity.buffer,
      frame.staticPressure.buffer,
      frame.totalPressure.buffer,
      frame.vorticity.buffer,
    ]),
  ]
  scope.postMessage({ type: 'frame', revision, step, frame }, transfer)
}

async function tick() {
  const started = performance.now()
  if (!running) {
    resetClock()
  } else if (!gpu && !cpu) {
    if (!initializing) void initialize()
  } else {
    credit = Math.min(
      GPU_BATCH_LIMIT,
      credit + (started - previousTime) / (1000 * stroke.timeStep),
    )
    previousTime = started
    const count = Math.floor(credit)
    if (count > 0) {
      const activeGPU = gpu
      const activeRevision = revision
      try {
        if (activeGPU) {
          const frame = await activeGPU.advance(stroke, step, count, viscosity)
          if (gpu === activeGPU && revision === activeRevision) {
            step += count
            credit = Math.max(0, credit - count)
            publishFrame(frame)
          }
        } else if (cpu) {
          let completed = 0
          while (completed < count && performance.now() - started < 24) {
            const previousOffset = stroke.windowOffset(step * stroke.timeStep)
            const time = ++step * stroke.timeStep
            cpu.advanceWindow(stroke.windowOffset(time) - previousOffset)
            const blade =
              stroke.strokeTime(time) < stroke.settings.driveDuration
                ? stroke.pose(time).blade
                : undefined
            cpu.step(blade)
            completed++
          }
          credit -= completed
          publishFrame(cpu.visibleFrame())
        }
      } catch {
        if (revision === activeRevision) {
          if (activeGPU) {
            activeGPU.destroy()
            gpu = null
            gpuUnavailable = true
            prepareCPU()
            step = 0
            resetClock()
            scope.postMessage({ type: 'reset', revision })
          } else {
            running = false
            scope.postMessage({ type: 'error', revision })
          }
        }
      }
    }
  }
  setTimeout(
    tick,
    running ? Math.max(0, 1000 / 30 - (performance.now() - started)) : 80,
  )
}

scope.onmessage = ({ data }) => {
  if (data.type === 'running') {
    running = data.value
    resetClock()
  } else {
    revision = data.revision
    gpu?.destroy()
    gpu = null
    cpu = null
    initializing = false
    step = 0
    resetClock()
  }
}

void tick()
