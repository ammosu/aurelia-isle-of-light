import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const { PI, sin, cos } = Math
const TAU = 2 * PI
const vec = (x, y, z) => new T.Vector3(x, y, z)

// Assemble the painted pieces into a single static, vertex-coloured draw.
export function modelKit() {
  const parts = []
  function add(g, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed()
    g.deleteAttribute('uv')
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz, 'YXZ')))
    g.translate(x, y, z)
    const c = new T.Color(color)
    const a = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < a.length; i += 3) c.toArray(a, i)
    g.setAttribute('color', new T.BufferAttribute(a, 3))
    parts.push(g)
  }
  const box = (color, w, h, d, ...args) => add(new T.BoxGeometry(w, h, d), color, ...args)
  const cyl = (color, top, base, h, x, y, z, n = 20) =>
    add(new T.CylinderGeometry(top, base, h, n), color, x, y, z)
  const beam = (color, r, a, b, n = 7) => {
    const g = new T.CylinderGeometry(r, r, a.distanceTo(b), n)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(vec(0, 1, 0), b.clone().sub(a).normalize()))
    add(g, color, ...a.clone().lerp(b, 0.5).toArray())
  }
  function finish() {
    const mesh = new T.Mesh(mergeGeometries(parts), new T.MeshLambertMaterial({ vertexColors: true }))
    mesh.castShadow = mesh.receiveShadow = true
    parts.forEach((g) => g.dispose())
    parts.length = 0
    return mesh
  }
  return {
    add,
    box,
    cyl,
    beam,
    finish,
    get vertexCount() {
      return parts.reduce((count, part) => count + part.attributes.position.count, 0)
    }
  }
}

export function radialTexture() {
  const n = 96,
    pixels = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const d = Math.hypot(((i % n) + 0.5) / n - 0.5, (Math.floor(i / n) + 0.5) / n - 0.5) * 2
    pixels.set([255, 255, 255, 255 * Math.max(0, 1 - d) ** 2], i * 4)
  }
  const tex = new T.DataTexture(pixels, n, n)
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

export function glow(texture, color, width, height = width, alpha = 0.8) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: texture,
      color,
      opacity: alpha,
      depthWrite: false,
      blending: T.AdditiveBlending,
      transparent: true
    })
  )
  sprite.scale.set(width, height, 1)
  return sprite
}

// After the light is restored, a timber launch deck opens above the inlet.
// The walkable rectangle follows the same rotation as its visible planks.
function lookout(scene, texture) {
  const { box, cyl, beam, finish } = modelKit()
  const yaw = Math.atan2(-73, -75)
  const dx = sin(yaw),
    dz = -cos(yaw)
  const level = 30.21,
    width = 1.34,
    end = 7.8
  const iron = 0x244351,
    brass = 0xf2b14b,
    rope = 0xf9d597
  const wood = [0xb67443, 0xa36842, 0xc18350, 0xb57344]
  const gallery = new T.Group()
  gallery.rotation.y = PI - yaw
  gallery.position.set(26, level, -19)
  for (let i = 0; i < 18; i++) {
    box(wood[i % 4], width * 2, 0.15, 0.306, 0, -0.075, end - 0.158 - i * 0.316)
  }
  for (const side of [-1, 1]) {
    const x = side * (width - 0.12)
    box(iron, 0.21, 0.26, 5.69, x, -0.24, 4.92)
    box(brass, 0.045, 0.015, 5.3, x, 0.012, 4.97)
    beam(iron, 0.095, vec(side * 0.88, -3.54, 2), vec(x, -0.27, 6.75))
    beam(iron, 0.067, vec(x, -0.26, 3.45), vec(side, -2.05, 4.19))
    for (let i = 0; i < 4; i++) {
      const z = 2.78 + i * 1.24
      cyl(iron, 0.067, 0.088, 1.04, x, 0.36, z, 8)
      cyl(brass, 0.083, 0.083, 0.086, x, 0.88, z, 8)
      if (i > 0) {
        const a = vec(x, 0.73, z - 1.24),
          b = vec(x, 0.57, z - 0.62),
          c = vec(x, 0.73, z)
        beam(rope, 0.027, a, b)
        beam(rope, 0.027, b, c)
      }
    }
    for (let i = 0; i < 2; i++) {
      box(rope, 0.69, 0.017, 0.092, 0.3 * side, 0.015, 7.35 - 0.41 * i, 0, side * 0.49)
    }
    const light = glow(texture, 0xffb847, 1.3)
    light.position.set(x, 1.03, 6.5)
    gallery.add(light)
    cyl(rope, 0.078, 0.088, 0.19, x, 1.02, 6.5, 6)
    cyl(iron, 0.018, 0.141, 0.12, x, 1.17, 6.5, 6)
  }
  const boards = finish()
  boards.userData.walkable = true
  gallery.add(boards)
  gallery.visible = false
  scene.add(gallery)
  return {
    yaw,
    level,
    gallery,
    x: 26 + dx * 5.9,
    z: -19 + dz * 5.9,
    supports(x, z, feet) {
      if (feet < level - 0.01) return false
      const along = x * dx + z * dz,
        across = z * dx - x * dz
      return along >= 2.1 && along <= end && Math.abs(across) < width
    }
  }
}

export function createBeacon(scene, texture) {
  const { box, cyl, add, beam, finish } = modelKit()
  const cream = 0xfff3d5,
    red = 0xdb3d28,
    dark = 0x243342,
    slate = 0x44545c,
    brass = 0xf3af46
  cyl(slate, 3.64, 3.9, 1.3, 0, -0.25, 0)
  cyl(cream, 3.5, 3.67, 0.25, 0, 0.48, 0)
  cyl(dark, 2.76, 2.86, 1, 0, 0.9, 0)
  const radii = [2.68, 2.34, 2.05, 1.84, 1.77],
    levels = [1.4, 4.7, 8, 10.8, 11.35]
  for (let i = 0; i < 4; i++) {
    const h = levels[i + 1] - levels[i]
    cyl([cream, red, cream, red][i], radii[i + 1], radii[i], h, 0, levels[i] + h * 0.5, 0)
  }
  for (const y of [1.4, 4.68, 8, 10.8]) {
    const r = radii[levels.indexOf(y)] + 0.055
    cyl(y === 1.4 ? slate : 0xdab080, r, r + 0.015, 0.085, 0, y, 0)
  }
  // Window casements and top gallery
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5 - 0.26
    for (let j = 0; j < 3; j++) {
      if (i === 0 && j === 0) continue
      const y = 3.1 + j * 3.15,
        r = 2.5 - 0.29 * j
      function frame(c, w, h, d, offset, dy = 0) {
        box(c, w, h, d, sin(a) * (r + offset), y + dy, cos(a) * (r + offset), -0.088, a)
      }
      frame(0xf2d4a2, 0.84, 1.56, 0.13, 0)
      frame(dark, 0.64, 1.33, 0.13, 0.075)
      frame(0x4a8392, 0.48, 1.16, 0.045, 0.159)
      frame(dark, 0.058, 1.2, 0.045, 0.19)
      frame(dark, 0.6, 0.06, 0.045, 0.19, 0.1)
      frame(slate, 0.94, 0.11, 0.34, 0.12, -0.78)
    }
  }
  cyl(dark, 2.57, 1.89, 0.55, 0, 11.58, 0)
  cyl(red, 2.73, 2.71, 0.33, 0, 12, 0)
  cyl(cream, 1.62, 1.68, 0.84, 0, 12.51, 0)
  cyl(dark, 1.74, 1.76, 0.21, 0, 12.98, 0)
  for (let i = 0; i < 20; i++) {
    const a = (i * TAU) / 20
    const pt = (r, y, p = a) => vec(sin(p) * r, y, cos(p) * r)
    cyl(dark, 0.043, 0.052, 1.02, sin(a) * 2.55, 12.68, cos(a) * 2.55, 6)
    for (const h of [12.57, 13.18]) beam(dark, 0.047, pt(2.55, h), pt(2.55, h, a + TAU / 20))
    if (i % 2 === 0) cyl(dark, 0.071, 0.084, 2.25, sin(a) * 1.52, 14.15, cos(a) * 1.52, 6)
  }
  cyl(dark, 1.85, 1.89, 0.23, 0, 15.31, 0)
  cyl(red, 0.42, 1.9, 1.27, 0, 16.03, 0)
  cyl(dark, 0.42, 0.52, 0.22, 0, 16.74, 0)
  cyl(dark, 0.03, 0.079, 1.66, 0, 17.55, 0, 8)
  add(new T.SphereGeometry(0.16, 8, 6), brass, 0, 17.23, 0)
  // Teal painted entrance, steps and lantern
  const stairs = [],
    treads = modelKit()
  for (let i = 0; i < 4; i++) {
    const y = 0.06 + i * 0.17,
      z = 4.45 - i * 0.37
    treads.box(slate, 2.35, 0.2, 1.5, -0.83, y, z, 0, -0.21)
    stairs.unshift({ y: 18.1 + y, z })
  }
  box(0xf5dbaa, 1.93, 2.83, 0.53, -0.58, 2.03, 2.54, 0, -0.22)
  box(dark, 1.65, 2.65, 0.41, -0.62, 1.99, 2.7, 0, -0.22)
  box(0x357580, 1.46, 2.55, 0.39, -0.65, 1.94, 2.78, 0, -0.22)
  box(red, 2.26, 0.18, 1.02, -0.62, 3.48, 2.73, 0.16, -0.22)
  add(new T.SphereGeometry(0.097, 8, 6), brass, -0.18, 1.92, 3.16)
  const tower = finish()
  tower.position.set(26, 18, -19)
  const steps = treads.finish()
  steps.userData.walkable = true
  tower.add(steps)
  scene.add(tower)
  const lantern = new T.Mesh(
    new T.CylinderGeometry(1.48, 1.48, 2.2, 10),
    new T.MeshBasicMaterial({ color: 0x55737b })
  )
  lantern.position.set(26, 32.13, -19)
  const flare = glow(texture, 0xffb33a, 14)
  const stripe = glow(texture, 0xffea86, 29, 1.1)
  flare.position.copy(lantern.position)
  stripe.position.copy(lantern.position)
  scene.add(lantern, flare, stripe)
  const rig = new T.Group()
  rig.position.copy(lantern.position)
  const light = new T.Mesh(
    new T.ConeGeometry(9, 95, 32, 1, true),
    new T.ShaderMaterial({
      transparent: true,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 n, eye;
        varying float strength;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.);
          n = normalMatrix * normal;
          eye = -mv.xyz;
          strength = uv.y;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 n, eye;
        varying float strength;
        void main() {
          float chord = abs(dot(normalize(n), normalize(eye)));
          float haze = smoothstep(.01, .98, chord) * smoothstep(2., 16., length(eye));
          gl_FragColor = vec4(1.,.77,.33, .24 * haze * pow(max(0.,strength),1.82));
        }`
    })
  )
  light.rotation.x = -PI / 2
  light.position.z = 47.5
  rig.add(light)
  scene.add(rig)
  const beaconColor = new T.Color(0xffe897)
  const off = new T.Color(0x456272)
  const lamp = new T.PointLight(0xffac44, 0, 22, 1.45)
  lamp.position.set(26, 32.1, -19)
  scene.add(lamp)
  const deck = lookout(scene, texture)
  function floor(x, z, feet) {
    x -= 26
    z += 19
    if (Math.abs(x) > 9 || Math.abs(z) > 9) return -Infinity
    if (deck.supports(x, z, feet)) return deck.level
    if (z > 2.3 && z < 5.6) {
      for (const stair of stairs) {
        const a = x + 0.83,
          b = z - stair.z
        if (Math.abs(a * cos(0.21) + b * sin(0.21)) < 1.175 && Math.abs(b * cos(0.21) - a * sin(0.21)) < 0.75)
          return stair.y
      }
    }
    return -Infinity
  }
  function update(time, lit, ignition, viewer) {
    deck.gallery.visible = lit
    const ambient = T.MathUtils.smoothstep(viewer.distanceTo(lamp.position), 7, 20)
    lantern.material.color.copy(lit ? beaconColor : off)
    flare.visible = stripe.visible = rig.visible = lit
    lamp.intensity = lit ? 17 + 88 * ambient + ignition * 1350 : 0
    flare.material.opacity = stripe.material.opacity = 0.08 + 0.72 * ambient
    rig.rotation.y = time * 0.65
    flare.scale.setScalar(lit ? 19 + sin(time * 1.7) + ignition * 47 : 0)
    stripe.scale.set(30 + ignition * 98, 1 + ignition * 5, 1)
  }
  return { update, deck, floor }
}

export function createShards(scene, height, texture) {
  const places = [
    [10, 38, 'Sunward Hill'],
    [-47, 56, 'Shell Beach'],
    [0, -48, 'North Pass'],
    [31, -50, 'Dawn Peak'],
    [68, 16, 'East Haven'],
    [42, 28, 'Foxglove'],
    [12, 3, 'Gull Point']
  ]
  const amber = new T.MeshStandardMaterial({
    color: 0xffcc33,
    emissive: 0xff8b0e,
    emissiveIntensity: 0.9,
    flatShading: true
  })
  const gold = new T.MeshBasicMaterial({ color: 0xffef99 })
  const ring = new T.TorusGeometry(0.62, 0.021, 5, 36)
  const stone = new T.OctahedronGeometry(0.38)
  const edge = new T.EdgesGeometry(stone)
  const glint = new T.LineBasicMaterial({ color: 0xfff5ba })
  const shards = places.map(([x, z, name], i) => {
    const group = new T.Group()
    const y = height(x, z)
    group.position.set(x, y + 1.52, z)
    const gem = new T.Mesh(stone, amber)
    gem.add(new T.LineSegments(edge, glint))
    gem.scale.y = 1.83
    const hoop = new T.Mesh(ring, gold)
    const aura = glow(texture, 0xffad26, 4.5)
    const core = glow(texture, 0xffd732, 1.8)
    const dust = new T.Group()
    for (let k = 0; k < 8; k++) {
      const bit = new T.Mesh(stone, gold)
      bit.scale.set(0.052, 0.116, 0.052)
      bit.position.set(0.79 * sin(k * 2.3), k * 0.29 - 1, 0.79 * cos(k * 2.3))
      dust.add(bit)
    }
    group.add(gem, hoop, aura, core, dust)
    scene.add(group)
    return {
      x,
      y,
      z,
      name,
      group,
      found: false,
      update(t) {
        group.position.y = y + 1.52 + 0.15 * sin(t * 2 + i)
        gem.rotation.y = t * 1.5 + i
        hoop.rotation.set(0.48 * sin(t * 1.6 + i), t * 1.25 + i, 0.27)
        dust.rotation.y = -t
        aura.scale.setScalar(4.2 + 0.45 * sin(3 * t + i))
      }
    }
  })
  return shards
}
