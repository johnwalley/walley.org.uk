/// <reference types="@webgpu/types" />
import {
  HEIGHT,
  PADDING,
  INFLOW,
  OBSTACLE_SIZE,
  EDDY_VISCOSITY_FACTOR,
  MAX_LOCAL_SPEED,
  viscosityFromSlider,
  type FlowFrame,
} from './fluid'
import type { RowingStroke } from './rowing'

export const GPU_BATCH_LIMIT = 80
const WORKGROUP_SIZE = 64
const PARAM_SIZE = 320

const common = `
struct Params {
  dimensions: vec4<u32>,
  physics: vec4<f32>,
  bounds: vec4<f32>,
  blade: array<vec4<f32>, 17>,
}
@group(0) @binding(0) var<storage, read> source: array<f32>;
@group(0) @binding(1) var<storage, read_write> destination: array<f32>;
@group(0) @binding(2) var<uniform> params: Params;

const weights = array<f32, 9>(4.0/9.0, 1.0/9.0, 1.0/9.0, 1.0/9.0, 1.0/9.0, 1.0/36.0, 1.0/36.0, 1.0/36.0, 1.0/36.0);
const directions = array<vec2<f32>, 9>(
  vec2f(0,0), vec2f(1,0), vec2f(0,1), vec2f(-1,0), vec2f(0,-1),
  vec2f(1,1), vec2f(-1,1), vec2f(-1,-1), vec2f(1,-1)
);

// Store departures from the stationary equilibrium rather than the full
// populations. This preserves small pressure and velocity perturbations in f32.
fn density(g: array<f32, 9>) -> f32 {
  return 1.0 + (g[0] + g[1] + g[2] + g[3] + g[4] + g[5] + g[6] + g[7] + g[8]);
}
fn momentum(g: array<f32, 9>) -> vec2<f32> {
  return vec2f(g[1] - g[3] + g[5] - g[6] - g[7] + g[8],
               g[2] - g[4] + g[5] + g[6] - g[7] - g[8]);
}
fn equilibrium(d: u32, rho: f32, velocity: vec2<f32>) -> f32 {
  let projection = dot(directions[d], velocity);
  return weights[d] * ((rho - 1.0) + rho * (3.0 * projection + 4.5 * projection * projection - 1.5 * dot(velocity, velocity)));
}
`

const collideShader =
  common +
  `
fn incoming(d: u32, x: i32, y: u32, width: u32, cells: u32) -> f32 {
  if (x < 0 || x >= i32(width)) { return 0.0; }
  return source[d*cells + y*width + u32(x)];
}
fn store(cell: u32, cells: u32, g: array<f32, 9>, damping: f32) {
  for (var d = 0u; d < 9u; d++) {
    destination[d*cells + cell] = g[d] * (1.0 - damping);
  }
}
@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let width = params.dimensions.x;
  let height = params.dimensions.y;
  let cells = width * height;
  let cell = id.x;
  if (cell >= cells) { return; }
  let x = cell % width;
  let y = cell / width;
  if (x == 0u || x == width - 1u || y == 0u || y == height - 1u) {
    store(cell, cells, array<f32, 9>(), 0.0);
    return;
  }

  // Pull streaming also implements the integer shift of the boat-following
  // window. Columns entering the domain contain undisturbed stationary water.
  let sx = i32(x + params.dimensions.z);
  var g: array<f32, 9>;
  if (sx < i32(width) - 1) {
    let sourceCell = y*width + u32(sx);
    g = array<f32, 9>(
      source[sourceCell],
      source[cells + sourceCell - 1u],
      source[2u*cells + sourceCell - width],
      source[3u*cells + sourceCell + 1u],
      source[4u*cells + sourceCell + width],
      source[5u*cells + sourceCell - width - 1u],
      source[6u*cells + sourceCell - width + 1u],
      source[7u*cells + sourceCell + width + 1u],
      source[8u*cells + sourceCell + width - 1u]
    );
  } else {
    g = array<f32, 9>(
      incoming(0u,sx,y,width,cells),
      incoming(1u,sx-1,y,width,cells),
      incoming(2u,sx,y-1u,width,cells),
      incoming(3u,sx+1,y,width,cells),
      incoming(4u,sx,y+1u,width,cells),
      incoming(5u,sx-1,y-1u,width,cells),
      incoming(6u,sx+1,y-1u,width,cells),
      incoming(7u,sx+1,y+1u,width,cells),
      incoming(8u,sx-1,y+1u,width,cells)
    );
  }
  var post = g;
  let rho = density(g);
  if (!(rho > 0.0) || !(rho < 3.4e38)) {
    post = array<f32, 9>();
  } else if (g[0] != 0.0 || g[1] != 0.0 || g[2] != 0.0 || g[3] != 0.0 || g[4] != 0.0 ||
             g[5] != 0.0 || g[6] != 0.0 || g[7] != 0.0 || g[8] != 0.0) {
    let velocity = momentum(g) / rho;
    let speedSquared = dot(velocity, velocity);
    if (speedSquared > ${MAX_LOCAL_SPEED ** 2}) {
      let limited = velocity * (${MAX_LOCAL_SPEED} / sqrt(speedSquared));
      for (var d = 0u; d < 9u; d++) { post[d] = equilibrium(d, rho, limited); }
    } else {
      // The same two-relaxation-time collision and Smagorinsky viscosity as
      // the CPU implementation, expressed using population departures.
      let pxx = g[1] + g[3] + g[5] + g[6] + g[7] + g[8] - (rho - 1.0)/3.0 - rho*velocity.x*velocity.x;
      let pyy = g[2] + g[4] + g[5] + g[6] + g[7] + g[8] - (rho - 1.0)/3.0 - rho*velocity.y*velocity.y;
      let pxy = g[5] - g[6] + g[7] - g[8] - rho*velocity.x*velocity.y;
      let stress = sqrt(pxx*pxx + pyy*pyy + 2.0*pxy*pxy);
      let baseTau = params.physics.x;
      let tau = 0.5 * (baseTau + sqrt(baseTau*baseTau + ${EDDY_VISCOSITY_FACTOR}*stress/rho));
      let even = 1.0/tau;
      let odd = 1.0/(0.5 + 0.04/(tau - 0.5));
      let plus = 0.5*(even + odd);
      let minus = 0.5*(even - odd);
      var eq: array<f32, 9>;
      for (var d = 0u; d < 9u; d++) { eq[d] = equilibrium(d, rho, velocity); }
      post[0] = g[0] + even*(eq[0] - g[0]);
      const opposite = array<u32, 9>(0u,3u,4u,1u,2u,7u,8u,5u,6u);
      for (var d = 1u; d < 9u; d++) {
        let other = opposite[d];
        post[d] = g[d] + plus*(eq[d] - g[d]) + minus*(eq[other] - g[other]);
      }
      var fraction = 1.0;
      for (var d = 0u; d < 9u; d++) {
        if (post[d] + weights[d] < 0.0) {
          fraction = min(fraction, 0.99*(eq[d]+weights[d])/(eq[d]-post[d]));
        }
      }
      if (fraction < 1.0) {
        for (var d = 0u; d < 9u; d++) { post[d] = eq[d] + fraction*(post[d] - eq[d]); }
      }
    }
  }

  let position = vec2f(f32(x),f32(y)) + vec2f(0.5 - ${PADDING}.0);
  let bounds = params.bounds;
  if (params.physics.y > 0.0 && all(position >= bounds.xy) && all(position <= bounds.zw)) {
    var nearest = 4.0;
    var wallVelocity = vec2f(0.0);
    for (var i = 1u; i < 17u; i++) {
      let a = params.blade[i-1u];
      let b = params.blade[i];
      let delta = b.xy - a.xy;
      let t = clamp(dot(position - a.xy, delta) / dot(delta,delta), 0.0, 1.0);
      let offset = position - (a.xy + t*delta);
      let distance = dot(offset,offset);
      if (distance < nearest) {
        nearest = distance;
        wallVelocity = mix(a.zw,b.zw,t);
      }
    }
    if (nearest < 4.0) {
      let falloff = 1.0 - nearest/4.0;
      let strength = params.physics.y * falloff * falloff;
      let postRho = density(post);
      for (var d = 0u; d < 9u; d++) {
        post[d] += strength * (equilibrium(d,postRho,wallVelocity) - post[d]);
      }
    }
  }

  let edgeDistance = max(0.0, max(max(${PADDING}.0 - f32(x), f32(x) - f32(width - ${PADDING}u - 1u)),
                                  max(${PADDING}.0 - f32(y), f32(y) - f32(height - ${PADDING}u - 1u))));
  let edge = edgeDistance / ${PADDING}.0;
  store(cell, cells, post, 0.30*edge*edge);
}
`

const frameShader =
  common +
  `
fn macros(cell: u32, cells: u32) -> vec3f {
  var g: array<f32, 9>;
  for (var d = 0u; d < 9u; d++) { g[d] = source[d*cells + cell]; }
  let rho = density(g);
  return vec3f(momentum(g)/rho, rho);
}
@compute @workgroup_size(${WORKGROUP_SIZE})
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
  let width = params.dimensions.x;
  let height = params.dimensions.y;
  let cells = width*height;
  let visibleWidth = width - ${2 * PADDING}u;
  let visibleHeight = height - ${2 * PADDING}u;
  let size = visibleWidth*visibleHeight;
  let index = id.x;
  if (index >= size) { return; }
  let cell = (index/visibleWidth + ${PADDING}u)*width + index%visibleWidth + ${PADDING}u;
  let m = macros(cell,cells);
  let gaugePressure = (m.z - 1.0)/3.0;
  let referencePressure = ${0.5 * INFLOW * INFLOW};
  let east = macros(cell+1u,cells);
  let west = macros(cell-1u,cells);
  let south = macros(cell+width,cells);
  let north = macros(cell-width,cells);
  destination[index*2u] = m.x;
  destination[index*2u+1u] = m.y;
  destination[size*2u+index] = gaugePressure/referencePressure;
  destination[size*3u+index] = (gaugePressure + 0.5*m.z*dot(m.xy,m.xy))/referencePressure;
  destination[size*4u+index] = 0.5*(south.x - north.x - east.y + west.y)*${OBSTACLE_SIZE / INFLOW};
}
`

class GPUContext {
  failure: string | null = null

  constructor(
    readonly device: GPUDevice,
    readonly layout: GPUBindGroupLayout,
    readonly collision: GPUComputePipeline,
    readonly diagnostics: GPUComputePipeline,
  ) {
    device.lost.then((info) => {
      this.failure = info.message || 'GPU device lost'
    })
    device.addEventListener('uncapturederror', (event) => {
      this.failure = (event as GPUUncapturedErrorEvent).error.message
    })
  }

  static async create(): Promise<GPUContext> {
    if (!navigator.gpu) throw new Error('WebGPU unavailable')
    const adapter = await navigator.gpu.requestAdapter({
      powerPreference: 'high-performance',
    })
    if (!adapter || adapter.info?.isFallbackAdapter)
      throw new Error('Hardware WebGPU unavailable')
    const device = await adapter.requestDevice()
    try {
      const layout = device.createBindGroupLayout({
        entries: [
          {
            binding: 0,
            visibility: GPUShaderStage.COMPUTE,
            buffer: { type: 'read-only-storage' },
          },
          {
            binding: 1,
            visibility: GPUShaderStage.COMPUTE,
            buffer: { type: 'storage' },
          },
          {
            binding: 2,
            visibility: GPUShaderStage.COMPUTE,
            buffer: {
              type: 'uniform',
              hasDynamicOffset: true,
              minBindingSize: PARAM_SIZE,
            },
          },
        ],
      })
      const pipelineLayout = device.createPipelineLayout({
        bindGroupLayouts: [layout],
      })
      const collisionModule = device.createShaderModule({
        code: collideShader,
        label: 'Rowing collision shader',
      })
      const frameModule = device.createShaderModule({
        code: frameShader,
        label: 'Rowing diagnostics shader',
      })
      for (const shaderModule of [collisionModule, frameModule]) {
        const info = await shaderModule.getCompilationInfo()
        const errors = info.messages.filter(
          (message) => message.type === 'error',
        )
        if (errors.length)
          throw new Error(
            errors
              .map(
                (message) =>
                  `${shaderModule.label}:${message.lineNum} ${message.message}`,
              )
              .join('\n'),
          )
      }
      const [collision, diagnostics] = await Promise.all([
        device.createComputePipelineAsync({
          layout: pipelineLayout,
          compute: { module: collisionModule, entryPoint: 'main' },
        }),
        device.createComputePipelineAsync({
          layout: pipelineLayout,
          compute: { module: frameModule, entryPoint: 'main' },
        }),
      ])
      return new GPUContext(device, layout, collision, diagnostics)
    } catch (error) {
      device.destroy()
      throw error
    }
  }
}

let contextPromise: Promise<GPUContext> | null = null

// The simulation populations stay on the GPU. Only a packed observation frame
// is downloaded after a batch; colour maps, tracers and surface rendering reuse
// the existing FlowFrame interface.
export class GPURowingFluid {
  private readonly width: number
  private readonly height = HEIGHT + 2 * PADDING
  private readonly stride: number
  private readonly params: ArrayBuffer
  private readonly paramFloats: Float32Array
  private readonly paramInts: Uint32Array
  private readonly parameterBuffer: GPUBuffer
  private readonly populations: [GPUBuffer, GPUBuffer]
  private readonly result: GPUBuffer
  private readonly readback: GPUBuffer
  private readonly collisionGroups: [GPUBindGroup, GPUBindGroup]
  private readonly frameGroups: [GPUBindGroup, GPUBindGroup]
  private current = 0

  static async create(width: number) {
    contextPromise ??= GPUContext.create()
    const context = await contextPromise
    if (context.failure) throw new Error(context.failure)
    return new GPURowingFluid(context, width)
  }

  private constructor(
    private readonly context: GPUContext,
    private readonly visibleWidth: number,
  ) {
    this.width = visibleWidth + 2 * PADDING
    const { device, layout } = context
    const alignment = device.limits.minUniformBufferOffsetAlignment
    this.stride = Math.ceil(PARAM_SIZE / alignment) * alignment
    this.params = new ArrayBuffer(this.stride * GPU_BATCH_LIMIT)
    this.paramFloats = new Float32Array(this.params)
    this.paramInts = new Uint32Array(this.params)
    this.parameterBuffer = device.createBuffer({
      size: this.params.byteLength,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const populationSize = this.width * this.height * 9 * 4
    const population = () =>
      device.createBuffer({
        size: populationSize,
        usage: GPUBufferUsage.STORAGE,
      })
    this.populations = [population(), population()]
    const frameSize = visibleWidth * HEIGHT * 5 * 4
    this.result = device.createBuffer({
      size: frameSize,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
    })
    this.readback = device.createBuffer({
      size: frameSize,
      usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
    })
    const group = (source: GPUBuffer, destination: GPUBuffer) =>
      device.createBindGroup({
        layout,
        entries: [
          { binding: 0, resource: { buffer: source } },
          { binding: 1, resource: { buffer: destination } },
          {
            binding: 2,
            resource: { buffer: this.parameterBuffer, size: PARAM_SIZE },
          },
        ],
      })
    this.collisionGroups = [
      group(this.populations[0], this.populations[1]),
      group(this.populations[1], this.populations[0]),
    ]
    this.frameGroups = [
      group(this.populations[0], this.result),
      group(this.populations[1], this.result),
    ]
  }

  async advance(
    stroke: RowingStroke,
    fromStep: number,
    count: number,
    viscosity: number,
  ): Promise<FlowFrame> {
    const { device, collision, diagnostics } = this.context
    if (this.context.failure) throw new Error(this.context.failure)
    let windowOffset = stroke.windowOffset(fromStep * stroke.timeStep)
    const tau = 0.5 + 3 * viscosityFromSlider(viscosity)
    for (let i = 0; i < count; i++) {
      const time = (fromStep + i + 1) * stroke.timeStep
      const offset = stroke.windowOffset(time)
      const base = (i * this.stride) / 4
      this.paramInts.set(
        [this.width, this.height, offset - windowOffset, 0],
        base,
      )
      windowOffset = offset
      this.paramFloats[base + 4] = tau
      this.paramFloats[base + 5] = 0
      if (stroke.strokeTime(time) >= stroke.settings.driveDuration) continue
      const { blade } = stroke.pose(time)
      this.paramFloats[base + 5] = blade.engagement
      let left = Infinity,
        right = -Infinity,
        top = Infinity,
        bottom = -Infinity
      for (let j = 0; j < blade.points.length; j++) {
        const { x, y, u, v } = blade.points[j]
        this.paramFloats.set([x, y, u, v], base + 12 + j * 4)
        left = Math.min(left, x)
        right = Math.max(right, x)
        top = Math.min(top, y)
        bottom = Math.max(bottom, y)
      }
      this.paramFloats.set([left - 2, top - 2, right + 2, bottom + 2], base + 8)
    }
    device.queue.writeBuffer(
      this.parameterBuffer,
      0,
      this.params,
      0,
      count * this.stride,
    )
    const encoder = device.createCommandEncoder()
    const pass = encoder.beginComputePass()
    pass.setPipeline(collision)
    const groups = Math.ceil((this.width * this.height) / WORKGROUP_SIZE)
    for (let i = 0; i < count; i++) {
      pass.setBindGroup(0, this.collisionGroups[this.current], [
        i * this.stride,
      ])
      pass.dispatchWorkgroups(groups)
      this.current = 1 - this.current
    }
    pass.setPipeline(diagnostics)
    pass.setBindGroup(0, this.frameGroups[this.current], [
      (count - 1) * this.stride,
    ])
    pass.dispatchWorkgroups(
      Math.ceil((this.visibleWidth * HEIGHT) / WORKGROUP_SIZE),
    )
    pass.end()
    encoder.copyBufferToBuffer(
      this.result,
      0,
      this.readback,
      0,
      this.readback.size,
    )
    device.queue.submit([encoder.finish()])
    await this.readback.mapAsync(GPUMapMode.READ)
    let buffer: ArrayBuffer
    try {
      buffer = this.readback.getMappedRange().slice(0)
    } finally {
      this.readback.unmap()
    }
    if (this.context.failure) throw new Error(this.context.failure)
    const cells = this.visibleWidth * HEIGHT
    return {
      velocity: new Float32Array(buffer, 0, cells * 2),
      staticPressure: new Float32Array(buffer, cells * 2 * 4, cells),
      totalPressure: new Float32Array(buffer, cells * 3 * 4, cells),
      vorticity: new Float32Array(buffer, cells * 4 * 4, cells),
    }
  }

  destroy() {
    for (const buffer of [
      ...this.populations,
      this.parameterBuffer,
      this.result,
      this.readback,
    ])
      buffer.destroy()
  }
}
