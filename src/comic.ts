import * as THREE from 'three'

/**
 * Renders the live 3D scene as an inked comic panel: depth + colour edges for ink,
 * posterised flats, halftone dots in the shadows, a warm paper tone.
 */
export class ComicRenderer {
  private rt: THREE.WebGLRenderTarget
  private out: THREE.WebGLRenderTarget
  private quad: THREE.Mesh
  private qScene = new THREE.Scene()
  private qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private mat: THREE.ShaderMaterial

  constructor(private renderer: THREE.WebGLRenderer, private w = 960, private h = 600) {
    this.rt = new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType })
    this.rt.depthTexture = new THREE.DepthTexture(w, h)
    this.out = new THREE.WebGLRenderTarget(w, h)
    this.mat = new THREE.ShaderMaterial({
      uniforms: {
        tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture },
        res: { value: new THREE.Vector2(w, h) }, near: { value: 0.1 }, far: { value: 300 },
        tint: { value: new THREE.Color(1, 0.94, 0.82) }, exposure: { value: 1.6 }, red: { value: 0 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D tColor; uniform sampler2D tDepth; uniform vec2 res; uniform float near; uniform float far;
        uniform vec3 tint; uniform float exposure; uniform float red;
        varying vec2 vUv;
        float lin(float d){ float z = d*2.-1.; return (2.*near*far)/(far+near - z*(far-near)); }
        vec3 tone(vec3 c){ c *= exposure; c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.,1.), vec3(1./2.2)); }
        float lum(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
        void main(){
          vec2 px = 1./res;
          vec3 c = tone(texture2D(tColor, vUv).rgb);
          // ink from depth
          float d = lin(texture2D(tDepth, vUv).r);
          float dl = lin(texture2D(tDepth, vUv-vec2(px.x,0)).r), dr = lin(texture2D(tDepth, vUv+vec2(px.x,0)).r);
          float du = lin(texture2D(tDepth, vUv+vec2(0,px.y)).r), dd = lin(texture2D(tDepth, vUv-vec2(0,px.y)).r);
          float de = (abs(dl-d)+abs(dr-d)+abs(du-d)+abs(dd-d)) / max(d, 1.0);
          float inkD = smoothstep(0.035, 0.09, de);
          // ink from colour (sobel on luminance)
          float tl = lum(tone(texture2D(tColor, vUv+px*vec2(-1,1)).rgb)), t = lum(tone(texture2D(tColor, vUv+px*vec2(0,1)).rgb)), tr = lum(tone(texture2D(tColor, vUv+px*vec2(1,1)).rgb));
          float l = lum(tone(texture2D(tColor, vUv+px*vec2(-1,0)).rgb)), r = lum(tone(texture2D(tColor, vUv+px*vec2(1,0)).rgb));
          float bl = lum(tone(texture2D(tColor, vUv+px*vec2(-1,-1)).rgb)), b = lum(tone(texture2D(tColor, vUv+px*vec2(0,-1)).rgb)), br = lum(tone(texture2D(tColor, vUv+px*vec2(1,-1)).rgb));
          float gx = -tl-2.*l-bl+tr+2.*r+br, gy = -bl-2.*b-br+tl+2.*t+tr;
          float inkC = smoothstep(0.22, 0.5, length(vec2(gx,gy)));
          float ink = max(inkD, inkC*0.8);
          // flats: boost saturation then posterise
          float L = lum(c);
          c = mix(vec3(L), c, 1.35);
          c = floor(c*5.0+0.5)/5.0;
          // halftone in the dark
          vec2 hp = gl_FragCoord.xy * 0.7071 * mat2(1.,1.,-1.,1.);
          vec2 cell = fract(hp/5.0)-0.5;
          float dotR = clamp((0.55-L)*1.1, 0., 0.62);
          float ht = 1.0 - smoothstep(dotR-0.08, dotR, length(cell));
          c *= 1.0 - ht*0.55;
          c = mix(c, c*tint + vec3(0.05,0.035,0.0), 0.6);
          c = mix(c, vec3(c.r*1.3+0.12, c.g*0.35, c.b*0.3), red);
          c = mix(c, vec3(0.04,0.03,0.03), ink);
          gl_FragColor = vec4(c, 1.);
        }`,
      depthTest: false, depthWrite: false,
    })
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat)
    this.qScene.add(this.quad)
  }

  /** Render a panel and return it as an image URL. */
  panel(scene: THREE.Scene, cam: THREE.PerspectiveCamera, opts: { red?: number; exposure?: number } = {}): string {
    const r = this.renderer
    const prevTarget = r.getRenderTarget()
    const prevAspect = cam.aspect
    cam.aspect = this.w / this.h
    cam.updateProjectionMatrix()
    this.mat.uniforms.near.value = cam.near
    this.mat.uniforms.far.value = cam.far
    this.mat.uniforms.red.value = opts.red ?? 0
    this.mat.uniforms.exposure.value = opts.exposure ?? 1.6
    r.setRenderTarget(this.rt)
    r.clear()
    r.render(scene, cam)
    r.setRenderTarget(this.out)
    r.render(this.qScene, this.qCam)
    const buf = new Uint8Array(this.w * this.h * 4)
    r.readRenderTargetPixels(this.out, 0, 0, this.w, this.h, buf)
    r.setRenderTarget(prevTarget)
    cam.aspect = prevAspect
    cam.updateProjectionMatrix()
    const c = document.createElement('canvas')
    c.width = this.w; c.height = this.h
    const g = c.getContext('2d')!
    const img = g.createImageData(this.w, this.h)
    // flip vertically
    for (let y = 0; y < this.h; y++) img.data.set(buf.subarray((this.h - 1 - y) * this.w * 4, (this.h - y) * this.w * 4), y * this.w * 4)
    g.putImageData(img, 0, 0)
    return c.toDataURL('image/jpeg', 0.86)
  }

  resize(w: number, h: number) {
    this.w = w; this.h = h
    this.rt.setSize(w, h); this.out.setSize(w, h)
    this.mat.uniforms.res.value.set(w, h)
  }
}
