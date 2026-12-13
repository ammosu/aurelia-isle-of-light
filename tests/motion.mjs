import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { createMotor, createView } from '../src/motion.js'
import { height } from '../src/island.js'
import { lookDelta, MIN_PITCH } from '../src/look.js'

const still = { forward: 0, side: 0 }
const run = { forward: 1, side: 0, fast: true }
const dt = 1 / 60

test('a sprint stops quickly and an immediate reversal moves back within 100 ms', () => {
  for (const fps of [15, 30, 60, 120, 144]) {
    const m = createMotor(() => 0, [])
    for (let i = 0; i < fps; i++) m.advance(1 / fps, run, 0)
    const start = m.position.z
    for (let i = 0; i < fps; i++) m.advance(1 / fps, still, 0)
    assert.ok(start - m.position.z < 0.39)
    assert.ok(m.speed < 0.001)
    for (let i = 0; i < fps; i++) m.advance(1 / fps, run, 0)
    const reverse = m.position.z
    for (let i = 0; i < 10; i++) m.advance(0.01, { ...run, forward: -1 }, 0)
    assert.ok(m.position.z > reverse)
  }
})

test('running downhill follows moderate slopes at all frame rates', () => {
  for (const fps of [15, 30, 60, 120, 144]) {
    const m = createMotor((x, z) => z * 0.98, [])
    for (let i = 0; i < fps; i++) {
      m.advance(1 / fps, run, 0)
      assert.ok(m.grounded)
    }
  }
})

test('jump grace works just after the edge and a buffered tap works just before landing', () => {
  const m = createMotor((x, z) => (z > 48 ? 3 : 0), [])
  while (m.grounded) m.advance(dt, run, 0)
  for (let i = 0; i < 3; i++) m.advance(dt, run, 0)
  assert.equal(m.advance(dt, { ...run, jump: true }, 0).jumped, true)
  assert.equal(m.advance(dt, { ...run, jump: true }, 0).jumped, false)
  for (let i = 0; i < 100 && m.position.y > 0.6; i++) m.advance(dt, still, 0)
  assert.equal(m.grounded, false)
  m.advance(dt, { ...still, jump: true }, 0)
  for (let i = 0; i < 8; i++) m.advance(dt, still, 0)
  assert.ok(m.vy > 4)
})

test('glider banks without W and the brake keeps the current forward course', () => {
  const m = createMotor((x, z) => (z > 46 ? 14 : 0), [])
  for (let i = 0; i < 80; i++) m.advance(dt, { ...run, jump: !i, glide: true }, 0)
  const start = m.position.clone()
  for (let i = 0; i < 60; i++) m.advance(dt, { ...still, side: 1, glide: true }, 0)
  assert.ok(m.position.x > start.x + 4 && m.position.z < start.z - 5)
  const before = m.position.z
  for (let i = 0; i < 45; i++) m.advance(dt, { ...still, forward: -1, glide: true }, 0)
  assert.ok(m.gliding && m.speed < 2 && m.position.z < before)
  assert.ok(Math.abs(m.heading) < 0.02)
})

test('the sail clears low rocks and travelers can land on a ledge', () => {
  const m = createMotor((x, z) => (z > 47 ? 7 : 0), [{ x: 8, z: 39, r: 2, top: 2, ledge: true }])
  for (let i = 0; i < 90; i++) m.advance(dt, { ...run, glide: true, jump: !i }, 0)
  assert.ok(m.gliding && m.position.z < 36)
  const dock = createMotor((x, z) => (z > 47 ? 3 : 0), [{ x: 8, z: 42, r: 3, top: 1, ledge: true }])
  for (let i = 0; i < 96; i++) dock.advance(dt, i < 45 ? run : still, 0)
  assert.equal(dock.position.y, 1)
  assert.equal(dock.grounded, true)
})

test('a head-on fence post deflects the traveler without blocking the trail', () => {
  const m = createMotor(() => 0, [{ x: 8, z: 47, r: 0.105, top: 1 }])
  for (let i = 0; i < 90; i++) {
    m.advance(dt, run, 0)
    assert.ok(Math.hypot(m.position.x - 8, m.position.z - 47) >= 0.3749)
  }
  assert.ok(m.position.z < 42)
})

test('camera stays clear of terrain and water without lunging at the shoreline', () => {
  for (const [x, z, yaw] of [
    [8, 49, 0.042],
    [-38, 45, 0]
  ]) {
    const camera = new PerspectiveCamera(56, 16 / 9, 0.08, 1100)
    const view = createView(camera, height, [])
    const m = createMotor(height, [])
    m.reset(x, z)
    view.yaw = yaw
    view.update(m, 2, 1, 0, true)
    for (let i = 0; i < 180; i++) {
      const prev = camera.position.clone()
      m.advance(dt, run, yaw)
      view.update(m, dt, 1, i * dt, true)
      const p = camera.position
      assert.ok(p.y >= Math.max(0.35, height(p.x, p.z) + 0.2))
      assert.ok(p.distanceTo(prev) < 0.34, 'camera jumped near ' + m.position.toArray())
    }
  }
})

test('reversing vertical look responds even when a slope limits the lens', () => {
  const cam = new PerspectiveCamera(56, 16 / 9, 0.08, 1100)
  const view = createView(cam, height, [])
  const m = createMotor(height, [])
  view.pitch = MIN_PITCH
  view.update(m, 2, 1, 0, true)
  const prev = cam.getWorldDirection(new Vector3())
  view.pitch += 0.08
  view.update(m, dt, 1, 0, true)
  assert.ok(prev.angleTo(cam.getWorldDirection(new Vector3())) > 0.015)
})

test('actual right-drag angles at spawn match on both axes with inverted look and terrain assist', () => {
  const cam = new PerspectiveCamera(56, 16 / 9, 0.08, 1100)
  const m = createMotor(height, [])
  for (const sensitivity of [25, 100, 165, 250]) {
    for (const invertY of [true, false]) {
      const v = createView(cam, height, [])
      v.yaw = 0
      v.update(m, 1, 1, 0, false)
      const initial = cam.getWorldDirection(new Vector3())
      v.look.turn(...lookDelta(24, 24, false, 1080, { invertY, sensitivity }))
      for (let i = 0; i < 18; i++) {
        v.look.advance(1 / 30, still, false)
        v.update(m, 1 / 30, 1, 0, false)
      }
      const direction = cam.getWorldDirection(new Vector3())
      const dx = Math.atan2(direction.x, -direction.z)
      const dy = Math.asin(initial.y) - Math.asin(direction.y)
      assert.ok(dx > 0)
      assert.ok(Math.abs(dx - (invertY ? -dy : dy)) < 0.0003, 'uneven rotation at ' + sensitivity + '%')
    }
  }
})

test('a sign on the orbit never jerks the camera overhead', () => {
  const cam = new PerspectiveCamera(56, 16 / 9, 0.08, 1100)
  const view = createView(cam, height, [{ x: 30.8, z: -16, top: height(30.8, -16) + 2.9, r: 0.17 }])
  const m = createMotor(height, [])
  m.reset(31.39, -16.58)
  view.yaw = 0.2
  view.update(m, 2, 1, 0, true)
  for (let i = 0; i < 40; i++) {
    const before = cam.position.clone()
    view.yaw += 0.04
    view.update(m, dt, 1, 0, true)
    assert.ok(cam.position.distanceTo(before) < 0.42)
  }
})

test('the starting crest leaves a clear line of sight to the boots', () => {
  for (const fast of [false, true]) {
    const cam = new PerspectiveCamera(56, 16 / 9, 0.08, 1100)
    const view = createView(cam, height, [])
    const m = createMotor(height, [])
    view.update(m, 2, 1, 0, false)
    const point = new Vector3()
    for (let frame = 0; frame < 150; frame++) {
      m.advance(dt, { ...run, fast }, view.yaw)
      view.update(m, dt, 1, frame * dt, false)
      for (let i = 1; i < 32; i++) {
        const t = i / 32
        point.lerpVectors(m.position, cam.position, t)
        assert.ok(point.y + 0.12 * (1 - t) >= height(point.x, point.z), 'boots occluded at frame ' + frame)
      }
    }
  }
})

test('turning immediately after Play keeps the traveler on screen through the transition', () => {
  const lens = new PerspectiveCamera(51, 16 / 9, 0.08, 1100)
  const v = createView(lens, height, [])
  const m = createMotor(height, [])
  for (let i = 1; i <= 60; i++) {
    if (i <= 20) v.look.turn(Math.PI / 20, 0)
    v.look.advance(dt, still, false)
    m.advance(dt, run, v.yaw)
    v.update(m, dt, i / 60, i / 60, false)
    lens.updateMatrixWorld()
    const torso = m.position.clone()
    torso.y += 1.2
    torso.project(lens)
    assert.ok(torso.z < 1 && Math.max(Math.abs(torso.x), Math.abs(torso.y)) < 0.72)
    const p = lens.position
    assert.ok(p.y > height(p.x, p.z) + 0.19)
  }
})
