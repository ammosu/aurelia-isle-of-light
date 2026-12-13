import * as T from 'three'
const { sin, cos, hypot } = Math

// A flock or a patch of butterflies shares one dynamic vertex buffer. Wing
// joints move in local space before the banking and heading transforms.
function flock(scene, maxTriangles, lit = true) {
  const p = new Float32Array(maxTriangles * 9)
  const c = new Float32Array(maxTriangles * 9)
  const geo = new T.BufferGeometry()
  const position = new T.BufferAttribute(p, 3).setUsage(T.DynamicDrawUsage)
  const colors = new T.BufferAttribute(c, 3)
  geo.setAttribute('position', position)
  geo.setAttribute('color', colors)
  const Material = lit ? T.MeshLambertMaterial : T.MeshBasicMaterial
  const mesh = new T.Mesh(
    geo,
    new Material({ vertexColors: true, side: T.DoubleSide, ...(lit ? { flatShading: true } : {}) })
  )
  mesh.frustumCulled = false
  scene.add(mesh)
  let i = 0,
    changeColors = true
  function point(v, col) {
    p[i] = v[0]
    p[i + 1] = v[1]
    p[i + 2] = v[2]
    if (changeColors) col.toArray(c, i)
    i += 3
  }
  return {
    mesh,
    tri(a, b, d, color) {
      point(a, color)
      point(b, color)
      point(d, color)
    },
    finish() {
      position.needsUpdate = true
      geo.setDrawRange(0, i / 3)
      if (changeColors) {
        colors.needsUpdate = true
        changeColors = false
      }
      if (lit) geo.computeVertexNormals()
      i = 0
    }
  }
}

function createGulls(scene) {
  const { mesh, tri, finish } = flock(scene, 24 * 20, false)
  const dark = new T.Color(0x463e49),
    light = new T.Color(0xead7b7),
    slate = new T.Color(0xa39690)
  // Flocks above the inlet, the outer cape, and the eastern coast.
  const birds = []
  for (const [x, z, y, r, count, start] of [
    [-17, -3, 20, 24, 6, -0.8],
    [-48, 41, 12, 22, 5, 2],
    [56, -16, 31, 33, 6, 4],
    [6, -60, 35, 27, 4, 4.7]
  ]) {
    for (let i = 0; i < count; i++) {
      birds.push({
        x: x + 2 * cos(7 * i),
        z: z + 4 * sin(i * 2.1),
        y: y + sin(2 * i) * 1.1 + i * 0.67,
        r: r + 3.7 * sin(i * 2),
        phase: start + i * 0.175,
        freq: 5.7 + i * 0.28
      })
    }
  }
  function update(t, day) {
    mesh.visible = day > 0.07
    mesh.material.color.setScalar(0.26 + 0.74 * day)
    for (const { x, z, y, r, phase, freq } of birds) {
      const a = t * 0.149 + phase
      const bank = 0.15 + 0.16 * sin(a * 3.7)
      const bx = x + r * cos(a),
        by = y + sin(1.1 * a + phase) * 1.63,
        bz = z + r * 0.71 * sin(a)
      const len = hypot(sin(a), cos(a) * 0.71),
        dx = -sin(a) / len,
        dz = (cos(a) * 0.71) / len
      const flap =
        0.28 + 0.55 * sin(t * freq + phase) * T.MathUtils.smoothstep(sin(t * 0.93 + phase * 8), -0.4, 0.7)
      function at(u, h, v) {
        const span = u * cos(bank) - h * sin(bank)
        return [bx + span * dz + dx * v, by + h * cos(bank) + u * sin(bank), bz - span * dx + dz * v]
      }
      const beak = at(0, 0.02, 0.42),
        tail = at(0, 0.08, -0.39),
        low = at(0, -0.085, 0.02)
      for (const s of [-1, 1]) {
        const neck = at(s * 0.083, 0.017, 0.166),
          back = at(s * 0.049, 0.012, -0.19)
        const elbow = at(s * 0.39, flap * 0.42, 0.089),
          wrist = at(s * 0.58, flap * 0.55 - 0.028, -0.09)
        const rear = at(s * 0.41, flap * 0.42 - 0.026, -0.16)
        const tip = at(s * (0.88 - 0.14 * Math.abs(flap)), flap * 0.72 - 0.145, -0.28)
        tri(neck, back, beak, slate)
        tri(back, tail, at(s * 0.117, 0.072, -0.37), dark)
        tri(back, tail, low, slate)
        tri(neck, beak, low, dark)
        tri(neck, low, back, slate)
        tri(neck, back, elbow, light)
        tri(elbow, back, rear, slate)
        tri(elbow, rear, wrist, slate)
        tri(rear, wrist, tip, dark)
        tri(wrist, elbow, tip, dark)
      }
    }
    finish()
  }
  return update
}

function createButterflies(scene, height) {
  const { mesh, tri, finish } = flock(scene, 48 * 12)
  const colors = [0xff952c, 0xffdc56, 0xfffaf2, 0x5fe3f4, 0xf87639].map((c) => new T.Color(c))
  const black = new T.Color(0x553644),
    cream = new T.Color(0xffeb96)
  const meadow = []
  for (const [x, z] of [
    [6.4, 48.2],
    [10.6, 48.6],
    [14, 37],
    [-7, 53],
    [35, 27],
    [63, 20],
    [56, -32],
    [-29, -50],
    [48, -6],
    [45, 44],
    [17, -31],
    [7, -42]
  ]) {
    for (let i = 0; i < 4; i++) meadow.push([x + 1.09 * cos(i * 2.4), z + 0.87 * sin(i * 3.5)])
  }
  function update(t, day) {
    mesh.visible = day > 0.41
    if (!mesh.visible) return
    for (let i = 0; i < meadow.length; i++) {
      const center = meadow[i]
      const a = t * (0.64 + (i % 5) * 0.12) + i * 3.65
      const x = center[0] + 0.97 * cos(a) + 0.39 * sin(3.8 * a)
      const z = center[1] + 0.74 * sin(1.67 * a)
      const y = height(x, z) + 0.82 + 0.28 * sin(2.53 * a) + 0.11 * sin(a * 6.34)
      const f = 0.48 + 0.88 * sin(t * (27 + (i % 6)) + i * 2)
      const yaw = a + 0.63 * cos(a * 2.26)
      const span = 0.073 + 0.019 * sin(i * 17)
      const top = colors[i % colors.length]
      for (const s of [-1, 1]) {
        const at = (u, v, h = 0) => {
          const offset = s * span * u * cos(f)
          return [
            x + offset * cos(yaw) - span * v * sin(yaw),
            y + span * (u * sin(f) + h),
            z + offset * sin(yaw) + span * v * cos(yaw)
          ]
        }
        const b = at(0, 0.21),
          c = at(0, -0.32),
          d = at(0.73, -0.9),
          e = at(0.88, -0.18)
        const g = at(0.64, 0.56),
          h = at(0.36, 0.62)
        tri(b, c, d, top)
        tri(d, e, b, top)
        tri(e, g, b, cream)
        tri(b, g, h, top)
        tri(d, at(0.96, -0.94), e, black)
        tri(b, h, at(0, 0.65), black)
      }
    }
    finish()
  }
  return update
}

function createMotes(scene) {
  let seed = 5839
  const random = () => (seed = Math.imul(seed, 16807) >>> 0) / 4294967296
  const points = new T.BufferGeometry()
  points.setAttribute(
    'position',
    new T.Float32BufferAttribute(Float32Array.from({ length: 380 * 3 }, random), 3)
  )
  const uniforms = { t: { value: 0 }, day: { value: 1 }, origin: { value: new T.Vector3() } }
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      uniform float t,day;
      uniform vec3 origin;
      varying float brightness;
      varying float night;
      void main(){
        float seed=position.z*200.;
        vec3 frame=vec3(40.,10.,40.);
        vec3 wave=vec3(-t*.48+sin(t*.83+seed),sin(t*.73+seed)+.55*cos(t*.9+seed),cos(t*.68-seed));
        vec3 p=mod(position*frame+wave-origin,frame)-frame*.5;
        vec4 view=modelViewMatrix*vec4(origin+p+vec3(0.,3.3,0.),1.);
        night=1.-day;
        brightness=(.56+.44*sin(t*1.9+seed))*smoothstep(1.7,4.,-view.z)*(1.-smoothstep(9.,21.,length(p)));
        brightness*=1.-smoothstep(3.,5.,abs(p.y));
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((29.+night*85.)/max(.2,-view.z),1.,24.);
      }
    `,
    fragmentShader: `
      varying float brightness;
      varying float night;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        float glow=pow(max(0.,1.-r),2.)*.65;
        float core=1.-smoothstep(.08,.38,r);
        gl_FragColor=vec4(mix(vec3(1.,.83,.38),vec3(1.,.97,.45),night),brightness*(glow+core)*(.74+.42*night));
      }
    `
  })
  const mesh = new T.Points(points, mat)
  mesh.frustumCulled = false
  mesh.name = 'groundcover pollen'
  scene.add(mesh)
  return (t, day, position) => {
    uniforms.origin.value.copy(position)
    uniforms.t.value = t
    uniforms.day.value = day
  }
}

export function createWildlife(scene, height) {
  const gulls = createGulls(scene)
  const butterflies = createButterflies(scene, height)
  const motes = createMotes(scene)
  return function update(time, day, position) {
    gulls(time, day)
    butterflies(time, day)
    motes(time, day, position)
  }
}
