import * as THREE from 'three'

const WIDTH = 4096
const HEIGHT = 256

function randomFrom(seed: number) {
  let state = Math.abs(Math.floor(seed)) + 1
  return () => {
    state = (state * 48271) % 2147483647
    return state / 2147483647
  }
}

/** Draws the skyline around the observer, which is a town on land, or waves and a boat at sea. */
export function drawSkyline(canvas: HTMLCanvasElement, seed: number, onLand: boolean, dark: boolean) {
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const c = canvas.getContext('2d')!
  const random = randomFrom(seed)
  c.fillStyle = '#090f30'
  if (!onLand) {
    c.beginPath()
    c.moveTo(0, HEIGHT)
    for (let x = 0; x <= WIDTH; x += 8) c.lineTo(x, HEIGHT - 22 - 7 * Math.abs(Math.sin((x / WIDTH) * Math.PI * 64)))
    c.lineTo(WIDTH, HEIGHT)
    c.fill()
    const boat = 2300
    c.fillRect(boat - 34, HEIGHT - 42, 68, 16)
    c.beginPath()
    c.moveTo(boat, HEIGHT - 116)
    c.lineTo(boat + 32, HEIGHT - 48)
    c.lineTo(boat, HEIGHT - 48)
    c.fill()
    return
  }
  for (let x = 0; x < WIDTH;) {
    const width = 24 + random() * 64
    const height = 24 + random() ** 2.4 * 150
    c.fillStyle = '#090f30'
    c.fillRect(x, HEIGHT - height, width + 1, height)
    if (random() > 0.8) c.fillRect(x + width / 2 - 1, HEIGHT - height - 22, 3, 22)
    c.fillStyle = dark ? '#ffd43b' : '#22306f'
    for (let wx = x + 7; wx < x + width - 8; wx += 12) {
      for (let wy = HEIGHT - height + 9; wy < HEIGHT - 8; wy += 15) if (random() > 0.62) c.fillRect(wx, wy, 5, 7)
    }
    x += width + (random() > 0.75 ? random() * 40 : 0)
  }
}

export function createSkyline() {
  const canvas = document.createElement('canvas')
  const texture = new THREE.CanvasTexture(canvas)
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  // The height matches the circumference, so the texture's pixels stay square.
  const height = (2 * Math.PI * 10 * HEIGHT) / WIDTH
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(10, 10, height, 96, 1, true),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, transparent: true, depthTest: false }),
  )
  mesh.position.y = height / 2 - 0.35
  mesh.renderOrder = 5
  return {
    mesh,
    draw(seed: number, onLand: boolean, dark: boolean) {
      drawSkyline(canvas, seed, onLand, dark)
      texture.needsUpdate = true
    },
    dispose() {
      texture.dispose()
      mesh.geometry.dispose()
      mesh.material.dispose()
    },
  }
}
