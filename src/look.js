import { MathUtils } from 'three'

const { clamp } = MathUtils
export const MIN_PITCH = -0.37
export const MAX_PITCH = 1.26
const DEFAULT_PITCH = 0.175
const MOUSE_GAIN = 0.0036 // radians per pixel, independent of window size

export function readLookSettings(storage) {
  const settings = { invertY: false, sensitivity: 100 }
  try {
    settings.invertY = storage.getItem('aurelia.invertY') === '1'
    const saved = Number(storage.getItem('aurelia.lookSensitivity'))
    if (saved >= 25 && saved <= 250) settings.sensitivity = saved
  } catch {
    // Private browsing and file URLs can disable persistence.
  }
  return settings
}

export function lookDelta(dx, dy, grab, height, settings) {
  const gain = grab ? -4.35 / Math.max(550, height) : (MOUSE_GAIN * settings.sensitivity) / 100
  return [dx * gain, dy * gain * (settings.invertY ? -1 : 1)]
}

// The chase camera, compass and movement all use one heading. Only the
// unconsumed mouse displacement is filtered, never the absolute heading.
export function createLook(view) {
  let pendingX = 0,
    pendingY = 0,
    turnTime = 0,
    tiltTime = 0
  let centering = null
  function stop() {
    pendingX = pendingY = turnTime = tiltTime = 0
    centering = null
  }
  function turn(dx, dy) {
    if (!Number.isFinite(dx + dy) || !(dx || dy)) return
    centering = null
    pendingX += dx
    pendingY = clamp(view.pitch + pendingY + dy, MIN_PITCH, MAX_PITCH) - view.pitch
  }
  function center(heading, pitch = DEFAULT_PITCH, bearing = null) {
    stop()
    const angle = heading - view.yaw
    const delta = Math.atan2(Math.sin(angle), Math.cos(angle))
    centering = {
      yaw: view.yaw,
      pitch: view.pitch,
      delta,
      bearing,
      target: clamp(pitch, MIN_PITCH, MAX_PITCH),
      duration: (bearing ? 0.18 : 0.12) + (0.26 * Math.abs(delta)) / Math.PI,
      elapsed: 0
    }
  }
  function advance(dt, input, reducedMotion) {
    if (dt <= 0) return
    const turn = input.turn || 0,
      tilt = input.tilt || 0
    if (turn || tilt) centering = null
    if (centering) {
      const c = centering
      c.elapsed += dt
      if (c.bearing) {
        // A runner can cover several metres during a large turn. Adjust the
        // endpoint only while turning, following the same arc across north.
        const correction = c.bearing() - c.yaw - c.delta
        c.delta += Math.atan2(Math.sin(correction), Math.cos(correction))
      }
      const mix = reducedMotion ? 1 : MathUtils.smoothstep(c.elapsed, 0, c.duration)
      view.yaw = c.yaw + mix * c.delta
      view.pitch = c.pitch + mix * (c.target - c.pitch)
      if (mix === 1) centering = null
      return
    }
    // A tap is a fine adjustment. A held key reaches full rate quickly,
    // with no continued rotation once the key is released.
    turnTime = turn ? turnTime + dt : 0
    tiltTime = tilt ? tiltTime + dt : 0
    const ramp = (held) => 0.48 + 0.52 * MathUtils.smoothstep(held - dt / 2, 0, 0.115)
    const fraction =
      reducedMotion || Math.abs(pendingX) + Math.abs(pendingY) < 0.0001 ? 1 : 1 - Math.exp(-dt / 0.012)
    view.yaw += pendingX * fraction + turn * ramp(turnTime) * dt * 2.4
    view.pitch = clamp(
      view.pitch + pendingY * fraction + tilt * ramp(tiltTime) * dt * 1.2,
      MIN_PITCH,
      MAX_PITCH
    )
    pendingX *= 1 - fraction
    pendingY *= 1 - fraction
  }
  return { stop, turn, center, advance }
}

export function bindLook(canvas, view, settings, isPlaying) {
  let pointer = null,
    mouse = false,
    locked = false
  let lastX = 0,
    lastY = 0

  function end() {
    const id = pointer
    pointer = null
    mouse = false
    locked = false
    if (id !== null && canvas.hasPointerCapture?.(id)) canvas.releasePointerCapture(id)
    if (document.pointerLockElement === canvas) document.exitPointerLock?.()
    canvas.classList.remove('looking')
  }
  function lockChanged() {
    if (document.pointerLockElement === canvas) {
      // A quick click can finish before the browser grants pointer lock.
      if (!mouse || !isPlaying()) end()
      else locked = true
    } else if (locked) {
      end()
    }
  }
  document.addEventListener('pointerlockchange', lockChanged)
  function begin(e) {
    // A fresh right press supersedes a missed release outside the window.
    if (mouse && e.pointerId === pointer && e.button === 2) end()
    if (!isPlaying() || pointer !== null) return
    mouse = e.pointerType === 'mouse'
    if (mouse && e.button !== 2) {
      mouse = false
      return
    }
    pointer = e.pointerId
    lastX = e.clientX
    lastY = e.clientY
    // Capture also keeps drags usable when pointer lock is unavailable.
    try {
      canvas.setPointerCapture?.(pointer)
    } catch {}
    if (mouse) {
      canvas.classList.add('looking')
      try {
        canvas.requestPointerLock?.()?.catch?.(() => {})
      } catch {}
    }
  }
  canvas.addEventListener('pointerdown', begin)
  // A right drag may start over a HUD button. The left button and touch
  // still belong to that button, even when the play surface is underneath.
  window.addEventListener('pointerdown', (e) => {
    if (e.target !== canvas && e.pointerType === 'mouse' && e.button === 2 && isPlaying()) {
      e.preventDefault()
      begin(e)
    }
  })
  window.addEventListener('pointermove', (e) => {
    // With another button down, pressing the right button sends a
    // pointermove with button=2 instead of a second pointerdown.
    if (pointer === null && e.pointerType === 'mouse' && e.button === 2 && e.buttons & 2 && e.buttons & 5)
      return begin(e)
    if (pointer === null || e.pointerId !== pointer) return
    if (!isPlaying() || (mouse && !(e.buttons & 2))) return end()
    const relative = mouse && document.pointerLockElement === canvas
    const dx = relative ? e.movementX : e.clientX - lastX
    const dy = relative ? e.movementY : e.clientY - lastY
    lastX = e.clientX
    lastY = e.clientY
    view.look.turn(...lookDelta(dx, dy, !mouse, innerHeight, settings))
  })
  window.addEventListener('pointerup', (e) => {
    if (e.pointerId === pointer && (!mouse || e.button === 2 || !(e.buttons & 2))) end()
  })
  // With multiple buttons held, pointerup only fires on the last release.
  window.addEventListener('mouseup', (e) => {
    if (mouse && e.button === 2) end()
  })
  window.addEventListener('pointercancel', (e) => {
    if (e.pointerId === pointer) end()
  })
  canvas.addEventListener('lostpointercapture', (e) => {
    // Successfully locking the mouse also releases its previous capture.
    if (e.pointerId === pointer && (!mouse || document.pointerLockElement !== canvas)) end()
  })
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  window.addEventListener('contextmenu', (e) => {
    if (isPlaying()) e.preventDefault()
  })
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!isPlaying() || e.ctrlKey) return
      e.preventDefault()
      const pixels = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 300 : 1)
      view.zoom = clamp(view.zoom + clamp(pixels * 0.004, -1.2, 1.2), 3, 10)
    },
    { passive: false }
  )
  return end
}
