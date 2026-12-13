import { MathUtils, Vector3 } from 'three'
import { wrap } from './motion.js'

const { PI, abs, atan, atan2, hypot, tan, min, max } = Math
const { clamp, smoothstep } = MathUtils
const $ = (id) => document.getElementById(id)

export function createHUD(game, reduced) {
  const { motor, navigation, view, camera } = game
  const coarse = matchMedia('(pointer: coarse)').matches
  const aim = new Vector3()
  const ticks = Array.from({ length: 32 }, (_, i) => {
    const tick = document.createElement('span')
    tick.textContent = i % 8 === 0 ? 'NESW'[i / 8] : ''
    $('strip').append(tick)
    return tick
  })
  let tipUntil = 0,
    primerUntil = 0,
    cueUntil = 0,
    flight = 0,
    stuck = 0

  function tip(message, seconds = 3.5) {
    $('tip').textContent = message
    $('tip').style.opacity = 1
    tipUntil = game.time + seconds
  }
  function score() {
    $('collected').textContent = game.count + ' / 7'
    $('streak').innerHTML = game.shards
      .map((s, i) => (i < game.count ? '<i class="on"></i>' : '<i></i>'))
      .join('')
  }
  function start(fresh) {
    if (fresh) {
      flight = stuck = cueUntil = 0
      primerUntil = game.time + 13
      $('primer').classList.add('show')
      tip('Gather 7 sun shards to rekindle the lighthouse', 5.5)
    }
    score()
  }
  function found(count, shard) {
    score()
    if (count >= 2) primerUntil = 0
    cueUntil = game.time + 10
    if (count === 1) tip(shard.name + '   ·   6 more shards to light the beacon', 3.4)
    else
      tip(count === 7 ? 'All seven shards gathered' : shard.name + '   ·   Sun shard ' + count + ' of 7', 2.6)
    if (!reduced) {
      document
        .querySelector('.crystal')
        .animate?.(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.34)', filter: 'drop-shadow(0 0 16px #ffdc67)' },
            { transform: 'scale(1)' }
          ],
          { duration: 580, easing: 'ease-out' }
        )
      $('streak').children[count - 1]?.animate?.(
        [
          { transform: 'skewX(-30deg) scaleY(3.5)', background: '#fff9b6' },
          { transform: 'skewX(-30deg) scaleY(1)' }
        ],
        { duration: 500, easing: 'ease-out' }
      )
    }
  }
  let lastYaw
  function updateTicks() {
    if (lastYaw === view.yaw) return
    lastYaw = view.yaw
    for (let i = 0; i < ticks.length; i++) {
      const angle = wrap((i * PI) / 16 - view.yaw)
      const tick = ticks[i]
      if (abs(angle) > 1.68) {
        if (!tick.hidden) tick.hidden = true
      } else {
        if (tick.hidden) tick.hidden = false
        tick.style.left = 50 + angle * 30 + '%'
      }
    }
  }
  function compass() {
    updateTicks()
    const goal = navigation.target
    const p = motor.position
    $('marker').hidden = $('faceShard').hidden = !goal
    if (!goal) {
      $('sighting').hidden = true
      return 0
    }
    const range = hypot(goal.x - p.x, goal.z - p.z)
    const offset = wrap(atan2(goal.x - p.x, p.z - goal.z) - view.yaw)
    const edge = atan(tan((camera.fov * PI) / 360) * camera.aspect)
    $('marker').style.left = clamp(50 + offset * 30, 3, 97) + '%'
    const text =
      (offset < -edge ? '◂  ' : '') +
      goal.name +
      '  ·  ' +
      Math.ceil(range) +
      ' m' +
      (offset > edge ? '  ▸' : '')
    if ($('distance').textContent !== text) $('distance').textContent = text

    // Keep a small sighting mark above the destination when the terrain
    // hides it. At close range the physical floating crystal takes over.
    aim.set(goal.x, goal.y + 2.7, goal.z).project(camera)
    const show = range > 11 && aim.z < 1 && aim.z > 0 && abs(aim.x) < 0.95 && abs(offset) < 1.55
    const mark = $('sighting')
    mark.hidden = !show
    if (show) {
      const top = innerWidth <= 760 ? 124 : min(innerHeight * 0.31, innerWidth * 0.03 + 75)
      const y = clamp((1 - aim.y) * innerHeight * 0.5 - 36, top, innerHeight * 0.395)
      mark.style.transform =
        'translate3d(' +
        Math.round((1 + aim.x) * innerWidth * 0.5 - 20) +
        'px,' +
        Math.round(y - 16) +
        'px,0)'
      mark.style.opacity = smoothstep(range, 11, 19) * (1 - smoothstep(abs(aim.x), 0.86, 0.95))
    }
    return offset
  }
  function update(dt, input) {
    const offset = compass()
    if (tipUntil && game.time > tipUntil) {
      $('tip').style.opacity = 0
      tipUntil = 0
    }
    const goal = navigation.target
    const p = motor.position
    const start = game.time < primerUntil
    const travel = abs(input.forward) + abs(input.side) > 0.3
    flight = motor.gliding ? flight + dt : 0
    stuck = travel && motor.speed < 0.6 ? stuck + dt : 0
    let cue = ''
    if (game.onLookout)
      cue = coarse ? 'Hold jump to glide over the bay' : 'Hold Space to leap and glide over the bay'
    else if (game.atEntrance && game.restored)
      cue = coarse ? 'Visit the lookout from the pause menu' : 'Enter  ·  Climb to the lookout'
    else if (game.atEntrance && goal) cue = 'Light the beacon to open the lookout'
    else if (hypot(p.x, p.z) > 119) cue = 'Open sea  ·  Turn back toward the island'
    else if (motor.gliding && goal && p.y - goal.y > 4.25 && hypot(p.x - goal.x, p.z - goal.z) < 14)
      cue = coarse ? 'Release jump to descend toward the shard' : 'Shard below  ·  Release Space to descend'
    else if (flight > 0.36 && flight < 5.6)
      cue = coarse
        ? 'Steer with the stick  ·  Release to land'
        : 'A / D  Bank    ·    S  Brake    ·    Release Space to land'
    else if (goal === game.shards[1] && hypot(p.x, p.z + 48) < 17 && !motor.gliding) {
      cue = coarse
        ? 'Face Shell Beach and hold jump to glide'
        : 'Sprint toward Shell Beach with Shift  ·  Hold Space to glide'
    } else if (stuck > 0.85)
      cue = coarse ? 'Go around or jump over the obstacle' : 'Go around or tap Space to jump'
    else if (!start && goal && game.time < cueUntil && abs(offset) > 0.87)
      cue = coarse
        ? 'Tap the compass label to face ' + goal.name
        : 'G  Face ' + goal.name + '    ·    Tab  Choose another shard'
    $('primer').classList.toggle('show', start && !cue)
    $('cue').hidden = !cue
    if ($('cue').textContent !== cue) $('cue').textContent = cue
  }
  return { update, tip, start, found }
}
