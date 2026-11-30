import * as THREE from 'three'

function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
  m.position.set(x, y, z)
  m.castShadow = true
  return m
}

export function buildHorse(rand) {
  const g = new THREE.Group()
  const coat = new THREE.Color().setHSL(0.06 + rand() * 0.04, 0.42, 0.2 + rand() * 0.14)
  const mCoat = new THREE.MeshStandardMaterial({ color: coat, roughness: 0.9 })
  const mDark = new THREE.MeshStandardMaterial({ color: 0x1b1410, roughness: 0.95 })
  const mRider = new THREE.MeshStandardMaterial({ color: 0x35507a, roughness: 0.8 })
  const mSkin = new THREE.MeshStandardMaterial({ color: 0xc9a189, roughness: 0.8 })

  const body = box(0.95, 0.95, 2.3, mCoat, 0, 1.55, 0)
  const neck = box(0.5, 1.15, 0.55, mCoat, 0, 2.15, 1.05)
  neck.rotation.x = -0.55
  const head = box(0.42, 0.5, 1.0, mCoat, 0, 2.7, 1.58)
  head.rotation.x = 0.3
  const earL = box(0.1, 0.28, 0.1, mDark, 0.13, 3.05, 1.35)
  const earR = box(0.1, 0.28, 0.1, mDark, -0.13, 3.05, 1.35)

  const legs = []
  for (const [lx, lz] of [[0.32, 0.78], [-0.32, 0.78], [0.32, -0.78], [-0.32, -0.78]]) {
    const leg = new THREE.Group()
    leg.position.set(lx, 1.55, lz)
    const seg = box(0.24, 1.15, 0.24, mCoat, 0, -0.55, 0)
    leg.add(seg)
    g.add(leg)
    legs.push(leg)
  }

  const tail = box(0.16, 1.0, 0.16, mDark, 0, 1.7, -1.2)
  tail.rotation.x = 0.5
  const saddle = box(0.72, 0.18, 0.9, mDark, 0, 2.08, -0.1)

  const torso = box(0.55, 0.8, 0.42, mRider, 0, 2.62, -0.1)
  const rHead = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), mSkin)
  rHead.position.set(0, 3.28, -0.1); rHead.castShadow = true
  const legL = box(0.2, 0.7, 0.26, mRider, 0.42, 2.3, -0.02)
  legL.rotation.z = 0.3
  const legR = box(0.2, 0.7, 0.26, mRider, -0.42, 2.3, -0.02)
  legR.rotation.z = -0.3
  const armL = box(0.15, 0.62, 0.2, mRider, 0.34, 2.72, 0.3)
  armL.rotation.x = -0.9
  const armR = box(0.15, 0.62, 0.2, mRider, -0.34, 2.72, 0.3)
  armR.rotation.x = -0.9

  g.add(body, neck, head, earL, earR, tail, saddle, torso, rHead, legL, legR, armL, armR)
  return { group: g, legs, neck, head, body }
}

export function animateHorse(h, t, speed) {
  const s = Math.min(1, speed / 7)
  const ph = t * (5 + speed * 1.15)
  const offs = [0, Math.PI, Math.PI, 0]
  h.legs.forEach((leg, i) => { leg.rotation.x = Math.sin(ph + offs[i]) * 0.75 * s })
  h.body.position.y = 1.55 + Math.abs(Math.sin(ph)) * 0.06 * s + (s < 0.05 ? Math.sin(t * 1.6) * 0.015 : 0)
  h.neck.rotation.x = -0.55 + Math.sin(ph * 0.5) * 0.06 * s
  h.head.rotation.x = 0.3 + Math.sin(ph * 0.5 + 1) * 0.06 * s
}
