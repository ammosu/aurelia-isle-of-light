// Full quest simulation, using the actual generated world and movement code.
// Node does no drawing here. Browser-specific visuals are checked separately.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../src/game.js'
import { createMotor } from '../src/motion.js'
import { trails } from '../src/island.js'

const still = { forward: 0, side: 0, jump: false, turn: 0, tilt: 0 }
const events = []
let result
const game = createGame(
  { render() {} },
  16 / 9,
  {
    land() {},
    jump() {},
    glide() {},
    update() {},
    collect(n) {
      events.push(n)
    },
    win() {
      events.push('lit')
    }
  },
  {
    found() {},
    won(stats) {
      result = stats
      events.push('won')
    }
  }
)
const step = (input = still, dt = 1 / 30) => game.render(dt, 'play', input)
const pos = game.motor.position

test('the first shard is reachable from the start by walking straight', () => {
  game.reset()
  for (let i = 0; i < 66; i++) step({ ...still, forward: 1 })
  assert.equal(game.count, 1)
  assert.ok(game.shards[0].found)
})
test('follow the footpaths on a continuous run, collecting all seven and winning once', () => {
  game.reset()
  events.length = 0
  const [south, east] = trails
  const itinerary = [
    ...south.slice(0, 6).reverse(),
    ...south.slice(1, 15),
    ...south.slice(11, 14).reverse(),
    ...east.slice(1, 15)
  ]
  for (const [x, z] of itinerary) {
    let distance = Infinity
    for (let frame = 0; frame < 175; frame++) {
      distance = Math.hypot(pos.x - x, pos.z - z)
      if (distance < 0.56) break
      game.view.yaw = Math.atan2(x - pos.x, pos.z - z)
      step({ ...still, forward: 1, fast: distance > 1.4 })
      assert.ok(Number.isFinite(pos.y))
      assert.ok(pos.y + 0.01 >= game.height(pos.x, pos.z))
    }
    assert.ok(distance < 0.56, 'Path blocked on the way to ' + [x, z] + ' at ' + pos.toArray())
  }
  for (let i = 0; i < 90; i++) step()
  assert.deepEqual(events, [1, 2, 3, 4, 5, 6, 7, 'lit', 'won'])
  assert.equal(game.count, 7)
  game.reset()
  assert.equal(game.count, 0)
  assert.ok(game.shards.every((s) => !s.found))
})
test('day presets wrap back to the warm opening light', () => {
  game.reset()
  for (const expected of [0.75, 0.48, 0.25, 0.02]) {
    game.cycle()
    for (let i = 0; i < 75; i++) step()
    assert.ok(Math.abs(game.phase - expected) < 0.005)
  }
})
test('jump height and landing are stable at varied frame rates', () => {
  for (const fps of [15, 30, 60, 120]) {
    const m = createMotor(() => 1, [])
    let top = 0,
      landings = 0
    for (let i = 0; i < fps; i++) {
      const evt = m.advance(1 / fps, { ...still, jump: i === 0 }, 0)
      if (evt.landed) landings++
      top = Math.max(m.position.y, top)
    }
    assert.ok(top > 2.3 && top < 2.4)
    assert.equal(landings, 1)
    assert.ok(m.grounded)
  }
})
test('swim at the waterline and walk back onto the beach', () => {
  const m = createMotor((x, z) => z * 0.2, [])
  m.reset(0, 1)
  for (let i = 0; i < 100; i++) m.advance(1 / 30, { ...still, forward: 1 }, 0)
  assert.ok(m.swimming && !m.grounded)
  assert.equal(m.position.y, -1.25)
  for (let i = 0; i < 125; i++) m.advance(1 / 30, { ...still, forward: -1 }, 0)
  assert.ok(m.grounded && !m.swimming)
  assert.ok(m.position.y > 0)
})
test('trees block travel into the trunk', () => {
  const m = createMotor(() => 0, [{ x: 8, z: 46, r: 0.5 }])
  for (let i = 0; i < 60; i++) m.advance(1 / 20, { ...still, forward: 1, fast: true }, 0)
  assert.ok(m.position.z >= 46.76 && m.position.z < 46.8)
})

test('holding jump unfolds the sail, and release restores free fall', () => {
  const coast = (x, z) => (z > 45 ? 12 : 0)
  const m = createMotor(coast, [])
  let deployments = 0
  for (let i = 0; i < 85; i++) {
    const event = m.advance(1 / 60, { ...still, jump: i === 0, glide: true, forward: 1 }, 0)
    if (event.opened) deployments++
  }
  assert.equal(deployments, 1)
  assert.ok(m.gliding && m.position.y > 10)
  assert.ok(m.vy > -2 && m.vy < 0)
  for (let i = 0; i < 10; i++) m.advance(1 / 60, still, 0)
  assert.equal(m.gliding, false)
  assert.ok(m.vy < -4)
  for (let i = 0; i < 90; i++) m.advance(1 / 60, still, 0)
  assert.equal(m.position.y, 0)
  assert.equal(m.grounded, true)
})

test('the sail closes automatically on splashdown', () => {
  const m = createMotor((x, z) => (z > 47 ? 4 : -5), [])
  for (let i = 0; i < 300; i++) m.advance(1 / 60, { ...still, jump: i === 0, glide: true, forward: 1 }, 0)
  assert.equal(m.gliding, false)
  assert.equal(m.swimming, true)
  assert.equal(m.position.y, -1.25)
})

test('a pinned marker only targets uncollected shards', async () => {
  const { shardAt } = await import('../src/map.js')
  const map = { getBoundingClientRect: () => ({ left: 100, top: 50, width: 360, height: 360 }) }
  const shard = { x: 10, z: 38, found: false }
  assert.equal(shardAt(map, 295, 287, [shard]), shard)
  shard.found = true
  assert.equal(shardAt(map, 295, 287, [shard]), undefined)
})

test('the compass holds Gull Point throughout the opening walk', () => {
  game.reset()
  for (let i = 0; i < 270; i++) {
    step({ ...still, forward: 1 })
    if (game.count === 1) assert.equal(game.navigation.target.name, 'Gull Point')
  }
  assert.equal(game.count, 2)
  assert.equal(game.navigation.target.name, 'Foxglove')
})

test('a manual pin survives other pickups, cycles with arrows and clears on arrival', () => {
  game.reset()
  const nav = game.navigation
  nav.pin(game.shards[3])
  for (let i = 0; i < 70; i++) step({ ...still, forward: 1 })
  assert.equal(game.count, 1)
  assert.equal(nav.target.name, 'Dawn Peak')
  nav.cycle(-1)
  assert.equal(nav.target.name, 'East Haven')
  nav.cycle(1)
  game.motor.reset(nav.target.x, nav.target.z)
  step(still, 0)
  assert.equal(game.count, 1, 'a paused resize should not trigger a pickup')
  step()
  assert.equal(nav.pinned, null)
  assert.equal(nav.target.name, 'North Pass')
  nav.pin(game.shards[3])
  assert.equal(nav.pinned, null)
})

test('a sprint jump can collect the first shard from just above its glow', () => {
  game.reset()
  for (let i = 0; i < 48; i++) step({ ...still, fast: true, forward: 1, jump: i === 15, glide: i >= 15 })
  assert.equal(game.count, 1)
})

test('pressing face once per stop leads to a complete sprint and dry glide across the bay', () => {
  game.reset()
  result = null
  events.length = 0
  const { navigation: nav, motor } = game
  const run = { ...still, forward: 1, fast: true }
  let water = false,
    glide = 0
  for (const name of [
    'Sunward Hill',
    'Gull Point',
    'Foxglove',
    'East Haven',
    'Dawn Peak',
    'North Pass',
    'Shell Beach'
  ]) {
    const target = nav.target
    assert.equal(target.name, name)
    if (game.count >= 2) assert.ok(nav.face())
    for (let i = 0; i < 420 && !target.found; i++) {
      const bay = name === 'Shell Beach'
      step({ ...run, jump: bay && i === 8, glide: bay && i >= 8 })
      if (motor.swimming) water = true
      if (motor.gliding) glide++
    }
    assert.ok(target.found, 'missed ' + name + ' at ' + pos.toArray())
  }
  assert.equal(water, false)
  assert.ok(glide > 150)
  assert.equal(nav.target, null)
  assert.equal(nav.face(), false)
  const arrived = pos.clone()
  for (let i = 0; i < 38 && !result; i++) step({ ...run, jump: true, glide: true })
  assert.ok(pos.distanceTo(arrived) < 2.5)
  assert.ok(motor.speed < 0.12)
  assert.ok(result.elapsed > 30 && result.elapsed < 42)
  assert.ok(result.travelled > 310 && result.travelled < 385)
  assert.ok(result.flown > 62)
  assert.deepEqual(events, [1, 2, 3, 4, 5, 6, 7, 'lit', 'won'])
  assert.equal(game.finaleReady, false)
  game.revealFinale()
  assert.equal(game.finaleReady, true)
  for (let i = 0; i < 45; i++) step()
  assert.equal(events.filter((e) => e === 'won').length, 1)
  game.reset()
  assert.equal(nav.target.name, 'Sunward Hill')
  assert.equal(game.finaleReady, false)
})

test('the lighthouse stairs support the traveler and the lookout unlocks after victory', () => {
  game.reset()
  assert.equal(game.visitLookout(), false)
  game.motor.reset(25.1, -12.8)
  game.view.yaw = 0
  for (let i = 0; i < 12; i++) step({ ...still, forward: 1 })
  assert.ok(game.atEntrance && pos.y > 18.3)
  for (const shard of game.shards) {
    game.motor.reset(shard.x, shard.z)
    step()
  }
  for (let i = 0; i < 40; i++) step()
  assert.equal(game.restored, true)
  game.render(1 / 30, 'won', still)
  assert.equal(game.visitLookout(), true)
  assert.ok(game.onLookout && pos.y > 30)
  for (let i = 0; i < 15; i++) step()
  assert.ok(game.onLookout && game.motor.grounded)
  for (let i = 0; i < 90; i++) step({ ...still, jump: i === 0, glide: true })
  assert.ok(game.motor.gliding && !game.onLookout && pos.y > 24)
  assert.equal(game.visitLookout(), true)
  assert.ok(game.onLookout && !game.motor.gliding)
  game.reset()
  assert.ok(!game.restored && !game.onLookout)
})
