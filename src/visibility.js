import { BufferAttribute, Vector4 } from 'three'

// Keep the bounds of individual trees and signposts even when hundreds of
// them share a draw call. Fade the whole prop instead of slicing it in half.
export function tagScenery(mesh, volumes) {
  const data = new Float32Array(mesh.geometry.attributes.position.count * 4)
  let vertex = 0
  for (const [end, x, y, z, height] of volumes) {
    for (; vertex < end; vertex++) {
      const i = vertex * 4
      data[i] = x
      data[i + 1] = y
      data[i + 2] = z
      data[i + 3] = height
    }
  }
  mesh.geometry.setAttribute('scenery', new BufferAttribute(data, 4))
}

const propFade = `
  vec3 arm = cameraPosition - travelerPosition.xyz;
  vec3 base = scenery.xyz - travelerPosition.xyz;
  float along = clamp(dot(base.xz,arm.xz)/max(dot(arm.xz,arm.xz),.01),0.,1.);
  float rise = along * arm.y - base.y;
  float width = .97 + min(1.85,scenery.w * .29) * smoothstep(.29,.68,rise / scenery.w);
  float gap = distance(base.xz,arm.xz * along);
  vObstruction = (1.-smoothstep(width,width+.46,gap)) * smoothstep(.01,.12,along)
    * (1.-smoothstep(scenery.w,scenery.w+.7,rise)) * smoothstep(-.6,.02,rise);
`

// Only fade scenery between the lens and the traveler. A depth-aware
// aperture works even for merged tree canopies, windows and hanging signs.
// Shadow passes and the water's reflected camera retain the full scenery.
export function installVisibility(scene, traveler) {
  const body = { value: new Vector4() }
  const done = new Set()
  const skip = new Set()
  traveler.traverse((obj) => skip.add(obj))
  scene.traverse((obj) => {
    if (!obj.isMesh || skip.has(obj) || obj.name === 'West Inlet' || obj.name === 'groundcover stones') return
    const mat = obj.material
    if (!(mat.isMeshLambertMaterial || mat.isMeshBasicMaterial) || mat.transparent || done.has(mat)) return
    done.add(mat)
    const low = obj.name === 'grass' || obj.name === 'flowers' || obj.name === 'groundcover juniper'
    const prop = obj.geometry.hasAttribute('scenery')
    const floor = obj.userData.walkable
    const previous = mat.onBeforeCompile
    const key = mat.customProgramCacheKey()
    mat.customProgramCacheKey = () => key + (prop ? '/prop' : low ? '/low' : floor ? '/floor' : '/traveler')
    mat.onBeforeCompile = function (shader, renderer) {
      previous.call(this, shader, renderer)
      shader.uniforms.travelerPosition = body
      shader.vertexShader =
        `
        uniform vec4 travelerPosition;
        varying vec4 vToBody;
        ${prop ? 'attribute vec4 scenery; varying float vObstruction;' : ''}
        ${floor ? 'varying float vElevation;' : ''}
      ` +
        shader.vertexShader.replace(
          '#include <clipping_planes_vertex>',
          `
        #include <clipping_planes_vertex>
        vec3 center = (viewMatrix * vec4(travelerPosition.xyz,1.)).xyz;
        vec2 offset = mvPosition.xy - center.xy * mvPosition.z / min(center.z,-.01);
        vToBody = vec4(offset, mvPosition.z - center.z, -mvPosition.z);
        ${floor ? 'vElevation = dot(viewMatrix[1].xyz, mvPosition.xyz-center);' : ''}
        ${prop ? propFade : ''}
      `
        )
      shader.fragmentShader =
        `
        uniform vec4 travelerPosition;
        varying vec4 vToBody;
        ${prop ? 'varying float vObstruction;' : ''}
        ${floor ? 'varying float vElevation;' : ''}
      ` +
        shader.fragmentShader.replace(
          '#include <clipping_planes_fragment>',
          `
        #include <clipping_planes_fragment>
        if (travelerPosition.w > .0 && cameraPosition.y > .0) {
          float close = 1. - smoothstep(.69,1.14,vToBody.w);
          float depth = vToBody.w / max(.1,vToBody.w + vToBody.z);
          float d = length(vToBody.xy * vec2(1.,.71)) / mix(${low ? '.17' : '.69'},1.,depth);
          float cover = 1. - smoothstep(.85,1.32,d);
          float inFront = smoothstep(-.06,.43,vToBody.z);
          float fade = max(close,cover * inFront);
          // Leave wood under the boots solid, but open the view when falling past it.
          ${floor ? 'fade *= smoothstep(-1.03,-.75,vElevation);' : ''}
          ${prop ? 'fade = max(fade,vObstruction);' : ''}
          float noise = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
          if (fade * travelerPosition.w > noise) discard;
        }
      `
        )
    }
  })
  return (p, strength) => body.value.set(p.x, p.y + 1.04, p.z, strength)
}
