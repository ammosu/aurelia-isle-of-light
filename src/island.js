import * as THREE from 'three'
import { tagScenery } from './visibility.js'

const { sin, cos, sqrt, floor, hypot, min, max, PI } = Math
const TAU = 2 * PI
const clamp = (v) => min(1, max(0, v))
const mix = (a, b, t) => a + t * (b - a)
function ease(t) {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}
function hash(x, z) {
  let n = Math.imul(x, 1597334677) ^ Math.imul(z, 3812015801)
  n = Math.imul(n ^ (n >>> 16), 2246822519)
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296
}
function noise(x, z) {
  const a = floor(x),
    b = floor(z),
    u = ease(x - a),
    v = ease(z - b)
  return mix(mix(hash(a, b), hash(a + 1, b), u), mix(hash(a, b + 1), hash(a + 1, b + 1), u), v) * 2 - 1
}

// A warped coastline cut by a deep west-facing inlet. Vary the profile
// between cliff and beach independently of the shape of the waterline.
function surface(x, z) {
  const crag = 7 * noise(x * 0.08, z * 0.08) + 2.7 * noise(x * 0.18, z * 0.18) + noise(x * 0.48, z * 0.48)
  const sea = 93 - hypot(x * 0.98, z) + 15 * noise(x * 0.032 + 3, z * 0.032) + crag
  const bay = (hypot((x + 62) / 66, (z - 5) / 35) - 1) * 42 + crag * 0.6
  const d = min(sea, bay)
  if (d < -12) return -7
  const hill = (a, b, w, h) => Math.exp(-((x - a) ** 2 / (w * w) + (z - b) ** 2 / (h * h)))
  const headland = hill(24, -21, 22, 24)
  const lookout = hill(7, 54, 24, 14)
  const coast = clamp(
    0.4 +
      0.8 * noise(x * 0.023 - 1, z * 0.023 + 8) +
      headland * 1.7 -
      hill(-45, 56, 24, 15) -
      hill(74, 18, 17, 32)
  )
  const base =
    5 +
    12 * headland +
    8 * lookout +
    16 * hill(29, -56, 34, 19) +
    8 * hill(59, 45, 18, 27) +
    11 * hill(-41, -56, 18, 23) +
    6 * hill(-17, 62, 18, 18) +
    3 * noise(x * 0.055, z * 0.055) +
    1.1 * noise(x * 0.11, z * 0.11) +
    crag * 0.09
  const sand = d * 0.19 + max(0, d - 7) * 0.43
  const rock = base * ease((d + 2) / 12) + min(d, 0) * 0.67
  let y = mix(min(base, sand), rock, coast) + 0.11 * noise(x * 0.64, z * 0.64)
  y *= 1 - 0.58 * hill(-20, -48, 14, 23)
  y = mix(y, 18, ease((14 - hypot(x - 26, z + 19)) / 7))
  y = mix(y, 11.7 + 0.065 * (z - 49), ease((10 - hypot(x - 8, z - 49)) / 8))
  return max(y, -7)
}

const HALF = 120,
  STEP = 0.8,
  N = (HALF * 2) / STEP + 1
const heights = new Float32Array(N * N)
for (let i = 0; i < N * N; i++) heights[i] = surface((i % N) * STEP - HALF, floor(i / N) * STEP - HALF)

// Sample exactly the same two triangles that are sent to the GPU.
export function height(x, z) {
  x = (x + HALF) / STEP
  z = (z + HALF) / STEP
  if (x < 0 || z < 0 || x >= N - 1 || z >= N - 1) return -7
  const i = floor(x) + N * floor(z),
    a = x % 1,
    b = z % 1
  return a + b < 1
    ? heights[i] * (1 - a - b) + heights[i + 1] * a + heights[i + N] * b
    : heights[i + N + 1] * (a + b - 1) + heights[i + 1] * (1 - b) + heights[i + N] * (1 - a)
}

// Bake the distance to each footpath once. This also lets scattered objects
// follow precisely the same route as the color on the terrain.
export const trails = [
  [
    [-47, 56],
    [-38, 60],
    [-26, 60],
    [-13, 54],
    [-5, 53],
    [3, 49],
    [8, 49],
    [10, 43],
    [10, 38],
    [11, 33],
    [16, 26],
    [17, 20],
    [12, 11],
    [12, 3],
    [19, 2],
    [30, 0],
    [35, -7],
    [32, -16],
    [26, -19]
  ],
  [
    [17, 20],
    [24, 25],
    [34, 24],
    [42, 28],
    [53, 24],
    [61, 24],
    [68, 16],
    [63, 6],
    [65, -5],
    [56, -20],
    [55, -33],
    [45, -42],
    [31, -50],
    [16, -52],
    [0, -48],
    [-16, -55],
    [-27, -51],
    [-36, -50]
  ],
  [
    [0, -48],
    [7, -38],
    [15, -36],
    [24, -31],
    [26, -19]
  ],
  [
    [26, -19],
    [37, -23],
    [46, -20],
    [56, -20]
  ]
]
const clearings = [
  [8, 49, 5],
  [26, -19, 7.4],
  [10, 38, 3],
  [-47, 56, 3],
  [0, -48, 3],
  [31, -50, 3],
  [68, 16, 3],
  [42, 28, 3],
  [12, 3, 3],
  [56, -20, 3],
  [-36, -50, 3],
  [-13, 54, 3],
  [17, 20, 3]
]

// Small terraces give each sun shard a gentle landing, with a blended
// shoulder so the surrounding slopes stay continuous and climbable.
for (const [x, z] of clearings.slice(2, 9)) {
  const h = height(x, z),
    col = floor((x + HALF) / STEP),
    row = floor((z + HALF) / STEP)
  for (let i = col - 6; i <= col + 6; i++)
    for (let j = row - 6; j <= row + 6; j++) {
      const d = hypot(i * STEP - HALF - x, j * STEP - HALF - z)
      heights[i + j * N] = mix(heights[i + j * N], h, 0.9 * ease((4.7 - d) / 3.35))
    }
}
const trailMap = new Float32Array(N * N).fill(8)
function bakeTrails() {
  for (const waypoints of trails) {
    const curve = new THREE.CatmullRomCurve3(waypoints.map(([x, z]) => new THREE.Vector3(x, 0, z)))
    for (const { x, z } of curve.getPoints(waypoints.length * 45)) {
      const u = (x + HALF) / STEP,
        v = (z + HALF) / STEP
      for (let j = floor(v) - 7; j <= v + 7; j++)
        for (let i = floor(u) - 7; i <= u + 7; i++) {
          const d = (u - i) ** 2 + (v - j) ** 2
          const k = i + j * N
          if (d * STEP * STEP < trailMap[k] ** 2) trailMap[k] = sqrt(d) * STEP
        }
    }
  }
}
function path(x, z) {
  const u = (x + HALF) / STEP,
    v = (z + HALF) / STEP,
    i = floor(u) + floor(v) * N
  return (
    mix(mix(trailMap[i], trailMap[i + 1], u % 1), mix(trailMap[i + N], trailMap[i + N + 1], u % 1), v % 1) +
    0.24 * noise(x * 0.74, z * 0.74) +
    0.22 * noise(x * 0.18, z * 0.18)
  )
}
const cleared = (x, z, r = 0) =>
  path(x, z) < r + 1.35 || clearings.some(([a, b, d]) => (a - x) ** 2 + (b - z) ** 2 < (d + r) ** 2)

const meadow = new THREE.Color(0x689445)
const ochre = new THREE.Color(0xc8b44d)
const lush = new THREE.Color(0x25695c)
const rock = new THREE.Color(0x706870)
const sand = new THREE.Color(0xfbd391)
const shore = new THREE.Color(0xae8470)
const dirt = new THREE.Color(0xdca874)
function meadowTint(x, z) {
  return (
    noise(x * 0.087, z * 0.087) * 0.69 + noise(x * 0.275, z * 0.275) * 0.34 + noise(x * 0.94, z * 0.94) * 0.16
  )
}
function grassColor(col, shade) {
  return col.copy(meadow).lerp(shade > 0 ? ochre : lush, clamp(Math.abs(shade)))
}
// Coarse, view-independent ambient occlusion for exposed roots, boulders
// and hollows. Applied to terrain and vegetation so the colors stay in sync.
const occlusion = new Float32Array(N * N)
function bakeOcclusion(obstacles, treeCount) {
  occlusion.fill(1)
  for (let i = N * 5; i < N * (N - 5); i++) {
    const hollow =
      (heights[i - 5] + heights[i + 5] + heights[i + N * 5] + heights[i - N * 5]) * 0.25 - heights[i]
    occlusion[i] = 1 - 0.38 * clamp(hollow * 0.67)
  }
  for (let i = 0; i < obstacles.length; i++) {
    const { x, z, r } = obstacles[i],
      tree = i < treeCount
    const w = (tree ? r * 12 + 1 : r * 2.1 + 0.35) / STEP
    const u = (x + HALF) / STEP,
      v = (z + HALF) / STEP
    for (let a = floor(u - w); a <= u + w; a++)
      for (let b = floor(v - w); b <= v + w; b++) {
        const dist = hypot(a - u, b - v) / w
        const shadow = tree ? 0.44 * ease(1 - dist) + 0.45 * ease(1 - dist * 3) : 0.82 * ease(1 - dist * 0.96)
        occlusion[a + b * N] = max(0.16, occlusion[a + b * N] * (1 - shadow))
      }
  }
}
function occlude(x, z) {
  return occlusion[Math.round((x + HALF) / STEP) + N * Math.round((z + HALF) / STEP)]
}
function groundMesh(scene) {
  const geometry = new THREE.PlaneGeometry(HALF * 2, HALF * 2, N - 1, N - 1)
  geometry.rotateX(-PI / 2)
  const positions = geometry.attributes.position
  for (let i = 0; i < positions.count; i++) positions.setY(i, heights[i])
  geometry.computeVertexNormals()
  const indices = []
  for (let i = 0; i < geometry.index.count; i += 3) {
    const a = geometry.index.array[i],
      b = geometry.index.array[i + 1],
      c = geometry.index.array[i + 2]
    if (max(heights[a], heights[b], heights[c]) > -6.8) indices.push(a, b, c)
  }
  geometry.setIndex(indices)
  const colors = new Float32Array(N * N * 3),
    col = new THREE.Color()
  for (let i = 0; i < N * N; i++) {
    const x = (i % N) * STEP - HALF,
      z = floor(i / N) * STEP - HALF,
      y = heights[i]
    const up = geometry.attributes.normal.getY(i)
    const patch = meadowTint(x, z),
      grain = noise(x * 0.81, z * 0.81)
    grassColor(col, patch + 0.04).multiplyScalar(0.88)
    col.lerp(sand, ease((2.35 - y) * 0.92 + 0.29 * patch))
    col.lerp(shore, ease((0.68 - y) * 1.8 + grain * 0.19))
    col.lerp(rock, ease((0.9 - up) * 4 + 0.35 * grain + 0.22 * patch))
    if (y > 0) col.lerp(dirt, ease((1.58 - path(x, z)) * 0.95) * (0.88 + 0.11 * grain))
    const shade = occlusion[i]
    col.r *= shade
    col.g *= 0.11 + 0.89 * shade
    col.b *= 0.35 + 0.65 * shade
    col.multiplyScalar(1 + 0.15 * grain + 0.13 * patch).toArray(colors, 3 * i)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  // Fine wind-streaked ground detail, generated in linear light.
  const tile = new Uint8Array(256 * 256 * 4)
  for (let j = 0; j < 256; j++)
    for (let i = 0; i < 256; i++) {
      const k = (i + j * 256) * 4
      const v =
        217 + 36 * noise(i * 0.07, j * 0.17) + 25 * noise(i * 0.32, j * 0.44) + 36 * (hash(i, j) - 0.5)
      tile[k] = tile[k + 1] = tile[k + 2] = min(v, 255)
      tile[k + 3] = 255
    }
  const map = new THREE.DataTexture(tile, 256, 256)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(32, 32)
  map.needsUpdate = true
  const ground = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, map }))
  ground.receiveShadow = true
  ground.name = 'West Inlet'
  scene.add(ground)
}

let seed = 13497
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
const between = (a, b) => mix(a, b, random())

// Bake branches, leaves and stones into indexed meshes. Each ring can
// change its profile and color independently, giving uneven silhouettes.
class Batch {
  positions = []
  colors = []
  triangles = []
  vertex(x, y, z, c, shade = 1) {
    this.positions.push(x, y, z)
    this.colors.push(c.r * shade, c.g * shade, c.b * shade)
    return this.positions.length / 3 - 1
  }
  join(a, b, n) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.triangles.push(a + i, b + i, a + j, a + j, b + i, b + j)
    }
  }
  mesh(scene, name, shadows = true) {
    if (!this.positions.length) return
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3))
    geo.setIndex(this.triangles)
    geo.computeVertexNormals()
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.name = name
    mesh.castShadow = shadows
    mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }
  branch(x, y, z, s, points, col, n = 5) {
    let prev
    const phase = random() * TAU
    for (const [u, v, w, r] of points) {
      const start = this.positions.length / 3
      for (let i = 0; i < n; i++) {
        const a = phase + (TAU * i) / n
        this.vertex(x + s * (u + r * cos(a)), y + s * v, z + s * (w + r * sin(a)), col, between(0.65, 1.2))
      }
      if (prev !== undefined) this.join(prev, start, n)
      prev = start
    }
  }
  crown(x, y, z, rx, ry, rz, col, n = 8) {
    const phase = random() * TAU
    const base = this.vertex(x, y - ry, z, col, 0.33)
    for (let row = 0; row < 2; row++) {
      for (let i = 0; i < n; i++) {
        const rad = between(0.82, 1.2) * (row ? 0.7 : 1)
        const a = phase + (TAU * (i + row * 0.39)) / n
        const h = between(-0.26, 0.26) + (row ? 0.53 : -0.23)
        this.vertex(
          x + rx * cos(a) * rad,
          y + ry * h,
          z + rz * sin(a) * rad,
          col,
          (row ? 1.26 : 0.69) * between(0.67, 1.28)
        )
      }
    }
    this.join(base + 1, base + 1 + n, n)
    const top = this.vertex(x, y + ry, z, col, 1.55)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.triangles.push(base, base + 1 + i, base + 1 + j, top, base + n + 1 + j, base + n + 1 + i)
    }
  }
}

function forest(scene, obstacles) {
  const wood = new Batch(),
    foliage = new Batch()
  const trunks = [],
    crowns = []
  function tag(x, y, z, h) {
    trunks.push([wood.positions.length / 3, x, y, z, h])
    crowns.push([foliage.positions.length / 3, x, y, z, h])
  }
  const bark = new THREE.Color(0x694133)
  const seaPine = new THREE.Color(0x296453),
    olive = new THREE.Color(0x8aa442)
  function pine(x, z, h, hero = false) {
    const y = height(x, z)
    const col = seaPine.clone().lerp(olive, random() * 0.7)
    const lean = hero ? 0.52 : between(-0.15, 0.2)
    const sweep = between(-0.1, 0.1)
    const p = [0, -0.14, 0, 0.061],
      knee = hero ? [0.022, 0.28, sweep * 0.3, 0.046] : [lean * 0.1, 0.22, sweep * 0.3, 0.041],
      crook = [lean * 0.73, 0.46, sweep * 0.8, 0.032],
      bend = [lean, 0.63, sweep, 0.022],
      tip = [lean * 0.8, 0.82, sweep * 1.4, 0.015]
    const trunk = hero
      ? [
          p,
          [0, 0.065, 0, 0.056],
          [-0.018, 0.164, 0.006, 0.044],
          knee,
          [0.074, 0.39, 0.012, 0.035],
          crook,
          bend,
          tip
        ]
      : [p, [0, 0.065, 0, 0.048], knee, crook, bend, tip]
    wood.branch(x, y, z, h, trunk, bark, hero ? 10 : 6)
    if (hero) {
      const state = seed
      wood.branch(
        x,
        y,
        z,
        h,
        [
          knee,
          [-0.014, 0.375, 0.007, 0.028],
          [-0.025, 0.46, 0.002, 0.019],
          [0.047, 0.58, -0.04, 0.015],
          [0.18, 0.62, -0.06, 0.01]
        ],
        bark,
        8
      )
      wood.branch(
        x,
        y,
        z,
        h,
        [
          [-0.015, 0.418, 0, 0.02],
          [-0.083, 0.45, -0.025, 0.013],
          [-0.092, 0.51, -0.03, 0.006]
        ],
        bark,
        5
      )
      for (let i = 0; i < 4; i++) {
        const a = (TAU * i) / 4 + 0.4
        foliage.crown(
          x - 0.46 + 0.55 * cos(a),
          y + 4.6 + between(-0.34, 0.17),
          z - 0.21 + 0.38 * sin(a),
          0.67,
          0.44,
          0.58,
          col,
          8
        )
      }
      seed = state
    }
    obstacles.push({ x, z, r: h * 0.043, top: y + h })
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + random()
      wood.branch(
        x,
        y,
        z,
        h,
        [
          [0.125 * cos(a), -0.067, 0.125 * sin(a), 0.029],
          [0.063 * cos(a), 0.061, 0.063 * sin(a), 0.024],
          [0, 0.17, 0, 0.015]
        ],
        bark,
        4
      )
    }
    const branches = hero ? 10 : 6
    const phase = random() * TAU
    for (let i = 0; i < branches; i++) {
      const a = phase + i * 2.4,
        f = i / (branches - 1),
        start = f < 0.4 ? crook : f < 0.69 ? bend : tip
      const span = (0.31 * (1 - f) + 0.04) * between(0.72, 1.22)
      const u = start[0] + span * cos(a) + 0.055,
        w = start[2] + span * sin(a)
      const v = 0.56 + 0.39 * f + between(-0.03, 0.03)
      const fork = [mix(start[0], u, 0.48), start[1] + 0.048, mix(start[2], w, 0.55), 0.015]
      wood.branch(
        x,
        y,
        z,
        h,
        [[...start.slice(0, 3), 0.023], fork, [u - 0.04, v - 0.07, w, 0.009], [u, v, w, 0.005]],
        bark,
        hero ? 6 : 4
      )
      const r = h * between(0.158, 0.236)
      const cx = x + u * h,
        cy = y + v * h,
        cz = z + w * h
      const tint = col.clone().multiplyScalar(0.72 + 0.44 * f)
      foliage.crown(cx, cy, cz, r * 1.12, r * 0.46, r, tint, hero ? 13 : 8)
      const count = hero ? 12 : 3
      for (let j = 0; j < count; j++) {
        const angle = (TAU * j) / count + random() * 0.8
        const size = r * between(0.29, 0.6)
        const bx = cx + cos(angle) * r * 0.86,
          bz = cz + sin(angle) * r * 0.75
        const by = cy + between(-0.21, 0.25) * r
        foliage.crown(bx, by, bz, size, size * 0.58, size * 0.9, tint, hero ? 7 : 5)
        if (hero || j === 0)
          wood.branch(
            x,
            y,
            z,
            h,
            [fork, [u, v - 0.07, w, 0.007], [(bx - x) / h, (by - y) / h, (bz - z) / h, 0.004]],
            bark,
            3
          )
      }
    }
    tag(x, y, z, h)
  }
  function cypress(x, z, h) {
    const y = height(x, z),
      col = seaPine
        .clone()
        .lerp(olive, random() * 0.4)
        .multiplyScalar(0.75)
    obstacles.push({ x, z, r: h * 0.034, top: y + h })
    wood.branch(
      x,
      y,
      z,
      h,
      [
        [0, -0.07, 0, 0.041],
        [0, 0.26, 0, 0.02],
        [0.024, 0.8, 0, 0.01]
      ],
      bark
    )
    for (let j = 0; j < 3; j++) {
      const r = between(0.08, 0.135) * h * (1 - j * 0.16)
      foliage.crown(x + h * 0.02 * j, y + h * (0.33 + j * 0.204), z, r, h * 0.29, r, col, 8)
      // Layer short spires into tapered Mediterranean cypresses.
      const state = seed
      for (let k = 0; k < 3; k++) {
        const a = (TAU * k) / 3 + j * 2.39,
          d = r * 0.72,
          w = r * between(0.36, 0.65)
        foliage.crown(
          x + h * 0.02 * j + cos(a) * d,
          y + h * (0.29 + j * 0.185 + 0.048 * k),
          z + sin(a) * d,
          w,
          h * between(0.105, 0.2),
          w,
          col.clone().lerp(olive, between(0.04, 0.22)),
          5
        )
      }
      seed = state
    }
    tag(x, y, z, h)
  }
  pine(11.93, 47, 8.8, true)
  pine(-7, 48, 6.2)
  pine(17, 31, 4.8)
  pine(21, 28, 3.4)
  pine(9, -17, 4.9)
  pine(6, -18, 3.8)
  pine(36.25, -12, 5.8)
  for (let i = 0; i < 670; i++) {
    const x = between(-93, 93),
      z = between(-90, 90),
      y = height(x, z)
    if (y < 2.8 || cleared(x, z, 1.2) || noise(x * 0.093, z * 0.093) < 0.09) continue
    if (z < 54 && z > -42 && x < 25 && x > -35) continue
    if (z < 55 && z > 22 && x > -18 && x < 30) continue
    if (x > -30 && x < 0 && z < -35) continue
    if (obstacles.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < 10)) continue
    if (absSlope(x, z) > 0.55) continue
    if (random() < 0.47) pine(x, z, between(3.5, 8))
    else cypress(x, z, between(4, 9))
  }
  tagScenery(wood.mesh(scene, 'Corkscrew pines'), trunks)
  tagScenery(foliage.mesh(scene, 'Pine crowns'), crowns)
}
function absSlope(x, z) {
  return hypot(height(x + 0.5, z) - height(x - 0.5, z), height(x, z + 0.5) - height(x, z - 0.5))
}

// Use the same shoreline, painted trail and meadow boundaries for footsteps.
export function footing({ x, y, z }) {
  if (y < 0) return 'water'
  if (y - height(x, z) > 0.17) return 'stone'
  if (y < 1.3) return 'sand'
  if (path(x, z) < 1.4) return 'trail'
  return absSlope(x, z) > 0.72 ? 'stone' : 'grass'
}

function cliffs(scene, obstacles) {
  const crags = new Batch(),
    gravel = new Batch()
  const violet = new THREE.Color(0x524f63),
    shale = new THREE.Color(0xa58e7b)
  const lichen = new THREE.Color(0x898a51)
  function spire(x, y, z, r, h, moss = false, shelf = false) {
    const n = r < 0.5 ? 5 : 7
    const base = crags.positions.length / 3
    const col = violet.clone().lerp(shale, 0.08 + random() * (shelf ? 0.51 : 0.72))
    const cap = moss ? col.clone().lerp(lichen, 0.72) : col
    const phase = random() * TAU,
      aspect = between(0.65, 1)
    const tilt = between(0.06, 0.22)
    const layers = shelf ? [1.62, 1.35, 1.08, 0.68] : [1.29, 1.02, 0.77, 0.52]
    const relief = [-0.52, 0.23, 0.8, 1]
    const shade = [0.19, 0.5, 0.96, 1.24]
    for (let j = 0; j < 4; j++) {
      const start = base + j * n
      for (let i = 0; i < n; i++) {
        const a = phase + (TAU * i) / n + 0.21 * j,
          radius = r * layers[j] * between(0.85, 1.14)
        const v = relief[j] + between(-0.12, 0.12) + tilt * cos(a)
        const px = x + cos(a) * radius + r * 0.26 * v,
          pz = z + sin(a) * radius * aspect + (shelf ? (1 - v) * 1.42 : 0)
        crags.vertex(
          px,
          j === 0 ? min(y + h * v, height(px, pz) - 0.7) : y + h * v,
          pz,
          j === 3 ? cap : col,
          shade[j] * between(0.86, 1.16)
        )
      }
      if (j > 0) crags.join(start - n, start, n)
    }
    const top = crags.vertex(x + r * 0.26, y + h, z, cap, 1.25)
    for (let i = 0; i < n; i++) crags.triangles.push(top, base + 3 * n + ((i + 1) % n), base + 3 * n + i)
    if (h + y > height(x, z) + 0.36)
      obstacles.push({ x, z, r: r * 0.9, top: y + h, occlusionHeight: y + h * 1.13, ledge: true })
  }
  // Broken rock columns below the lighthouse, with talus sloping into the sea.
  for (let i = 0; i < 17; i++) {
    const a = PI * 0.44 + i * 0.093
    const x = 9 + cos(a) * 10,
      z = -17 + sin(a) * 9.5
    const y = height(x, z)
    spire(x, y - 2.7, z, between(1.7, 3.2), between(2.9, 6.1), y > 4)
    spire(x - 1, y - 3, z + 2, between(0.58, 1.76), between(2.2, 5.7))
  }
  for (const [x, z, y, r] of [
    [-23, 10, 4.9, 3.1],
    [-19, 8, 2, 1.6],
    [-21, 13, 2.3, 2.2],
    [-47, -12, 6.4, 4],
    [-44, -10, 1.8, 2.1],
    [-13, 24, 1.4, 1.2],
    [-15, 23, 0.9, 0.7],
    [85, 51, 7, 3],
    [81, 48, 4, 4],
    [89, 49, 3, 2],
    [18, -101, 6, 4],
    [14, -102, 8, 3.6]
  ]) {
    spire(x, -4, z, r, y + 4, y > 3)
  }
  // Leave shoulder room at the switchback above Gull Point, the saddle
  // below Dawn Peak and the takeoff from North Pass. Shift talus sideways
  // after sampling so these clearings don't re-seed the rest of the island.
  const gaps = [
    [17, 6.5, 1.4, 3],
    [43.5, -26.5, 1.25, -2],
    [-3.25, -43.5, 0.85, -1]
  ]
  for (let i = 0; i < 2100; i++) {
    const x = between(-98, 98),
      z = between(-98, 98),
      y = height(x, z)
    if (y < -1.4 || cleared(x, z, 0.75) || hypot(x - 24, z + 15) < 5.7) continue
    const steep = absSlope(x, z) > 0.56
    if (!steep && y > 1.3 && random() < 0.91) continue
    const r = steep ? between(0.6, 1.7) : between(0.21, 1.06)
    const h = r * between(0.5, steep ? 1.43 : 0.95)
    if (y + h > 0) {
      const gap = gaps.find(([u, v, radius]) => hypot(x - u, z - v) < radius)
      const place = gap ? x + gap[3] : x
      spire(place, height(place, z) - 0.19 * r, z, r, h, y > 2.4 && random() > 0.5)
    }
  }
  for (let i = 0; i < 2200; i++) {
    const x = between(-96, 96),
      z = between(-96, 96),
      y = height(x, z)
    if (y < -0.22 || random() > 0.45) continue
    const c = violet.clone().lerp(shale, random())
    for (let j = 0; j < 3; j++) {
      const u = x + random(),
        v = z + random(),
        r = between(0.06, 0.24)
      gravel.crown(u, height(u, v), v, r, r * 0.61, r * 0.75, c, 4)
    }
  }
  // Dipping strata under the beacon bring the headland down to the inlet.
  // Keep this local composition independent of the meadow distribution.
  const state = seed
  for (const [x, z, w, h] of [
    [15, -10, 1.7, 1.1],
    [17, -8, 1.64, 1.3],
    [18, -9, 1.8, 1.4],
    [19, -10, 2.3, 1.65],
    [19.8, -7, 1.55, 1.4],
    [21, -7.4, 1.64, 0.9],
    [23, -7.6, 1.75, 0.67],
    [20, -5, 1.5, 1.2],
    [15, -6, 2.1, 1.12],
    [17, -5, 1.2, 0.84],
    [14, -8, 1.65, 1.3],
    [10, -5.5, 1.48, 1.31],
    [9, -4, 1.25, 0.81],
    [7, -3, 1.4, 1.02],
    [4, -5, 2.1, 1.8]
  ]) {
    spire(x, height(x, z) - 2.8, z, w, h + 2.8, random() < 0.68, true)
  }
  seed = state
  crags.mesh(scene, 'Columnar basalt')
  gravel.mesh(scene, 'groundcover stones', false)
}

// Broad thickets of salt-tolerant herbs sit at the edge of dunes and
// along rocky shoulders. They are soft enough to run straight through.
function shrubs(scene) {
  const bank = new Batch()
  const juniper = new THREE.Color(0x287464),
    sage = new THREE.Color(0x92b150)
  const state = seed
  function thicket(x, z, r) {
    const y = height(x, z)
    if (y < 1 || y > 20 || cleared(x, z, r * 0.52) || absSlope(x, z) > 1.27) return
    const c = juniper.clone().lerp(sage, between(0.12, 0.87)).multiplyScalar(occlude(x, z))
    const n = floor(between(3, 6))
    for (let i = 0; i < n; i++) {
      const a = i * 2.4,
        u = x + cos(a) * 0.63 * r,
        v = z + sin(a) * 0.46 * r
      const s = r * between(0.36, 0.86),
        h = s * between(0.61, 1.08)
      const tint = c.clone().multiplyScalar(between(0.72, 1.36))
      bank.crown(u, height(u, v) + h * 0.34, v, s, h, s * 0.85, tint, 5)
    }
    const a = Math.round((x + HALF) / STEP),
      b = Math.round((z + HALF) / STEP)
    for (let u = a - 2; u <= a + 2; u++)
      for (let v = b - 2; v <= b + 2; v++) {
        const d = hypot(u * STEP - x - HALF, v * STEP - z - HALF)
        occlusion[u + v * N] *= 1 - 0.52 * ease(1 - d / (r * 1.68))
      }
  }
  for (let i = 0; i < 1030; i++) {
    const x = between(-92, 92),
      z = between(-90, 91)
    if (meadowTint(x, z) > 0.06 || (x < 18 && x > -2 && z > 33 && z < 56)) continue
    thicket(x, z, between(0.43, 1.15))
  }
  for (const [x, z, r] of [
    [11.1, 46.6, 0.66],
    [14, 40, 1.36],
    [15, 35, 0.8],
    [7, 34, 1.12],
    [25, -9, 1.45],
    [23, -10, 1.08],
    [26, -6, 1.15],
    [28, -7, 1.33],
    [20, -12, 1.42],
    [13, -13, 1.22],
    [8, -11, 0.95],
    [24, -8, 1.24],
    [-17, -31, 1.2],
    [-12, -30, 1.32]
  ])
    thicket(x, z, r)
  bank.mesh(scene, 'groundcover juniper', false)
  seed = state
}

function wildflowers(scene, time, player) {
  const blooms = ['#ff5523', '#fff9cb', '#9772f8', '#ffbd27'].map((c) => new THREE.Color(c))
  const stem = new THREE.Color(0x6b913a),
    base = new THREE.Color(0x275c43)
  const where = blooms.map(() => [])
  function patch(x, z, type, n, r) {
    for (let i = 0; i < n; i++) {
      const a = random() * TAU,
        d = random() * r,
        u = x + cos(a) * d,
        v = z + sin(a) * d
      const y = height(u, v)
      if (y < 1.7 || path(u, v) < 0.95 || absSlope(u, v) > 0.8) continue
      where[type].push([u, y, v])
    }
  }
  for (let i = 0; i < 1050; i++) {
    const x = between(-89, 89),
      z = between(-86, 89)
    if (height(x, z) < 1.5 || meadowTint(x, z) < -0.27) continue
    patch(x, z, floor(random() * 4), floor(between(5, 14)), between(0.7, 2.8))
  }
  for (const [x, z, type] of [
    [5.7, 51.2, 0],
    [6.5, 50, 1],
    [8.8, 51.3, 2],
    [10, 49.5, 0],
    [10.7, 48.5, 1],
    [6.9, 46.7, 3],
    [4.7, 47, 1],
    [11, 46.8, 2],
    [4, 50.4, 2],
    [11, 51.1, 3],
    [9, 40.2, 0],
    [11.7, 40, 1],
    [15, 34, 2]
  ])
    patch(x, z, type, 18, 1.2)
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = time
    shader.vertexShader =
      'uniform float windTime;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      vec2 anchor = instanceMatrix[3].xz;
      float w = dot(anchor,vec2(.81,.46)) - windTime*1.8;
      float gust = sin(w)*.15 + sin(w*.58 + anchor.y*.52 + sin(w))*.16;
      vec4 mvPosition = instanceMatrix*vec4(transformed,1.);
      mvPosition.xz += vec2(.17+gust,.04+gust*.48) * position.y * position.y;
      mvPosition = modelViewMatrix * mvPosition;
      gl_Position = projectionMatrix * mvPosition;
    `
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `
    )
  }
  const temp = new THREE.Object3D(),
    beds = []
  for (let t = 0; t < 4; t++) {
    const data = new Batch(),
      c = blooms[t]
    const y = [0.5, 0.46, 0.67, 0.48][t]
    const r = [0.085, 0.066, 0.052, 0.065][t]
    const petals = t === 2 ? 8 : 6
    const v = (x, y, z, c, b) => data.vertex(x, y, z, c, b)
    data.triangles.push(
      v(-0.01, -0.05, 0, base),
      v(0.01, -0.05, 0, base),
      v(0.014, y, 0, stem),
      v(-0.012, y, 0, stem),
      0,
      2
    )
    for (let j = 0; j < 2; j++) {
      const dx = j === 0 ? 0.084 : -0.09
      data.triangles.push(v(0, 0.16, 0.01, stem), v(dx, 0.33, 0.014, stem), v(dx * 0.83, 0.22, -0.02, base))
    }
    const center = v(0, y, 0, t === 2 ? c : new THREE.Color(t === 0 ? 0x74252c : 0xffb30d), 1.23)
    for (let j = 0; j < petals; j++) {
      const a = (j * TAU) / petals,
        u = cos(a) * r,
        w = sin(a) * r
      const h = t === 2 ? y - 0.028 * j : y
      const v0 = t === 2 ? v(0, h - 0.045, 0, c) : center
      const v1 = v(u - w * 0.51, h + r * 0.54, w + u * 0.51, c, 1.76)
      const v2 = v(u + w * 0.51, h + r * 0.54, w - u * 0.51, c, 1.76)
      const v3 = v(u * 1.21, h + r * 0.76, w * 1.21, c, 2.06)
      data.triangles.push(v0, v1, v2, v2, v1, v3)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(data.colors, 3))
    geo.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(
        data.colors.map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3
      )
    )
    geo.setIndex(data.triangles)
    const mesh = new THREE.InstancedMesh(geo, material, where[t].length)
    mesh.name = 'flowers'
    mesh.receiveShadow = true
    for (let i = 0; i < where[t].length; i++) {
      temp.position.set(...where[t][i])
      temp.scale.setScalar(between(0.74, 1.34))
      temp.rotation.set(between(-0.21, 0.21), random() * TAU, between(-0.21, 0.21))
      temp.updateMatrix()
      where[t][i] = temp.matrix.clone()
    }
    beds.push(mesh)
    scene.add(mesh)
  }
  // Distant flowers are smaller than one pixel. Rebuild compact instance
  // lists only after a few metres of movement, never on every frame.
  let oldX = Infinity,
    oldZ = Infinity
  return () => {
    const { x, z } = player.value
    if ((oldX - x) ** 2 + (oldZ - z) ** 2 < 16) return
    oldX = x
    oldZ = z
    for (let t = 0; t < beds.length; t++) {
      const mesh = beds[t]
      mesh.count = 0
      for (const m of where[t]) {
        if ((m.elements[12] - x) ** 2 + (m.elements[14] - z) ** 2 < 53 * 53) mesh.setMatrixAt(mesh.count++, m)
      }
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
}

// Each tuft has six independently turned leaves. A set of instanced tiles
// keeps both the vertex traffic and number of draw calls down in large fields.
function makeMeadow(scene, time, player) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCoastTime = time
    shader.uniforms.uWalker = player
    shader.vertexShader =
      `
      uniform float uCoastTime;
      uniform vec3 uWalker;
      attribute vec4 tuft;
      attribute vec3 tint;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      float rot = tuft.x * 24.725 + tuft.z * 57.347;
      mat2 r = mat2(cos(rot), sin(rot), -sin(rot), cos(rot));
      vec3 transformed = position;
      transformed.xz = r * position.xz;
      transformed.y *= tuft.w;
      float w = dot(tuft.xz,vec2(.81,.46)) - uCoastTime*1.8;
      float gust = sin(w) * .18 + sin(w*.58 + tuft.z*.52 + sin(w)) * .17;
      float bend = max(0.,transformed.y);
      transformed.xz += vec2(.24+gust,.07+gust*.44) * bend;
      vec2 delta = tuft.xz-uWalker.xz;
      float press = max(0.,1. - length(tuft.xyz-uWalker)*1.24);
      transformed.xz += delta * press * bend * 3.;
      transformed.y *= 1. - press;
      transformed += tuft.xyz;
      vColor.rgb *= tint * (1.35 + gust * .41);
    `
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      `
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `
    )
  }
  const coords = [],
    colors = [],
    normals = []
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6,
      u = cos(a),
      v = sin(a),
      length = between(0.78, 1.25)
    const x = u * random() * 0.18,
      z = v * random() * 0.18
    const width = between(0.03, 0.063)
    coords.push(
      x + width * v,
      -0.09,
      z - width * u,
      x - width * v,
      -0.09,
      z + width * u,
      x + u * 0.135,
      length,
      z + v * 0.135
    )
    colors.push(0.39, 0.52, 0.38, 0.39, 0.52, 0.38, 1.7, 1.48, 1.17)
    for (let j = 0; j < 3; j++) normals.push(0.32 * u, 0.948, 0.32 * v)
  }
  const pos = new THREE.Float32BufferAttribute(coords, 3)
  const color = new THREE.Float32BufferAttribute(colors, 3)
  const normal = new THREE.Float32BufferAttribute(normals, 3)
  const tileSize = 16
  const tiles = [],
    col = new THREE.Color()
  for (let tz = -6; tz < 6; tz++)
    for (let tx = -7; tx < 7; tx++) {
      const tuft = [],
        tint = []
      const bounds = new THREE.Box3(),
        point = new THREE.Vector3()
      for (let i = 0; i < tileSize * tileSize * 5; i++) {
        const x = (tx + random()) * tileSize,
          z = (tz + random()) * tileSize,
          y = height(x, z)
        if (y < between(1.15, 2.05)) continue
        if (absSlope(x, z) > 0.82) continue
        const coverage = ease((path(x, z) - 0.64) / 0.94)
        if (coverage < random() * 0.74) continue
        const b = meadowTint(x, z)
        const size = (between(0.19, 0.48) + b * 0.15) * (0.3 + 0.7 * coverage)
        tuft.push(x, y, z, size)
        grassColor(col, b + between(-0.18, 0.41)).multiplyScalar(between(0.7, 1.23) * occlude(x, z))
        tint.push(col.r, col.g, col.b)
        bounds.expandByPoint(point.set(x, y, z))
      }
      if (!tuft.length) continue
      const geo = new THREE.InstancedBufferGeometry()
      geo.setAttribute('position', pos)
      geo.setAttribute('color', color)
      geo.setAttribute('normal', normal)
      geo.setAttribute('tuft', new THREE.InstancedBufferAttribute(new Float32Array(tuft), 4))
      geo.setAttribute('tint', new THREE.InstancedBufferAttribute(new Float32Array(tint), 3))
      geo.boundingSphere = bounds.expandByScalar(1).getBoundingSphere(new THREE.Sphere())
      const mesh = new THREE.Mesh(geo, material)
      mesh.receiveShadow = true
      mesh.name = 'grass'
      geo.instanceCount = tuft.length / 4
      tiles.push({ mesh, x: (tx + 0.5) * tileSize, z: (tz + 0.5) * tileSize, count: geo.instanceCount })
      scene.add(mesh)
    }
  return () => {
    for (const tile of tiles) {
      const d = hypot(player.value.x - tile.x, player.value.z - tile.z)
      tile.mesh.visible = d < 56
      tile.mesh.geometry.instanceCount = Math.round(tile.count * (1 - ease((d - 15) / 41)))
    }
  }
}

export function createIsland(scene) {
  seed = 13497
  bakeTrails()
  const obstacles = []
  forest(scene, obstacles)
  const treeCount = obstacles.length
  cliffs(scene, obstacles)
  bakeOcclusion(obstacles, treeCount)
  shrubs(scene)
  groundMesh(scene)
  const time = { value: 0 },
    player = { value: new THREE.Vector3(8, 11.7, 49) }
  const updateGrass = makeMeadow(scene, time, player)
  const updateFlowers = wildflowers(scene, time, player)
  updateGrass()
  updateFlowers()
  return {
    obstacles,
    update(t, daylight, position) {
      time.value = t
      if (position) player.value.copy(position)
      updateGrass()
      updateFlowers()
    }
  }
}
