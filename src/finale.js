import * as T from 'three'

const { sin, cos, PI, exp } = Math
const { smoothstep, lerp } = T.MathUtils

// The seven lights retrace arcs from their locations to the beacon.
// One point cloud holds both the comet trails and the shower after ignition.
export function createFinale(scene, shards, reduced) {
  const length = 70,
    count = length * shards.length
  const geo = new T.BufferGeometry()
  const coords = new T.BufferAttribute(new Float32Array(count * 3), 3)
  const intensity = new T.BufferAttribute(new Float32Array(count), 1)
  geo.setAttribute('position', coords)
  geo.setAttribute('intensity', intensity)
  const cloud = new T.Points(
    geo,
    new T.ShaderMaterial({
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      vertexShader: `
      attribute float intensity;
      varying float v;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(intensity*440./max(-p.z,1.),1.,50.);
        v=intensity;
      }`,
      fragmentShader: `
      varying float v;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        float l=pow(max(0.,1.-d),2.);
        gl_FragColor=vec4(1.,.66+.22*l,.21+.4*l,l*v);
      }`
    })
  )
  cloud.frustumCulled = false
  cloud.visible = false
  scene.add(cloud)
  const focus = new T.Vector3(26, 20, -19)
  function update(t) {
    cloud.visible = !reduced && t > 0 && t < 6
    if (!cloud.visible) return
    for (let i = 0; i < count; i++) {
      const k = Math.floor(i / length),
        j = i % length
      if (t < 2.15) {
        const a = shards[k]
        const r = smoothstep(t - j * 0.006 - k * 0.04, -0.44, 1.48)
        const radius = sin(r * PI)
        const angle = k * 2.4 + r * 2.5
        const x = lerp(a.x, 26, r) + cos(angle) * radius * 15
        const z = lerp(a.z, -19, r) + sin(angle) * radius * 15
        const y = lerp(a.y + 3, 32.13, r) + radius * (15 + sin(k * 356) * 4)
        coords.setXYZ(i, x, y, z)
        intensity.setX(i, (1 - j / length) * (j < 3 ? 2.8 : 0.97))
      } else {
        const u = t - 2.15
        const angle = i * 2.39996,
          r = (1 - exp(-u * 1.85)) * (4 + cos(i * 33.67) * 3)
        const y = 32.13 + sin(i * 2.83) * r + u * 0.94 - u * u * 0.81
        coords.setXYZ(i, 26 + r * cos(angle), y, -19 + r * sin(angle))
        intensity.setX(i, (1 - smoothstep(u, 0.09, 2.8 + sin(i * 89))) * (0.6 + 0.38 * cos(u * 4 + i)))
      }
    }
    coords.needsUpdate = true
    intensity.needsUpdate = true
  }
  function frame(camera, t) {
    const portrait = smoothstep(1.24 - camera.aspect, 0, 0.42)
    const move = reduced ? 1 : 1 - exp(-t * 0.42)
    const a = -1.31 + 0.57 * move + (reduced ? 0 : 0.098 * sin(t * 0.136))
    const radius = 68 - 22 * move
    const offset = (1 - portrait) * Math.min(0.39, camera.aspect * 0.168) * radius
    camera.position.set(26 + sin(a) * radius, 23 - 5 * move, -19 + cos(a) * radius)
    camera.lookAt(26 - offset * cos(a), 26 - 3 * move - 6 * portrait, -19 + offset * sin(a))
    camera.fov = 48 + 4 * portrait
    camera.updateProjectionMatrix()
  }
  return { frame, update, focus }
}
