import test from 'node:test'
import assert from 'node:assert/strict'
import { bindLook, createLook, lookDelta, readLookSettings, MAX_PITCH } from '../src/look.js'

const defaults = { invertY: false, sensitivity: 100 }
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`)

test('look preferences use the saved keys and tolerate missing or blocked storage', () => {
  const items = { 'aurelia.invertY': '1', 'aurelia.lookSensitivity': '165' }
  const storage = { getItem: (key) => items[key] }
  assert.deepEqual(readLookSettings(storage), { invertY: true, sensitivity: 165 })
  for (const value of ['invalid', '0', '251']) {
    items['aurelia.lookSensitivity'] = value
    assert.deepEqual(readLookSettings(storage), { invertY: true, sensitivity: 100 })
  }
  assert.deepEqual(readLookSettings(), defaults)
  const blocked = {
    getItem() {
      throw new Error('blocked')
    }
  }
  assert.deepEqual(readLookSettings(blocked), defaults)
})

test('mouse sensitivity scales both axes equally and only vertical look inverts', () => {
  const [x, y] = lookDelta(24, 24, false, 540, defaults)
  assert.ok(x > 0)
  near(y, x)
  const [right, up] = lookDelta(24, 24, false, 1080, { invertY: true, sensitivity: 150 })
  near(right, 1.5 * x)
  near(up, -1.5 * y)
})

test('E/X turn right and down, Q/Z reverse, and releasing keys stops rotation', () => {
  for (const sign of [1, -1]) {
    const view = { yaw: 0, pitch: 0 }
    const look = createLook(view)
    look.advance(1 / 60, { turn: sign, tilt: sign })
    assert.ok(view.yaw * sign > 0 && view.pitch * sign > 0)
    const released = { ...view }
    look.advance(1 / 60, {})
    assert.deepEqual(view, released)
  }
})

test('smoothing consumes the full delta at varied frame rates and stop clears pending input', () => {
  for (const fps of [30, 60, 120]) {
    const view = { yaw: 0, pitch: 0 }
    const look = createLook(view)
    look.turn(0.2, 0.4)
    for (let i = 0; i < fps / 2; i++) look.advance(1 / fps, {})
    near(view.yaw, 0.2)
    near(view.pitch, 0.4)
    look.turn(1, 1)
    look.stop()
    look.advance(1 / fps, {})
    near(view.yaw, 0.2)
    near(view.pitch, 0.4)
  }
})

test('centering takes the short arc across ±π and yields to fresh input', () => {
  const view = { yaw: Math.PI - 0.1, pitch: 0 }
  const look = createLook(view)
  look.center(-Math.PI + 0.1, 0.2)
  look.advance(0.05, {})
  assert.ok(view.yaw > Math.PI - 0.1 && view.yaw < Math.PI + 0.1)
  look.advance(0.4, {})
  near(view.yaw, Math.PI + 0.1)
  near(view.pitch, 0.2)
  look.center(0)
  look.turn(0.1, 10)
  look.advance(1 / 60, {}, true)
  near(view.yaw, Math.PI + 0.2)
  near(view.pitch, MAX_PITCH)
})

// Minimal DOM event surfaces. Granting lock separately from requesting it
// reproduces a browser completing the request after a quick button release.
function pointerRig(t) {
  const canvas = new EventTarget()
  const view = { yaw: 0, pitch: 0, zoom: 6 }
  view.look = createLook(view)
  const env = { document: new EventTarget(), window: new EventTarget(), innerHeight: 720 }
  for (const [key, value] of Object.entries(env)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key)
    globalThis[key] = value
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, key, previous)
      else delete globalThis[key]
    })
  }
  const { document, window } = env
  const lock = (element) => {
    document.pointerLockElement = element
    document.dispatchEvent(new Event('pointerlockchange'))
  }
  document.exitPointerLock = () => lock(null)
  canvas.classList = { add() {}, remove() {} }
  let requests = 0
  canvas.requestPointerLock = () => {
    requests++
  }
  bindLook(canvas, view, defaults, () => true)
  const send = (type, props = {}) => {
    const target = ['pointerdown', 'lostpointercapture', 'wheel'].includes(type) ? canvas : window
    const event = new Event(type, { cancelable: true })
    const mouse = { pointerId: 1, pointerType: 'mouse', button: 2, buttons: 2, clientX: 30, clientY: 30 }
    target.dispatchEvent(Object.assign(event, mouse, props))
    view.look.advance(1 / 60, {}, true)
    return event
  }
  return { canvas, view, document, lock, send, requests: () => requests }
}

test('only the right button requests lock and uses relative mouse motion until release', (t) => {
  const { canvas, view, document, lock, send, requests } = pointerRig(t)
  for (const button of [0, 1]) send('pointerdown', { button })
  assert.equal(requests(), 0)
  send('pointerdown')
  assert.equal(requests(), 1)
  lock(canvas)
  send('lostpointercapture')
  send('pointermove', { movementX: 20, movementY: 20 })
  const yaw = view.yaw
  assert.ok(yaw > 0)
  near(view.pitch, yaw)
  send('mouseup', { buttons: 1 }) // Left button still down.
  assert.equal(document.pointerLockElement, null)
  send('pointermove', { clientX: 100 })
  near(view.yaw, yaw)
})

test('a late grant is released, external unlock and cancel allow an immediate retry', (t) => {
  const { canvas, document, lock, send, requests } = pointerRig(t)
  send('pointerdown')
  send('pointerup', { buttons: 0 })
  lock(canvas)
  assert.equal(document.pointerLockElement, null)
  send('pointerdown')
  lock(canvas)
  lock(null)
  send('pointerdown')
  lock(canvas)
  send('pointercancel')
  assert.equal(document.pointerLockElement, null)
  send('pointerdown')
  assert.equal(requests(), 4)
})

test('denied lock uses client deltas and recovers from missed releases', (t) => {
  const { canvas, view, send } = pointerRig(t)
  canvas.requestPointerLock = () => Promise.reject(new Error('denied'))
  send('pointerdown')
  send('pointermove', { clientX: 45, clientY: 45 })
  const yaw = view.yaw
  assert.ok(yaw > 0 && view.pitch > 0)
  send('pointerdown', { clientX: 100 })
  send('pointermove', { clientX: 115 })
  near(view.yaw, 2 * yaw)
  send('lostpointercapture')
  send('pointermove', { clientX: 160 })
  near(view.yaw, 2 * yaw)
})

test('touch retains grab direction without requesting pointer lock', (t) => {
  const { view, send, requests } = pointerRig(t)
  send('pointerdown', { pointerType: 'touch', button: 0 })
  send('pointermove', { pointerType: 'touch', buttons: 1, clientX: 50, clientY: 50 })
  assert.ok(view.yaw < 0 && view.pitch < 0)
  assert.equal(requests(), 0)
})

test('right look also starts when another button was pressed first', (t) => {
  const { send, requests, view } = pointerRig(t)
  send('pointerdown', { button: 0, buttons: 1 })
  send('pointermove', { button: 2, buttons: 3 })
  assert.equal(requests(), 1)
  send('pointermove', { button: -1, buttons: 3, clientX: 45 })
  assert.ok(view.yaw > 0)
  const angle = view.yaw
  send('mouseup', { button: 2, buttons: 1 })
  send('pointermove', { button: -1, buttons: 1, clientX: 60 })
  near(view.yaw, angle)
})

test('a right drag over the HUD suppresses the context menu and captures the mouse', (t) => {
  const { send, requests, view } = pointerRig(t)
  const e = new Event('pointerdown', { cancelable: true })
  window.dispatchEvent(
    Object.assign(e, { pointerId: 1, pointerType: 'mouse', button: 2, clientX: 30, clientY: 30 })
  )
  assert.ok(e.defaultPrevented && send('contextmenu').defaultPrevented)
  assert.equal(requests(), 1)
  send('pointermove', { button: -1, buttons: 2, clientX: 40 })
  assert.ok(view.yaw > 0)
})

test('wheel zoom accepts pixels or lines and leaves Ctrl-wheel to the browser', (t) => {
  const { view, send } = pointerRig(t)
  const initial = view.zoom
  assert.ok(send('wheel', { deltaY: -3, deltaMode: 1 }).defaultPrevented)
  assert.ok(view.zoom < initial)
  send('wheel', { deltaY: 96, deltaMode: 0 })
  near(view.zoom, initial)
  assert.ok(!send('wheel', { deltaY: -20, ctrlKey: true }).defaultPrevented)
  near(view.zoom, initial)
})
