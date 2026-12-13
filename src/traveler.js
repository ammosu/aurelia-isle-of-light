import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { createGlider } from './glider.js'

const { sin, cos, PI, min, max } = Math
const tau = 2 * PI
const { lerp, damp, smoothstep } = THREE.MathUtils

// A stack of elliptical sections defines a garment, with the seam towards +Z.
// Each row specifies its height, radii, and optional offsets of the centre.
function profile(rows, n = 12) {
  const p = [],
    indices = []
  for (const [y, a, b, z = 0, x = 0] of rows) {
    const start = p.length / 3
    for (let i = 0; i < n; i++) {
      const t = (tau * i) / n
      p.push(x + a * sin(t), y, z + b * cos(t))
      if (start) {
        const j = start + i,
          k = start + ((i + 1) % n)
        indices.push(j - n, k - n, k, j - n, k, j)
      }
    }
  }
  const top = (rows.length - 1) * n
  for (let i = 1; i < n - 1; i++) indices.push(0, i + 1, i, top, top + i, top + i + 1)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// Batch rigid details into one mesh per moving joint.
function model(material) {
  const parts = []
  function piece(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed()
    g.deleteAttribute('uv')
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z)
    const rgb = new THREE.Color(color)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i)
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    parts.push(g)
  }
  function oval(color, x, y, z, w, h, d, rx, ry, rz) {
    piece(new THREE.SphereGeometry(1, 12, 8).scale(w, h, d), color, x, y, z, rx, ry, rz)
  }
  function box(color, x, y, z, w, h, d, r = 0.006, rx, ry, rz) {
    piece(new RoundedBoxGeometry(w, h, d, 1, r), color, x, y, z, rx, ry, rz)
  }
  function build(parent, x = 0, y = 0, z = 0) {
    const obj = new THREE.Mesh(mergeGeometries(parts), material)
    obj.castShadow = obj.receiveShadow = true
    obj.position.set(x, y, z)
    parent.add(obj)
    parts.length = 0
    return obj
  }
  return { piece, oval, box, build }
}

// The breeze pulls away from the pack. Stitching is modeled into the cloth.
function scarf(parent, material) {
  const N = 36,
    M = 6
  const geo = new THREE.BufferGeometry(),
    indices = [],
    rgb = []
  const pos = new THREE.BufferAttribute(new Float32Array((N + 1) * (M + 1) * 3), 3)
  pos.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i <= N; i++) {
    for (let k = 0; k <= M; k++) {
      const j = i * (M + 1) + k
      const c =
        i === 29 || i === 32 || (i === 30 && k === 3) ? '#ffcf69' : k === 0 || k === M ? '#ff562e' : '#f32b17'
      new THREE.Color(c).toArray(rgb, j * 3)
      if (i < N && k < M) indices.push(j, j + 1, j + M + 1, j + 1, j + M + 2, j + M + 1)
    }
  }
  geo.setAttribute('position', pos)
  geo.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3))
  geo.setIndex(indices)
  const obj = new THREE.Mesh(geo, material)
  obj.frustumCulled = false
  obj.castShadow = true
  parent.add(obj)
  return (t, run, swim, drop) => {
    const breeze = 1 + 0.12 * sin(2 * t) + 0.07 * sin(3.7 * t)
    const side = lerp(0.92, 0.35, run) * breeze
    for (let i = 0; i <= N; i++) {
      const s = i / N,
        wave = 5.6 * t - 8 * s,
        twist = 0.6 * sin(wave * 0.84) + 0.33 * cos(3.7 * t - 5 * s)
      const cx = -0.12 - side * s + 0.065 * s * cos(wave) - 0.19 * sin(PI * s)
      const cy = 0.6 + s * (0.13 * sin(wave) + 0.048 * sin(2 * wave) - 0.21 + 0.23 * run + 0.32 * drop)
      const cz = 0.15 + s * (0.42 + 0.67 * run + 0.42 * swim + 0.13 * sin(0.7 * wave))
      for (let k = 0; k <= M; k++) {
        const v = (k / M) * 2 - 1
        const edge = v * (0.062 + 0.031 * sin(PI * s))
        const fold = 0.014 * v * v + edge * sin(twist)
        const split = i > N - 4 ? (1 - Math.abs(v)) * (i - N + 4) * 0.018 : 0
        pos.setXYZ(
          i * (M + 1) + k,
          cx + fold * run + split * side,
          cy + edge * cos(twist),
          cz + fold - split * run
        )
      }
    }
    pos.needsUpdate = true
    geo.computeVertexNormals()
  }
}

export function createTraveler() {
  const root = new THREE.Group()
  const rig = new THREE.Group()
  root.add(rig)
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    side: THREE.DoubleSide
  })
  // A warm edge like sunlight on hair and wool, modulated with ambient light.
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
      outgoingLight += rim * vec3(1.0,0.63,0.28) * min(0.65, length(irradiance)*0.20);
      #include <opaque_fragment>
    `
    )
  }
  const { piece, oval, box, build } = model(mat)
  const sides = [-1, 1]
  const skin = '#d6804d',
    faceColor = '#f5af75'
  const boot = '#573232',
    sole = '#2e2230',
    hide = '#924728'
  const amber = '#ffad1e',
    lemon = '#ffda7b',
    gold = '#ffce54'
  const pants = '#1b4148',
    teal = '#167578',
    stripe = '#55d3b5'
  const hair = '#37202a',
    midHair = '#502932',
    tipHair = '#703734'

  const limbs = sides.map((s) => {
    // Trousers are tucked into rolled stockings above brass-buckled boots.
    piece(
      profile([
        [-0.393, 0.065, 0.065],
        [-0.31, 0.075, 0.066],
        [-0.21, 0.1, 0.092],
        [-0.095, 0.092, 0.108],
        [0.03, 0.09, 0.088]
      ]),
      pants
    )
    oval(pants, 0, 0, 0, 0.092, 0.09, 0.11)
    const thigh = build(rig, 0.103 * s, 0, 0)
    oval(pants, 0, 0, 0, 0.066, 0.072, 0.067)
    piece(
      profile([
        [-0.34, 0.049, 0.066],
        [-0.15, 0.075, 0.077, 0.012],
        [0.005, 0.065, 0.064]
      ]),
      pants
    )
    piece(
      profile([
        [-0.147, 0.072, 0.078, 0.009],
        [-0.06, 0.077, 0.079, 0.009]
      ]),
      lemon
    )
    piece(
      profile([
        [-0.092, 0.08, 0.082, 0.009],
        [-0.073, 0.08, 0.082, 0.009]
      ]),
      teal
    )
    piece(
      profile([
        [-0.368, 0.069, 0.092, -0.013],
        [-0.267, 0.062, 0.07],
        [-0.15, 0.085, 0.086, 0.008],
        [-0.12, 0.083, 0.088, 0.009]
      ]),
      boot
    )
    piece(
      profile([
        [-0.162, 0.089, 0.09, 0.008],
        [-0.12, 0.089, 0.094, 0.008]
      ]),
      hide
    )
    box(hide, 0.088 * s, -0.241, 0, 0.042, 0.085, 0.018, 0.007, 0, 0, 0.2 * s)
    box(gold, 0.089 * s, -0.144, 0, 0.015, 0.028, 0.042)
    const shin = build(thigh, 0, -0.36, 0)
    oval(boot, 0, -0.027, -0.049, 0.085, 0.08, 0.152, -0.115)
    box(sole, 0, -0.086, -0.054, 0.174, 0.047, 0.309, 0.022)
    box(hide, 0, -0.06, -0.057, 0.169, 0.024, 0.305, 0.01)
    for (let j = 0; j < 3; j++) box('#c58042', 0, 0.022 - j * 0.012, -0.095 - j * 0.023, 0.096, 0.011, 0.016)
    const foot = build(shin, 0, -0.331, 0)
    return { thigh, shin, foot, s }
  })

  // A flared oilskin with a dark lining, woven piping and shoulder cape.
  piece(
    profile([
      [-0.173, 0.298, 0.224, 0.022],
      [-0.11, 0.292, 0.21, 0.02],
      [0.157, 0.176, 0.14],
      [0.405, 0.217, 0.142],
      [0.524, 0.203, 0.119]
    ]),
    teal,
    0,
    0,
    0
  )
  piece(
    profile([
      [-0.142, 0.303, 0.226, 0.021],
      [-0.122, 0.303, 0.225, 0.021]
    ]),
    stripe
  )
  piece(
    profile([
      [-0.105, 0.312, 0.229, 0.02],
      [0.024, 0.246, 0.182, 0.012],
      [0.154, 0.181, 0.138],
      [0.39, 0.225, 0.156],
      [0.478, 0.219, 0.134],
      [0.54, 0.135, 0.108]
    ]),
    amber
  )
  piece(
    profile([
      [-0.087, 0.31, 0.228, 0.02],
      [-0.066, 0.3, 0.22, 0.02]
    ]),
    lemon
  )
  piece(
    profile([
      [0.101, 0.215, 0.163],
      [0.154, 0.194, 0.15]
    ]),
    boot
  )
  box(gold, 0, 0.127, -0.16, 0.081, 0.043, 0.014)
  piece(
    profile([
      [0.36, 0.262, 0.174],
      [0.435, 0.273, 0.179],
      [0.51, 0.242, 0.155],
      [0.566, 0.128, 0.131]
    ]),
    gold
  )
  for (const s of sides) {
    box(hide, s * 0.152, 0.322, -0.124, 0.046, 0.372, 0.039, 0.012, 0.04, 0, -s * 0.21)
    box(gold, s * 0.159, 0.325, -0.145, 0.05, 0.041, 0.015, 0.005, 0.04, 0, -s * 0.21)
    box(boot, s * 0.155, 0.323, -0.155, 0.029, 0.018, 0.009)
    for (let i = 0; i < 3; i++) oval(hide, 0.046 * s, 0.223 + 0.06 * i, -0.153, 0.013, 0.013, 0.011)
  }
  piece(
    profile([
      [0.492, 0.105, 0.104],
      [0.67, 0.104, 0.095]
    ]),
    skin
  )
  oval('#bf2417', 0, 0.532, 0, 0.256, 0.073, 0.196, -0.1, 0, -0.065)
  oval('#fc381a', 0, 0.58, 0, 0.234, 0.075, 0.194, 0.18, 0, 0.098)
  oval('#fc381a', -0.115, 0.576, 0.151, 0.098, 0.075, 0.083)
  const body = build(rig)
  const wave = scarf(body, mat)

  // Leather satchel. The back bears a brass compass rose and a buckled bedroll.
  box(boot, 0, 0, 0, 0.388, 0.382, 0.199, 0.066)
  box(hide, 0, -0.009, 0.04, 0.37, 0.349, 0.163, 0.045)
  box('#602e23', 0, 0.066, 0.1, 0.39, 0.189, 0.095, 0.044)
  box('#bd6530', 0, 0.078, 0.104, 0.39, 0.187, 0.1, 0.042)
  box('#e99041', 0, 0.01, 0.151, 0.301, 0.013, 0.009)
  for (const s of sides) {
    box(boot, 0.124 * s, -0.009, 0.148, 0.043, 0.315, 0.028)
    box(gold, 0.124 * s, -0.049, 0.17, 0.053, 0.05, 0.013)
    box(boot, 0.124 * s, -0.05, 0.177, 0.03, 0.022, 0.008)
    box(hide, 0.191 * s, -0.064, 0.003, 0.089, 0.162, 0.135, 0.025)
    box('#c16c31', 0.191 * s, -0.013, 0.016, 0.1, 0.069, 0.149, 0.017)
  }
  box(gold, 0, 0.078, 0.157, 0.071, 0.071, 0.015, 0.006, 0, 0, PI / 4)
  box(teal, 0, 0.078, 0.166, 0.045, 0.045, 0.013, 0.005, 0, 0, PI / 4)
  box(lemon, 0, 0.078, 0.178, 0.017, 0.017, 0.015, 0.002, 0, 0, PI / 4)
  piece(new THREE.CylinderGeometry(0.069, 0.069, 0.51, 14), '#288080', 0, -0.21, 0.051, 0, 0, PI / 2)
  for (const s of sides) {
    piece(new THREE.CylinderGeometry(0.074, 0.074, 0.045, 14), hide, s * 0.135, -0.21, 0.051, 0, 0, PI / 2)
    piece(new THREE.CylinderGeometry(0.07, 0.07, 0.015, 14), stripe, s * 0.226, -0.21, 0.051, 0, 0, PI / 2)
    oval(stripe, s * 0.255, -0.21, 0.051, 0.003, 0.035, 0.035)
  }
  const pack = build(body, 0, 0.266, 0.215)

  for (const arm of limbs) {
    const { s } = arm
    oval(amber, 0, -0.043, 0, 0.102, 0.119, 0.11)
    piece(
      profile([
        [-0.227, 0.079, 0.086],
        [-0.127, 0.085, 0.093],
        [-0.07, 0.099, 0.105]
      ]),
      amber
    )
    piece(
      profile([
        [-0.229, 0.086, 0.092],
        [-0.175, 0.092, 0.104]
      ]),
      lemon
    )
    oval(teal, 0, -0.238, 0, 0.074, 0.084, 0.076)
    arm.shoulder = build(body, s * 0.212, 0.429, 0)
    piece(
      profile([
        [-0.211, 0.056, 0.062],
        [-0.074, 0.079, 0.082],
        [0, 0.074, 0.071]
      ]),
      teal
    )
    piece(
      profile([
        [-0.183, 0.07, 0.071],
        [-0.122, 0.082, 0.084]
      ]),
      boot
    )
    piece(
      profile([
        [-0.151, 0.077, 0.079],
        [-0.139, 0.08, 0.081]
      ]),
      gold
    )
    oval(faceColor, 0, -0.241, 0, 0.055, 0.091, 0.062)
    oval(skin, -0.022 * s, -0.22, -0.048, 0.036, 0.052, 0.029, -0.45)
    arm.elbow = build(arm.shoulder, 0, -0.238, 0)
  }

  // Head, with carved locks that sweep up into a tied tuft.
  oval(faceColor, 0, 0.129, -0.037, 0.189, 0.195, 0.176)
  oval(skin, 0, 0.097, -0.207, 0.026, 0.025, 0.027)
  oval('#9a4438', 0, 0.043, -0.192, 0.033, 0.008, 0.012)
  for (const s of sides) {
    oval(skin, s * 0.183, 0.099, -0.009, 0.044, 0.057, 0.034)
    oval(gold, s * 0.202, 0.054, -0.015, 0.016, 0.025, 0.018)
    oval('#ea815c', s * 0.114, 0.083, -0.173, 0.039, 0.017, 0.009, 0, -s * 0.56)
    oval(hair, s * 0.075, 0.122, -0.198, 0.018, 0.031, 0.012)
    oval('#fffbe5', s * 0.07, 0.133, -0.208, 0.007, 0.009, 0.005)
    oval(hair, s * 0.08, 0.164, -0.191, 0.039, 0.011, 0.016, 0, -s * 0.37, s * 0.14)
  }
  oval(hair, 0, 0.181, 0.036, 0.227, 0.223, 0.224)
  function lock(color, x, y, z, w, h, d, rx, rz) {
    piece(
      profile(
        [
          [-h, 0.003, 0.006, 0, -0.31 * w],
          [-0.37 * h, 0.76 * w, 0.7 * d],
          [0.15 * h, w, d],
          [0.73 * h, 0.75 * w, 0.67 * d],
          [h, 0.08 * w, 0.1 * d]
        ],
        8
      ),
      color,
      x,
      y,
      z,
      rx,
      0,
      rz
    )
  }
  for (const s of sides) {
    lock(midHair, s * 0.18, 0.202, -0.107, 0.053, 0.123, 0.071, 0.22, -s * 0.1)
    lock(hair, s * 0.178, 0.12, 0.098, 0.085, 0.145, 0.118, 0.47, 0.28 * s)
    lock(midHair, s * 0.12, 0.13, 0.164, 0.077, 0.145, 0.103, -0.19, 0.58 * s)
  }
  lock(hair, -0.119, 0.255, -0.152, 0.095, 0.144, 0.064, 0.68, -0.65)
  lock(midHair, 0.069, 0.272, -0.162, 0.124, 0.149, 0.077, 0.52, 0.57)
  lock(hair, 0.015, 0.286, -0.19, 0.105, 0.136, 0.058, 0.58, -0.82)
  lock(tipHair, -0.056, 0.342, -0.11, 0.067, 0.106, 0.089, 0.18, -1.08)
  lock(midHair, 0.008, 0.134, 0.183, 0.097, 0.14, 0.085, -0.47, -0.19)
  oval('#de3b20', -0.018, 0.329, 0.178, 0.107, 0.075, 0.087, 0.66)
  oval(hair, -0.035, 0.369, 0.224, 0.121, 0.114, 0.11)
  lock(midHair, -0.097, 0.379, 0.247, 0.081, 0.123, 0.078, 0.63, -0.6)
  lock(midHair, 0.001, 0.413, 0.222, 0.068, 0.112, 0.073, 0.39, 0.93)
  const head = build(body, 0, 0.594, -0.009)

  let phase = 0,
    gait = 0,
    air = 0,
    swim = 0,
    spring = 0,
    wasAir = false
  const glider = createGlider(root)
  let lean = 0,
    lastYaw = 0
  const update = (time, dt, speed, grounded, verticalSpeed, swimming, gliding = false) => {
    const yaw = -root.rotation.y
    const glide = glider.update(time, dt, gliding, yaw)
    const turn = Math.atan2(sin(yaw - lastYaw), cos(yaw - lastYaw))
    lastYaw = yaw
    const run = smoothstep(speed, 2, 8)
    gait = damp(gait, min(1, speed / 2), 12, dt)
    air = damp(air, !grounded && !swimming ? 1 : 0, 11, dt)
    swim = damp(swim, swimming ? 1 : 0, 9, dt)
    if (wasAir && grounded) spring = 0.108
    wasAir = !grounded && !swimming
    spring = damp(spring, 0, 12, dt)
    phase += dt * lerp((6 + speed * 1.6) * gait, 4.5, swim)
    const stride = sin(phase),
      bounce = stride * stride
    const breathe = sin(time * 2.55)
    const drop = smoothstep(-verticalSpeed, -3, 5)
    const walking = gait * (1 - air) * (1 - swim)
    const target = dt ? -THREE.MathUtils.clamp((turn / dt) * 0.032, -0.14, 0.14) * walking * run : 0
    lean = damp(lean, target, 10, dt)
    rig.rotation.z = lerp(lean, glider.bank * 0.44, glide)
    const pitch = lerp(-0.17 * run - 0.1 * gait - 0.09 * air - 0.55 * swim - 0.5 * spring, -0.25, glide)
    rig.position.y =
      0.8 +
      walking * ((0.067 + 0.066 * run) * bounce - 0.021) -
      spring +
      swim * (0.085 + 0.044 * sin(time * 3.4))
    body.position.y = 0.007 * breathe
    body.rotation.set(pitch - 0.018 * breathe, 0.135 * stride * walking, 0.048 * stride * walking)
    head.rotation.set(
      -pitch * 0.69 + 0.028 * sin(2 * time),
      -0.11 * stride * walking + 0.18 * sin(0.83 * time) * (1 - gait),
      0.033 * cos(1.4 * time)
    )
    pack.position.y = 0.266 + 0.015 * bounce * walking
    for (const { s, thigh, shin, foot, shoulder, elbow } of limbs) {
      const a = phase + (s < 0 ? PI : 0)
      const forward = sin(a)
      const bend = (0.39 + 0.58 * run) * max(0, cos(a)) + 0.13
      const flying = 0.4 + (0.37 - 0.23 * drop) * s
      thigh.rotation.x =
        walking * (forward * (0.62 + 0.31 * run) + 0.15) +
        air * (s * 0.58 + 0.22) +
        swim * (-0.65 + 0.38 * forward) +
        spring * 3
      thigh.rotation.z = s * (0.052 + 0.095 * air)
      shin.rotation.x = -bend * walking - air * flying - 0.18 * swim - 6 * spring
      foot.rotation.x = -(0.34 * forward - 0.05) * walking - 0.17 * air + 3 * spring
      shoulder.rotation.x =
        -walking * (forward * (0.52 + 0.27 * run) + 0.15) -
        0.09 +
        air * (0.38 + 0.22 * s) +
        swim * (0.82 + 0.74 * forward)
      shoulder.rotation.z =
        s *
        (0.214 + 0.045 * breathe + 0.073 * run + air * (0.59 + 0.43 * drop) + swim * (0.95 + 0.42 * cos(a)))
      elbow.rotation.x = 0.18 + walking * (0.27 + 0.49 * run - 0.16 * forward) + 0.24 * (air + swim)
      elbow.rotation.z = -0.08 * s
      if (glide) {
        shoulder.rotation.x = lerp(shoulder.rotation.x, -0.02, glide)
        shoulder.rotation.z = lerp(shoulder.rotation.z, s * 2.31, glide)
        elbow.rotation.x = lerp(elbow.rotation.x, 0.33, glide)
        thigh.rotation.x = lerp(thigh.rotation.x, -0.22 + 0.09 * s, glide)
        shin.rotation.x = lerp(shin.rotation.x, -0.76 - 0.09 * s, glide)
      }
    }
    wave(time, min(1, gait * 0.52 + 0.48 * run + swim), swim, drop * air)
  }
  function reset(time, yaw) {
    phase = gait = air = swim = spring = lean = 0
    wasAir = false
    lastYaw = yaw
    root.rotation.y = -yaw
    glider.reset(yaw)
    update(time, 0, 0, true, 0, false)
  }
  reset(0, 0)
  return { root, update, reset, pack, tips: glider.tips }
}
