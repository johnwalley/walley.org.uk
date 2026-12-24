// A two-dimensional lattice Boltzmann fluid with nine discrete velocities.
export const WIDTH = 240
export const HEIGHT = 116
export const INFLOW = 0.065
// The displayed field sits inside an unrendered far-field absorbing layer.
export const PADDING = 24
const GRID_HEIGHT = HEIGHT + 2 * PADDING
export const OBSTACLE_SIZE = 20
export type ObstacleShape =
  | 'square'
  | 'circle'
  | 'diamond'
  | 'triangle'
  | 'rectangle'
  | 'ellipse'
  | 'airfoil'
export type ObstacleSettings = {
  shape: ObstacleShape
  size: number
  x: number
  y: number
  rotation: number
}
export type Point = [number, number]
export type BladePoint = { x: number; y: number; u: number; v: number }
export type MovingBlade = { points: BladePoint[]; engagement: number }
export type FlowFrame = {
  velocity: Float32Array
  staticPressure: Float32Array
  totalPressure: Float32Array
  vorticity: Float32Array
}
export const DEFAULT_OBSTACLE: ObstacleSettings = {
  shape: 'square',
  size: 1,
  x: 67,
  y: 58,
  rotation: 0,
}
export const DEFAULT_VISCOSITY = 0.1
const DIRECTIONS_X = [0, 1, 0, -1, 0, 1, -1, -1, 1]
const DIRECTIONS_Y = [0, 0, 1, 0, -1, 1, 1, -1, -1]
const OPPOSITE = [0, 3, 4, 1, 2, 7, 8, 5, 6]
export const MAX_LOCAL_SPEED = 0.25
export const EDDY_VISCOSITY_FACTOR = 18 * Math.SQRT2 * 0.18 ** 2
const WEIGHTS = [
  4 / 9,
  1 / 9,
  1 / 9,
  1 / 9,
  1 / 9,
  1 / 36,
  1 / 36,
  1 / 36,
  1 / 36,
]

export function viscosityFromSlider(value: number): number {
  // Scale viscosity with the reference speed to retain the Reynolds-number range.
  return 0.009 * (INFLOW / 0.09) * Math.pow(45, value)
}

// A single outline defines both the rendered obstacle and its solid lattice cells.
export function obstacleOutline({
  shape,
  size,
  x: centerX,
  y: centerY,
  rotation,
}: ObstacleSettings): Point[] {
  let points: Point[]
  switch (shape) {
    case 'circle':
    case 'ellipse': {
      const height = shape === 'circle' ? 0.5 : 0.3
      points = Array.from({ length: 64 }, (_, i) => {
        const angle = (i * 2 * Math.PI) / 64
        return [Math.cos(angle) * 0.5, Math.sin(angle) * height]
      })
      break
    }
    case 'diamond':
      points = [
        [-0.5, 0],
        [0, -0.5],
        [0.5, 0],
        [0, 0.5],
      ]
      break
    case 'triangle':
      points = [
        [-0.5, 0],
        [0.5, -0.5],
        [0.5, 0.5],
      ]
      break
    case 'rectangle':
      points = [
        [-0.5, -0.3],
        [0.5, -0.3],
        [0.5, 0.3],
        [-0.5, 0.3],
      ]
      break
    case 'airfoil': {
      const upper: Point[] = []
      for (let i = 0; i <= 32; i++) {
        const t = (1 - Math.cos((i * Math.PI) / 32)) / 2
        const thickness = 0.4 * Math.sqrt(t) * (1 - t)
        upper.push([t - 0.5, -thickness])
      }
      points = upper.concat(
        upper
          .slice(1, -1)
          .reverse()
          .map(([x, y]) => [x, -y]),
      )
      break
    }
    case 'square':
      points = [
        [-0.5, -0.5],
        [0.5, -0.5],
        [0.5, 0.5],
        [-0.5, 0.5],
      ]
      break
  }
  const width = size * OBSTACLE_SIZE
  const angle = (rotation * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return points.map(([x, y]) => [
    centerX + width * (x * cos - y * sin),
    centerY + width * (x * sin + y * cos),
  ])
}

function outlineBounds(outline: Point[]) {
  return {
    left: Math.min(...outline.map((point) => point[0])),
    right: Math.max(...outline.map((point) => point[0])),
    top: Math.min(...outline.map((point) => point[1])),
    bottom: Math.max(...outline.map((point) => point[1])),
  }
}

// Keep the entire rotated object inside the displayed region.
export function constrainObstacle(
  obstacle: ObstacleSettings,
): ObstacleSettings {
  const bounds = outlineBounds(obstacleOutline({ ...obstacle, x: 0, y: 0 }))
  const margin = 8
  return {
    ...obstacle,
    x: Math.max(
      margin - bounds.left,
      Math.min(WIDTH - margin - bounds.right, obstacle.x),
    ),
    y: Math.max(
      margin - bounds.top,
      Math.min(HEIGHT - margin - bounds.bottom, obstacle.y),
    ),
  }
}

export function obstacleContains(
  outline: Point[],
  x: number,
  y: number,
): boolean {
  let inside = false
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [ax, ay] = outline[i]
    const [bx, by] = outline[j]
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay))
      inside = !inside
  }
  return inside
}

export class Fluid {
  private current: Float32Array
  private next: Float32Array
  private sources: Int32Array
  private solid: Uint8Array
  private coveredAt: Int32Array
  private iteration = 0
  private ambient = new Float32Array(9)
  private absorption: Float32Array
  private absorbingCells: number[] = []
  private inflow = INFLOW
  private targetInflow = INFLOW
  private obstacle = DEFAULT_OBSTACLE
  private relaxationTime = 0
  private velocity: Float32Array

  // Return simultaneous diagnostics from the central observation window.
  // Pressure uses the default stream's dynamic pressure as its fixed unit,
  // and vorticity uses the default obstacle width divided by that stream speed.
  visibleFrame(): FlowFrame {
    const velocity = new Float32Array(this.width * HEIGHT * 2)
    const staticPressure = new Float32Array(this.width * HEIGHT)
    const totalPressure = new Float32Array(this.width * HEIGHT)
    const vorticity = new Float32Array(this.width * HEIGHT)
    const referencePressure = 0.5 * INFLOW * INFLOW
    const referenceTotal = 0.5 * this.inflow * this.inflow
    const vorticityScale = OBSTACLE_SIZE / INFLOW
    const field = this.velocity
    const solid = this.solid

    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < this.width; x++) {
        const index = y * this.width + x
        const cell = (y + PADDING) * this.gridWidth + x + PADDING
        if (solid[cell]) continue
        const k = cell * 9
        let rho = 0
        for (let d = 0; d < 9; d++) rho += this.current[k + d]
        const u = field[cell * 2]
        const v = field[cell * 2 + 1]
        velocity[index * 2] = u
        velocity[index * 2 + 1] = v

        // D2Q9 has p = rho / 3. Total pressure adds the local dynamic
        // pressure and is measured relative to the current free stream.
        const gaugePressure = (rho - 1) / 3
        staticPressure[index] = gaugePressure / referencePressure
        totalPressure[index] =
          (gaugePressure + 0.5 * rho * (u * u + v * v) - referenceTotal) /
          referencePressure

        // Centered curl on the full padded grid. Reflect velocity at a solid
        // neighbour to put the no-slip boundary between the cell centers.
        const eastV = solid[cell + 1] ? -v : field[(cell + 1) * 2 + 1]
        const westV = solid[cell - 1] ? -v : field[(cell - 1) * 2 + 1]
        const southU = solid[cell + this.gridWidth]
          ? -u
          : field[(cell + this.gridWidth) * 2]
        const northU = solid[cell - this.gridWidth]
          ? -u
          : field[(cell - this.gridWidth) * 2]
        // Screen y increases downwards, so this sign makes counterclockwise
        // rotation positive in physical coordinates.
        vorticity[index] =
          0.5 * (southU - northU - eastV + westV) * vorticityScale
      }
    }
    return { velocity, staticPressure, totalPressure, vorticity }
  }

  private readonly gridWidth: number
  private readonly cells: number

  constructor(
    readonly width = WIDTH,
    atRest = false,
  ) {
    this.gridWidth = width + 2 * PADDING
    this.cells = this.gridWidth * GRID_HEIGHT
    this.current = new Float32Array(this.cells * 9)
    this.next = new Float32Array(this.cells * 9)
    this.sources = new Int32Array(this.cells * 9)
    this.solid = new Uint8Array(this.cells)
    this.coveredAt = new Int32Array(this.cells)
    this.absorption = new Float32Array(this.cells)
    this.velocity = new Float32Array(this.cells * 2)
    if (atRest) this.setInflow(0)
    // Smoothly increase the relaxation towards the undisturbed far field
    // through the hidden layer, leaving the entire visible window untouched.
    for (let y = 0; y < GRID_HEIGHT; y++) {
      for (let x = 0; x < this.gridWidth; x++) {
        const distance = Math.max(
          PADDING - x,
          x - (PADDING + this.width - 1),
          PADDING - y,
          y - (PADDING + HEIGHT - 1),
          0,
        )
        const t = distance / PADDING
        const cell = y * this.gridWidth + x
        this.absorption[cell] = 0.3 * t * t
        if (distance > 0) this.absorbingCells.push(cell)
      }
    }
    this.setViscosity(DEFAULT_VISCOSITY)
    this.setObstacle(
      atRest ? { ...DEFAULT_OBSTACLE, size: 0 } : DEFAULT_OBSTACLE,
    )
  }

  setObstacle(obstacle: ObstacleSettings, preserveFlow = false) {
    this.obstacle = constrainObstacle(obstacle)
    const outline = obstacleOutline(this.obstacle)
    const bounds = outlineBounds(outline)
    const previousSolid = this.solid
    this.solid = new Uint8Array(this.cells)
    for (let y = Math.floor(bounds.top); y < Math.ceil(bounds.bottom); y++) {
      for (let x = Math.floor(bounds.left); x < Math.ceil(bounds.right); x++) {
        this.solid[(y + PADDING) * this.gridWidth + x + PADDING] =
          obstacleContains(outline, x + 0.5, y + 0.5) ? 1 : 0
      }
    }
    // All four outer edges lie beyond the absorbing layer. Interior streaming
    // therefore uses ordinary neighbours with no wraparound across the domain.
    for (let y = 1; y < GRID_HEIGHT - 1; y++) {
      for (let x = 1; x < this.gridWidth - 1; x++) {
        const cell = y * this.gridWidth + x
        for (let d = 0; d < 9; d++) {
          const upstream =
            cell - DIRECTIONS_Y[d] * this.gridWidth - DIRECTIONS_X[d]
          this.sources[cell * 9 + d] = this.solid[upstream]
            ? cell * 9 + OPPOSITE[d]
            : upstream * 9 + d
        }
      }
    }
    if (preserveFlow) this.reconcileObstacle(previousSolid)
    else this.reset()
  }

  // Keep the field around a moved obstacle intact. Recently covered cells
  // retain their previous populations so dragging cannot paint a new wake
  // over the old one, particularly when repositioning an obstacle while paused.
  private reconcileObstacle(previousSolid: Uint8Array) {
    for (let cell = 0; cell < this.cells; cell++) {
      if (previousSolid[cell] === this.solid[cell]) continue
      const k = cell * 9
      if (this.solid[cell]) {
        this.coveredAt[cell] = this.iteration
        this.next.set(this.current.subarray(k, k + 9), k)
        this.velocity[cell * 2] = 0
        this.velocity[cell * 2 + 1] = 0
        continue
      }

      const covered = this.coveredAt[cell]
      if (covered < 0 || this.iteration - covered > 50) {
        this.refillCell(cell, previousSolid)
      }
      this.coveredAt[cell] = -1
      this.next.set(this.current.subarray(k, k + 9), k)
      let rho = 0
      let momentumX = 0
      let momentumY = 0
      for (let d = 0; d < 9; d++) {
        const population = this.current[k + d]
        rho += population
        momentumX += population * DIRECTIONS_X[d]
        momentumY += population * DIRECTIONS_Y[d]
      }
      this.velocity[cell * 2] = momentumX / rho
      this.velocity[cell * 2 + 1] = momentumY / rho
    }
  }

  // An uncovered cell from the original or a long-standing obstacle has no
  // recent fluid state. Interpolate the nearest persistent fluid populations,
  // including their density and viscous stress, instead of injecting a uniform
  // free stream into the wake. The search expands only for deep interior cells.
  private refillCell(cell: number, previousSolid: Uint8Array) {
    const x = cell % this.gridWidth
    const y = Math.floor(cell / this.gridWidth)
    const populations = new Float64Array(9)
    let count = 0
    for (let radius = 1; radius <= 30 && count === 0; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || nx >= this.gridWidth || ny < 0 || ny >= GRID_HEIGHT)
            continue
          const neighbour = ny * this.gridWidth + nx
          if (previousSolid[neighbour] || this.solid[neighbour]) continue
          count++
          for (let d = 0; d < 9; d++)
            populations[d] += this.current[neighbour * 9 + d]
        }
      }
    }
    for (let d = 0; d < 9; d++) {
      this.current[cell * 9 + d] =
        count > 0 ? populations[d] / count : this.ambient[d]
    }
  }

  setInflow(speed: number) {
    this.targetInflow = speed
  }

  // Move the observation window downstream through stationary water. Shift
  // distributions without interpolation and admit undisturbed water only
  // at the far edge, beyond the absorbing layer. Used with no solid mask.
  advanceWindow(columns: number) {
    if (columns <= 0) return
    const shift = Math.min(columns, this.gridWidth)
    for (let y = 0; y < GRID_HEIGHT; y++) {
      const row = y * this.gridWidth
      const end = row + this.gridWidth
      this.current.copyWithin(row * 9, (row + shift) * 9, end * 9)
      this.velocity.copyWithin(row * 2, (row + shift) * 2, end * 2)
      for (let cell = end - shift; cell < end; cell++) {
        this.current.set(this.ambient, cell * 9)
        this.velocity[cell * 2] = this.inflow
        this.velocity[cell * 2 + 1] = 0
      }
    }
  }

  setViscosity(value: number) {
    this.relaxationTime = 0.5 + 3 * viscosityFromSlider(value)
  }

  reset() {
    this.iteration = 0
    this.coveredAt.fill(-1)
    this.inflow = this.targetInflow
    this.updateAmbient()
    this.initializePotentialFlow()
    this.next.set(this.current)
  }

  private updateAmbient() {
    for (let d = 0; d < 9; d++)
      this.ambient[d] = this.equilibrium(d, this.inflow, 0)
  }

  // Project the uniform stream onto an approximately divergence-free field.
  // The face fluxes vanish at the obstacle, and the perturbation potential is
  // zero at the distant boundary. This is a discrete potential-flow solution.
  private initializePotentialFlow() {
    const potential = new Float32Array(this.cells)
    const solid = this.solid
    const u0 = this.inflow
    if (u0 > 0) {
      // Precompute the four open faces and the divergence of the uniform flow
      // blocked by the solid. The Poisson solve uses SOR on the fluid cells.
      const faces = new Uint8Array(this.cells)
      const divergence = new Float32Array(this.cells)
      for (let y = 1; y < GRID_HEIGHT - 1; y++) {
        for (let x = 1; x < this.gridWidth - 1; x++) {
          const cell = y * this.gridWidth + x
          if (solid[cell]) continue
          const east = 1 - solid[cell + 1]
          const west = 1 - solid[cell - 1]
          const south = 1 - solid[cell + this.gridWidth]
          const north = 1 - solid[cell - this.gridWidth]
          faces[cell] = east + west + south + north
          divergence[cell] = u0 * (east - west)
        }
      }
      for (let iteration = 0; iteration < 360; iteration++) {
        let maxChange = 0
        for (let y = 1; y < GRID_HEIGHT - 1; y++) {
          for (let x = 1; x < this.gridWidth - 1; x++) {
            const cell = y * this.gridWidth + x
            if (!faces[cell]) continue
            const sum =
              potential[cell - 1] * (1 - solid[cell - 1]) +
              potential[cell + 1] * (1 - solid[cell + 1]) +
              potential[cell - this.gridWidth] *
                (1 - solid[cell - this.gridWidth]) +
              potential[cell + this.gridWidth] *
                (1 - solid[cell + this.gridWidth])
            const change =
              1.9 * ((sum - divergence[cell]) / faces[cell] - potential[cell])
            potential[cell] += change
            maxChange = Math.max(maxChange, Math.abs(change))
          }
        }
        if (maxChange < 1e-5 * u0) break
      }
    }

    const trailingEdge =
      outlineBounds(obstacleOutline(this.obstacle)).right + PADDING
    for (let y = 0; y < GRID_HEIGHT; y++) {
      for (let x = 0; x < this.gridWidth; x++) {
        const cell = y * this.gridWidth + x
        let u = u0
        let v = 0
        let rho = 1
        if (solid[cell]) {
          u = 0
        } else if (
          x > 0 &&
          x < this.gridWidth - 1 &&
          y > 0 &&
          y < GRID_HEIGHT - 1
        ) {
          const center = potential[cell]
          const east = solid[cell + 1] ? 0 : u0 - (potential[cell + 1] - center)
          const west = solid[cell - 1] ? 0 : u0 - (center - potential[cell - 1])
          const south = solid[cell + this.gridWidth]
            ? 0
            : center - potential[cell + this.gridWidth]
          const north = solid[cell - this.gridWidth]
            ? 0
            : potential[cell - this.gridWidth] - center
          u = (east + west) * 0.5
          v = (south + north) * 0.5

          // Bernoulli pressure for the inviscid velocity guess, converted to
          // lattice density using p = rho / 3. Starting with this pressure
          // field avoids most of the initial acoustic adjustment.
          rho = 1 + 1.5 * (u0 * u0 - u * u - v * v)
          // A localized stream-function perturbation seeds asymmetric wake
          // development while keeping the added velocity divergence-free.
          const dx = x - trailingEdge - 9
          const dy = y - (this.obstacle.y + PADDING + 2)
          const seed = 1.6 * u0 * Math.exp(-(dx * dx + dy * dy) / 64)
          u -= (2 * dy * seed) / 64
          v += (2 * dx * seed) / 64
        }
        this.velocity[cell * 2] = u
        this.velocity[cell * 2 + 1] = v
        for (let d = 0; d < 9; d++)
          this.current[cell * 9 + d] = rho * this.equilibrium(d, u, v)
      }
    }
  }

  private equilibrium(d: number, u: number, v: number) {
    const projection = DIRECTIONS_X[d] * u + DIRECTIONS_Y[d] * v
    return (
      WEIGHTS[d] *
      (1 + 3 * projection + 4.5 * projection ** 2 - 1.5 * (u * u + v * v))
    )
  }

  // Immersed moving boundary: relax the fluid in a narrow, smooth band around
  // the blade toward its local rigid-body velocity. Blending equilibrium
  // populations conserves cell mass while supplying the blade's momentum.
  // Fractional engagement models the passage of the blade through this slice.
  private coupleMovingBlade(blade: MovingBlade, populations: Float32Array) {
    const points = blade.points
    const radius = 2.0
    const left = Math.max(
      1,
      Math.floor(Math.min(...points.map((p) => p.x)) + PADDING - radius),
    )
    const right = Math.min(
      this.gridWidth - 1,
      Math.ceil(Math.max(...points.map((p) => p.x)) + PADDING + radius),
    )
    const top = Math.max(
      1,
      Math.floor(Math.min(...points.map((p) => p.y)) + PADDING - radius),
    )
    const bottom = Math.min(
      GRID_HEIGHT - 1,
      Math.ceil(Math.max(...points.map((p) => p.y)) + PADDING + radius),
    )
    const radiusSquared = radius * radius
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const cell = y * this.gridWidth + x
        const px = x + 0.5 - PADDING
        const py = y + 0.5 - PADDING
        let nearest = radiusSquared
        let wallU = 0
        let wallV = 0
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1]
          const b = points[i]
          const dx = b.x - a.x
          const dy = b.y - a.y
          const t = Math.max(
            0,
            Math.min(
              1,
              ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy),
            ),
          )
          const rx = px - a.x - t * dx
          const ry = py - a.y - t * dy
          const distance = rx * rx + ry * ry
          if (distance < nearest) {
            nearest = distance
            wallU = a.u + t * (b.u - a.u)
            wallV = a.v + t * (b.v - a.v)
          }
        }
        if (nearest >= radiusSquared) continue
        const falloff = 1 - nearest / radiusSquared
        const strength = blade.engagement * falloff * falloff
        const k = cell * 9
        let rho = 0
        for (let d = 0; d < 9; d++) rho += populations[k + d]
        for (let d = 0; d < 9; d++) {
          populations[k + d] +=
            strength *
            (rho * this.equilibrium(d, wallU, wallV) - populations[k + d])
        }
        this.velocity[cell * 2] += strength * (wallU - this.velocity[cell * 2])
        this.velocity[cell * 2 + 1] +=
          strength * (wallV - this.velocity[cell * 2 + 1])
      }
    }
  }

  step(blade?: MovingBlade) {
    // Ramp a changed free-stream speed to avoid injecting a pressure pulse.
    this.inflow += 0.008 * (this.targetInflow - this.inflow)
    this.updateAmbient()
    const a = this.current
    const b = this.next
    const src = this.sources
    const solid = this.solid
    const baseTau = this.relaxationTime
    const gridWidth = this.gridWidth
    const rowStride = gridWidth * 9
    const hasObstacle = this.obstacle.size > 0
    const restingWater = !hasObstacle && this.inflow === 0

    const ambient = this.ambient
    const restCenter = ambient[0]
    const restAxial = ambient[1]
    const restDiagonal = ambient[5]
    for (let y = 0; y < GRID_HEIGHT; y++) {
      const row = y * gridWidth
      for (let x = 0; x < gridWidth; x++) {
        if (
          x === 0 ||
          x === gridWidth - 1 ||
          y === 0 ||
          y === GRID_HEIGHT - 1
        ) {
          const cell = row + x
          b.set(ambient, cell * 9)
          this.velocity[cell * 2] = this.inflow
          this.velocity[cell * 2 + 1] = 0
          continue
        }
        const cell = row + x
        if (solid[cell]) continue
        const k = cell * 9
        const f0 = a[k]
        let f1, f2, f3, f4, f5, f6, f7, f8
        if (hasObstacle) {
          f1 = a[src[k + 1]]
          f2 = a[src[k + 2]]
          f3 = a[src[k + 3]]
          f4 = a[src[k + 4]]
          f5 = a[src[k + 5]]
          f6 = a[src[k + 6]]
          f7 = a[src[k + 7]]
          f8 = a[src[k + 8]]
        } else {
          // In open water ordinary streaming needs no indirect source lookup.
          f1 = a[k - 9 + 1]
          f2 = a[k - rowStride + 2]
          f3 = a[k + 9 + 3]
          f4 = a[k + rowStride + 4]
          f5 = a[k - rowStride - 9 + 5]
          f6 = a[k - rowStride + 9 + 6]
          f7 = a[k + rowStride + 9 + 7]
          f8 = a[k + rowStride - 9 + 8]
        }
        // A cell at exact stationary equilibrium requires no collision. The
        // blade still couples to it below, and any arriving disturbance takes
        // the full collision path on the very next step.
        if (
          restingWater &&
          f0 === restCenter &&
          f1 === restAxial &&
          f2 === restAxial &&
          f3 === restAxial &&
          f4 === restAxial &&
          f5 === restDiagonal &&
          f6 === restDiagonal &&
          f7 === restDiagonal &&
          f8 === restDiagonal
        ) {
          b[k] = f0
          b[k + 1] = f1
          b[k + 2] = f2
          b[k + 3] = f3
          b[k + 4] = f4
          b[k + 5] = f5
          b[k + 6] = f6
          b[k + 7] = f7
          b[k + 8] = f8
          this.velocity[cell * 2] = 0
          this.velocity[cell * 2 + 1] = 0
          continue
        }
        const rho = f0 + f1 + f2 + f3 + f4 + f5 + f6 + f7 + f8
        if (!(rho > 0) || !Number.isFinite(rho)) {
          b.set(ambient, k)
          this.velocity[cell * 2] = this.inflow
          this.velocity[cell * 2 + 1] = 0
          continue
        }
        const u = (f1 - f3 + f5 - f6 - f7 + f8) / rho
        const v = (f2 - f4 + f5 + f6 - f7 - f8) / rho
        const speedSquared = u * u + v * v
        // Re-equilibrate isolated cells that exceed the stable lattice speed
        // during extreme flow conditions or a sudden obstacle translation.
        if (speedSquared > MAX_LOCAL_SPEED ** 2) {
          const factor = MAX_LOCAL_SPEED / Math.sqrt(speedSquared)
          const limitedU = u * factor
          const limitedV = v * factor
          for (let d = 0; d < 9; d++)
            b[k + d] = rho * this.equilibrium(d, limitedU, limitedV)
          this.velocity[cell * 2] = limitedU
          this.velocity[cell * 2 + 1] = limitedV
          continue
        }
        this.velocity[cell * 2] = u
        this.velocity[cell * 2 + 1] = v

        // Smagorinsky eddy viscosity damps unresolved high-strain motion,
        // especially near corners when the obstacle or inflow is large.
        const pxx = f1 + f3 + f5 + f6 + f7 + f8 - rho * (1 / 3 + u * u)
        const pyy = f2 + f4 + f5 + f6 + f7 + f8 - rho * (1 / 3 + v * v)
        const pxy = f5 - f6 + f7 - f8 - rho * u * v
        const stress = Math.sqrt(pxx * pxx + pyy * pyy + 2 * pxy * pxy)
        const tau =
          0.5 *
          (baseTau +
            Math.sqrt(
              baseTau * baseTau + (EDDY_VISCOSITY_FACTOR * stress) / rho,
            ))
        const even = 1 / tau
        const odd = 1 / (0.5 + 0.04 / (tau - 0.5))
        const plus = (even + odd) * 0.5
        const minus = (even - odd) * 0.5
        const energy = 1 - 1.5 * (u * u + v * v)
        const axial = rho / 9
        const diagonal = rho / 36
        const sum = u + v
        const diff = v - u
        const ux = energy + 4.5 * u * u
        const vy = energy + 4.5 * v * v
        const uv = energy + 4.5 * sum * sum
        const vu = energy + 4.5 * diff * diff
        const e1 = axial * (ux + 3 * u),
          e3 = axial * (ux - 3 * u)
        const e2 = axial * (vy + 3 * v),
          e4 = axial * (vy - 3 * v)
        const e5 = diagonal * (uv + 3 * sum),
          e7 = diagonal * (uv - 3 * sum)
        const e6 = diagonal * (vu + 3 * diff),
          e8 = diagonal * (vu - 3 * diff)
        b[k] = f0 + even * (4 * axial * energy - f0)
        b[k + 1] = f1 + plus * (e1 - f1) + minus * (e3 - f3)
        b[k + 3] = f3 + plus * (e3 - f3) + minus * (e1 - f1)
        b[k + 2] = f2 + plus * (e2 - f2) + minus * (e4 - f4)
        b[k + 4] = f4 + plus * (e4 - f4) + minus * (e2 - f2)
        b[k + 5] = f5 + plus * (e5 - f5) + minus * (e7 - f7)
        b[k + 7] = f7 + plus * (e7 - f7) + minus * (e5 - f5)
        b[k + 6] = f6 + plus * (e6 - f6) + minus * (e8 - f8)
        b[k + 8] = f8 + plus * (e8 - f8) + minus * (e6 - f6)
        // Limit a collision's non-equilibrium component only if it would
        // produce negative populations. This preserves density and momentum.
        if (
          Math.min(
            b[k],
            b[k + 1],
            b[k + 2],
            b[k + 3],
            b[k + 4],
            b[k + 5],
            b[k + 6],
            b[k + 7],
            b[k + 8],
          ) < 0
        ) {
          const equilibrium = [
            4 * axial * energy,
            e1,
            e2,
            e3,
            e4,
            e5,
            e6,
            e7,
            e8,
          ]
          let fraction = 1
          for (let d = 0; d < 9; d++) {
            if (b[k + d] < 0)
              fraction = Math.min(
                fraction,
                (0.99 * equilibrium[d]) / (equilibrium[d] - b[k + d]),
              )
          }
          for (let d = 0; d < 9; d++)
            b[k + d] = equilibrium[d] + fraction * (b[k + d] - equilibrium[d])
        }
      }
    }
    if (blade && blade.engagement > 0) this.coupleMovingBlade(blade, b)
    // Absorb both acoustic and convected disturbances before they can reach
    // the remote boundaries. The damping is zero throughout the visible field.
    for (const cell of this.absorbingCells) {
      const damping = this.absorption[cell]
      const k = cell * 9
      for (let d = 0; d < 9; d++) b[k + d] += damping * (ambient[d] - b[k + d])
    }
    this.current = b
    this.next = a
    this.iteration++
  }
}
