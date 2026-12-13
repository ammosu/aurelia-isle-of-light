import * as T from 'three'

// Work in linear light through the optical passes. Extract only the very
// brightest parts of the image, diffuse them at quarter size, then grade.
export function createFilm(renderer) {
  const direct = (scene, camera) => renderer.render(scene, camera)
  if (!renderer.isWebGLRenderer || !renderer.extensions.has('EXT_color_buffer_float')) return { draw: direct }

  const gl = renderer.getContext()
  const supported = gl.getInternalformatParameter?.(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)
  if (!supported?.length) return { draw: direct }
  const samples = supported.includes(4) ? 4 : supported.includes(2) ? 2 : 0
  if (!samples) return { draw: direct }
  const color = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples })
  const low = () => new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false })
  const a = low(),
    b = low()
  const screen = new T.Scene()
  const eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const quad = new T.Mesh(geo)
  quad.frustumCulled = false
  screen.add(quad)
  function stage(uniforms, fragment) {
    return new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms,
      vertexShader: 'varying vec2 v;void main(){ v=position.xy*.5+.5;gl_Position=vec4(position,1.); }',
      fragmentShader: 'varying vec2 v;\n' + fragment
    })
  }
  const step = new T.Vector2(),
    size = new T.Vector2()
  const isolate = stage(
    { frame: { value: color.texture }, px: { value: step } },
    `
    uniform sampler2D frame;
    uniform vec2 px;
    vec3 bright(vec2 p) {
      vec3 c=texture2D(frame,p).rgb;
      float l=dot(c,vec3(.24,.69,.07));
      return min(c,vec3(3.))*smoothstep(.73,1.13,l);
    }
    void main(){
      vec2 u=vec2(px.x,-px.y);
      vec3 c=bright(v+px)+bright(v-px)+bright(v+u)+bright(v-u);
      gl_FragColor=vec4(c*.25,1.);
    }
  `
  )
  const blur = stage(
    { frame: { value: a.texture }, delta: { value: new T.Vector2() } },
    `
    uniform sampler2D frame;
    uniform vec2 delta;
    void main() {
      vec3 col=texture2D(frame,v).rgb*.196;
      col+=(texture2D(frame,v+delta*1.41).rgb+texture2D(frame,v-delta*1.41).rgb)*.289;
      col+=(texture2D(frame,v+delta*3.39).rgb+texture2D(frame,v-delta*3.39).rgb)*.095;
      col+=(texture2D(frame,v+delta*5.42).rgb+texture2D(frame,v-delta*5.42).rgb)*.018;
      gl_FragColor=vec4(col,1.);
    }
  `
  )
  const finish = stage(
    { frame: { value: color.texture }, glare: { value: a.texture }, day: { value: 1 } },
    `
    uniform sampler2D frame,glare;
    uniform float day;
    void main(){
      vec3 c=texture2D(frame,v).rgb;
      vec3 glow=texture2D(glare,v).rgb;
      vec3 grade=mix(vec3(1.04,1.10,1.18),vec3(1.07,1.012,1.034),day);
      c*=grade;
      float luma=dot(c,vec3(.24,.69,.07));
      c=mix(vec3(luma),c,1.+day*.076);
      c=max(c,vec3(0.));
      c+=glow*mix(.38,.17,day);
      vec2 d=v-.5;
      c*=1.-.125*smoothstep(.08,.55,dot(d,d));
      c=sRGBTransferOETF(vec4(c,1.)).rgb;
      c+=vec3(.015,.014,.036)*(1.-smoothstep(.0,.23,luma));
      float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      gl_FragColor=vec4(c+(grain-.5)*.009,1.);
    }
  `
  )
  function pass(shader, target) {
    quad.material = shader
    renderer.setRenderTarget(target)
    renderer.render(screen, eye)
  }
  const film = { enabled: true, draw }
  function draw(scene, camera, day) {
    if (!film.enabled) return direct(scene, camera)
    renderer.getDrawingBufferSize(size)
    if (color.width !== size.x || color.height !== size.y) {
      color.setSize(size.x, size.y)
      a.setSize(Math.ceil(size.x / 4), Math.ceil(size.y / 4))
      b.setSize(a.width, a.height)
      step.set(1 / size.x, 1 / size.y)
    }
    renderer.setRenderTarget(color)
    renderer.render(scene, camera)
    pass(isolate, a)
    blur.uniforms.delta.value.set(1.18 / a.width, 0)
    blur.uniforms.frame.value = a.texture
    pass(blur, b)
    blur.uniforms.delta.value.set(0, 1.18 / a.height)
    blur.uniforms.frame.value = b.texture
    pass(blur, a)
    finish.uniforms.day.value = day
    pass(finish, null)
  }
  return film
}
