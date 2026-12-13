import * as THREE from 'three'
import { Water } from 'three/addons/objects/Water.js'

const TAU = 2 * Math.PI
const { lerp, smoothstep } = THREE.MathUtils
const clamp = (v) => Math.max(0, Math.min(1, v))
const color = (hex) => new THREE.Color(hex)

// Bake toroidal value noise into a small tiling texture. R is a cloud
// density field. GB hold gradients and A stores finer rippling highlights.
function weatherNoise() {
  const n = 256
  const field = new Float32Array(n * n)
  let seed = 45216
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (let octave = 0; octave < 6; octave++) {
    const size = 4 << octave
    const grid = Float32Array.from({ length: size * size }, random)
    const get = (x, y) => grid[(x % size) + (y % size) * size]
    const scale = size / n,
      amplitude = 0.48 * Math.pow(0.53, octave)
    for (let j = 0; j < n; j++) {
      const y = Math.floor(j * scale),
        v = smoothstep(j * scale - y, 0, 1)
      for (let i = 0; i < n; i++) {
        const x = Math.floor(i * scale),
          u = smoothstep(i * scale - x, 0, 1)
        field[i + j * n] +=
          lerp(lerp(get(x, y), get(x + 1, y), u), lerp(get(x, y + 1), get(x + 1, y + 1), u), v) * amplitude
      }
    }
  }
  const data = new Uint8Array(n * n * 4)
  for (let i = 0; i < field.length; i++) {
    const x = i % n,
      y = i - x
    data[4 * i] = field[i] * 255
    data[4 * i + 1] = clamp(0.5 + 19 * (field[y + ((x + 1) % n)] - field[i])) * 255
    data[4 * i + 2] = clamp(0.5 + 19 * (field[(i + n) % field.length] - field[i])) * 255
    data[4 * i + 3] = random() * 255
  }
  const texture = new THREE.DataTexture(data, n, n)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const lighting = /* glsl */ `
  uniform vec3 solar, lunar;
  uniform float day, dusk, seconds;
  uniform sampler2D weather;
  const vec3 peach = vec3(1., .704, .453);
  const vec3 night = vec3(.165, .234, .405);
  vec3 horizon() {
    return mix(night, mix(vec3(.83,.93,.99),peach,dusk), day);
  }
`

function makeSky(uniforms) {
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(760, 36, 18),
    new THREE.ShaderMaterial({
      uniforms,
      depthWrite: false,
      side: THREE.BackSide,
      vertexShader: /* glsl */ `
        varying vec3 ray;
        void main() {
          ray = position;
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
          gl_Position.z = gl_Position.w * .999999;
        }
      `,
      fragmentShader:
        lighting +
        /* glsl */ `
        varying vec3 ray;
        float hash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * .1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x+p3.y)*p3.z);
        }
        void main() {
          vec3 d = normalize(ray);
          float h = max(0.,d.y);
          float ds = length(d-solar);
          float dm = length(d-lunar);
          float facing = max(0., dot(solar,d));
          float glow = pow(facing,5.);
          vec3 zenith = mix(vec3(.015,.024,.093),mix(vec3(.092,.391,.751),vec3(.135,.262,.509),dusk),day);
          vec3 mid = mix(vec3(.055,.096,.234),mix(vec3(.381,.712,.939),vec3(.304,.409,.666),dusk),day);
          vec3 col = mix(horizon(),mid,smoothstep(.045,.389,h));
          col = mix(col,zenith,smoothstep(.32,.77,h));
          col += day * dusk * vec3(.216,-.021,.069) * exp(-3.55*h);
          if (day < .97 && h > .015) {
            vec2 uv = vec2(atan(d.x,d.z),asin(min(h,.99999))) * 115.;
            float star = hash(floor(uv));
            float radius = .12 + .135 * hash(floor(uv)+91.);
            float light = (1.-smoothstep(.0,radius,length(fract(uv)-.5))) * step(.978,star);
            col += light * (.80 + .2*sin(star*1012.+seconds*2.)) * (1.-day) * smoothstep(.02,.24,h);
            float dust = texture2D(weather, d.xz*1.1+d.y*.66).r;
            float belt = dot(d,vec3(.766,-.561,-.31))+(dust-.5)*.17;
            col += vec3(.109,.085,.197)*exp(-abs(belt)*7.)*dust*(1.-day)*smoothstep(.025,.53,h);
          }
          // Project two wind-sheared layers onto the atmosphere.
          vec2 p = d.xz / (h+.076);
          vec2 drift = vec2(seconds*.00135,seconds*.00045);
          vec2 uv = p*vec2(.11,.156) + drift;
          float a = texture2D(weather,uv).r;
          float detail = texture2D(weather,uv*3.7+vec2(.61,.3)-drift*1.7).r;
          float density = a + (detail-.5)*.36;
          float cloud = smoothstep(.457,.492,density) * smoothstep(.04,.155,h) * smoothstep(.029,.19,ds);
          float edge = smoothstep(.453,.598,density);
          float lower = texture2D(weather,uv*1.053-drift*.053).r;
          float bright = clamp(.94-edge+max(0.,a-lower)*5.4,0.,1.);
          vec3 clouds = mix(vec3(.781,.855,.949),vec3(1.,.975,.91),bright);
          clouds = mix(clouds,mix(vec3(.615,.376,.502),vec3(1.,.757,.542),bright),dusk);
          clouds = mix(vec3(.078,.113,.246),clouds,day);
          col = mix(col,clouds,cloud*.88);
          float wisp = texture2D(weather,uv*vec2(.89,5.31)+.436-drift*.8).r;
          col += vec3(1.,.702,.502)*.162*day*smoothstep(.15,.43,h)*smoothstep(.522,.712,wisp);
          // Aerosol halo and hot core are kept separate for a crisp disc.
          col += vec3(.281,.092,.003)*glow*dusk*day;
          col += vec3(1.,.235,.036)*exp(-ds*9.)*day;
          col += vec3(1.,.127,.132)*exp(-max(0.,ds-.035)*50.)*day;
          col += vec3(.27,.452,.819)*exp(-dm*7.)*(1.-day);
          col = mix(col,vec3(1.,1.,.951),1.-smoothstep(.036,.038,ds));
          float maria = texture2D(weather,(d.xy-lunar.xy)*6.8+.501).r;
          vec3 disk = vec3(.913,.958,1.)-vec3(.129,.115,.093)*smoothstep(.404,.646,maria);
          col = mix(col,disk,(1.-smoothstep(.029,.0305,dm))*(1.-smoothstep(.37,1.,day)));
          gl_FragColor = sRGBTransferEOTF(vec4(max(col,0.),1.));
          #include <colorspace_fragment>
        }
      `
    })
  )
  globe.frustumCulled = false
  globe.renderOrder = 900
  return globe
}

// A layered, broken ring of cliffs across the strait. Colour is driven
// by distance, altitude and the same light as the playable island.
function makeArchipelago(uniforms) {
  const p = []
  for (let layer = 0; layer < 2; layer++) {
    let last
    for (let i = 0; i <= 720; i++) {
      const angle = (i / 720) * TAU,
        a = angle + layer * 2.85
      const r = 268 + 188 * layer + Math.sin(6 * a) * 51 + Math.cos(19 * a) * 15
      const y =
        (14 +
          Math.sin(7 * a) * 17 +
          Math.cos(11 * a) * 17 +
          Math.sin(24 * a) * 6 +
          Math.cos(47 * a) * 3 +
          Math.sin(65 * a) * 2 +
          Math.cos(150 * a) * 1.4 +
          Math.sin(221 * a) * 0.7) *
        (1 + layer) *
        (0.37 + 0.52 * smoothstep(Math.cos(angle + 0.25), -1, -0.76))
      // Lean the ridges towards the strait and vary the slope at each
      // level. The triangular facets are readable in the low evening sun.
      const ridge = []
      for (let j = 0; j <= 5; j++) {
        const f = j / 5,
          k = a + f * 0.086
        const slope = 0.84 + 0.07 * Math.sin(a * 17 + f) + 0.11 * Math.cos(a * 42 + f * 4)
        const u = angle + f * 0.044 * Math.cos(a * 13.0)
        const v = r * (1 - f * 0.24 * slope)
        const h =
          lerp(y, -7, f) +
          4 * f * (1 - f) * (3.1 * Math.sin(k * 73) + 6 * Math.sin(k * 21) + 1.5 * Math.sin(k * 162))
        const point = [Math.sin(u) * v, h, Math.cos(u) * v]
        if (last && j && Math.max(h, ridge[j - 1][1], last[j - 1][1], last[j][1]) > 0) {
          p.push(...last[j], ...ridge[j - 1], ...last[j - 1], ...last[j], ...point, ...ridge[j - 1])
        }
        ridge.push(point)
      }
      last = ridge
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(p, 3))
  geometry.computeVertexNormals()
  return new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
      varying vec3 vPos, vNormal;
      void main() {
        vNormal = normal;
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
      fragmentShader:
        lighting +
        /* glsl */ `
      varying vec3 vPos,vNormal;
      void main() {
        vec3 d = vPos-cameraPosition;
        float haze = smoothstep(130.,580.,length(d));
        float sunward = pow(max(dot(normalize(d),solar),0.),5.);
        float light = abs(dot(normalize(vNormal),solar));
        vec3 base = mix(vec3(.032,.052,.129),mix(vec3(.245,.406,.568),vec3(.352,.288,.445),dusk),day);
        base += .080 * light * day;
        vec3 col = mix(base,horizon(),.14+.45*haze+.24*exp(-max(0.,vPos.y)*.129));
        col += vec3(.22,.092,.024) * sunward * day * dusk;
        gl_FragColor = sRGBTransferEOTF(vec4(col,1.));
        #include <colorspace_fragment>
      }
    `
    })
  )
}

function makeSea(uniforms, height) {
  // Signed bathymetry is sampled from the same surface as the character.
  // This lets the crests follow every cove, even on steep cliff faces.
  const n = 512,
    depth = new Uint8Array(n * n)
  for (let i = 0; i < depth.length; i++) {
    const v = height(((i % n) + 0.5) * 0.5 - 128, (Math.floor(i / n) + 0.5) * 0.5 - 128)
    depth[i] = clamp((1 - v) * 0.125) * 255
  }
  const map = new THREE.DataTexture(depth, n, n, THREE.RedFormat)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  // Use Three's oblique mirror camera but shade the water procedurally.
  const ocean = new Water(new THREE.PlaneGeometry(2000, 2000), {
    textureWidth: 512,
    textureHeight: 320,
    clipBias: 0.001
  })
  ocean.rotation.x = -Math.PI / 2
  ocean.material.lights = false
  ocean.material.name = 'Strait'
  Object.assign(ocean.material.uniforms, uniforms, { coast: { value: map } })
  ocean.material.vertexShader = /* glsl */ `
    varying vec4 mirror, world;
    uniform mat4 textureMatrix;
    void main() {
      world = modelMatrix * vec4(position,1.);
      mirror = textureMatrix * world;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `
  ocean.material.fragmentShader =
    lighting +
    /* glsl */ `
    varying vec4 mirror, world;
    uniform sampler2D mirrorSampler, coast;
    void main() {
      vec2 p = world.xz;
      vec3 view = cameraPosition - world.xyz;
      float range = length(view);
      view /= range;
      float depth = texture2D(coast,p/256.+.5).r*8.-1.;
      vec2 uv = p*vec2(.008,.017);
      vec3 a = texture2D(weather,uv+seconds*vec2(.004,.006)).rgb;
      vec4 b = texture2D(weather,uv.yx*1.8+seconds*vec2(.009,-.004)).rbga;
      vec3 c = texture2D(weather,uv*4.4+seconds*vec2(-.014,.009)).rgb;
      vec3 small = texture2D(weather,p*vec2(.162,.337)+seconds*vec2(.041,.049)).rgb;
      vec2 waves = (a.gb + .72*b.gb + .45*c.gb - 1.085) + (small.gb-.5)*.33;
      // The grazing view stretches a short wave into a sliver of light.
      float chops = texture2D(weather,uv*1.057+waves*.006+seconds*vec2(.0003,.0017)).a;
      waves.y += (chops-.5)*.21;
      vec3 norm = normalize(vec3(waves.x*.23,1.,waves.y*.38));
      float facing = clamp(dot(view,norm),0.,1.);
      float fresnel = pow(1.-facing,3.);
      float shoal = 1.-smoothstep(.1,5.3,depth+a.r*.68);
      float ebb = smoothstep(.0,.48,depth);
      vec3 blue = mix(vec3(.039,.132,.218),mix(vec3(.023,.39,.585),vec3(.036,.361,.535),dusk),day);
      vec3 turquoise = mix(vec3(.081,.271,.335),vec3(.183,.812,.767),day);
      vec3 water = mix(blue,turquoise,shoal);
      water += (a.r+b.r+c.r-1.5)*vec3(.122,.24,.23)*(.35+.65*day);
      vec2 refl = mirror.xy/max(.01,mirror.w) + waves * vec2(.066,.11) * min(1.,50./range);
      vec3 reflected = sRGBTransferOETF(texture2D(mirrorSampler,clamp(refl,.003,.997))).rgb;
      vec3 col = mix(water,reflected, (.24+.592*fresnel)*(.59+.41*ebb));
      // Warm glitter on the sun track, cool silver in moonlight.
      vec3 spec = reflect(-view,norm);
      vec3 key = solar.y>-.034 ? solar : lunar;
      float direct = max(0.,dot(spec,key));
      float strip = max(0.,dot(normalize(-view.xz),normalize(key.xz)));
      float spark = pow(direct,827.)*1.77+pow(direct,64.)*.15;
      float band = pow(strip,107.)*smoothstep(.83,1.,direct);
      vec3 gold = mix(vec3(.59,.787,1.),vec3(1.,.713,.359),day*dusk);
      float flash = smoothstep(.798,.868,chops+.073*(c.r-.42)) * smoothstep(.83,1.,strip);
      flash *= smoothstep(.3,.89,direct)*(.33+.67*smoothstep(6.,22.,range));
      float visible = smoothstep(.0,.079,abs(solar.y+.034));
      col += (spark+.38*band+flash)*gold*mix(.51,1.,day)*visible;
      // Bands of foam fracture as they move up the beach.
      float tide = .108*sin(seconds*1.5+2.*a.r);
      float shoalNoise = (c.r-.5)*.51 + (small.r-.5)*.32 + (chops-.5)*.19;
      float ripple = sin((depth+shoalNoise*.61)*13.+seconds*2.35+5.*a.r);
      float line = smoothstep(.60,.97,ripple) * (1.-smoothstep(.18,1.47,depth));
      float surf = 1.-smoothstep(.086,.355,depth+tide+shoalNoise);
      float holes = smoothstep(.29,.58,small.r*.35+b.a*.65);
      float foam = clamp(line*.8+surf,0.,1.) * (.43+.57*holes);
      col = mix(col,mix(vec3(.45,.6,.8),vec3(1.,.997,.883),day),foam);
      vec3 skyline = horizon()+day*dusk*vec3(.216,-.021,.069);
      col = mix(col,horizon(),.77*smoothstep(118.,510.,range));
      col = mix(col,skyline,smoothstep(515.,960.,range));
      gl_FragColor = sRGBTransferEOTF(vec4(max(col,0.),1.));
      #include <colorspace_fragment>
    }
  `
  let excluded,
    prevTime = -1
  const lastEye = new THREE.Vector3(),
    lastRotation = new THREE.Quaternion()
  const renderReflection = ocean.onBeforeRender
  ocean.onBeforeRender = (renderer, scene, camera) => {
    if (!excluded) {
      excluded = []
      scene.traverse((obj) => {
        if (/grass|flowers|groundcover/i.test(obj.name)) excluded.push(obj)
      })
    }
    // Reproject the previous reflection between updates. Normal animation
    // and specular highlights still run at full speed.
    const t = uniforms.seconds.value
    // Don't stretch an old reflection over a quick mouse turn or a cut.
    if (
      t >= prevTime &&
      t - prevTime < 0.038 &&
      lastEye.distanceToSquared(camera.position) < 0.81 &&
      Math.abs(lastRotation.dot(camera.quaternion)) > 0.998
    )
      return
    prevTime = t
    lastEye.copy(camera.position)
    lastRotation.copy(camera.quaternion)
    const hidden = excluded.filter((obj) => obj.visible)
    hidden.forEach((obj) => {
      obj.visible = false
    })
    try {
      renderReflection(renderer, scene, camera)
    } finally {
      hidden.forEach((obj) => {
        obj.visible = true
      })
    }
  }
  return ocean
}

export function createSky(scene, renderer, camera, height) {
  const uniforms = {
    weather: { value: weatherNoise() },
    seconds: { value: 0 },
    day: { value: 1 },
    dusk: { value: 1 },
    solar: { value: new THREE.Vector3() },
    lunar: { value: new THREE.Vector3() }
  }
  const sky = makeSky(uniforms)
  const sea = makeSea(uniforms, height)
  const hills = makeArchipelago(uniforms)
  const hemi = new THREE.HemisphereLight()
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, near: 0.5, far: 175 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.bias = -0.00012
  sun.shadow.normalBias = 0.026
  sun.shadow.radius = 2
  scene.fog = new THREE.FogExp2(0xffd1a9, 0.005)
  scene.add(sky, hills, sea, hemi, sun, sun.target)
  const sunColor = color(0xffcd81),
    skyColor = color(0xdedcff)
  const fogColor = color(0xffcd9b),
    groundColor = color(0xeaac99)
  function update(time, phase, playerPosition) {
    const x = Math.cos(phase * TAU),
      y = Math.sin(phase * TAU)
    const solar = uniforms.solar.value
      .set(-0.25 * x + 0.3 * y, 0.949 * y, -0.968 * x - 0.0775 * y)
      .normalize()
    // A shallow lunar arc keeps the moon and its reflection in view at
    // midnight. It crosses the bay after the last of the sunlight fades.
    const angle = phase * TAU + Math.PI * 0.5 + 0.171
    const lunar = uniforms.lunar.value.set(-Math.sin(angle), -0.154 * y, -Math.cos(angle)).normalize()
    const day = smoothstep(solar.y, -0.18, 0.07)
    const dusk = 1 - smoothstep(Math.abs(solar.y), 0.015, 0.43)
    uniforms.seconds.value = time
    uniforms.day.value = day
    uniforms.dusk.value = dusk
    sun.target.position.copy(playerPosition)
    const key = solar.y > -0.025 ? solar : lunar
    sun.position.copy(key)
    sun.position.y = Math.max(0.395, sun.position.y)
    sun.position.normalize().multiplyScalar(83).add(playerPosition)
    sun.color.set(0xfff9ed).lerp(sunColor, dusk)
    sun.intensity = (2.86 + dusk * 0.54) * smoothstep(solar.y, -0.025, 0.107)
    if (key === lunar) {
      sun.color.set(0x8ebeff)
      sun.intensity = 1.26 * smoothstep(lunar.y, 0.01, 0.096)
    }
    hemi.color
      .set(0xd8edff)
      .lerp(skyColor, dusk)
      .lerp(color(0x839eea), 1 - day)
    hemi.groundColor
      .set(0xc8b7a5)
      .lerp(groundColor, dusk)
      .lerp(color(0xb1839d), 1 - day)
    hemi.intensity = lerp(0.81, 1.84, day)
    scene.fog.color
      .set(0xd9efff)
      .lerp(fogColor, dusk)
      .lerp(color(0x233461), 1 - day)
    return day
  }
  return { update, sun, sky, sea }
}
