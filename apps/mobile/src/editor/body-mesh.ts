const profiles = {
  Arm: [
    [0, 0.035, 0.035, -0.028],
    [0.018, 0.073, 0.07, -0.025],
    [0.056, 0.104, 0.097, -0.02],
    [0.12, 0.116, 0.111, -0.012],
    [0.19, 0.109, 0.102, -0.01],
    [0.24, 0.097, 0.094, -0.008],
    [0.33, 0.101, 0.112, 0],
    [0.41, 0.089, 0.092, 0.009],
    [0.47, 0.078, 0.077, 0.016],
    [0.5, 0.08, 0.081, 0.017],
    [0.57, 0.091, 0.085, 0.023],
    [0.63, 0.093, 0.081, 0.023],
    [0.71, 0.082, 0.073, 0.018],
    [0.83, 0.063, 0.055, 0.008],
    [0.94, 0.053, 0.043, 0],
    [0.98, 0.056, 0.044, 0],
    [1, 0.054, 0.042, 0],
  ],
  Forearm: [
    [0, 0.16, 0.162, 0.01],
    [0.14, 0.182, 0.17, 0.02],
    [0.26, 0.186, 0.162, 0.02],
    [0.42, 0.164, 0.146, 0.012],
    [0.66, 0.126, 0.11, 0],
    [0.88, 0.106, 0.086, -0.008],
    [0.96, 0.112, 0.088, -0.008],
    [1, 0.108, 0.084, -0.008],
  ],
  Thigh: [
    [0, 0.226, 0.232, -0.012],
    [0.1, 0.23, 0.236, -0.01],
    [0.28, 0.218, 0.226, -0.004],
    [0.48, 0.198, 0.204, 0.002],
    [0.68, 0.172, 0.176, 0.004],
    [0.84, 0.148, 0.15, 0.002],
    [0.93, 0.14, 0.146, 0],
    [1, 0.142, 0.15, 0],
  ],
  Calf: [
    [0, 0.121, 0.12, -0.009],
    [0.06, 0.124, 0.13, -0.008],
    [0.12, 0.113, 0.108, -0.014],
    [0.2, 0.119, 0.119, -0.012],
    [0.31, 0.144, 0.142, 0.003],
    [0.38, 0.149, 0.149, 0.011],
    [0.45, 0.142, 0.141, 0.014],
    [0.56, 0.117, 0.117, 0.016],
    [0.68, 0.091, 0.093, 0.012],
    [0.81, 0.074, 0.078, 0.004],
    [0.9, 0.068, 0.071, 0],
    [0.96, 0.077, 0.077, -0.003],
    [1, 0.074, 0.084, -0.006],
  ],
  Torso: [
    [0, 0.116, 0.114, 0],
    [0.065, 0.119, 0.123, 0],
    [0.096, 0.163, 0.147, 0],
    [0.135, 0.286, 0.171, 0],
    [0.17, 0.355, 0.179, 0],
    [0.21, 0.378, 0.19, 0],
    [0.27, 0.365, 0.207, 0],
    [0.34, 0.33, 0.218, 0],
    [0.42, 0.307, 0.209, 0],
    [0.56, 0.279, 0.184, 0],
    [0.69, 0.255, 0.172, 0],
    [0.76, 0.253, 0.176, 0],
    [0.86, 0.277, 0.193, 0],
    [0.94, 0.302, 0.208, 0],
    [1, 0.307, 0.21, 0],
  ],
  Neck: [
    [0, 0.226, 0.25, 0],
    [0.1, 0.214, 0.236, 0],
    [0.32, 0.204, 0.216, 0],
    [0.54, 0.208, 0.214, 0],
    [0.7, 0.228, 0.222, 0],
    [0.82, 0.268, 0.232, 0],
    [0.92, 0.33, 0.242, 0],
    [1, 0.384, 0.246, 0],
  ],
} as const

export type Body = keyof typeof profiles
export const bodies = [
  'Arm',
  'Forearm',
  'Thigh',
  'Calf',
  'Torso',
  'Neck',
] as const
export const profile = (body: Body) => profiles[body]

export function girth(body: Body) {
  const rows = profiles[body]
  return rows.slice(1).reduce((sum, [v, rx, rz], i) => {
    const [top, x, z] = rows[i]!
    return sum + ((v - top) * Math.PI * (rx + rz + x + z)) / 2
  }, 0)
}
const slices = 48
const stride = slices + 1
const tau = 2 * Math.PI

export function surface(body: Body, around = 0) {
  const rings = profiles[body]
  const radians = (around * Math.PI) / 180
  const circle = Array.from({ length: stride }, (_, i) => {
    const u = i / slices - 0.5
    return {
      u,
      sin: Math.sin(u * tau + radians),
      cos: Math.cos(u * tau + radians),
    }
  })
  return rings.flatMap(([v, rx, rz, offset], row) => {
    const before = rings[Math.max(0, row - 1)]!
    const after = rings[Math.min(rings.length - 1, row + 1)]!
    return circle.map(({ u, sin, cos }) => {
      const nx = sin / rx
      const nz = cos / rz
      const ny =
        -(
          nx * ((after[1] - before[1]) * sin + after[3] - before[3]) +
          nz * (after[2] - before[2]) * cos
        ) /
        (after[0] - before[0])
      const length = Math.hypot(nx, ny, nz)
      return {
        x: offset + rx * sin,
        z: rz * cos,
        u,
        v,
        nx: nx / length,
        ny: ny / length,
        nz: nz / length,
      }
    })
  })
}

type Surface = ReturnType<typeof surface>
type Size = { width: number; height: number }
export function coordinates(
  points: Surface,
  image: Size,
  coverage: number,
  height: number,
  position: number
) {
  return points.map(({ u, v }) => ({
    x: image.width * (0.5 + u / coverage),
    y: image.height * (0.5 + (v - position) / height),
  }))
}

const complexions = [
  [250, 216, 192],
  [235, 187, 150],
  [206, 150, 110],
  [166, 110, 74],
  [118, 74, 48],
  [72, 45, 32],
] as const
export const tones = complexions.map((_, i) => i / (complexions.length - 1))
export function skin(tone: number) {
  const at = Math.max(0, Math.min(1, tone)) * (complexions.length - 1)
  const from = complexions[Math.floor(at)]!
  const to = complexions[Math.ceil(at)]!
  return from.map((c, i) => c + (to[i]! - c) * (at % 1))
}

export const hex = (rgb: readonly number[]) =>
  '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')

export function shades(tone: number) {
  const base = skin(tone)
  return Array.from({ length: 64 }, (_, i) => {
    const intensity = 0.46 + (0.66 * i) / 63
    return hex(base.map((c) => Math.min(255, c * intensity)))
  })
}

export function project(
  points: Surface,
  view: Size,
  angle: number,
  ramp: string[]
) {
  const radians = (angle * Math.PI) / 180
  const sin = Math.sin(radians),
    cos = Math.cos(radians)
  const scale = 0.92 * Math.min(view.height, view.width / 0.79)
  const colors: string[] = []
  const indices: number[] = []
  const vertices = points.map(({ x, z, v, nx, ny, nz }) => {
    const light =
      -0.42 * (nx * cos + nz * sin) - 0.36 * ny + 0.83 * (nz * cos - nx * sin)
    colors.push(ramp[Math.round(63 * Math.max(0, Math.min(1, light)))]!)
    return {
      x: view.width / 2 + scale * (x * cos + z * sin),
      y: view.height / 2 + scale * (v - 0.5),
    }
  })
  for (let i = stride; i < vertices.length; i++) {
    if (i % stride === 0) continue
    const top = i - stride
    if (vertices[top]!.x > vertices[top - 1]!.x)
      indices.push(top - 1, top, i - 1)
    if (vertices[i]!.x > vertices[i - 1]!.x) indices.push(i - 1, top, i)
  }
  return { vertices, indices, colors }
}
