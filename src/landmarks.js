import * as T from 'three'
import { modelKit, radialTexture } from './beacon.js'

const { sin, cos, PI } = Math
const vec = (...args) => new T.Vector3(...args)
const white = 0xffedcc,
  stone = 0xc5afa0,
  slate = 0x716976,
  dark = 0x382730
const pine = 0x884833,
  cedar = 0x633435,
  clay = 0xc44623,
  tile = 0xf3763c
const brass = 0xedb458,
  sea = 0x167c84,
  indigo = 0x314d70

// A local frame for each building keeps its geometry, windows and rounded
// collision footprint together when it's fitted to a hillside.
function site(scene, obstacles, x, y, z, angle) {
  const group = new T.Group()
  group.position.set(x, y, z)
  group.rotation.y = angle
  scene.add(group)
  const point = (dx, dy, dz) =>
    vec(x + dx * cos(angle) + dz * sin(angle), y + dy, z + dz * cos(angle) - dx * sin(angle))
  const solid = (dx, dz, r, h) => {
    const p = point(dx, h, dz)
    obstacles.push({ x: p.x, z: p.z, r, top: p.y })
  }
  return { group, solid, point }
}

function cottage(scene, height, obstacles, x, z, angle, trim, stucco, windows, lift = 0.3) {
  const { group, solid, point } = site(scene, obstacles, x, height(x, z) + lift, z, angle)
  const m = modelKit()
  const { box, beam, cyl, add } = m
  const w = 2.3,
    d = 1.75,
    h = 2.86,
    rise = 1.16
  for (const dx of [-1.37, 0, 1.37]) {
    for (const dz of [-0.82, 0.82]) solid(dx, dz, 1.08, 4.1)
  }
  // Limewash, masonry skirt and gable. A tall footing accommodates slope.
  box(0x827276, w * 2 + 0.14, 2.4, d * 2 + 0.14, 0, -1.14, 0)
  box(stucco, w * 2, h, d * 2, 0, h * 0.5, 0)
  box(stone, w * 2 + 0.1, 0.31, d * 2 + 0.1, 0, 0.2, 0)
  const end = new T.Shape()
  end.moveTo(-w, 0)
  end.lineTo(w, 0)
  end.lineTo(0, rise)
  end.closePath()
  add(new T.ExtrudeGeometry(end, { depth: d * 2, bevelEnabled: false }), stucco, 0, h, -d)
  const pitch = Math.atan2(rise, w)
  for (const s of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const material = [0x967e77, 0x796c70, 0x99827d, 0x776569][j]
      box(material, 0.72, 0.19, 0.048, (j - 1.5) * 1.16, -0.24 - 0.22 * (j % 3), s * (d + 0.056))
      box(material, 0.048, 0.18, 0.54, s * (w + 0.056), -0.19 - 0.2 * (j % 3), (j - 1.5) * 0.888)
    }
    box(pine, w * 2 + 0.28, 0.145, 0.16, 0, h, d * s)
    box(cedar, 0.16, 0.17, d * 2 + 0.45, w * s, h - 0.05, 0)
    for (let i = -2; i <= 2; i++) {
      box(cedar, 0.12, 0.135, 0.38, i * 0.94, h - 0.12, s * (d + 0.13))
    }
    const r = (w + 0.32) / 2,
      tileY = h + rise + 0.1 - r * Math.tan(pitch)
    box(clay, (2 * r) / cos(pitch), 0.18, d * 2 + 0.78, r * s, tileY, 0, 0, 0, -pitch * s)
    for (let i = -8; i <= 8; i++) {
      const line = i * 0.25
      const edge = vec(s * (w + 0.33), h + 0.015, line)
      beam([0xe3572c, tile, 0xe15e37][(i + 8) % 3], 0.086, vec(0, h + rise + 0.19, line), edge, 6)
    }
    for (let j = 1; j < 5; j++) {
      const t = j * 0.51
      box(
        0xd5502c,
        0.044,
        0.079,
        d * 2 + 0.75,
        t * s,
        h + rise + 0.162 - t * Math.tan(pitch),
        0,
        0,
        0,
        -pitch * s
      )
    }
  }
  beam(0xff8849, 0.135, vec(0, h + rise + 0.18, -d - 0.41), vec(0, h + rise + 0.18, d + 0.41), 8)

  // Deep casements and paneled shutters on all four sides.
  function windowAt(dx, dz, rot, sill, flowers = false) {
    function detail(kit, c, x, y, z, w, h, d) {
      kit.box(
        c,
        w,
        h,
        d,
        dx + x * cos(rot) + z * sin(rot),
        sill + y,
        dz + z * cos(rot) - x * sin(rot),
        0,
        rot
      )
    }
    const b = (...args) => detail(m, ...args)
    b(dark, 0, 0.55, 0.045, 0.88, 1.18, 0.13)
    const pane = point(dx + 0.125 * sin(rot), sill + 0.56, dz + 0.125 * cos(rot))
    windows(0.73, 1, pane, angle + rot, 0)
    b(pine, 0, 0.56, 0.167, 0.055, 1.07, 0.076)
    b(pine, 0, 0.62, 0.17, 0.78, 0.057, 0.067)
    for (const s of [-1, 1]) {
      b(trim, s * 0.653, 0.55, 0.067, 0.37, 1.17, 0.096)
      for (let i = 0; i < 4; i++) b(0x245066, s * 0.653, 0.27 + 0.175 * i, 0.118, 0.28, 0.038, 0.04)
      b(0xffefcf, s * 0.65, 0.998, 0.122, 0.298, 0.07, 0.012)
    }
    b(white, 0, -0.08, 0.125, 1.14, 0.125, 0.32)
    if (!flowers) return
    b(clay, 0, -0.17, 0.24, 1.035, 0.27, 0.32)
    b(tile, 0, -0.055, 0.24, 1.11, 0.088, 0.36)
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) * 0.15
      const pos = vec(
        dx + a * cos(rot) + 0.26 * sin(rot),
        sill + 0.02 + 0.12 * sin(7 * i),
        dz + 0.26 * cos(rot) - a * sin(rot)
      )
      add(new T.IcosahedronGeometry(0.157), i % 2 ? 0x568046 : 0x72983d, ...pos.toArray())
      add(new T.IcosahedronGeometry(0.084), i % 3 ? 0xf24d58 : 0xffb579, pos.x, pos.y + 0.118, pos.z + 0.07)
    }
  }
  for (const s of [-1, 1]) {
    windowAt(1.446 * s, d, 0, 1.06, true)
    windowAt(1.195 * s, -d, PI, 1.1)
    windowAt(w * s, 0, (s * PI) / 2, 1.07)
  }
  // Entrance with louver, handle, lintel, and terracotta steps.
  box(dark, 1.073, 2.18, 0.14, 0, 1.08, d + 0.035)
  for (let i = -2; i <= 2; i++) box(trim, 0.18, 2.075, 0.123, i * 0.185, 1.05, d + 0.077)
  for (const y of [0.27, 1.88]) box(0x285463, 0.96, 0.104, 0.081, 0, y, d + 0.146)
  add(new T.SphereGeometry(0.066, 6, 5), brass, 0.31, 1.04, d + 0.204)
  box(stone, 1.34, 0.168, 0.31, 0, 2.24, d + 0.055)
  for (let i = 0; i < 3; i++) {
    box(stone, 1.3 + i * 0.14, 1.21, 0.38, 0, -0.558 - 0.2 * i, d + 0.22 + i * 0.36)
    box(0xdc8460, 1.36 + i * 0.14, 0.065, 0.43, 0, 0.042 - 0.2 * i, d + 0.22 + i * 0.36)
  }
  // A small circular vent and a capped chimney.
  add(new T.CylinderGeometry(0.26, 0.26, 0.12, 12), trim, 0, 3.27, d + 0.05, PI / 2)
  add(new T.CylinderGeometry(0.18, 0.18, 0.13, 12), dark, 0, 3.27, d + 0.061, PI / 2)
  box(white, 0.5, 1.7, 0.47, 1.35, 3.77, -0.69)
  box(tile, 0.64, 0.11, 0.61, 1.35, 4.63, -0.69)
  box(dark, 0.41, 0.205, 0.4, 1.35, 4.77, -0.69)
  box(clay, 0.67, 0.125, 0.65, 1.35, 4.94, -0.69)
  for (const dx of [-1.85, 1.85]) {
    const p = point(dx, 0, 2.104),
      base = height(p.x, p.z) - p.y
    cyl(clay, 0.217, 0.139, 0.48, dx, base + 0.15, 2.104, 8)
    cyl(tile, 0.232, 0.229, 0.081, dx, base + 0.35, 2.104, 8)
    add(new T.DodecahedronGeometry(0.237), 0x54763e, dx, base + 0.564, 2.104)
    add(new T.DodecahedronGeometry(0.173), 0x7da642, dx + 0.07, base + 0.748, 2.104)
  }
  group.add(m.finish())
  return point
}

function windmill(scene, height, obstacles, x, z, windows) {
  const { group, solid, point } = site(scene, obstacles, x, height(x, z), z, 0.94)
  const fixed = modelKit(),
    rotor = modelKit()
  const { cyl, box, beam, add } = fixed
  solid(0, 0, 2.26, 10)
  cyl(stone, 2.56, 2.72, 1.51, 0, -0.346, 0)
  cyl(white, 1.68, 2.28, 7.56, 0, 4.118, 0)
  cyl(sea, 2.27, 2.29, 0.55, 0, 0.69, 0)
  cyl(sea, 1.766, 1.799, 0.46, 0, 7.44, 0)
  cyl(pine, 2.019, 1.94, 0.279, 0, 7.94, 0)
  cyl(clay, 0.266, 2.088, 1.744, 0, 8.95, 0)
  cyl(pine, 0.067, 0.08, 0.65, 0, 10.064, 0)
  for (let i = 0; i < 16; i++) {
    const a = (i * PI) / 8
    beam(
      tile,
      0.063,
      vec(0.253 * sin(a), 9.825, 0.253 * cos(a)),
      vec(2.074 * sin(a), 8.083, 2.074 * cos(a)),
      5
    )
  }
  for (let i = 1; i < 8; i++) {
    const a = (i * PI) / 4,
      y = i % 2 ? 4.9 : 2.98,
      r = 2.35 - 0.081 * y
    windows(0.525, 1.09, point((r + 0.131) * sin(a), y, (r + 0.131) * cos(a)), a + 0.94, -0.083)
    for (const [c, w, h, d, b] of [
      [sea, 0.773, 1.35, 0.146, 0],
      [pine, 0.073, 1.16, 0.141, 0.119],
      [pine, 0.56, 0.06, 0.14, 0.12]
    ]) {
      box(c, w, h, d, (r + b) * sin(a), y, (r + b) * cos(a), -0.083, a)
    }
  }
  for (let i = 0; i < 4; i++) {
    box(stone, 1.39 + 0.19 * i, 1.945, 0.48, 0, -0.505 - i * 0.185, 2.36 + 0.41 * i)
    box(white, 1.48 + 0.19 * i, 0.08, 0.49, 0, 0.476 - i * 0.185, 2.36 + 0.41 * i)
  }
  box(cedar, 1.44, 2.48, 0.25, 0, 1.56, 2.155)
  box(sea, 1.17, 2.29, 0.206, 0, 1.553, 2.245)
  box(pine, 1.795, 0.16, 0.56, 0, 2.867, 2.285)
  for (const y of [0.86, 1.992]) box(indigo, 1.168, 0.12, 0.06, 0, y, 2.364)
  add(new T.SphereGeometry(0.089, 7, 5), brass, 0.372, 1.469, 2.389)
  beam(cedar, 0.239, vec(0, 7.31, 1.44), vec(0, 7.31, 3.1))
  group.add(fixed.finish())

  // Eight wind-filled cloth sails stretch between the radial spars.
  const p = (a, r, b = 0, depth = 0) => vec(r * cos(a) - b * sin(a), r * sin(a) + b * cos(a), depth)
  for (let i = 0; i < 8; i++) {
    const a = (PI * i) / 4
    rotor.beam(pine, 0.083, p(a, 0.22), p(a, 5.13), 6)
    rotor.beam(cedar, 0.049, p(a, 3.53), p(a + PI / 4, 3.53), 5)
    rotor.beam(0xdeb369, 0.022, p(a, 4.85, 1.76), p(a + PI / 4, 5.12), 5)
    rotor.beam(0xd4aa61, 0.02, p(a, 4.8), p(a, 0.01, 0.01, 0.75), 5)
    const at = (r, s) => p(a, r, (r - 0.78) * 0.435 * s, 0.041 + sin(s * PI) * 0.069 * r)
    for (let j = 0; j < 4; j++) {
      const lo = j / 4,
        hi = (j + 1) / 4
      for (const [start, end, color] of [
        [0.78, 4.42, 0xfff0c9],
        [4.42, 4.6, sea],
        [4.6, 4.84, 0xfff4d7]
      ]) {
        const g = new T.BufferGeometry().setFromPoints([
          at(start, lo),
          at(end, lo),
          at(end, hi),
          at(end, hi),
          at(start, hi),
          at(start, lo)
        ])
        g.computeVertexNormals()
        rotor.add(g, color, 0, 0, 0)
      }
    }
  }
  rotor.add(new T.CylinderGeometry(0.32, 0.364, 0.64, 12), cedar, 0, 0, 0.23, PI / 2)
  rotor.add(new T.CylinderGeometry(0.22, 0.238, 0.32, 12), brass, 0, 0, 0.64, PI / 2)
  const wheel = rotor.finish()
  wheel.material.side = T.DoubleSide
  wheel.position.set(0, 7.31, 3.07)
  group.add(wheel)
  return wheel
}

// A remnant of the old sun temple. Each side of the arch can be walked
// around independently, and the surviving keystone spans a clear opening.
function arch(scene, height, obstacles, x, z) {
  const { group, solid, point } = site(scene, obstacles, x, height(x, z), z, -0.65)
  const kit = modelKit()
  const { box, add, cyl } = kit
  const patina = [0xe6d2b3, 0xd3bfa6, 0xc2b7a3, 0xf3dbb9]
  for (const s of [-1, 1]) {
    const at = 2.4 * s
    solid(at, 0, 0.82, 5.4)
    box(stone, 1.76, 1.73, 1.64, at, -0.29, 0)
    box(white, 1.53, 0.24, 1.5, at, 0.62, 0)
    for (let j = 0; j < 5; j++) {
      cyl(
        patina[(j + 2 + (s < 0 ? 2 : 0)) % 4],
        0.61 - j * 0.023,
        0.636 - j * 0.023,
        0.586,
        at,
        1.035 + j * 0.593,
        0,
        10
      )
    }
    box(stone, 1.3, 0.24, 1.32, at, 3.785, 0)
    box(white, 1.53, 0.164, 1.502, at, 3.962, 0)
  }
  const step = PI / 13
  for (let i = 0; i < 13; i++) {
    const a = i * step + step * 0.016,
      b = a + step * 0.968
    const keystone = i === 6
    const inner = keystone ? 1.75 : 1.88,
      outer = keystone ? 3.15 : 2.934
    const shape = new T.Shape()
    shape.moveTo(inner * cos(a), inner * sin(a))
    shape.lineTo(outer * cos(a), outer * sin(a))
    shape.lineTo(outer * cos(b), outer * sin(b))
    shape.lineTo(inner * cos(b), inner * sin(b))
    shape.closePath()
    const depth = keystone ? 1.21 : 1.055
    add(
      new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false }),
      keystone ? brass : patina[i % 4],
      0,
      4.04,
      -depth / 2
    )
  }
  for (const s of [-1, 1]) {
    box(sea, 0.36, 0.36, 0.093, 0, 6.46, s * 0.63, 0, 0, PI / 4)
    box(brass, 0.175, 0.175, 0.098, 0, 6.46, s * 0.64, 0, 0, PI / 4)
  }
  for (const [dx, dz, len] of [
    [-5.7, 0.47, 3],
    [-5.47, 3.64, 1],
    [4.24, 4.54, 2]
  ]) {
    const p = point(dx, 0, dz),
      base = height(p.x, p.z) - p.y
    solid(dx, dz, 0.63, len * 0.76 + 0.27 + base)
    box(stone, 1.14, 2.25, 1.14, dx, base - 0.78, dz)
    for (let i = 0; i < len; i++) cyl(patina[i], 0.453, 0.474, 0.7, dx, base + i * 0.711 + 0.66, dz, 9)
  }
  group.add(kit.finish())
}

// Cloth is pinned along the catenary. The free edge lifts and snaps in
// the breeze, with more slack in the longer lengths of drying linen.
function clotheslines(scene, height, obstacles, home, left, right) {
  const rig = modelKit(),
    surfaces = []
  const post = home(6.33, 2.1, -1.15)
  const ground = height(post.x, post.z)
  rig.beam(pine, 0.089, vec(post.x, ground - 0.26, post.z), post)
  obstacles.push({ x: post.x, z: post.z, r: 0.093, top: post.y })
  rig.add(new T.SphereGeometry(0.124, 6, 4), brass, ...post.toArray())

  function line(a, b, n, sheets) {
    const at = (t) => {
      const p = a.clone().lerp(b, t)
      p.y -= (sheets ? 0.49 : 0.88) * t * (1 - t)
      return p
    }
    for (let i = 0; i < 12; i++) rig.beam(cedar, 0.021, at(i / 12), at((i + 1) / 12), 4)
    for (let i = 0; i < n; i++) {
      const width = (sheets ? 0.385 : 0.331) / n
      const center = (i + 0.5) / n
      const len = sheets ? 0.82 + 0.16 * sin(i * 2.4) : 0.57
      const colors = sheets ? [0xfff0e0, sea, 0xfdc858, white] : [clay, brass, sea, white]
      for (let k = 0; k < 4; k++) {
        const upper = k / 4,
          lower = (k + 1) / 4
        const pos = (s, t) => {
          const p = at(center + width * s * (sheets ? 1 : 1 - t))
          p.y -= len * t
          return p
        }
        const shape = [pos(-1, upper), pos(1, upper), pos(1, lower), pos(-1, lower)]
        const tint = sheets && k === 2 ? 0xfff4db : colors[i % 4]
        for (const j of [0, 1, 2, 2, 3, 0]) {
          surfaces.push({ p: shape[j], t: j < 2 ? upper : lower, tint })
        }
      }
    }
  }
  line(home(2.26, 2.56, -1.15), post, 4, true)
  line(left(0, 4.18, 2.15), right(0, 4.18, 2.15), 9, false)
  scene.add(rig.finish())
  const geometry = new T.BufferGeometry().setFromPoints(surfaces.map((v) => v.p))
  const colors = surfaces.flatMap((v) => new T.Color(v.tint).toArray())
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  geometry.computeBoundingSphere()
  geometry.boundingSphere.radius += 1
  const fabric = new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
  scene.add(fabric)
  const coords = geometry.attributes.position
  return (time) => {
    for (let i = 0; i < surfaces.length; i++) {
      const { p, t } = surfaces[i]
      const wave = sin(p.x * 1.18 + p.z * 0.38 + time * 3.56 - t * 3.2)
      const bend = (0.23 + 0.134 * wave) * t
      coords.setXYZ(i, p.x - bend, p.y + bend * bend, p.z + bend * 0.77)
    }
    coords.needsUpdate = true
  }
}

export function createLandmarks(scene, height, obstacles) {
  // All windows share one draw and a second, soft glow pass after dusk.
  const panes = modelKit(),
    centers = []
  const windows = (w, h, p, angle, tilt) => {
    panes.box(0xffffff, w, h, 0.04, p.x, p.y, p.z, tilt, angle)
    centers.push(p.clone().add(vec(sin(angle) * 0.22, 0, cos(angle) * 0.22)))
  }
  const home = cottage(scene, height, obstacles, -11.5, 59, 2.93, sea, white, windows)
  const left = cottage(scene, height, obstacles, 58, -14, 2.78, indigo, 0xffd89a, windows)
  const right = cottage(scene, height, obstacles, 61, -21, -1.47, 0x258583, white, windows, 0.87)
  const flutter = clotheslines(scene, height, obstacles, home, left, right)
  const wheel = windmill(scene, height, obstacles, -43, -51.5, windows)
  arch(scene, height, obstacles, 24, -44)
  const glow = new T.Points(
    new T.BufferGeometry().setFromPoints(centers),
    new T.PointsMaterial({
      color: 0xff9945,
      size: 6.7,
      map: radialTexture(),
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false
    })
  )
  const glass = panes.finish()
  glass.material = new T.MeshBasicMaterial()
  glass.castShadow = false
  scene.add(glass, glow)
  const daylightColor = new T.Color(0x354658),
    nightColor = new T.Color(0xffbc63)
  return {
    update(time, daylight) {
      wheel.rotation.z = time * 0.36 + sin(time * 0.51) * 0.05
      flutter(time)
      glass.material.color.copy(nightColor).lerp(daylightColor, daylight)
      glow.visible = daylight < 0.98
      glow.material.opacity = 0.53 * (1 - daylight)
    }
  }
}
