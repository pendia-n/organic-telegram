import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

const ball = new THREE.SphereGeometry(1, 16, 12)
const rounded = new RoundedBoxGeometry(1, 1, 1, 3, 0.18)
const up = new THREE.Vector3(0, 1, 0)
const material = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.83 })

function shape(parent, geometry, paint, position, scale) {
  const mesh = new THREE.Mesh(geometry, paint)
  mesh.position.set(...position)
  mesh.scale.set(...scale)
  parent.add(mesh)
  return mesh
}

function limb(parent, paint, start, end, width, depth = width) {
  const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end)
  const mesh = shape(parent, ball, paint, a.clone().lerp(b, 0.5).toArray(), [width, a.distanceTo(b) * 0.64, depth])
  mesh.quaternion.setFromUnitVectors(up, b.sub(a).normalize())
  return mesh
}

function pivot(parent, x, y, z) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  parent.add(group)
  return group
}

export function buildHorse(rand) {
  const group = new THREE.Group()
  const body = pivot(group, 0, 1.5, 0)
  const coat = material(new THREE.Color().setHSL(0.055 + rand() * 0.025, 0.62, 0.32))
  const muzzle = material(0x9d613e), mane = material(0x352021), hoof = material(0x392c32)
  const cream = material(0xffe6b6), jacket = material(0x3e83be), trousers = material(0x253d57)
  const skin = material(0xe4ac80), bag = material(0xaa6039)
  const ellipsoid = (p, m, at, size) => shape(p, ball, m, at, size)
  ellipsoid(body, coat, [0, 0.09, 0], [0.46, 0.51, 1.1])
  ellipsoid(body, coat, [0, 0.14, 0.71], [0.41, 0.57, 0.44])
  ellipsoid(body, coat, [0, 0.13, -0.75], [0.47, 0.51, 0.48])
  const neck = pivot(body, 0, 0.31, 0.74)
  limb(neck, coat, [0, -0.18, 0], [0, 0.93, 0.53], 0.32, 0.28)
  limb(neck, mane, [0, 0, -0.22], [0, 0.96, 0.32], 0.18, 0.12)
  const head = pivot(neck, 0, 0.87, 0.53)
  limb(head, coat, [0, 0.14, -0.1], [0, -0.14, 0.48], 0.23, 0.24)
  ellipsoid(head, muzzle, [0, -0.12, 0.43], [0.23, 0.18, 0.23])
  ellipsoid(head, cream, [0, 0.07, 0.43], [0.045, 0.18, 0.098])
  for (const sign of [-1, 1]) {
    limb(head, coat, [sign * 0.13, 0.14, -0.14], [sign * 0.17, 0.46, -0.16], 0.072, 0.074)
    ellipsoid(head, mane, [sign * 0.212, 0.075, 0.09], [0.036, 0.052, 0.046])
  }
  const tail = pivot(body, 0, 0.29, -1.02)
  limb(tail, mane, [0, 0, 0], [0, -0.32, -0.48], 0.12)
  limb(tail, mane, [0, -0.26, -0.43], [0, -0.55, -0.78], 0.095)

  const legs = []
  for (const z of [0.73, -0.72]) for (const x of [-0.29, 0.29]) {
    const rear = z < 0
    const hip = pivot(body, x, -0.04, z)
    limb(hip, coat, [0, 0.13, 0], [0, -0.64, rear ? 0.12 : 0], rear ? 0.17 : 0.13)
    const knee = pivot(hip, 0, -0.62, rear ? 0.12 : 0)
    limb(knee, coat, [0, 0.05, 0], [0, -0.67, -0.06], 0.083)
    ellipsoid(knee, hoof, [0, -0.69, -0.015], [0.12, 0.12, 0.17])
    legs.push({ hip, knee, rear })
  }

  ellipsoid(body, cream, [0, 0.47, -0.21], [0.51, 0.13, 0.58])
  ellipsoid(body, bag, [0, 0.55, -0.22], [0.43, 0.12, 0.45])
  const rider = pivot(body, 0, 0.59, -0.2)
  limb(rider, jacket, [0, -0.03, 0], [0, 0.66, 0.19], 0.265, 0.18)
  ellipsoid(rider, skin, [0, 0.86, 0.2], [0.166, 0.21, 0.16])
  ellipsoid(rider, trousers, [0, 0.96, 0.17], [0.18, 0.13, 0.16])
  ellipsoid(rider, jacket, [0, 0.95, 0.27], [0.18, 0.028, 0.18])
  for (const side of [-1, 1]) {
    limb(rider, trousers, [side * 0.19, 0.05, 0], [side * 0.44, -0.35, 0.31], 0.104)
    limb(rider, hoof, [side * 0.44, -0.32, 0.31], [side * 0.47, -0.7, 0.14], 0.079)
    limb(rider, jacket, [side * 0.21, 0.56, 0.17], [side * 0.29, 0.24, 0.39], 0.074)
    limb(rider, skin, [side * 0.29, 0.24, 0.39], [side * 0.23, 0.31, 0.62], 0.064)
    shape(body, rounded, bag, [side * 0.43, 0.3, -0.55], [0.24, 0.39, 0.48])
  }
  return { group, body, legs, neck, head, rider, tail }
}

export function animateHorse(horse, t, speed, elapsed = t) {
  const strength = Math.min(1, speed / 6)
  const phase = t * (5 + speed * 1.15)
  const offsets = [0, 0.82, 2.45, 3.18]
  horse.legs.forEach(({ hip, knee, rear }, i) => {
    const cycle = phase + offsets[i]
    hip.rotation.x = Math.sin(cycle) * strength * (rear ? 0.75 : 0.59)
    knee.rotation.x = Math.max(0, Math.cos(cycle)) * strength * (rear ? 1.15 : -1.04)
  })
  horse.body.position.y = 1.5 + Math.sin(phase - 0.7) * strength * 0.11 + Math.sin(elapsed * 2) * 0.012
  horse.body.rotation.x = Math.sin(phase - 1) * strength * 0.1
  horse.neck.rotation.x = Math.cos(phase) * strength * 0.08
  horse.head.rotation.x = Math.sin(phase + 0.65) * strength * 0.12
  horse.rider.rotation.x = -0.16 * strength - horse.body.rotation.x * 0.68
  horse.tail.rotation.y = Math.sin(elapsed * 4) * (0.15 + strength * 0.17)
}
