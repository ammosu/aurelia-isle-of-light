import { Vector3, MathUtils } from 'three'
import { createLook, MIN_PITCH } from './look.js'

const { sin, cos, hypot, min, max } = Math
const { damp, clamp } = MathUtils
export const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))

// A point on the ground, a capsule in the horizontal plane. Small steps
// keep collision and jump timing consistent on slower devices.
export function createMotor(height, obstacles) {
  const p = new Vector3()
  const m = { position: p, reset, advance }
  let vx, vz, grace, queued
  function reset(x = 8, z = 49, level = -Infinity) {
    const floor = height(x, z, level)
    p.set(x, max(-1.25, floor), z)
    vx = vz = queued = 0
    grace = 0.12
    const swimming = floor <= -1.25
    Object.assign(m, { heading: 0, speed: 0, vy: 0, grounded: !swimming, swimming, gliding: false })
  }
  function advance(dt, input, yaw) {
    let jumped = false,
      landed = false,
      opened = false
    if (input.jump) queued = 0.16
    if (input.coast) queued = 0
    const count = Math.ceil(dt * 100)
    for (let i = 0; i < count; i++) {
      const delta = dt / count
      const deploy = input.glide && !m.swimming && !m.grounded && m.vy < -0.52
      if (deploy && !m.gliding && p.y - max(height(p.x, p.z, p.y), -1.25) > 0.83) {
        m.gliding = true
        opened = true
      }
      if (!deploy) m.gliding = false
      // With the sail open, look to steer. A/D bank either side of that
      // course, even with W released. S flares the sail for a short landing.
      const brake = m.gliding ? clamp(-input.forward, 0, 1) : 0
      const cruise = input.fast ? 11.8 : 8.2
      const maxSpeed = m.swimming
        ? 3.9
        : m.gliding
          ? MathUtils.lerp(cruise, 1.65, brake)
          : input.fast
            ? 9
            : 5.2
      const forward = m.gliding ? 1 : input.forward
      const side = clamp(input.side, -1, 1)
      const scale = maxSpeed / max(1, hypot(forward, side))
      const dx = (sin(yaw) * forward + cos(yaw) * side) * scale
      const dz = (-cos(yaw) * forward + sin(yaw) * side) * scale
      const stopping = dx * vx + dz * vz <= 0
      const drag = input.coast
        ? 4.85
        : m.grounded
          ? stopping
            ? 26
            : 18
          : m.swimming
            ? 8
            : m.gliding
              ? brake
                ? 8
                : 5
              : 7
      vx = damp(vx, dx, drag, delta)
      vz = damp(vz, dz, drag, delta)
      if (hypot(dx, dz) > 0.01) {
        m.heading += wrap(Math.atan2(dx, -dz) - m.heading) * (1 - Math.exp(-(m.gliding ? 6 : 19) * delta))
      }
      grace = m.grounded ? 0.11 : max(0, grace - delta)
      if (queued > 0 && grace > 0 && !m.swimming) {
        m.vy = 7.6
        grace = queued = 0
        m.grounded = false
        jumped = true
      }
      queued = max(0, queued - delta)
      let x = p.x + delta * vx,
        z = p.z + delta * vz
      let support = -Infinity
      for (const o of obstacles) {
        const a = x - o.x,
          b = z - o.z
        let r = o.r + 0.27
        if (a < -r || a > r || b < -r || b > r || a * a + b * b >= r * r) continue
        if (o.ledge) {
          // The basalt tapers at its upper rim. Narrow the support there
          // too, so the traveler can step off the edge into a glide.
          r *= 1 - 0.2 * MathUtils.smoothstep(p.y, o.top - max(0.7, o.r * 0.7), o.top)
          if (a * a + b * b >= r * r) continue
        }
        if (o.top !== undefined && p.y >= o.top - (o.ledge && m.grounded ? 0.2 : 0)) {
          if (o.ledge) support = max(support, o.top)
          continue
        }
        const d = hypot(a, b) || 0.001
        x = o.x + (a * r) / d
        z = o.z + (b * r) / d
        const into = min(0, (vx * a + vz * b) / (d * d))
        vx -= into * a
        vz -= into * b
        // Brush past fence posts and sign poles, even on a head-on approach.
        if (o.r < 0.2 && into < 0 && dx * dx + dz * dz > 1) {
          const tangent = ((dz * a - dx * b < 0 ? -1 : 1) * max(0, 2.2 - hypot(vx, vz))) / d
          vx -= tangent * b
          vz += tangent * a
        }
      }
      const bounds = max(1, hypot(x, z) / 122)
      x /= bounds
      z /= bounds
      if (bounds > 1) {
        const outward = max(0, (vx * x + vz * z) / (122 * 122))
        vx -= x * outward
        vz -= z * outward
      }
      const floor = max(height(x, z, p.y), support)
      const wasWet = m.swimming
      const waterline = -1.25
      const surface = max(floor, waterline)
      m.vy = m.gliding ? damp(m.vy, -1.85, 10, delta) : max(-31, m.vy - 21 * delta)
      let y = p.y + m.vy * delta
      const stepDown = m.grounded ? delta * max(7.5, hypot(vx, vz) * 1.05) : 0
      if ((y <= surface + stepDown && m.vy <= 0) || y < surface) {
        if (!m.grounded && !m.swimming && (m.vy < -4 || m.gliding)) landed = true
        m.gliding = false
        y = surface
        m.vy = 0
        m.swimming = floor <= waterline
        m.grounded = !m.swimming
      } else m.grounded = m.swimming = false
      if (m.swimming && !wasWet) landed = true
      p.set(x, y, z)
      m.speed = hypot(vx, vz)
    }
    return { jumped, landed, opened }
  }
  reset()
  return m
}

export function createView(camera, height, obstacles) {
  const v = { yaw: 0.042, pitch: 0.175, zoom: 6.1, reset, update }
  v.look = createLook(v)
  const origin = new Vector3(),
    desired = new Vector3(),
    look = new Vector3(),
    spawn = new Vector3(8, height(8, 49), 49),
    up = new Vector3(0, 1, 0)
  let smoothY = height(8, 49),
    arm = v.zoom,
    clearance = MIN_PITCH,
    water = 0,
    lift = 0
  function reset(point = spawn, yaw = 0.042, pitch = 0.175, zoom = 6.1) {
    v.look.stop()
    smoothY = point.y
    v.yaw = yaw
    v.pitch = pitch
    arm = v.zoom = zoom
    clearance = MIN_PITCH
    water = 0
    lift = 0
  }
  function update(m, dt, transition, time, reducedMotion) {
    const p = m.position
    const aspect = camera.aspect
    const portrait = MathUtils.smoothstep(1.32 - aspect, 0, 0.49)
    const drift = reducedMotion ? 0 : sin(time * 0.19) * 0.19
    const titleYaw = -0.14 * (1 - portrait) + 0.023 * portrait
    const titlePitch = 0.068 * (1 - portrait) - 0.124 * portrait
    const fov = 51 + portrait * 17
    const blend = MathUtils.smootherstep(transition, 0, 1)
    if (blend < 1) {
      origin.set(7.4 + drift - portrait * 0.01, 14.45 - 0.36 * portrait, 55.2 + portrait * 0.9)
    }
    if (blend > 0) {
      const smooth = damp(smoothY, p.y, m.grounded ? 13 : 8, dt)
      smoothY = clamp(smooth, p.y - 0.6, p.y + 0.55)
      water = damp(water, MathUtils.smoothstep(-p.y, 0.35, 1.25), 12, dt)
      lift = damp(lift, m.gliding ? 1 : 0, 5, dt)
      const focus = smoothY + 1.54 + 0.54 * water + 0.24 * lift
      const c = cos(v.yaw),
        s = sin(v.yaw)
      const desiredArm = v.zoom + portrait * 0.8 + lift * 1.7
      let limit = desiredArm
      // Large solids ease the camera forward. Thin props and leafy crowns
      // fade instead, so orbiting past a sign never yanks the view overhead.
      for (const o of obstacles) {
        if (o.r < 0.62) continue
        const a = o.x - p.x,
          b = o.z - p.z
        const d = b * c - a * s,
          off = Math.abs(a * c + b * s)
        if (d <= 0 || d > desiredArm + o.r + 1 || off > o.r + 0.75) continue
        const top = o.occlusionHeight ?? o.top ?? height(o.x, o.z) + 4
        const hit = max(0, d - Math.sqrt(max(0, o.r * o.r - off * off)))
        const tilt = max(v.pitch, clearance)
        const cross = hit / cos(tilt)
        const side = 1 - MathUtils.smoothstep(off, o.r * 0.5, o.r + 0.75)
        const vertical = MathUtils.smoothstep(top - focus - sin(tilt) * cross, -0.45, 0.35)
        const weight = side * vertical * MathUtils.smoothstep(d, 0, 0.85)
        limit = min(limit, MathUtils.lerp(desiredArm, max(3.35, cross - 0.38), weight))
      }
      const next = damp(arm, limit, limit < arm ? 10 : 6, dt)
      arm += clamp(next - arm, -13 * dt, 10 * dt)

      // Find the smallest angle that clears the whole sampled slope. A
      // second, wider margin lets the lens start rising before contact.
      let hard = MIN_PITCH,
        soft = MIN_PITCH
      let footing = MIN_PITCH
      const legRoom = clamp(focus - p.y - 0.13, 0, 1.88)
      for (let i = 1; i <= 32; i++) {
        const d = (arm * i) / 32
        const offset = max(0, height(p.x - s * d, p.z + c * d)) - focus
        const cap = Math.acos(i / 32)
        hard = max(hard, min(cap, Math.atan2(offset + 0.19, d)))
        soft = max(soft, min(cap, Math.atan2(offset + 0.55, d)))
        // A second sightline starts near the boots. Begin lifting before
        // a downhill crest cuts across the silhouette, especially at speed.
        const margin = MathUtils.lerp(legRoom, 0.9, i / 32)
        footing = max(footing, min(cap, Math.atan2(offset + margin, d)))
      }
      const assist = MathUtils.smoothstep(v.pitch, -0.03, 0.14) * MathUtils.smoothstep(p.y, 0, 1.3)
      soft += max(0, min(0.37, footing) - soft) * assist
      clearance = max(hard, damp(clearance, soft, soft > clearance ? 16 : 6, dt))
      const pitch = max(v.pitch, clearance)
      const reach = arm * cos(pitch)
      const x = p.x - s * reach,
        z = p.z + c * reach
      desired.set(x, max(0.36, focus + arm * sin(pitch), height(x, z) + 0.24), z)
      // When terrain lifts the lens, keep its actual viewing angle matched
      // to the mouse. Reserve part of the screen for the traveler's feet
      // near a hard limit, without introducing a dead zone on reversal.
      const room = MathUtils.smoothstep(arm, 3, 5.5)
      const free = 0.035 + 0.11 * room
      const slack = 0.115
      const excess = max(0, pitch - v.pitch - free)
      const compression = slack / hypot(slack, max(0, pitch - MIN_PITCH - free))
      const aim = v.pitch + excess * (1 - compression)
      look.set(p.x, desired.y - reach * Math.tan(aim), p.z)
      camera.position.copy(desired)
      camera.lookAt(look)
      if (blend < 1) {
        // Move both ends of the title transition with the player. A quick
        // right drag on entry should orbit, not pass through the traveler.
        const orbit = 0.042 - v.yaw
        origin.sub(spawn).applyAxisAngle(up, orbit).add(p)
        camera.position.lerpVectors(origin, desired, blend)
        camera.position.y = max(camera.position.y, height(camera.position.x, camera.position.z) + 0.24)
        const q = camera.quaternion.clone()
        camera.rotation.set(-titlePitch, orbit - titleYaw, 0, 'YXZ')
        camera.quaternion.slerp(q, blend)
      }
    } else {
      camera.position.copy(origin)
      camera.rotation.set(-titlePitch, -titleYaw, 0, 'YXZ')
    }
    const targetFov = fov + blend * (5 + (reducedMotion ? 0 : max(0, m.speed - 5) * 0.9))
    if (Math.abs(camera.fov - targetFov) > 0.015) {
      camera.fov = blend ? damp(camera.fov, targetFov, 6, dt) : targetFov
      camera.updateProjectionMatrix()
    }
  }
  return v
}

export function nearestShard(shards, position) {
  let nearest = null,
    distance = Infinity
  for (const shard of shards) {
    if (shard.found) continue
    const d = Math.hypot(position.x - shard.x, position.z - shard.z)
    if (d < distance) {
      distance = d
      nearest = shard
    }
  }
  return { nearest, distance }
}
