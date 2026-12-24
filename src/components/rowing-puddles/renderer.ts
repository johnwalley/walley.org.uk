import { HEIGHT, INFLOW, OBSTACLE_SIZE, type FlowFrame } from './fluid'
import { DEFAULT_ROWING, DEFAULT_STROKE_RATE, RowingStroke } from './rowing'
export type RowingView = 'velocity' | 'vorticity'
export const stroke = new RowingStroke(DEFAULT_ROWING, DEFAULT_STROKE_RATE)
export const MAX_FLOW_SPEED = 3
export const VIEW_COLORS = {
  velocity: ['#f5f2ec', '#d0e5df', '#83bdb6', '#297d82', '#12354c'],
  vorticity: ['#163d80', '#6a9ed1', '#f5f2ec', '#e78a76', '#a4253c'],
} as const

function colorLookup(stops: readonly string[]) {
  const palette = stops.map((color) =>
    [1, 3, 5].map((offset) => parseInt(color.slice(offset, offset + 2), 16)),
  )
  const colors = new Uint8Array(256 * 3)
  for (let i = 0; i < 256; i++) {
    const t = (i / 255) * (palette.length - 1)
    const left = Math.min(palette.length - 2, Math.floor(t))
    const fraction = t - left
    for (let channel = 0; channel < 3; channel++) {
      colors[i * 3 + channel] = Math.round(
        palette[left][channel] * (1 - fraction) +
          palette[left + 1][channel] * fraction,
      )
    }
  }
  return colors
}

const colors = {
  velocity: colorLookup(VIEW_COLORS.velocity),
  vorticity: colorLookup(VIEW_COLORS.vorticity),
}
const toMetresPerSecond = 1 / (stroke.scale * stroke.timeStep)
const toVorticity = INFLOW / (OBSTACLE_SIZE * stroke.timeStep)

function blankFrame(): FlowFrame {
  const cells = stroke.width * HEIGHT
  return {
    velocity: new Float32Array(cells * 2),
    staticPressure: new Float32Array(cells),
    totalPressure: new Float32Array(cells),
    vorticity: new Float32Array(cells),
  }
}

export class RowingRenderer {
  private frame = blankFrame()
  private step = 0
  private view: RowingView = 'velocity'
  private readonly context: CanvasRenderingContext2D
  private readonly heatCanvas = document.createElement('canvas')
  private readonly heatContext: CanvasRenderingContext2D
  private readonly pixels: ImageData
  private scheduledFrame = 0

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.context = canvas.getContext('2d', { alpha: false })!
    this.heatCanvas.width = stroke.width
    this.heatCanvas.height = HEIGHT
    this.heatContext = this.heatCanvas.getContext('2d', { alpha: false })!
    this.pixels = this.heatContext.createImageData(stroke.width, HEIGHT)
    this.render()
  }

  setView(view: RowingView) {
    this.view = view
    this.requestRender()
  }

  update(frame: FlowFrame, step: number) {
    this.step = step
    this.frame = frame
    this.requestRender()
  }

  reset() {
    this.frame = blankFrame()
    this.step = 0
    this.requestRender()
  }

  requestRender() {
    if (this.scheduledFrame) return
    this.scheduledFrame = requestAnimationFrame(() => {
      this.scheduledFrame = 0
      this.render()
    })
  }

  dispose() {
    cancelAnimationFrame(this.scheduledFrame)
  }

  private render() {
    const { canvas, context, frame } = this
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const width = Math.round(canvas.clientWidth * ratio)
    const height = Math.round(canvas.clientHeight * ratio)
    if (!width || !height) return
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height

    // Preserve the physical aspect ratio. On narrow screens show the most
    // recent portion of the wake instead of squashing the vortices.
    const scale = height / HEIGHT
    const fieldWidth = Math.max(width, Math.round(stroke.width * scale))
    const offset = fieldWidth - width
    const time = this.step * stroke.timeStep
    const palette = colors[this.view]
    const velocityView = this.view === 'velocity'
    const data = this.pixels.data
    for (let i = 0; i < frame.vorticity.length; i++) {
      const intensity = velocityView
        ? (Math.hypot(frame.velocity[i * 2], frame.velocity[i * 2 + 1]) *
            toMetresPerSecond *
            255) /
          MAX_FLOW_SPEED
        : 127.5 + (frame.vorticity[i] * toVorticity * 127.5) / 12
      const k = 3 * Math.max(0, Math.min(255, Math.round(intensity)))
      data[i * 4] = palette[k]
      data[i * 4 + 1] = palette[k + 1]
      data[i * 4 + 2] = palette[k + 2]
      data[i * 4 + 3] = 255
    }
    this.heatContext.putImageData(this.pixels, 0, 0)
    context.imageSmoothingEnabled = true
    context.drawImage(this.heatCanvas, -offset, 0, fieldWidth, height)

    context.save()
    context.translate(-offset, 0)
    context.scale(scale, scale)
    this.drawVelocity()
    this.drawBlade(time)
    context.restore()
  }

  private drawVelocity() {
    const { context, frame } = this
    const velocityView = this.view === 'velocity'
    const darkArrows = new Path2D()
    const lightArrows = new Path2D()
    const spacing = velocityView ? 7 : 6
    context.lineWidth = velocityView ? 0.65 : 0.45
    context.lineCap = 'round'
    context.lineJoin = 'round'
    for (let y = 4; y < HEIGHT; y += spacing) {
      for (let x = 4; x < stroke.width; x += spacing) {
        const k = (y * stroke.width + x) * 2
        const u = frame.velocity[k]
        const v = frame.velocity[k + 1]
        const speed = Math.hypot(u, v)
        if (speed < 0.0015) continue
        const physicalSpeed = speed * toMetresPerSecond
        const length = velocityView
          ? Math.min(6.5, physicalSpeed * 3.3)
          : Math.min(5, (speed / INFLOW) * 7)
        const dx = (length * u) / speed
        const dy = (length * v) / speed
        const path =
          velocityView && physicalSpeed > 1.8 ? lightArrows : darkArrows
        path.moveTo(x - dx / 2, y - dy / 2)
        path.lineTo(x + dx / 2, y + dy / 2)
        if (length > 1.3) {
          path.lineTo(x + dx * 0.15 - dy * 0.22, y + dy * 0.15 + dx * 0.22)
          path.moveTo(x + dx / 2, y + dy / 2)
          path.lineTo(x + dx * 0.15 + dy * 0.22, y + dy * 0.15 - dx * 0.22)
        }
      }
    }
    context.strokeStyle = velocityView
      ? 'rgba(30, 61, 62, 0.8)'
      : 'rgba(35, 49, 53, 0.55)'
    context.stroke(darkArrows)
    if (velocityView) {
      context.strokeStyle = 'rgba(255, 255, 255, 0.85)'
      context.stroke(lightArrows)
    }
  }

  private drawBlade(time: number) {
    const { context } = this
    const pose = stroke.pose(time)
    const points = pose.blade.points
    const recovery = pose.phase === 'Recovery'
    context.save()
    context.lineCap = 'round'
    context.lineJoin = 'round'
    context.strokeStyle = '#59635f'
    context.lineWidth = 0.8
    if (recovery) context.setLineDash([2.2, 1.7])
    context.beginPath()
    context.moveTo(...pose.gate)
    context.lineTo(points[0].x, points[0].y)
    context.stroke()
    context.setLineDash([])
    context.globalAlpha = recovery ? 0.55 : 1
    context.strokeStyle = '#293c3a'
    context.lineWidth = 1.8
    context.beginPath()
    context.moveTo(points[0].x, points[0].y)
    for (const point of points.slice(1)) context.lineTo(point.x, point.y)
    context.stroke()
    context.strokeStyle = '#e0e6e1'
    context.lineWidth = 0.8
    context.stroke()
    context.restore()
  }
}
