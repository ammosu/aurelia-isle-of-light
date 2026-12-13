import * as T from 'three'
import { modelKit } from './beacon.js'

const { sin, cos, PI } = Math
const { damp, lerp } = T.MathUtils

// The wings fold into the traveler's pack. The section curves from the
// spar to the trailing edge, with a little extra fullness between ribs.
export function createGlider(root) {
  const anchor = new T.Group()
  root.add(anchor)
  const wood = 0x805031,
    gold = 0xf6ba46,
    ink = 0x25596a,
    cloth = 0xffdc91,
    trim = 0xeb6136
  const wings = []
  const tips = []
  function point(s, u, v) {
    const x = s * (0.028 + 2.15 * u)
    const arch = 0.28 * sin(PI * u) - 0.24 * u
    const chord = 1.78 * (1 - u * 0.77)
    const y = arch + 0.285 * sin(PI * v) * (1 - u * 0.6) - 0.102 * v + 0.047 * sin(u * PI * 6) ** 2
    return new T.Vector3(x, y, (u - 0.5) * 0.94 + chord * (v - 0.39))
  }
  for (const s of [-1, 1]) {
    const { add, beam, finish } = modelKit()
    function patch(u, v, w, h, c) {
      const a = point(s, u, v),
        b = point(s, u + w, v),
        d = point(s, u, v + h),
        e = point(s, u + w, v + h)
      const mesh = new T.BufferGeometry()
      mesh.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...e, ...a, ...e, ...d], 3))
      mesh.computeVertexNormals()
      add(mesh, c, 0, 0, 0)
    }
    for (let i = 0; i < 12; i++) {
      const u = i / 12
      for (let j = 0; j < 8; j++) {
        let c = i % 4 < 2 ? cloth : 0xffecb3
        if (i >= 9 || j < 1 || j === 7) c = ink
        if (i === 8 || j === 1 || j === 6) c = gold
        if (((i === 5 || i === 6) && (j === 3 || j === 4)) || i === 0 || i === 11) c = trim
        patch(u, j / 8, 1 / 12, 1 / 8, c)
        if (i % 2 === 0) beam(i === 0 ? wood : gold, 0.014, point(s, u, j / 8), point(s, u, (j + 1) / 8), 5)
      }
      beam(wood, 0.029, point(s, u, 0), point(s, u + 1 / 12, 0))
      beam(trim, 0.022, point(s, u, 1), point(s, u + 1 / 12, 1))
    }
    const grip = new T.Vector3(s * 0.555, -0.93, -0.305)
    beam(wood, 0.036, new T.Vector3(s * 0.39, -0.93, -0.305), new T.Vector3(s * 0.77, -0.93, -0.305))
    for (const [u, v] of [
      [0.17, 0.1],
      [0.69, 0.04],
      [0.7, 0.87]
    ]) {
      beam(wood, 0.013, grip, point(s, u, v), 5)
    }
    const wing = finish()
    wing.material.side = T.DoubleSide
    anchor.add(wing)
    const tip = new T.Object3D()
    tip.position.copy(point(s, 1, 1))
    wing.add(tip)
    tips.push(tip)
    wings.push({ s, wing })
  }
  let amount = 0,
    bank = 0,
    previous = 0
  function update(time, dt, open, yaw) {
    const delta = Math.atan2(sin(yaw - previous), cos(yaw - previous))
    previous = yaw
    const target = dt && open ? -T.MathUtils.clamp((delta / dt) * 0.14, -0.34, 0.34) : 0
    bank = damp(bank, target, 8, dt)
    amount = damp(amount, open ? 1 : 0, open ? 12 : 17, dt)
    anchor.visible = amount > 0.015
    if (!anchor.visible) return 0
    anchor.position.set(0, lerp(1.23, 2.39, amount), 0.2 - 0.18 * amount)
    anchor.rotation.z = bank * 0.69 + 0.019 * sin(time * 3.1)
    anchor.scale.setScalar(amount)
    for (const { s, wing } of wings) {
      wing.rotation.z = s * (-1.12 * (1 - amount) + 0.032 * sin(time * 5.2))
      wing.rotation.x = 0.08 * sin(time * 2.16)
    }
    return amount
  }
  return {
    update,
    tips,
    reset(yaw) {
      previous = yaw
      amount = bank = 0
      anchor.visible = false
    },
    get bank() {
      return bank
    }
  }
}
