import { gstime } from 'satellite.js'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import landUrl from '../assets/land.png'
import type { Group, Satellite } from '../utils/catalog'
import { DEG, DIRECTIONS, dot, earthFixedState, EARTH_RADIUS_KM, lookAngles, periodMinutes, sunDirection, sunElevation, type Observer, type Vec3 } from '../utils/orbit'
import { css, skyColors, type Rgb } from '../utils/skyColor'
import type { Batch, Sighting, Survey } from '../utils/survey'
import * as glsl from './shaders'
import { createSkyline } from './skyline'

export type View = 'globe' | 'ground'

export interface SceneElements {
  canvas: HTMLCanvasElement
  labels: HTMLElement
  face: HTMLElement
  /** Page text that satellite names must not cover. */
  texts: () => Element[]
}

export interface SceneEvents {
  pin: (latitude: number, longitude: number) => void
  pick: (index: number) => void
}

const MAX_STRANDS = 1200
const STRAND_SEGMENTS = 14
/** Length, in globe radii, at which strands to farther satellites end. */
const MAX_HAIR = 1.3
const LABELS = 26
/** Pitch that shows the skyline at the bottom of the ground view. */
const HORIZON_PITCH = 25 * DEG
/** Room, in CSS pixels, for a satellite name beside its dot. */
const NAME_WIDTH = 170
const NAME_HEIGHT = 30
/** Longest time, in seconds, that a position is extrapolated along its velocity. */
const MAX_EXTRAPOLATION_S = 30

interface Strand { index: number, seed: number, wait: number, length: number, speed: number, target: number }

const toScene = (p: ArrayLike<number>) => new THREE.Vector3(p[0], p[2], -p[1]!)
const toGlobe = (p: ArrayLike<number>) => toScene(p).divideScalar(EARTH_RADIUS_KM)
const color = ([r, g, b]: Rgb) => new THREE.Vector3(r / 255, g / 255, b / 255)
const ease = (t: number) => t * t * (3 - 2 * t)

export class SkyScene {
  private renderer: THREE.WebGLRenderer
  private globeScene = new THREE.Scene()
  private groundScene = new THREE.Scene()
  private earth = new THREE.Group()
  private camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100)
  private groundCamera = new THREE.PerspectiveCamera(62, 1, 0.1, 200)
  private controls: OrbitControls
  private uniforms = {
    dt: { value: 0 }, time: { value: 0 }, pixelRatio: { value: 1 }, resolution: { value: new THREE.Vector2(1, 1) },
    land: { value: null as THREE.Texture | null }, sun: { value: new THREE.Vector3(1, 0, 0) }, rim: { value: new THREE.Vector3() },
    maxLength: { value: MAX_HAIR }, root: { value: new THREE.Vector3(0, 1, 0) }, sway: { value: new THREE.Vector3() },
    origin: { value: new THREE.Vector3() }, east: { value: new THREE.Vector3() }, up: { value: new THREE.Vector3() }, north: { value: new THREE.Vector3() },
  }

  private skyUniforms = { top: { value: new THREE.Vector3() }, bottom: { value: new THREE.Vector3() }, sun: { value: new THREE.Vector3(0, 1, 0) } }
  private dots = new THREE.BufferGeometry()
  private trails = new THREE.BufferGeometry()
  private hair = new THREE.InstancedBufferGeometry()
  private pin = new THREE.Mesh(new THREE.SphereGeometry(0.014, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffd43b }))
  private marker = new THREE.Mesh(new THREE.SphereGeometry(0.022, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffffff }))
  private orbitLine = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: 0xffffff }))
  private pathLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.7, gapSize: 0.7, depthTest: false }))
  private skyline = createSkyline()
  private landPixels: ImageData | null = null
  private labels: HTMLElement[] = []
  private strands = new Map<number, Strand>()
  private satellites: Satellite[] = []
  private batch: Batch | null = null
  private survey: Survey = { sky: [], above: [] }
  private highlights: Sighting[] = []
  private observer: Observer | null = null
  private selected: number | null = null
  private hovered: number | null = null
  private pointer: { x: number, y: number } | null = null
  private goal = new THREE.Quaternion()
  private view: View = 'globe'
  /** Progress of the move from the globe view to the ground view, as a fraction. */
  private dive = 0
  private yaw = 0
  private pitch = HORIZON_PITCH
  private turn: { yaw: number, pitch: number } | null = null
  private swayNow = { x: 0, y: 0, vx: 0, vy: 0 }
  private lastAngles = { azimuth: 0, polar: 0 }
  private orbitDrawnAt = 0
  private skylineKey = ''
  private colorsAt = ''
  private lastFrame = 0
  private blinkAt = 2000
  private abort = new AbortController()
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(private el: SceneElements, private events: SceneEvents, private now: () => number) {
    this.renderer = new THREE.WebGLRenderer({ canvas: el.canvas, antialias: true, alpha: true })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    this.controls = new OrbitControls(this.camera, el.canvas)
    Object.assign(this.controls, { enableDamping: true, enablePan: false, minDistance: 2.2, maxDistance: 24, rotateSpeed: 0.55, autoRotateSpeed: 0.5 })
    this.buildGlobe()
    this.buildGround()
    for (let i = 0; i < LABELS; i++) {
      const label = document.createElement('div')
      label.className = 'sky-label'
      label.hidden = true
      el.labels.append(label)
      this.labels.push(label)
    }
    this.listen()
    this.resize()
    this.controls.autoRotate = !this.still
    this.renderer.setAnimationLoop(t => this.frame(t))
  }

  async load() {
    const texture = await new THREE.TextureLoader().loadAsync(landUrl)
    texture.generateMipmaps = false
    texture.minFilter = THREE.LinearFilter
    this.uniforms.land.value = texture
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 512
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(texture.image, 0, 0, 1024, 512)
    this.landPixels = context.getImageData(0, 0, 1024, 512)
  }

  private shader(vertexShader: string, fragmentShader: string, options: THREE.ShaderMaterialParameters = {}) {
    return new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader, ...options })
  }

  private buildGlobe() {
    const overlay = { transparent: true, depthWrite: false }
    const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 128, 96), this.shader(glsl.globeVertex, glsl.globeFragment))
    const dots = new THREE.Points(this.dots, this.shader(glsl.dotVertex, glsl.dotFragment, overlay))
    const along: number[] = []
    const side: number[] = []
    const index: number[] = []
    for (let i = 0; i <= STRAND_SEGMENTS; i++) {
      along.push(i / STRAND_SEGMENTS, i / STRAND_SEGMENTS)
      side.push(-1, 1)
      if (i) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1)
    }
    this.hair.setIndex(index)
    this.hair.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(along.length * 3), 3))
    this.hair.setAttribute('along', new THREE.Float32BufferAttribute(along, 1))
    this.hair.setAttribute('side', new THREE.Float32BufferAttribute(side, 1))
    for (const name of ['tip', 'tipVelocity', 'strand']) this.hair.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(MAX_STRANDS * 3), 3))
    this.hair.instanceCount = 0
    const hair = new THREE.Mesh(this.hair, this.shader(glsl.hairVertex, glsl.hairFragment, { ...overlay, side: THREE.DoubleSide }))
    for (const object of [dots, hair, this.orbitLine]) object.frustumCulled = false
    this.pin.visible = this.marker.visible = this.orbitLine.visible = false
    this.earth.add(globe, dots, hair, this.pin, this.marker, this.orbitLine)
    this.globeScene.add(this.earth)
  }

  private buildGround() {
    const overlay = { transparent: true, depthTest: false, depthWrite: false }
    const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 32), new THREE.ShaderMaterial({
      uniforms: this.skyUniforms, vertexShader: glsl.skyVertex, fragmentShader: glsl.skyFragment, side: THREE.BackSide, depthTest: false, depthWrite: false,
    }))
    const trails = new THREE.LineSegments(this.trails, this.shader(glsl.skyTrailVertex, glsl.skyTrailFragment, overlay))
    const dots = new THREE.Points(this.dots, this.shader(glsl.skyDotVertex, glsl.dotFragment, overlay))
    for (const object of [trails, dots, this.pathLine]) object.frustumCulled = false
    sky.renderOrder = 0
    trails.renderOrder = 1
    this.pathLine.renderOrder = 2
    dots.renderOrder = 3
    this.pathLine.visible = false
    this.groundScene.add(sky, trails, this.pathLine, dots, this.skyline.mesh)
  }

  setCatalog(satellites: Satellite[]) {
    this.satellites = satellites
    const n = satellites.length
    const attribute = (size: number) => new THREE.BufferAttribute(new Float32Array(n * size), size)
    for (const [name, size] of [['position', 3], ['velocity', 3], ['orbit', 1], ['emphasis', 1]] as const) this.dots.setAttribute(name, attribute(size))
    satellites.forEach((s, i) => {
      this.dots.getAttribute('orbit').setX(i, s.orbit)
      this.dots.getAttribute('emphasis').setX(i, 1)
    })
  }

  setBatch(batch: Batch) {
    this.batch = batch
    const position = this.dots.getAttribute('position') as THREE.BufferAttribute
    const velocity = this.dots.getAttribute('velocity') as THREE.BufferAttribute
    position.array.set(batch.positions)
    velocity.array.set(batch.velocities)
    position.needsUpdate = velocity.needsUpdate = true
  }

  setObserver(observer: Observer) {
    this.observer = observer
    this.strands.clear()
    const [east, up, north] = [observer.east, observer.up, observer.north].map(toScene) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]
    this.goal.setFromRotationMatrix(new THREE.Matrix4().makeBasis(east, up, north.negate())).invert()
    this.uniforms.origin.value.set(...observer.position)
    this.uniforms.east.value.set(...observer.east)
    this.uniforms.up.value.set(...observer.up)
    this.uniforms.north.value.set(...observer.north)
    this.uniforms.root.value.copy(toGlobe(observer.position))
    this.pin.position.copy(this.uniforms.root.value)
    this.pin.visible = true
    this.controls.autoRotate = false
    this.yaw = Math.PI
    this.pitch = HORIZON_PITCH
  }

  setSurvey(survey: Survey, highlights: Sighting[], group: Group | null) {
    this.survey = survey
    this.highlights = highlights
    const emphasis = this.dots.getAttribute('emphasis') as THREE.BufferAttribute
    this.satellites.forEach((s, i) => emphasis.setX(i, group && s.group !== group ? 0 : 1))
    for (const { index } of survey.above) emphasis.setX(index, 2)
    emphasis.needsUpdate = true
    this.combHair()
    this.updateTrails(emphasis)
    this.updateSelection()
  }

  select(index: number | null) {
    if (index === null && this.selected !== null && this.view === 'ground') this.turn = { yaw: this.yaw, pitch: HORIZON_PITCH }
    this.selected = index
    this.orbitDrawnAt = 0
    this.updateSelection()
    if (index !== null && this.view === 'ground' && this.batch && this.observer) {
      const look = lookAngles(this.observer, this.positionNow(index))
      if (look.elevation > 0) this.turn = { yaw: look.azimuth * DEG, pitch: Math.min(80, look.elevation) * DEG }
    }
  }

  setView(view: View) {
    this.view = view
    this.turn = null
  }

  resize() {
    const { clientWidth: width, clientHeight: height } = this.el.canvas
    if (!width || !height) return
    this.renderer.setSize(width, height, false)
    const ratio = this.renderer.getPixelRatio()
    this.uniforms.pixelRatio.value = ratio
    this.uniforms.resolution.value.set(width * ratio, height * ratio)
    const wide = width > 900
    this.camera.aspect = width / height
    this.camera.setViewOffset(width, height, wide ? -width * 0.2 : 0, wide ? -height * 0.14 : -height * 0.2, width, height)
    this.camera.updateProjectionMatrix()
    const distance = wide ? 5.3 : Math.max(5.6, 4.2 / this.camera.aspect)
    this.camera.position.set(0, Math.sin(0.78) * distance, Math.cos(0.78) * distance)
    this.groundCamera.aspect = width / height
    this.groundCamera.updateProjectionMatrix()
    this.controls.update()
    this.lastAngles = { azimuth: this.controls.getAzimuthalAngle(), polar: this.controls.getPolarAngle() }
  }

  dispose() {
    this.renderer.setAnimationLoop(null)
    this.abort.abort()
    this.controls.dispose()
    this.skyline.dispose()
    for (const geometry of [this.dots, this.trails, this.hair]) geometry.dispose()
    this.uniforms.land.value?.dispose()
    this.renderer.dispose()
  }

  private positionNow(index: number): Vec3 {
    const { positions, velocities } = this.batch!
    const at = (k: number) => positions[index * 3 + k]! + velocities[index * 3 + k]! * this.uniforms.dt.value
    return [at(0), at(1), at(2)]
  }

  /** Grows a strand for each satellite in `survey.above` and shrinks the other strands. */
  private combHair() {
    const above = new Set(this.survey.above.map(s => s.index))
    for (const strand of this.strands.values()) strand.target = above.has(strand.index) ? 1 : 0
    for (const index of above) {
      if (this.strands.has(index) || this.strands.size >= MAX_STRANDS) continue
      const seed = Math.abs(Math.sin(index * 12.9898) * 43758.5453) % 1
      this.strands.set(index, { index, seed, wait: this.still ? 0 : 0.3 + seed * 0.5, length: this.still ? 1 : 0, speed: 0, target: 1 })
    }
  }

  private updateTrails(emphasis: THREE.BufferAttribute) {
    const { positions, velocities } = this.batch!
    const n = this.survey.sky.length
    const data = { position: new Float32Array(n * 6), velocity: new Float32Array(n * 6), orbit: new Float32Array(n * 2), emphasis: new Float32Array(n * 2), tail: new Float32Array(n * 2) }
    this.survey.sky.forEach(({ index }, i) => {
      for (const tail of [0, 1]) {
        const vertex = i * 2 + tail
        data.position.set(positions.subarray(index * 3, index * 3 + 3), vertex * 3)
        data.velocity.set(velocities.subarray(index * 3, index * 3 + 3), vertex * 3)
        data.orbit[vertex] = this.satellites[index]!.orbit
        data.emphasis[vertex] = emphasis.getX(index)
        data.tail[vertex] = tail
      }
    })
    this.trails.dispose()
    for (const [name, array] of Object.entries(data)) this.trails.setAttribute(name, new THREE.BufferAttribute(array, name === 'position' || name === 'velocity' ? 3 : 1))
    this.trails.setDrawRange(0, n * 2)
  }

  private updateSelection() {
    const satellite = this.selected === null ? null : this.satellites[this.selected]
    this.marker.visible = this.orbitLine.visible = this.pathLine.visible = Boolean(satellite)
    if (!satellite || !this.observer) return
    const now = this.now()
    if (Math.abs(now - this.orbitDrawnAt) < 30_000) return
    this.orbitDrawnAt = now
    const date = new Date(now)
    const frozen = gstime(date)
    const period = periodMinutes(satellite.record)
    const loop: THREE.Vector3[] = []
    for (let i = 0; i < 240; i++) {
      const state = earthFixedState(satellite.record, new Date(now + (period * 60_000 * i) / 240), frozen)
      if (state) loop.push(toGlobe(state.position))
    }
    this.orbitLine.geometry.dispose()
    if (loop.length > 3) this.orbitLine.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true), 400, 0.004, 6, true)
    const path: THREE.Vector3[] = []
    for (let minute = -15; minute <= 15; minute += 0.25) {
      const state = earthFixedState(satellite.record, new Date(now + minute * 60_000))
      const direction = state && this.skyDirection(state.position)
      if (direction && direction.y > 0) path.push(direction.multiplyScalar(49))
    }
    this.pathLine.geometry.dispose()
    this.pathLine.geometry = new THREE.BufferGeometry().setFromPoints(path)
    this.pathLine.computeLineDistances()
  }

  private skyDirection(position: ArrayLike<number>) {
    const o = this.observer!
    const d: Vec3 = [position[0]! - o.position[0], position[1]! - o.position[1], position[2]! - o.position[2]]
    return new THREE.Vector3(dot(d, o.east), dot(d, o.up), -dot(d, o.north)).normalize()
  }

  private listen() {
    const { canvas } = this.el
    const { signal } = this.abort
    let down: { x: number, y: number, yaw: number, pitch: number } | null = null
    const at = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect()
      return { x: e.clientX - box.left, y: e.clientY - box.top }
    }
    window.addEventListener('pointermove', (e) => { this.pointer = at(e) }, { signal })
    canvas.addEventListener('pointerdown', (e) => {
      down = { ...at(e), yaw: this.yaw, pitch: this.pitch }
      this.turn = null
      canvas.setPointerCapture(e.pointerId)
    }, { signal })
    canvas.addEventListener('pointermove', (e) => {
      if (!down || this.view !== 'ground') return
      const p = at(e)
      const perPixel = (this.groundCamera.fov * DEG) / canvas.clientHeight
      this.yaw = down.yaw - (p.x - down.x) * perPixel
      this.pitch = THREE.MathUtils.clamp(down.pitch + (p.y - down.y) * perPixel, -5 * DEG, 88 * DEG)
    }, { signal })
    canvas.addEventListener('pointerup', (e) => {
      const p = at(e)
      const clicked = down && Math.hypot(p.x - down.x, p.y - down.y) < 5
      down = null
      if (!clicked) return
      this.pointer = p
      const found = this.findAt(p)
      if (found !== null) this.events.pick(found)
      else if (this.view === 'globe') this.dropPin(p)
    }, { signal })
    canvas.addEventListener('pointercancel', () => { down = null }, { signal })
    canvas.addEventListener('wheel', (e) => {
      if (this.view !== 'ground') return
      e.preventDefault()
      this.groundCamera.fov = THREE.MathUtils.clamp(this.groundCamera.fov + e.deltaY * 0.03, 25, 80)
      this.groundCamera.updateProjectionMatrix()
    }, { signal, passive: false })
    canvas.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
      if (!step) return
      e.preventDefault()
      if (this.view === 'ground') {
        this.turn = { yaw: (this.turn?.yaw ?? this.yaw) + step[0]! * 15 * DEG, pitch: THREE.MathUtils.clamp((this.turn?.pitch ?? this.pitch) + step[1]! * 10 * DEG, 0, 88 * DEG) }
      }
      else {
        this.camera.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), step[0]! * 0.2)
      }
    }, { signal })
  }

  /** Returns the point of the globe under `p` in scene coordinates, or null when `p` is off the globe. */
  private globeAt(p: { x: number, y: number }) {
    const { clientWidth: w, clientHeight: h } = this.el.canvas
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2((p.x / w) * 2 - 1, 1 - (p.y / h) * 2), this.camera)
    return ray.ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(), 1), new THREE.Vector3())
  }

  private dropPin(p: { x: number, y: number }) {
    const hit = this.globeAt(p)
    if (!hit) return
    const point = this.earth.worldToLocal(hit)
    this.events.pin(Math.asin(THREE.MathUtils.clamp(point.y, -1, 1)) / DEG, Math.atan2(-point.z, point.x) / DEG)
  }

  private project(point: THREE.Vector3, camera: THREE.Camera) {
    const p = point.clone().project(camera)
    const { clientWidth: w, clientHeight: h } = this.el.canvas
    return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h, visible: p.z < 1 }
  }

  /**
   * Finds the satellite under the pointer. A strand counts as its satellite.
   * In front of the globe, it finds only satellites in `survey.above`, so a click there can drop a pin.
   */
  private findAt(p: { x: number, y: number }): number | null {
    if (!this.batch) return null
    let best: number | null = null
    let nearest = Infinity
    const offer = (index: number, distance: number, reach: number) => {
      if (distance < reach && distance / reach < nearest) {
        nearest = distance / reach
        best = index
      }
    }
    if (this.view === 'ground') {
      for (const { index } of this.survey.sky) {
        const s = this.project(this.skyDirection(this.positionNow(index)), this.groundCamera)
        if (s.visible) offer(index, Math.hypot(s.x - p.x, s.y - p.y), 16)
      }
      return best
    }
    const root = this.uniforms.root.value
    const eye = this.earth.worldToLocal(this.camera.position.clone())
    const onScreen = (local: THREE.Vector3) => this.project(this.earth.localToWorld(local.clone()), this.camera)
    const hidden = (local: THREE.Vector3) => {
      const ray = local.clone().sub(eye)
      const length = ray.length()
      const hit = new THREE.Ray(eye, ray.divideScalar(length)).intersectSphere(new THREE.Sphere(new THREE.Vector3(), 0.995), new THREE.Vector3())
      return hit !== null && hit.distanceTo(eye) < length
    }
    const start = onScreen(root)
    for (const { index } of this.survey.above) {
      const local = toGlobe(this.positionNow(index))
      const dotAt = onScreen(local)
      if (!hidden(local)) offer(index, Math.hypot(dotAt.x - p.x, dotAt.y - p.y), 12)
      const strand = local.sub(root)
      const end = onScreen(strand.setLength(Math.min(strand.length(), MAX_HAIR)).add(root))
      const dx = end.x - start.x
      const dy = end.y - start.y
      const t = THREE.MathUtils.clamp(((p.x - start.x) * dx + (p.y - start.y) * dy) / (dx * dx + dy * dy), 0.12, 0.85)
      offer(index, Math.hypot(start.x + dx * t - p.x, start.y + dy * t - p.y), 6)
    }
    if (best !== null || this.globeAt(p)) return best
    const emphasis = this.dots.getAttribute('emphasis')
    for (let index = 0; index < this.satellites.length; index++) {
      if (emphasis.getX(index) !== 1) continue
      const local = toGlobe(this.positionNow(index))
      const s = onScreen(local)
      const distance = Math.hypot(s.x - p.x, s.y - p.y)
      if (distance < 7 && !hidden(local)) offer(index, distance, 7)
    }
    return best
  }

  private frame(time: number) {
    const step = Math.min((time - this.lastFrame) / 1000, 0.05)
    this.lastFrame = time
    const now = this.now()
    this.uniforms.time.value = this.still ? 0 : time / 1000
    if (this.batch) this.uniforms.dt.value = THREE.MathUtils.clamp((now - this.batch.time) / 1000, -MAX_EXTRAPOLATION_S, MAX_EXTRAPOLATION_S)
    this.updateSky(now)

    const target = this.view === 'ground' ? 1 : 0
    this.dive = this.still ? target : THREE.MathUtils.clamp(this.dive + Math.sign(target - this.dive) * step * 1.1, Math.min(this.dive, target), Math.max(this.dive, target))
    const onGround = this.dive > 0.5
    this.el.canvas.style.opacity = String(this.dive === 0 || this.dive === 1 ? 1 : Math.min(1, Math.abs(this.dive - 0.5) * 5))
    this.el.canvas.classList.toggle('on-ground', onGround)

    this.hovered = this.pointer && (this.dive === 0 || this.dive === 1) ? this.findAt(this.pointer) : null
    this.el.canvas.style.cursor = this.hovered !== null ? 'pointer' : 'grab'
    if (onGround) this.drawGround(step)
    else this.drawGlobe(step, time)
  }

  private updateSky(now: number) {
    const sun = sunDirection(new Date(now))
    this.uniforms.sun.value.copy(toScene(sun))
    const elevation = this.observer ? sunElevation(this.observer, new Date(now)) : -4
    const { top, bottom } = skyColors(elevation)
    this.uniforms.rim.value.copy(color(bottom))
    this.skyUniforms.top.value.copy(color(top))
    this.skyUniforms.bottom.value.copy(color(bottom))
    if (this.observer) {
      const { east, up, north, latitude, longitude } = this.observer
      this.skyUniforms.sun.value.set(dot(sun, east), dot(sun, up), -dot(sun, north))
      const dark = elevation < 2
      const key = `${latitude},${longitude},${dark}`
      if (key !== this.skylineKey && this.landPixels) {
        this.skylineKey = key
        this.skyline.draw(latitude * 1000 + longitude * 7000, this.isLand(latitude, longitude), dark)
      }
    }
    const colors = `${css(top)}|${css(bottom)}`
    if (colors !== this.colorsAt) {
      this.colorsAt = colors
      document.documentElement.style.setProperty('--sky-top', css(top))
      document.documentElement.style.setProperty('--sky-bottom', css(bottom))
    }
    this.el.face.classList.toggle('sleepy', elevation < -12)
  }

  private isLand(latitude: number, longitude: number) {
    const x = Math.min(1023, Math.floor(((longitude + 180) / 360) * 1024))
    const y = Math.min(511, Math.floor(((90 - latitude) / 180) * 512))
    return this.landPixels!.data[(y * 1024 + x) * 4]! > 100
  }

  private drawGlobe(step: number, time: number) {
    if (this.observer) this.earth.quaternion.slerp(this.goal, this.still ? 1 : 1 - Math.exp(-step * 4))
    this.controls.enabled = this.dive === 0
    if (this.dive === 0) this.controls.update()
    this.updateSway(step)
    this.updateStrands(step)
    if (this.selected !== null && this.batch) this.marker.position.copy(toGlobe(this.positionNow(this.selected)))

    const home = this.camera.position.clone()
    if (this.dive > 0) this.camera.position.lerp(new THREE.Vector3(0, 1.25, 0.25), ease(Math.min(1, this.dive * 2)))
    this.camera.lookAt(0, this.dive > 0 ? ease(Math.min(1, this.dive * 2)) : 0, 0)
    this.renderer.render(this.globeScene, this.camera)
    this.placeFace(time)
    this.showGlobeLabels()
    this.camera.position.copy(home)
  }

  /** Bends the hair away from the direction in which the globe turns, and springs it back. */
  private updateSway(step: number) {
    const azimuth = this.controls.getAzimuthalAngle()
    const polar = this.controls.getPolarAngle()
    let turned = azimuth - this.lastAngles.azimuth
    if (Math.abs(turned) > Math.PI) turned -= Math.sign(turned) * 2 * Math.PI
    const tilted = polar - this.lastAngles.polar
    this.lastAngles = { azimuth, polar }
    if (this.still || !step) return
    const s = this.swayNow
    s.vx += (-s.x * 70 - s.vx * 5) * step + THREE.MathUtils.clamp(turned, -0.2, 0.2) * 14
    s.vy += (-s.y * 70 - s.vy * 5) * step + THREE.MathUtils.clamp(tilted, -0.2, 0.2) * 14
    s.x = THREE.MathUtils.clamp(s.x + s.vx * step, -0.9, 0.9)
    s.y = THREE.MathUtils.clamp(s.y + s.vy * step, -0.9, 0.9)
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion)
    const upward = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion)
    this.uniforms.sway.value.copy(right.multiplyScalar(s.x).addScaledVector(upward, s.y)).applyQuaternion(this.earth.quaternion.clone().invert())
  }

  private updateStrands(step: number) {
    if (!this.batch) return
    const { positions, velocities } = this.batch
    const [tip, velocity, strandAttribute] = ['tip', 'tipVelocity', 'strand'].map(n => this.hair.getAttribute(n) as THREE.InstancedBufferAttribute) as [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute]
    let slot = 0
    for (const strand of this.strands.values()) {
      strand.wait -= step
      if (this.still) strand.length = strand.target
      else if (strand.wait <= 0) {
        strand.speed += ((strand.target - strand.length) * 90 - strand.speed * 9) * step
        strand.length = Math.max(0, strand.length + strand.speed * step)
      }
      if (strand.target === 0 && strand.length < 0.02) {
        this.strands.delete(strand.index)
        continue
      }
      const i = strand.index * 3
      tip.array.set(positions.subarray(i, i + 3), slot * 3)
      velocity.array.set(velocities.subarray(i, i + 3), slot * 3)
      strandAttribute.setXYZ(slot, strand.length, strand.seed, strand.index === this.hovered || strand.index === this.selected ? 1 : 0)
      slot++
    }
    this.hair.instanceCount = slot
    tip.needsUpdate = velocity.needsUpdate = strandAttribute.needsUpdate = true
  }

  /** Keeps the face on the front of the globe and points its eyes at the pointer or the chosen satellite. */
  private placeFace(time: number) {
    const { face } = this.el
    const centre = this.project(new THREE.Vector3(), this.camera)
    const { clientHeight: h } = this.el.canvas
    const distance = this.camera.position.length()
    const radius = ((h / 2) * Math.tan(Math.asin(1 / distance))) / Math.tan((this.camera.fov / 2) * DEG)
    face.style.transform = `translate(${centre.x}px, ${centre.y}px)`
    face.style.setProperty('--r', `${radius}px`)
    face.style.opacity = String(Math.max(0, 1 - this.dive * 5))
    let gaze = this.pointer
    const watched = this.hovered ?? this.selected
    if (watched !== null && this.batch) gaze = this.project(this.earth.localToWorld(toGlobe(this.positionNow(watched))), this.camera)
    const dx = gaze ? gaze.x - centre.x : 0
    const dy = gaze ? gaze.y - centre.y : -1
    const reach = Math.hypot(dx, dy) || 1
    const pull = Math.min(1, reach / (radius * 0.8))
    face.style.setProperty('--gx', String((dx / reach) * pull))
    face.style.setProperty('--gy', String((dy / reach) * pull))
    if (!this.still && time > this.blinkAt) {
      face.classList.add('blink')
      if (time > this.blinkAt + 130) {
        face.classList.remove('blink')
        this.blinkAt = time + 2200 + Math.random() * 4000
      }
    }
  }

  private showLabels(items: { x: number, y: number, text: string, kind: string }[]) {
    const { clientWidth: w, clientHeight: h } = this.el.canvas
    this.labels.forEach((label, i) => {
      const item = items[i]
      label.hidden = !item || item.x < -60 || item.x > w + 60 || item.y < 0 || item.y > h
      if (!item || label.hidden) return
      if (label.textContent !== item.text) label.textContent = item.text
      label.dataset.kind = item.kind
      const flip = item.kind !== 'compass' && item.x > w - 220
      label.style.transform = `translate(${item.x}px, ${item.y}px) ${item.kind === 'compass' ? 'translate(-50%, 0)' : flip ? 'translate(calc(-100% - 14px), -50%)' : 'translate(14px, -50%)'}`
    })
  }

  private showGlobeLabels() {
    const items = []
    for (const index of new Set([this.hovered, this.selected])) {
      if (index === null || this.dive > 0 || !this.batch) continue
      let { x, y } = this.project(this.earth.localToWorld(toGlobe(this.positionNow(index))), this.camera)
      const { clientWidth: w, clientHeight: h } = this.el.canvas
      // The satellite itself can be far off screen while its strand is under the pointer.
      if (index === this.hovered && this.pointer && (x < 0 || x > w || y < 0 || y > h)) ({ x, y } = this.pointer)
      items.push({ x, y, text: this.satellites[index]!.title, kind: 'focus' })
    }
    this.showLabels(items)
  }

  private drawGround(step: number) {
    this.controls.enabled = false
    if (this.turn) {
      const move = this.still ? 1 : 1 - Math.exp(-step * 5)
      this.yaw += Math.atan2(Math.sin(this.turn.yaw - this.yaw), Math.cos(this.turn.yaw - this.yaw)) * move
      this.pitch += (this.turn.pitch - this.pitch) * move
    }
    // The camera starts level and tilts up to `pitch` in the second half of the move.
    const arrival = ease(Math.min(1, Math.max(0, (this.dive - 0.5) * 2)))
    const pitch = this.pitch * arrival
    this.groundCamera.lookAt(Math.sin(this.yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(this.yaw) * Math.cos(pitch))
    this.groundCamera.updateMatrixWorld()
    this.renderer.render(this.groundScene, this.groundCamera)
    this.el.face.style.opacity = '0'
    this.showGroundLabels()
  }

  private showGroundLabels() {
    if (!this.batch || !this.observer) return
    const items: { x: number, y: number, text: string, kind: string }[] = []
    DIRECTIONS.forEach((text, i) => {
      const a = i * 45 * DEG
      const p = this.project(new THREE.Vector3(Math.sin(a), -0.045, -Math.cos(a)), this.groundCamera)
      if (p.visible) items.push({ x: p.x, y: p.y, text, kind: 'compass' })
    })
    const taken: { x: number, y: number }[] = []
    const texts = this.el.texts().map(element => element.getBoundingClientRect())
    const coversText = (x: number, y: number) => texts.some(t => x + NAME_WIDTH > t.left && x - NAME_WIDTH < t.right && y + NAME_HEIGHT > t.top && y - NAME_HEIGHT < t.bottom)
    const focus = [this.hovered, this.selected].filter(i => i !== null)
    for (const index of new Set([...focus, ...this.highlights.map(s => s.index)])) {
      const direction = this.skyDirection(this.positionNow(index))
      const p = this.project(direction, this.groundCamera)
      if (!p.visible || direction.y < 0) continue
      const focused = focus.includes(index)
      if (!focused && (coversText(p.x, p.y) || taken.some(t => Math.abs(t.x - p.x) < NAME_WIDTH && Math.abs(t.y - p.y) < NAME_HEIGHT))) continue
      taken.push(p)
      items.push({ x: p.x, y: p.y, text: this.satellites[index]!.title, kind: focused ? 'focus' : 'name' })
    }
    this.showLabels(items)
  }
}
