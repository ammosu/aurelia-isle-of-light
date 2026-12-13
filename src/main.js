import './game.css'
import * as T from 'three'
import { createGame } from './game.js'
import { createSound } from './sound.js'
import { drawMap, shardAt } from './map.js'
import { createHUD } from './hud.js'
import { bindLook, readLookSettings } from './look.js'

const $ = (id) => document.getElementById(id)
const { sin, cos, PI, max, min, hypot } = Math
const clamp = T.MathUtils.clamp
const canvas = $('world')
const sound = createSound()
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
let renderer
try {
  renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
} catch (error) {
  $('loading').textContent =
    'Aurelia needs WebGL 2. Open this file in a browser with graphics acceleration enabled.'
  $('loading').classList.add('error')
  throw error
}
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFSoftShadowMap
const game = createGame(
  renderer,
  innerWidth / innerHeight,
  sound,
  {
    found(count, shard) {
      hud.found(count, shard)
    },
    won({ elapsed, travelled, flown }) {
      fadeScene()
      mode = 'won'
      document.body.classList.remove('clean')
      document.body.dataset.mode = mode
      const seconds = Math.floor(elapsed)
      $('journeyTime').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
      $('journeyDistance').textContent = Math.round(travelled) + ' m'
      $('journeyFlight').textContent = Math.round(flown) + ' m'
      $('flightStat').hidden = flown < 1
      setFinaleReady(reduced)
      openPanel('win')
    }
  },
  reduced
)
const { view, navigation } = game
const hud = createHUD(game, reduced)
const { tip } = hud
let mode = 'title',
  panel = '',
  muted = false
let resolution = 1,
  redraw = true,
  backToPause = false,
  canContinue = false
function resize() {
  redraw = true
  const ratio = min(devicePixelRatio, 1.7, Math.sqrt(2950000 / (innerWidth * innerHeight)))
  renderer.setPixelRatio(ratio * resolution)
  renderer.setSize(innerWidth, innerHeight)
  game.resize(innerWidth / innerHeight)
}
resize()
window.addEventListener('resize', resize)
const keys = new Set()
let jump = false,
  heldJump = false,
  stickX = 0,
  stickY = 0,
  stickId = null
let storage
try {
  storage = window.localStorage
} catch {}
const settings = readLookSettings(storage)
const endLook = bindLook(canvas, view, settings, () => mode === 'play' && !panel)
function release() {
  keys.clear()
  jump = heldJump = false
  stickX = stickY = 0
  endLook()
  view.look.stop()
  stickId = null
  $('joystick').firstElementChild.style.transform = ''
}
function readInput() {
  const press = (...codes) => Number(codes.some((c) => keys.has(c)))
  const input = {
    forward: press('KeyW', 'ArrowUp') - press('KeyS', 'ArrowDown') - stickY,
    side: press('KeyD', 'ArrowRight') - press('KeyA', 'ArrowLeft') + stickX,
    turn: press('KeyE') - press('KeyQ'),
    tilt: press('KeyX') - press('KeyZ'),
    jump,
    glide: heldJump || keys.has('Space'),
    fast: press('ShiftLeft', 'ShiftRight') || hypot(stickX, stickY) > 0.91
  }
  jump = false
  return input
}

function bind(id, fn) {
  $(id).addEventListener('click', (e) => {
    e.currentTarget.blur()
    sound.select()
    fn()
  })
}
const rays = []
for (let i = 1; i < 20; i++) {
  if (i === 10 || i === 16 || i === 17) continue
  const a = (PI * i) / 20,
    len = i % 2 ? 37 : 43
  rays.push(
    'M' +
      (86 + cos(a) * 32) +
      ' ' +
      (58 - sin(a) * 32) +
      'L' +
      (86 + cos(a) * len) +
      ' ' +
      (58 - sin(a) * len)
  )
}
$('rays').setAttribute('d', rays.join(''))
function refreshMap() {
  const { pinned, target } = navigation
  drawMap($('map'), game.height, game.shards, game.motor.position, view.yaw, pinned, target)
  $('pinHint').textContent = pinned
    ? 'Tracking ' + pinned.name
    : !target
      ? 'The beacon shines again.'
      : 'Next stop · ' + target.name + '   /   Select a diamond to change course'
  $('unpin').hidden = !pinned
  $('mapKeys').hidden = !target
}
function faceShard() {
  if (navigation.face()) {
    sound.select()
    if (!reduced)
      $('sighting').animate?.([{ filter: 'brightness(2)' }, { filter: 'brightness(1)' }], { duration: 760 })
  }
}
$('map').addEventListener('click', (event) => {
  const pin = shardAt($('map'), event.clientX, event.clientY, game.shards)
  if (!pin) return
  navigation.pin(navigation.pinned === pin ? null : pin)
  sound.select()
  refreshMap()
})
$('faceShard').addEventListener('click', (e) => {
  e.currentTarget.blur()
  faceShard()
})
function fadeScene() {
  if (!reduced && $('transition').animate)
    $('transition').animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 560, easing: 'ease-out' })
}
function setFinaleReady(ready) {
  $('sheet').classList.toggle('waiting', !ready)
  $('win').inert = !ready
  $('lookout').disabled = $('restart').disabled = $('wander').disabled = !ready
}
function openPanel(next) {
  release()
  sound.setPaused(mode === 'title' || (next !== '' && next !== 'win'))
  backToPause = panel === 'pauseMenu' && next === 'instructions'
  if (next) document.body.classList.remove('clean')
  panel = next
  $('sheet').hidden = !panel
  for (const name of ['instructions', 'pauseMenu', 'atlas', 'win']) $(name).hidden = name !== panel
  if (panel === 'atlas') refreshMap()
  if (panel === 'pauseMenu') $('toLookout').hidden = !game.restored || game.onLookout
  if (panel !== 'win') $('sheet').classList.remove('waiting')
  for (const node of [$('tools'), $('title'), $('how'), $('hud')]) node.inert = !!panel
  if (panel) {
    $('sheet').setAttribute('aria-labelledby', panel + 'Title')
    document.querySelector('.panel').scrollTop = 0
    $('sheet').focus?.({ preventScroll: true })
  }
}
function closePanel() {
  if (mode === 'won' && !game.finaleReady) return game.revealFinale()
  if (mode === 'won') return enter(false)
  openPanel(backToPause ? 'pauseMenu' : '')
}
function enter(fresh, resuming = false) {
  sound.start()
  if (fresh) game.reset()
  if (mode === 'won' || resuming) fadeScene()
  mode = 'play'
  document.body.dataset.mode = mode
  openPanel('')
  hud.start(fresh)
  if (fresh) return
  if (resuming) tip('Journey resumed', 1.7)
  else tip('The light of Aurelia is restored')
}
function home() {
  fadeScene()
  canContinue = true
  $('begin').querySelector('span').textContent = 'Continue journey'
  $('new').hidden = false
  mode = 'title'
  document.body.dataset.mode = mode
  openPanel('')
}
function toggleMute() {
  muted = !muted
  sound.setMuted(muted)
  if (!muted) sound.start()
  $('mute')
    .querySelector('use')
    .setAttribute('href', muted ? '#silent' : '#volume')
  $('mute').title = muted ? 'Unmute (M)' : 'Mute (M)'
  $('mute').setAttribute('aria-label', $('mute').title)
}
async function fullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    if (mode === 'play') tip('Fullscreen is unavailable in this window')
  }
}
function cycle() {
  tip(game.cycle(), 2.2)
}
function begin() {
  enter(!canContinue, canContinue)
}
bind('begin', begin)
bind('new', () => enter(true))
bind('mute', toggleMute)
bind('fullscreen', fullscreen)
bind('how', () => openPanel('instructions'))
bind('help', () => openPanel('instructions'))
bind('pauseHelp', () => openPanel('instructions'))
let musicOn = true
try {
  musicOn = storage?.getItem('aurelia.music') !== '0'
} catch {}
function updateMusic() {
  $('music').textContent = musicOn ? 'Music · On' : 'Music · Off'
  $('music').setAttribute('aria-pressed', String(musicOn))
  sound.setMusic(musicOn)
}
updateMusic()
bind('music', () => {
  musicOn = !musicOn
  try {
    storage?.setItem('aurelia.music', musicOn ? '1' : '0')
  } catch {}
  updateMusic()
})
$('quality').hidden = game.film.enabled === undefined
function setQuality(cinematic) {
  game.film.enabled = cinematic
  $('quality').textContent = game.film.enabled ? 'Graphics · Cinematic' : 'Graphics · Performance'
  resolution = game.film.enabled ? 1 : 0.76
  resize()
}
try {
  if (!$('quality').hidden && storage?.getItem('aurelia.graphics') === 'performance') setQuality(false)
} catch {}
bind('quality', () => {
  setQuality(!game.film.enabled)
  try {
    storage?.setItem('aurelia.graphics', game.film.enabled ? 'cinematic' : 'performance')
  } catch {}
})
function invertLabel() {
  $('invertY').textContent = `Invert vertical look · ${settings.invertY ? 'On' : 'Off'}`
  $('invertY').setAttribute('aria-pressed', String(settings.invertY))
}
invertLabel()
bind('invertY', () => {
  settings.invertY = !settings.invertY
  try {
    storage?.setItem('aurelia.invertY', settings.invertY ? '1' : '0')
  } catch {}
  invertLabel()
})
function setSensitivity(value, save) {
  settings.sensitivity = clamp(Number(value), 25, 250)
  $('sensitivity').value = String(settings.sensitivity)
  $('sensitivityValue').textContent = settings.sensitivity + '%'
  $('sensitivity').setAttribute('aria-valuetext', settings.sensitivity + ' percent')
  if (save) {
    try {
      storage?.setItem('aurelia.lookSensitivity', String(settings.sensitivity))
    } catch {}
  }
}
setSensitivity(settings.sensitivity, false)
$('sensitivity').addEventListener('input', (event) => setSensitivity(event.target.value, true))
bind('resetSensitivity', () => setSensitivity(100, true))
bind('pause', () => openPanel('pauseMenu'))
bind('mapButton', () => openPanel('atlas'))
bind('unpin', () => {
  navigation.pin(null)
  refreshMap()
})
bind('toHill', () => {
  fadeScene()
  game.returnToHill()
  closePanel()
  tip('Sunward Hill', 2)
})
bind('clock', cycle)
function visitLookout() {
  if (!game.visitLookout()) return
  if (mode === 'won') enter(false)
  else {
    fadeScene()
    openPanel('')
  }
  tip('Lighthouse lookout', 2.8)
}
bind('lookout', visitLookout)
bind('toLookout', visitLookout)
bind('understood', closePanel)
bind('resume', closePanel)
bind('home', home)
bind('restart', () => enter(true))
bind('wander', () => enter(false))
document.querySelector('.dismiss').onclick = closePanel
$('sheet').addEventListener('click', (e) => {
  if (e.target === $('sheet') && mode !== 'won') closePanel()
})
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const k = e.code
  if (k === 'Escape') {
    e.preventDefault()
    if (e.repeat) return
    if (panel) closePanel()
    else if (mode === 'play') openPanel('pauseMenu')
    return
  }
  if (!e.repeat && k === 'KeyM') toggleMute()
  if (!e.repeat && k === 'KeyF') fullscreen()
  if (!e.repeat && k === 'KeyH' && mode !== 'won')
    return panel === 'instructions' ? closePanel() : openPanel('instructions')
  if (k === 'Tab' && mode === 'play' && (!panel || panel === 'atlas')) {
    e.preventDefault()
    if (!e.repeat) openPanel(panel ? '' : 'atlas')
    return
  }
  if (e.target.closest?.('button') && ['Enter', 'Space'].includes(k)) return
  if (
    !e.repeat &&
    k === 'Enter' &&
    (panel === 'pauseMenu' || panel === 'instructions') &&
    e.target.tagName !== 'INPUT'
  ) {
    e.preventDefault()
    return closePanel()
  }
  if (!e.repeat && k === 'Enter' && mode === 'won') {
    e.preventDefault()
    if (game.finaleReady) closePanel()
    else game.revealFinale()
    return
  }
  if (!e.repeat && (k === 'Enter' || k === 'Space') && mode === 'title' && !panel) {
    e.preventDefault()
    return begin()
  }
  if (panel === 'atlas' && !e.repeat && navigation.target) {
    if (k === 'Backspace' || k === 'Delete') {
      e.preventDefault()
      navigation.pin(null)
      sound.select()
      refreshMap()
      return
    }
    if (k === 'ArrowLeft' || k === 'ArrowRight') {
      e.preventDefault()
      navigation.cycle(k === 'ArrowRight' ? 1 : -1)
      sound.select()
      refreshMap()
      return
    }
    if (k === 'Enter' || k === 'KeyG') {
      e.preventDefault()
      closePanel()
      faceShard()
      return
    }
  }
  if (panel || mode !== 'play') return
  if (!e.repeat && k === 'Enter' && game.atEntrance && game.restored) return visitLookout()
  if (!e.repeat && k === 'KeyG') faceShard()
  if (!e.repeat && k === 'KeyP') document.body.classList.toggle('clean')
  if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault()
  if (!e.repeat && k === 'Space') jump = true
  if (!e.repeat && k === 'KeyT') cycle()
  if (!e.repeat && k === 'KeyR') {
    view.look.center(game.motor.heading)
  }
  if (!e.repeat) keys.add(k)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', release)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    release()
    if (mode === 'play' && !panel) openPanel('pauseMenu')
    sound.setMuted(true)
  } else sound.setMuted(muted)
})
function stick(e) {
  if (e.pointerId !== stickId) return
  const rect = $('joystick').getBoundingClientRect()
  const x = e.clientX - rect.left - rect.width / 2,
    y = e.clientY - rect.top - rect.height / 2
  const len = max(38, hypot(x, y))
  stickX = x / len
  stickY = y / len
  $('joystick').firstElementChild.style.transform = 'translate(' + stickX * 34 + 'px,' + stickY * 34 + 'px)'
}
$('joystick').onpointerdown = (e) => {
  stickId = e.pointerId
  $('joystick').setPointerCapture(stickId)
  stick(e)
}
$('joystick').onpointermove = stick
$('joystick').onlostpointercapture = () => {
  stickId = null
  stickX = stickY = 0
  $('joystick').firstElementChild.style.transform = ''
}
$('jump').onpointerdown = (e) => {
  jump = heldJump = true
  $('jump').setPointerCapture(e.pointerId)
}
$('jump').onlostpointercapture = () => (heldJump = false)

let previous = 0,
  started = false,
  frames = 0,
  period = 0,
  headroom = 0
function loop(now) {
  const dt = previous ? min(0.085, (now - previous) / 1000) : 1 / 60
  previous = now
  if ((!panel || mode === 'won' || !started || redraw) && !document.hidden) {
    redraw = false
    const paused = panel && mode !== 'won'
    const input = readInput()
    game.render(paused ? 0 : dt, mode, input)
    if (mode === 'play') hud.update(paused ? 0 : dt, input)
    if (mode === 'won' && game.finaleReady && $('win').inert) setFinaleReady(true)
    if (!started) {
      started = true
      $('loading').style.opacity = '0'
    }
    if (!paused) {
      period += dt
      frames++
    }
    if (period > 2.5) {
      const fps = frames / period
      // React quickly to sluggish input. Wait for two good samples before
      // increasing resolution, to avoid repeatedly reallocating targets.
      headroom = fps > 56 ? headroom + 1 : 0
      if (fps < 38 && resolution > 0.65) {
        resolution = max(0.64, resolution - (fps < 25 ? 0.18 : 0.1))
        resize()
      } else if (headroom >= 2 && resolution < 0.999 && game.film.enabled !== false) {
        headroom = 0
        resolution = min(1, resolution + 0.06)
        resize()
      }
      frames = period = 0
    }
  }
  requestAnimationFrame(loop)
}
requestAnimationFrame(loop)
