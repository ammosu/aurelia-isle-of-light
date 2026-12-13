import * as T from 'three'
import { modelKit, glow } from './beacon.js'
import { tagScenery } from './visibility.js'

const { sin, cos, PI, hypot } = Math
const point = (x, y, z) => new T.Vector3(x, y, z)
const wood = 0x714534,
  warm = 0xa56038,
  navy = 0x21475a,
  cream = 0xffe8b4,
  rope = 0xc49967,
  red = 0xd5422d

// A small clinker-built boat, tapered plank courses and two bellied sails.
function sailboat(trim) {
  const { beam, add, cyl, box, finish } = modelKit()
  const sections = [
    [-2.28, 0.29, 0.76],
    [-1.86, 0.67, 0.59],
    [-0.9, 0.9, 0.49],
    [0.22, 0.92, 0.51],
    [1.3, 0.74, 0.58],
    [2.17, 0.39, 0.71],
    [2.85, 0.045, 0.98]
  ]
  function hull([x, b, y], s, h) {
    return point(x * (0.85 + h * 0.15), -0.57 + h * (y + 0.57), s * b * (0.3 + 0.7 * Math.sin(h * 1.6)))
  }
  function quad(a, b, c, d, color) {
    const pos = [...a, ...b, ...c, ...a, ...c, ...d]
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.computeVertexNormals()
    add(geo, color, 0, 0, 0)
  }
  const paint = [navy, trim, trim, cream, trim]
  const courses = [0, 0.36, 0.66, 0.76, 0.86, 1]
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1],
      b = sections[i]
    for (const s of [-1, 1]) {
      for (let j = 0; j < paint.length; j++) {
        const h = courses[j],
          l = courses[j + 1]
        const p = hull(a, s, h),
          q = hull(b, s, h),
          r = hull(b, s, l),
          u = hull(a, s, l)
        if (s > 0) quad(p, q, r, u, paint[j])
        else quad(q, p, u, r, paint[j])
      }
      beam(warm, 0.047, hull(a, s, 1), hull(b, s, 1))
    }
    quad(hull(a, 1, 1), hull(b, 1, 1), hull(b, -1, 1), hull(a, -1, 1), 0xb6794e)
  }
  const a = sections[0]
  quad(hull(a, -1, 0), hull(a, 1, 0), hull(a, 1, 1), hull(a, -1, 1), navy)
  cyl(wood, 0.038, 0.075, 5.65, 0.49, 3.31, 0, 7)
  beam(wood, 0.052, point(-2.47, 1.72, 0.1), point(0.54, 1.3, 0))
  beam(wood, 0.047, point(2.1, 0.73, 0), point(3.34, 1.3, 0))
  beam(rope, 0.015, point(0.5, 5.91, 0), point(3.26, 1.28, 0))
  beam(rope, 0.015, point(0.45, 5.91, 0), point(-2.19, 0.69, 0))
  for (const z of [-1, 1]) {
    beam(wood, 0.024, point(0.48, 5.04, 0), point(0, 0.55, 0.87 * z))
    box(wood, 0.55, 0.33, 0.09, -0.82, 0.81, z * 0.44)
  }
  box(warm, 1.2, 0.11, 1.04, -0.78, 1.02, 0)
  function sail(dir, low, high, width) {
    function edge(h, u) {
      return point(
        0.49 + dir * (0.09 + width * (1 - h) * u),
        low + h * (high - low) + 0.32 * (1 - h) * u,
        (1 - h) * (0.12 * u + 0.39 * sin(PI * u)) + 0.03
      )
    }
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 6; j++) {
        const p = edge(i / 6, j / 6),
          q = edge(i / 6, (j + 1) / 6),
          r = edge((i + 1) / 6, (j + 1) / 6),
          s = edge((i + 1) / 6, j / 6)
        const c = i === 0 && dir < 0 ? trim : i === 1 && dir < 0 ? 0xf2b460 : cream
        quad(p, q, r, s, c)
        quad(q, p, s, r, c)
      }
  }
  sail(-1, 1.43, 5.8, 2.72)
  sail(1, 1.16, 5.64, 2.33)
  const p = point(0.44, 6.08, 0),
    q = point(-0.86, 5.84, 0.17),
    r = point(0.44, 5.76, 0)
  quad(p, q, r, p, red)
  quad(r, q, p, r, red)
  return finish()
}

function buildFences(kit, height, obstacles) {
  const { cyl, beam } = kit
  const lines = [
    [
      [12.4, 44.7],
      [13.6, 39.8],
      [15.4, 34.4]
    ],
    [
      [8.1, 33],
      [10.3, 28.8],
      [12.1, 25.6]
    ],
    [
      [-5, 49],
      [-9.3, 49.8],
      [-14, 51]
    ],
    [
      [-30.2, 56.9],
      [-34, 57.6],
      [-38, 57.1]
    ],
    [
      [20.5, -15.8],
      [19.6, -19.8],
      [21.5, -23.2]
    ],
    [
      [30.8, -22],
      [30.55, -18],
      [29.6, -15.6]
    ],
    [
      [8.7, -42.6],
      [11.4, -40.8],
      [15.2, -39.5]
    ],
    [
      [66.5, 22.7],
      [70, 20],
      [72, 16.6]
    ],
    [
      [41, 32.1],
      [45.3, 31.8],
      [48.6, 30.9]
    ]
  ]
  for (const path of lines) {
    let last
    const curve = new T.CatmullRomCurve3(path.map(([x, z]) => point(x, 0, z)))
    const steps = Math.ceil(curve.getLength() / 2.65)
    for (const { x, z } of curve.getPoints(steps)) {
      // Leave room for the traveler's collision radius past adjacent rocks.
      if (obstacles.some((o) => hypot(x - o.x, z - o.z) < o.r + 0.7)) {
        last = null
        continue
      }
      const y = height(x, z)
      const len = 1.01 + 0.09 * cos(x * z)
      cyl(wood, 0.093, 0.132, len + 0.16, x, y + len * 0.5 - 0.08, z, 7)
      cyl(warm, 0.099, 0.101, 0.056, x, y + len, z, 7)
      for (const h of [0.12, 0.31]) {
        cyl(rope, 0.112, 0.12, 0.07, x, y + len - h, z, 8)
        const end = point(x, y + len - h, z)
        if (last) {
          const start = last.clone()
          start.y -= h
          let a = start
          for (let k = 1; k <= 5; k++) {
            const b = start.clone().lerp(end, k / 5)
            b.y -= sin((PI * k) / 5) * (h > 0.2 ? 0.2 : 0.13)
            beam(h > 0.2 ? warm : rope, 0.027, a, b, 5)
            a = b
          }
        }
      }
      last = point(x, y + len, z)
      obstacles.push({ x, z, r: 0.105, top: y + len })
    }
  }
}

function signposts(kit, height, obstacles, scene, texture) {
  const { box, cyl, add } = kit
  const lights = []
  const volumes = []
  const gold = 0xe5a03f
  for (const [x, z, angle] of [
    [-9.3, 55.5, -0.48],
    [19.4, 22, 0.27],
    [14.6, 6.2, -0.31],
    [30.8, -16, 0.1],
    [53.4, -23.8, 1.24],
    [1.7, -51, -1.19],
    [45.2, 26, 0.62],
    [-40.7, 57.1, -0.9]
  ]) {
    const y = height(x, z)
    cyl(wood, 0.093, 0.141, 2.59, x, y + 1.06, z, 8)
    cyl(warm, 0.126, 0.142, 0.094, x, y + 2.32, z, 8)
    cyl(gold, 0.13, 0.11, 0.045, x, y + 2.23, z, 8)
    for (const s of [1, -1]) {
      const a = angle + 0.31 * s
      const offset = s * 0.27
      const center = point(x + cos(a) * offset, y + 1.61 + s * 0.21, z - sin(a) * offset)
      const at = (u, v, d) => [
        center.x + u * cos(a) + d * sin(a),
        center.y + v,
        center.z - u * sin(a) + d * cos(a)
      ]
      box(s === 1 ? navy : warm, 1.35, 0.339, 0.114, ...at(0, 0, 0.15), 0, a)
      const shape = new T.Shape()
      shape.moveTo(0, -0.18)
      shape.lineTo(s * 0.21, 0)
      shape.lineTo(0, 0.18)
      shape.closePath()
      add(
        new T.ExtrudeGeometry(shape, { depth: 0.114, bevelEnabled: false }),
        s === 1 ? navy : warm,
        ...at(s * 0.67, 0, 0.093),
        0,
        a
      )
      for (const side of [1, -1]) {
        box(cream, 0.135, 0.135, 0.018, ...at(s * 0.44, 0, 0.15 + 0.066 * side), 0, a, PI * 0.25)
        box(cream, 0.63, 0.023, 0.018, ...at(0, 0, 0.15 + 0.066 * side), 0, a)
      }
    }
    const light = glow(texture, 0xffb33e, 2.45)
    light.position.set(x, y + 2.55, z)
    scene.add(light)
    lights.push(light)
    cyl(navy, 0.172, 0.19, 0.083, x, y + 2.4, z, 6)
    cyl(cream, 0.157, 0.144, 0.32, x, y + 2.59, z, 6)
    cyl(navy, 0.022, 0.237, 0.16, x, y + 2.817, z, 6)
    for (let i = 0; i < 6; i++)
      cyl(navy, 0.012, 0.017, 0.37, x + 0.16 * sin((i * PI) / 3), y + 2.59, z + 0.16 * cos((i * PI) / 3), 4)
    obstacles.push({ x, z, r: 0.17, top: y + 2.9 })
    volumes.push([kit.vertexCount, x, y, z, 2.9])
  }
  const signs = kit.finish()
  tagScenery(signs, volumes)
  scene.add(signs)
  return (day) => {
    for (const light of lights) {
      light.visible = day < 0.89
      light.material.opacity = 1.7 * (1 - day)
    }
  }
}

export function createCoast(scene, height, obstacles, texture) {
  const kit = modelKit()
  buildFences(kit, height, obstacles)
  scene.add(kit.finish())
  const updateLanterns = signposts(kit, height, obstacles, scene, texture)
  const boats = [
    [-6.7, -1.8, -0.21, 1, 0x9f3d25],
    [-61, 26, 0.36, 0.9, 0x216b79],
    [-99, -29, 1.6, 1.25, 0xb05834],
    [110, 28, -1.03, 1.35, 0x365371],
    [36, -105, 0.82, 1.05, 0xbb4227],
    [17, 112, -0.62, 1.31, 0xc9872d]
  ].map(([x, z, angle, scale, color]) => {
    const boat = sailboat(color)
    boat.position.set(x, 0, z)
    boat.scale.setScalar(scale)
    scene.add(boat)
    for (const dx of [-1.48, 0, 1.61]) {
      obstacles.push({
        x: x + dx * scale * cos(angle),
        z: z - dx * scale * sin(angle),
        r: 0.79 * scale,
        top: 1
      })
    }
    return { boat, angle }
  })
  return (time, day) => {
    updateLanterns(day)
    let i = 0
    for (const { boat, angle } of boats) {
      const t = time + i++ * 733
      boat.position.y = 0.037 + 0.061 * sin(t * 1.74)
      boat.rotation.set(0.067 * sin(t * 1.24), angle + 0.042 * sin(t * 0.47), 0.034 * cos(t * 1.53), 'YXZ')
    }
  }
}
