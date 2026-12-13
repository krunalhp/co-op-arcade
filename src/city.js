import * as THREE from 'three'
import { hasAlley } from './streets.js'

const cream = 0xfff6da,
  ink = 0x243256,
  glass = 0x296589,
  glint = 0x75d6de
const districts = [
  {
    road: '#535b70',
    walls: [0xff977c, 0x64dfce, 0xffca65, 0xf998b7, 0x8bc8ee],
    trim: [0xed4763, 0x009eac, 0xff773a, 0xd64283],
    names: ['OASIS', 'SURF', 'PALMS', 'SODA', 'MOTEL', 'SUNSET'],
  },
  {
    road: '#515c65',
    walls: [0xafc2cc, 0x74a9be, 0xfda863, 0xc7d6d5],
    trim: [0xef652c, 0x268195, 0xecaf33],
    names: ['PIER 8', 'CARGO', 'BAY 04', 'PORT'],
  },
  {
    road: '#443f60',
    walls: [0xa78bda, 0x5861a0, 0xce659b, 0x509eac],
    trim: [0xff327e, 0x03d5c5, 0xff8d27, 0xac42d1],
    names: ['RAMEN', 'BENTO', 'TEA', 'ARCADE'],
  },
  {
    road: '#52596a',
    walls: [0xf2c586, 0xb3c7d2, 0x85cfcd, 0xf49663],
    trim: [0x008b77, 0xf06a23, 0x3087ba],
    names: ['EXIT 5 ↗', '95 ↑', 'BEACH →', 'SOUTH ↑'],
  },
]

// Repeat a single painted intersection. The tile edges meet halfway along a block.
function texture(width, height, paint) {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d'))
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

function asphalt(color) {
  const map = texture(1024, 1024, (ctx) => {
    ctx.translate(512, 512)
    ctx.scale(25.6, 25.6)
    function rect(c, x, z, w, d) {
      ctx.fillStyle = c
      ctx.fillRect(x, z, w, d)
    }
    rect(color, -20, -20, 40, 40)
    for (let i = 0; i < 4; i++) {
      for (const x of [-7.5, -2.5, 2.5, 7.5]) {
        for (const dx of [-0.93, 0.93]) rect('#18203913', x + dx - 0.36, 9.8, 0.72, 10.2)
      }
      for (const x of [-10, 9.3]) rect('#23263f50', x, 10, 0.7, 10)
      for (const x of [-9.16, 9]) rect('#fcf5dfba', x, 10.35, 0.16, 9.7)
      for (const x of [-0.26, 0.08]) rect('#ffc358', x, 13.6, 0.18, 6.5)
      for (const x of [-5, 5]) {
        for (const z of [14.4, 18.4]) rect('#f5f2decb', x - 0.09, z, 0.18, 1.65)
      }
      for (let j = -7; j <= 7; j++) rect('#ebe9d9cb', j * 1.19 - 0.35, 10.46, 0.7, 2.22)
      rect('#f7f5e6bd', 0.45, 13.32, 8.36, 0.28)
      rect('#343b51', 9.43, 15, 0.52, 1.42)
      for (let j = 0; j < 6; j++) rect('#737884', 9.46, 15.1 + j * 0.22, 0.47, 0.08)
      ctx.rotate(Math.PI / 2)
    }
    const pixels = ctx.getImageData(0, 0, 1024, 1024)
    for (let i = 0; i < pixels.data.length; i += 4) {
      const grain = Math.random() * 12 - 6
      for (let j = 0; j < 3; j++) pixels.data[i + j] += grain
    }
    ctx.putImageData(pixels, 0, 0)
  })
  if (map) {
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.repeat.set(5, 5)
  }
  return map
}

function lettering(names) {
  return texture(512, names.length * 128, (ctx) => {
    ctx.font = 'italic 1000 106px Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillStyle = 'white'
    names.forEach((name, i) => ctx.fillText(name, 256, 102 + i * 128, 468))
  })
}

// Bake sun exposure into face colors; one indexed mesh per block, plus a
// silhouette layer and a single atlas quad for the shop name.
function block(index, act, materials, building) {
  const { walls, trim, names } = districts[act]
  const wall = walls[index % walls.length],
    accent = trim[(index * 3 + 1 + (index >> 2)) % trim.length]
  const positions = [],
    colors = [],
    indices = [],
    shadows = []
  const tint = new THREE.Color()
  const group = new THREE.Group()
  function face(color, exposure, ...points) {
    tint.setHex(color).multiplyScalar(exposure)
    const base = positions.length / 3
    for (const p of points) {
      positions.push(...p)
      colors.push(tint.r, tint.g, tint.b)
    }
    for (let i = 2; i < points.length; i++) indices.push(base, base + i - 1, base + i)
  }
  function box(color, x, y, z, w, h, d) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      n = z - d / 2,
      f = z + d / 2
    const a = [l, t, n],
      c = [r, t, n],
      e = [r, t, f],
      g = [l, t, f]
    face(color, 1, a, g, e, c)
    face(color, 0.82, g, [l, b, f], [r, b, f], e)
    face(color, 0.53, e, [r, b, f], [r, b, n], c)
    face(color, 0.91, a, [l, b, n], [l, b, f], g)
    face(color, 0.63, c, [r, b, n], [l, b, n], a)
  }
  function shadow(...points) {
    const projected = points.map(([x, y, z]) => [x + y * 0.54, 0.235, z - y * 0.34])
    for (let i = 2; i < points.length; i++)
      shadows.push(...projected[0], ...projected[i - 1], ...projected[i])
  }
  function sign(x, y, z, color) {
    const row = index % names.length
    box(cream, x, y, z, 6.65, 1.79, 0.46)
    box(color, x, y, z + 0.24, 6.4, 1.58, 0.09)
    const plane = new THREE.PlaneGeometry(6.25, 1.5)
    const uv = plane.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) + names.length - row - 1) / names.length)
    const label = new THREE.Mesh(plane, materials.text)
    label.position.set(x, y, z + 0.31)
    group.add(label)
  }
  function palm(x, z, h) {
    box(0xcab291, x, 0.27, z, 1.65, 0.12, 1.65)
    box(0x956445, x, 0.34, z, 1.33, 0.08, 1.33)
    box(0xab6843, x, h / 2, z, 0.36, h, 0.36)
    for (let i = 1; i <= 4; i++) box(0x754536, x, (h * i) / 5, z, 0.4, 0.12, 0.4)
    shadow([x - 0.2, 0, z - 0.2], [x + 0.2, 0, z + 0.2], [x + 0.2, h, z + 0.2], [x - 0.2, h, z - 0.2])
    const start = [x, h, z]
    for (let i = 0; i < 10; i++) {
      const a = index + (i * Math.PI) / 5,
        u = Math.cos(a),
        v = Math.sin(a)
      const high = i % 2,
        length = high ? 1.78 : 2.55
      const point = (r, dy, side) => [x + r * u - side * v, h + dy, z + r * v + side * u]
      const tip = point(length, high ? 0.6 : -0.88, 0)
      const ridge = point(length * 0.48, high ? 1 : 0.4, 0)
      const left = point(length * 0.54, high * 0.58, -0.48),
        right = point(length * 0.54, high * 0.58, 0.48)
      const leaf = high ? 0x94d441 : 0x25b873
      face(leaf, 0.77, start, left, ridge)
      face(leaf, 0.65, left, tip, ridge)
      face(leaf, 1, start, ridge, right)
      face(leaf, 0.89, ridge, tip, right)
      shadow(start, left, tip, right)
    }
  }

  const alley = hasAlley(index & 3, index >> 2)
  if (alley) {
    for (const s of [-1, 1]) {
      box(cream, 0, 0.09, s * 6.75, 20, 0.18, 6.5)
      box(accent, 0, 0.18, s * 3.6, 20, 0.12, 0.2)
      box(0xffce28, 0, 0.012, s * 3.22, 20, 0.02, 0.12)
      box(wall, 0, 1.4, s * 6.8, 15, 2.8, 4.5)
      box(cream, 0, 2.84, s * 6.8, 15.3, 0.22, 4.75)
      for (let i = -3; i <= 3; i++) {
        box(glass, i * 2, 1.5, s * 6.8 + 2.26, 1.65, 1.65, 0.08)
        box(accent, i * 2, 3, s * 6.8, 1.87, 0.12, 4.25)
      }
    }
  } else box(0xb5a8a4, 0, 0.09, 0, 20, 0.18, 20)
  for (let i = 0; !alley && i < 8; i++) {
    const p = i * 2.5 - 8.75
    for (const s of [-1, 1]) {
      box(0xe9d9c5, p, 0.19, s * 8.14, 2.45, 0.06, 3.32)
      box(0xe9d9c5, s * 8.14, 0.19, p * 0.648, 3.32, 0.06, 1.57)
      box(i === 0 || i === 7 ? accent : cream, p, 0.18, s * 9.88, 2.47, 0.1, 0.24)
      box(i === 0 || i === 7 ? accent : cream, s * 9.88, 0.18, p * 0.97, 0.24, 0.1, 2.39)
    }
  }

  function shop(z, depth, h) {
    const front = z + depth / 2,
      back = z - depth / 2
    shadow(
      [-6.5, 0, front],
      [-6.5, 0, back],
      [-6.5, h, back],
      [6.5, h, back],
      [6.5, h, front],
      [6.5, 0, front],
    )
    box(wall, 0, h / 2, z, 13, h, depth)
    box(accent, 0, 0.47, z, 13.13, 0.48, depth + 0.13)
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const p = z + (i - 1) * depth * 0.3
        box(cream, s * 6.52, 1.97, p, 0.12, 2.12, depth * 0.22)
        box(glass, s * 6.6, 1.97, p, 0.08, 1.82, depth * 0.19)
      }
    }
    for (let i = -2; i <= 2; i++) {
      const x = i * 2.42
      box(cream, x, 1.87, front + 0.05, 2.22, 2.46, 0.15)
      box(ink, x, 1.87, front + 0.13, 1.99, 2.24, 0.09)
      box(act === 2 ? 0xffb044 : glass, x, 1.85, front + 0.2, 1.76, 2, 0.1)
      box(act === 2 ? cream : glint, x, 2.42, front + 0.26, 1.76, 0.45, 0.06)
    }
    for (let i = -8; i <= 8; i++) {
      const x = i * 0.7,
        color = i % 2 ? cream : accent
      face(
        color,
        1,
        [x - 0.35, 3.6, front],
        [x - 0.35, 3.03, front + 1.27],
        [x + 0.35, 3.03, front + 1.27],
        [x + 0.35, 3.6, front],
      )
      box(color, x, 2.89, front + 1.27, 0.7, 0.3, 0.08)
    }
    box(accent, 0, h - 0.24, z, 13.29, 0.28, depth + 0.29)
    box(cream, 0, h, z, 13.53, 0.28, depth + 0.53)
    box(wall, 0, h + 0.15, z, 12.52, 0.08, depth - 0.48)
    // Skylights and condenser vents with short contact shadows.
    for (const x of [-4.3, -1.6]) {
      box(0x747589, x + 0.17, h + 0.21, back + 2, 2.48, 0.04, 1.92)
      box(cream, x, h + 0.39, back + 2.15, 2.3, 0.4, 1.75)
      for (let j = -2; j <= 2; j++) box(0x647088, x + j * 0.36, h + 0.61, back + 2.15, 0.22, 0.06, 1.3)
    }
    box(cream, 3.12, h + 0.3, back + 2.35, 4.4, 0.22, 2.22)
    for (let i = 0; i < 3; i++) box(glint, 1.8 + i * 1.32, h + 0.44, back + 2.35, 1.19, 0.07, 1.86)
    sign(0, h + 0.75, front + 0.12, act === 2 ? ink : accent)
  }

  if (alley) {
    sign(0, 3.6, -4.5, accent)
  } else if (building && index % 3 === 0) {
    group.add(building.clone())
  } else if (act === 1) {
    shop(-3, 7, 4.1)
    for (let i = -1; i <= 1; i++) {
      const x = i * 4.32,
        z = 3.85
      box(ink, x + 0.18, 0.24, z - 0.14, 3.94, 0.16, 5.4)
      box(trim[(i + index + 1) % 3], x, 1.38, z, 3.77, 2.36, 5.3)
      for (let j = -4; j <= 4; j++) box(wall, x, 2.59, z + j * 0.54, 3.37, 0.08, 0.13)
      for (const s of [-1, 1]) box(cream, x + s * 0.58, 1.4, z + 2.71, 0.1, 2.12, 0.14)
    }
  } else if (act === 2) {
    shop(-2.5, 8, 4.45)
    for (let i = -1; i <= 1; i++) {
      const x = i * 4.42
      box(ink, x, 0.95, 5.3, 3.9, 1.65, 2.4)
      for (const s of [-1, 1]) box(accent, x + s * 1.77, 1.67, 5.3, 0.16, 3, 0.16)
      for (let j = -2; j <= 2; j++)
        box(j % 2 ? cream : trim[(index + i + 1) % 4], x + j * 0.81, 3.18, 5.3, 0.81, 0.34, 3)
      for (const s of [-1, 1]) box(0xff7747, x + s * 1.39, 2.57, 6.68, 0.55, 0.88, 0.52)
    }
  } else if (act === 3 && index % 3 !== 1) {
    for (const x of [-5, 5]) box(0xb5abac, x, 1.5, 0, 2.4, 3, 7)
    box(0xd2c7be, 0, 3, 0, 18, 0.79, 11)
    box(0x586071, 0, 3.42, 0, 18, 0.08, 10.2)
    for (let i = -2; i <= 2; i++) box(cream, i * 3.6, 3.48, 0, 2, 0.05, 0.16)
    for (const s of [-1, 1]) {
      box(cream, 0, 3.81, s * 5.28, 18, 1, 0.43)
      box(0xffbe4e, 0, 3.47, s * 4.64, 18, 0.05, 0.18)
      box(ink, s * 2.68, 4.4, 5.28, 0.19, 1.85, 0.19)
    }
    sign(0, 5.65, 5.28, 0x00896f)
    shadow([-9, 0, 5.5], [-9, 0, -5.5], [9, 4, -5.5], [9, 4, 5.5])
  } else {
    shop(-0.28, 11.9, 4.15 + (index % 3) * 0.59)
  }
  palm(-8.11, index % 2 || act === 3 ? 6.67 : 4.56, 4.32)
  palm(8.06, act === 3 ? -6.8 : -4.65, 4.92)
  if (act !== 1 && index % 3) palm(8.04, 6.89, 3.7)

  const solid = new THREE.BufferGeometry()
  solid.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  solid.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  solid.setIndex(indices)
  const shade = new THREE.BufferGeometry()
  shade.setAttribute('position', new THREE.Float32BufferAttribute(shadows, 3))
  group.add(new THREE.Mesh(solid, materials.paint), new THREE.Mesh(shade, materials.shadow))
  return group
}

export function createCity(scene, building) {
  const materials = {
    paint: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    shadow: new THREE.MeshBasicMaterial({
      color: 0x1b1846,
      opacity: 0.32,
      transparent: true,
      side: THREE.DoubleSide,
      depthFunc: THREE.LessDepth,
      forceSinglePass: true,
    }),
    text: new THREE.MeshBasicMaterial({ alphaTest: 0.48 }),
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial())
  ground.rotation.x = -Math.PI / 2
  scene.add(ground)
  let district,
    col,
    row,
    blocks = []
  function update(x, z, act = 0) {
    const cx = Math.round(x / 40),
      cz = Math.round(z / 40)
    if (cx === col && cz === row && district === act) return
    if (district !== act) {
      for (const old of blocks) {
        scene.remove(old)
        for (const child of old.children) child.geometry?.dispose()
      }
      ground.material.map?.dispose()
      materials.text.map?.dispose()
      ground.material.map = asphalt(districts[act].road)
      materials.text.map = lettering(districts[act].names)
      blocks = Array.from({ length: 16 }, (_, i) => block(i, act, materials, building))
      scene.add(...blocks)
      district = act
    }
    col = cx
    row = cz
    ground.position.set(cx * 40, 0, cz * 40)
    // Select by world coordinates, so crossing a boundary only moves the far row/column.
    for (let i = cx - 2; i < cx + 2; i++) {
      for (let j = cz - 2; j < cz + 2; j++) {
        blocks[(i & 3) + (j & 3) * 4].position.set(i * 40 + 20, 0, j * 40 + 20)
      }
    }
  }
  update(0, 0, 0)
  return update
}
