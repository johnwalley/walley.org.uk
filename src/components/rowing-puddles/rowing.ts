import {
  WIDTH,
  HEIGHT,
  type Point,
  type MovingBlade,
  type BladePoint,
  type FlowFrame,
} from './fluid'

export type RowingSettings = {
  boatSpeed: number
  outboard: number
  bladeLength: number
  camber: number
  catchAngle: number
  finishAngle: number
  driveDuration: number
  driveBias: number
  catchDuration: number
  releaseDuration: number
}

export const DEFAULT_ROWING: RowingSettings = {
  boatSpeed: 4.2,
  outboard: 2.0,
  bladeLength: 0.46,
  camber: 0.025,
  catchAngle: 65,
  finishAngle: 40,
  driveDuration: 0.65,
  driveBias: 0,
  catchDuration: 0.07,
  releaseDuration: 0.08,
}

export const DEFAULT_STROKE_RATE = 32

export type StrokePhase =
  'Ready' | 'Catch' | 'Drive' | 'Release' | 'Recovery' | 'Puddle'

export type RowingPose = {
  gate: Point
  blade: MovingBlade
  angle: number
  slip: number
  phase: StrokePhase
}

function smoothstep(t: number) {
  const s = Math.max(0, Math.min(1, t))
  return s * s * (3 - 2 * s)
}

// A fixed water-frame view, determined once from the full swept path. The
// prescribed boat translation and angular drive are expressed in SI units.
export class RowingStroke {
  readonly settings: RowingSettings
  readonly width: number
  readonly period: number
  readonly scale: number
  readonly originX: number
  readonly originY: number
  readonly timeStep: number
  readonly trajectory: Point[]

  constructor(
    settings: RowingSettings,
    readonly strokeRate: number | null = null,
  ) {
    this.settings = { ...settings }
    this.period = strokeRate === null ? Infinity : 60 / strokeRate
    const centers: Point[] = []
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = 0
    let maxSpeed = 0
    for (let i = 0; i <= 128; i++) {
      // Resolve the short catch ramp as well as the longer, steady sweep.
      const t =
        i <= 64
          ? (settings.catchDuration * i) / 64
          : settings.catchDuration +
            ((settings.driveDuration - settings.catchDuration) * (i - 64)) / 64
      const { points } = this.worldPose(t)
      const middle = points[Math.floor(points.length / 2)]
      centers.push([middle.x, middle.y])
      for (const point of points) {
        minX = Math.min(minX, point.x)
        maxX = Math.max(maxX, point.x)
        minY = Math.min(minY, point.y)
        maxY = Math.max(maxY, point.y)
        maxSpeed = Math.max(maxSpeed, Math.hypot(point.u, point.v))
      }
    }
    // Leave water on either side of the blade path for the released dipole.
    // The oarlock is visible when it passes through this stationary window.
    if (this.continuous) {
      // Keep two stroke spacings of wake behind the boat. Increase the grid
      // width to retain resolution across the longer stretch of water.
      const worldWidth =
        2 * settings.boatSpeed * this.period + 2 * settings.outboard + 1.5
      this.width = Math.min(960, Math.max(WIDTH, Math.ceil(worldWidth * 24)))
      this.scale = this.width / worldWidth
      this.originX = settings.outboard + 0.75 - worldWidth
      this.originY = -0.5
    } else {
      this.originY = Math.max(-0.2, minY - 0.35)
      const worldWidth = Math.max(
        5.4,
        maxX - minX + 2.8,
        ((maxY - this.originY + 1.0) * WIDTH) / HEIGHT,
      )
      this.width = WIDTH
      this.scale = WIDTH / worldWidth
      this.originX = (minX + maxX - worldWidth) / 2
    }
    // Restrict wall speed in lattice units so the water stays low Mach.
    this.timeStep = Math.min(
      0.0015,
      0.077 / (this.scale * Math.max(maxSpeed, 0.1)),
    )
    this.trajectory = centers.map(([x, y]) => this.toGrid(x, y))
  }

  get continuous() {
    return this.strokeRate !== null
  }

  strokeIndex(time: number) {
    return this.continuous ? Math.floor(time / this.period) : 0
  }

  strokeTime(time: number) {
    return this.continuous ? time - this.strokeIndex(time) * this.period : time
  }

  windowOffset(time: number) {
    return this.continuous
      ? Math.floor(this.settings.boatSpeed * time * this.scale)
      : 0
  }

  trajectoryOffset(time: number) {
    return this.continuous
      ? this.settings.boatSpeed *
          (this.strokeIndex(time) * this.period) *
          this.scale -
          this.windowOffset(time)
      : 0
  }

  private toGrid(x: number, y: number): Point {
    return [(x - this.originX) * this.scale, (y - this.originY) * this.scale]
  }

  private worldPose(time: number) {
    const s = this.settings
    const t = Math.max(
      0,
      Math.min(this.continuous ? this.period : s.driveDuration, time),
    )
    const a = (-s.catchAngle * Math.PI) / 180
    const b = (s.finishAngle * Math.PI) / 180
    // Accelerate smoothly during the catch, then maintain the sweep through
    // extraction. Integrate the catch ramp so the requested angles and stroke
    // duration are exact. Release changes immersion independently of speed.
    const wetTime = Math.min(t, s.driveDuration)
    const catchFraction = Math.min(1, wetTime / s.catchDuration)
    const sweptTime =
      wetTime < s.catchDuration
        ? s.catchDuration * catchFraction ** 3 * (1 - 0.5 * catchFraction)
        : wetTime - 0.5 * s.catchDuration
    const effectiveDuration = s.driveDuration - 0.5 * s.catchDuration
    const progress = sweptTime / effectiveDuration
    // Bias tilts the otherwise constant angular velocity toward either end.
    const p = progress + s.driveBias * progress * (1 - progress)
    const rate =
      (smoothstep(catchFraction) * (1 + s.driveBias * (1 - 2 * progress))) /
      effectiveDuration
    let angle = a + (b - a) * p
    let angularVelocity = (b - a) * rate
    if (t > s.driveDuration && this.continuous) {
      const recoveryDuration = this.period - s.driveDuration
      const recovery = (t - s.driveDuration) / recoveryDuration
      angle = b + (a - b) * smoothstep(recovery)
      angularVelocity =
        ((a - b) * 6 * recovery * (1 - recovery)) / recoveryDuration
    }
    const radialX = -Math.sin(angle)
    const radialY = Math.cos(angle)
    const tangentX = -Math.cos(angle)
    const tangentY = -Math.sin(angle)
    const gateX = s.boatSpeed * t
    const points: BladePoint[] = []
    // Horizontal section through the cambered hatchet blade. Its broad
    // asymmetrical outline in the vertical plane is reduced to a curved chord.
    for (let i = 0; i <= 16; i++) {
      const fraction = i / 16
      const radius = s.outboard - s.bladeLength * (1 - fraction)
      const camber = -s.camber * 4 * fraction * (1 - fraction)
      const x = gateX + radius * radialX + camber * tangentX
      const y = radius * radialY + camber * tangentY
      const u =
        s.boatSpeed + angularVelocity * (radius * tangentX - camber * radialX)
      const v = angularVelocity * (radius * tangentY - camber * radialY)
      points.push({ x, y, u, v })
    }
    return { points, gateX, angle }
  }

  pose(time: number, ready = false): RowingPose {
    const strokeTime = this.strokeTime(time)
    const offset = this.trajectoryOffset(time)
    const { points, gateX, angle } = this.worldPose(strokeTime)
    const { settings, scale, timeStep } = this
    const inDrive = strokeTime < settings.driveDuration
    const immersion = inDrive
      ? smoothstep(strokeTime / settings.catchDuration) *
        smoothstep(
          (settings.driveDuration - strokeTime) / settings.releaseDuration,
        )
      : 0
    const phase: StrokePhase = ready
      ? 'Ready'
      : !inDrive
        ? this.continuous
          ? 'Recovery'
          : 'Puddle'
        : strokeTime < settings.catchDuration
          ? 'Catch'
          : strokeTime > settings.driveDuration - settings.releaseDuration
            ? 'Release'
            : 'Drive'
    const center = points[Math.floor(points.length / 2)]
    return {
      gate: [(gateX - this.originX) * scale + offset, -this.originY * scale],
      angle: (angle * 180) / Math.PI,
      slip: -center.u,
      phase,
      blade: {
        engagement: ready ? 0 : immersion,
        points: points.map((point) => {
          const [x, y] = this.toGrid(point.x, point.y)
          return {
            x: x + offset,
            y,
            u: point.u * scale * timeStep,
            v: point.v * scale * timeStep,
          }
        }),
      },
    }
  }
}

export type PuddleCore = { x: number; y: number; strength: number }

// Locate coherent extrema in the computed signed vorticity field. The small
// weighted neighbourhood makes the marker less sensitive to individual cells.
export function puddleCores(
  frame: FlowFrame,
  stroke: RowingStroke,
  region: [number, number] = [0, stroke.width],
): { positive: PuddleCore; negative: PuddleCore } | null {
  const field = frame.vorticity
  const radius = Math.max(
    4,
    Math.round(stroke.settings.bladeLength * stroke.scale * 0.5),
  )
  function findCores(sign: number): PuddleCore[] {
    const candidates: PuddleCore[] = []
    for (let y = 3; y < HEIGHT - 3; y++) {
      for (
        let x = Math.max(3, Math.ceil(region[0]));
        x < Math.min(stroke.width - 3, region[1]);
        x++
      ) {
        const strength = sign * field[y * stroke.width + x]
        if (strength < 0.4) continue
        let localMaximum = true
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (sign * field[(y + dy) * stroke.width + x + dx] > strength)
              localMaximum = false
          }
        }
        if (localMaximum) candidates.push({ x, y, strength })
      }
    }
    candidates.sort((a, b) => b.strength - a.strength)
    const peaks: PuddleCore[] = []
    for (const candidate of candidates) {
      if (
        peaks.every(
          (peak) =>
            Math.hypot(peak.x - candidate.x, peak.y - candidate.y) >
            radius * 0.75,
        )
      ) {
        peaks.push(candidate)
        if (peaks.length === 4) break
      }
    }
    return peaks.map((peak) => {
      let sum = 0
      let weightedX = 0
      let weightedY = 0
      for (
        let y = Math.max(0, peak.y - radius);
        y <= Math.min(HEIGHT - 1, peak.y + radius);
        y++
      ) {
        for (
          let x = Math.max(0, peak.x - radius);
          x <= Math.min(stroke.width - 1, peak.x + radius);
          x++
        ) {
          if ((x - peak.x) ** 2 + (y - peak.y) ** 2 > radius * radius) continue
          const weight = sign * field[y * stroke.width + x]
          if (weight < peak.strength * 0.45) continue
          sum += weight
          weightedX += x * weight
          weightedY += y * weight
        }
      }
      return {
        x: weightedX / sum,
        y: weightedY / sum,
        strength: sign * peak.strength,
      }
    })
  }
  // Prefer a nearby, mutually strong pair over isolated extrema left by the
  // catch. This avoids jumping between unrelated vortices as they decay.
  const positiveCores = findCores(1)
  const negativeCores = findCores(-1)
  const chord = stroke.settings.bladeLength * stroke.scale
  let best: { positive: PuddleCore; negative: PuddleCore } | null = null
  let bestScore = 0
  for (const positive of positiveCores) {
    for (const negative of negativeCores) {
      const separation = Math.hypot(
        positive.x - negative.x,
        positive.y - negative.y,
      )
      if (separation < 3 || separation > 3.5 * chord) continue
      const score =
        Math.sqrt(positive.strength * -negative.strength) /
        (1 + separation / chord)
      if (score > bestScore) {
        bestScore = score
        best = { positive, negative }
      }
    }
  }
  return best
}
