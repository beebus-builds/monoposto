// ============================================================
// Engine bootstrap — renderer, scene, camera, lights, resize,
// image-based lighting (procedural sky env maps) and the
// post-processing chain (MSAA + bloom + tone-mapped output).
// Graphics quality presets: Low / Medium / High / Ultra.
// ============================================================
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const QUALITY = {
  low:    { pixelRatio: 1.0,  shadows: false, shadowSize: 1024, decorScale: 0.45, rainCount: 800,  spray: false, antialias: false, fogScale: 0.65, standCrowd: false, bloom: 0    },
  medium: { pixelRatio: 1.25, shadows: true,  shadowSize: 1024, decorScale: 0.75, rainCount: 1800, spray: true,  antialias: true,  fogScale: 0.85, standCrowd: true,  bloom: 0.26 },
  high:   { pixelRatio: 1.5,  shadows: true,  shadowSize: 2048, decorScale: 1.0,  rainCount: 3200, spray: true,  antialias: true,  fogScale: 1.0,  standCrowd: true,  bloom: 0.34 },
  ultra:  { pixelRatio: 2.0,  shadows: true,  shadowSize: 4096, decorScale: 1.35, rainCount: 5200, spray: true,  antialias: true,  fogScale: 1.2,  standCrowd: true,  bloom: 0.42 },
};

// ------------------------------------------------------------
// Procedural sky environments (PMREM-processed) — one mood per
// weather/time-of-day state so car paint, glass and metal
// reflect a plausible sky instead of flat nothing.
//   colors are sRGB hex (converted to linear working space by
//   THREE.Color); `sun` is an HDR multiplier (>1 allowed).
// ------------------------------------------------------------
const ENV_MOODS = {
  day:      { top: 0x2f6fce, horizon: 0xd4e9f7, ground: 0x59645c, sun: [9.5, 8.8, 7.4], sunRadius: 4.5, sunElev: 0.95, sunAzim: 0.6,  halo: [1.5, 1.35, 1.1] },
  overcast: { top: 0x79848f, horizon: 0x9ea9b2, ground: 0x4b5158, sun: [1.7, 1.75, 1.85], sunRadius: 13, sunElev: 0.75, sunAzim: 0.6,  halo: [0.5, 0.52, 0.55] },
  dusk:     { top: 0x1d3f74, horizon: 0xf0a25e, ground: 0x3b4046, sun: [7.5, 4.0, 2.0], sunRadius: 6.5, sunElev: 0.13, sunAzim: 0.6,  halo: [1.3, 0.7, 0.35] },
  night:    { top: 0x03060d, horizon: 0x0a1322, ground: 0x03050a, sun: [0.55, 0.75, 1.2], sunRadius: 2.6, sunElev: 0.85, sunAzim: 2.3, halo: [0.10, 0.14, 0.24] },
};

const SKY_VERT = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SKY_FRAG = /* glsl */`
  uniform vec3 uTop, uHorizon, uGround, uSunDir, uHalo;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 c = h >= 0.0
      ? mix(uHorizon, uTop, pow(h, 0.55))
      : mix(uHorizon, uGround, pow(min(1.0, -h), 0.45));
    float s = max(0.0, dot(d, normalize(uSunDir)));
    c += uHalo * (pow(s, 26.0) * 0.95 + pow(s, 5.0) * 0.16);
    gl_FragColor = vec4(c, 1.0);
  }
`;

export class Engine {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x87ceeb);
    this.scene.fog = new THREE.Fog(0x87ceeb, 300, 1200);

    this.camera = new THREE.PerspectiveCamera(
      68, window.innerWidth / window.innerHeight, 0.1, 4200);

    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3f7f3f, 0.95);
    this.scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
    this.sun.position.set(180, 260, 120);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 50;
    this.sun.shadow.camera.far = 900;
    const S = 260;
    this.sun.shadow.camera.left = -S;
    this.sun.shadow.camera.right = S;
    this.sun.shadow.camera.top = S;
    this.sun.shadow.camera.bottom = -S;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    // --- image-based lighting ---------------------------------
    this._envCache = new Map();   // mood name -> THREE.WebGLRenderTarget
    this.envKind = null;
    this.setEnvironment('day');

    // --- post-processing (bloom + MSAA + tone-mapped output) ---
    this._initComposer();

    this.quality = 'high';
    this.applyQuality('high');

    window.addEventListener('resize', () => this.onResize());
  }

  // ------------------------------------------------------------
  // Environment maps
  // ------------------------------------------------------------
  /** Build (or reuse) the PMREM environment for a mood: day | overcast | dusk | night. */
  setEnvironment(kind) {
    if (!ENV_MOODS[kind] || this.envKind === kind) return;
    this.envKind = kind;
    let rt = this._envCache.get(kind);
    if (!rt) {
      rt = this._buildEnv(kind);
      this._envCache.set(kind, rt);
    }
    this.scene.environment = rt.texture;
  }

  _buildEnv(kind) {
    const m = ENV_MOODS[kind];
    const envScene = new THREE.Scene();

    // gradient sky dome with a sun-direction halo
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop:     { value: new THREE.Color(m.top) },
        uHorizon: { value: new THREE.Color(m.horizon) },
        uGround:  { value: new THREE.Color(m.ground) },
        uSunDir:  { value: new THREE.Vector3(0, 1, 0) },
        uHalo:    { value: new THREE.Color(m.halo[0], m.halo[1], m.halo[2]) },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 32, 20), skyMat);
    envScene.add(sky);

    // HDR sun disc — the sharp highlight that makes clearcoat paint read
    const dir = new THREE.Vector3(
      Math.cos(m.sunAzim) * Math.cos(m.sunElev * Math.PI / 2),
      Math.sin(m.sunElev * Math.PI / 2),
      Math.sin(m.sunAzim) * Math.cos(m.sunElev * Math.PI / 2),
    ).normalize();
    skyMat.uniforms.uSunDir.value.copy(dir);
    const sunMat = new THREE.MeshBasicMaterial({ fog: false });
    // HDR sun colour (values > 1 survive into the PMREM half-float target)
    sunMat.color.setRGB(m.sun[0], m.sun[1], m.sun[2], THREE.LinearSRGBColorSpace);
    const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(m.sunRadius, 16, 10), sunMat);
    sunDisc.position.copy(dir).multiplyScalar(48);
    envScene.add(sunDisc);

    // ground bounce card so undersides aren't pure void
    const gMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(m.ground), fog: false });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(55, 24), gMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -2;
    envScene.add(ground);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const rt = pmrem.fromScene(envScene, 0.035, 0.1, 200);
    pmrem.dispose();
    sky.geometry.dispose(); skyMat.dispose();
    sunDisc.geometry.dispose(); sunMat.dispose();
    ground.geometry.dispose(); gMat.dispose();
    return rt;
  }

  // ------------------------------------------------------------
  // Post-processing
  // ------------------------------------------------------------
  _initComposer() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: 4,               // MSAA inside the composer chain (WebGL2)
    });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.34, 0.55, 0.85);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
  }

  applyQuality(name) {
    const q = QUALITY[name] || QUALITY.high;
    this.quality = name;
    this.q = q;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, q.pixelRatio));
    this.renderer.shadowMap.enabled = q.shadows;
    this.sun.castShadow = q.shadows;
    if (q.shadows) this.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
    if (this.bloomPass) {
      this.bloomPass.strength = q.bloom;
      this.bloomPass.enabled = q.bloom > 0;
    }
    this.onResize();
  }

  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setPixelRatio(this.renderer.getPixelRatio());
      this.composer.setSize(w, h);
    }
  }

  /** Move the shadow volume with the camera so shadows stay crisp nearby. */
  updateShadowFocus(x, z) {
    this.sun.target.position.set(x, 0, z);
    this.sun.position.set(x + 180, 260, z + 120);
  }

  render() {
    if (this.composer && this.q && this.q.bloom > 0) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}