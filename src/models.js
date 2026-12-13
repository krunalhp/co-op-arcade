import * as THREE from 'three'

const ink = 0x202038,
  tire = 0x252438,
  steel = 0x536081,
  chrome = 0xbbd6e4
const white = 0xfff8dd,
  glass = 0x28cee8,
  glint = 0xa0ffff,
  red = 0xff304c
const gold = 0xffc315,
  pink = 0xff3191,
  orange = 0xff7526,
  mint = 0x3fffbf
const paint = new THREE.MeshLambertMaterial({ vertexColors: true })
const shade = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })
const cache = new Map()

// Width and length also set the footprint for imported models.
const sizes = {
  building: [13, 12],
  player: [2.2, 4.2],
  escort: [2.2, 4.2],
  bike: [1, 2.5],
  convoy: [2.7, 5.4],
  boss: [3.6, 7],
  hydrant: [1.1, 0.8],
  cart: [2.1, 1.5],
  barrel: [1.2, 1.2],
  ramp: [3, 4],
  barrier: [2.5, 0.9],
  repair: [1.4, 0.7],
}

// Bake small primitives directly into one flat-shaded triangle list per moving part.
function batch() {
  const positions = [],
    colors = []
  const tint = new THREE.Color()
  function face(color, ...points) {
    tint.setHex(color)
    for (let i = 2; i < points.length; i++) {
      positions.push(...points[0], ...points[i - 1], ...points[i])
      for (let j = 0; j < 3; j++) colors.push(tint.r, tint.g, tint.b)
    }
  }
  function loft(color, rings) {
    face(color, ...rings[0].slice().reverse())
    for (let k = 1; k < rings.length; k++) {
      const a = rings[k - 1],
        b = rings[k]
      for (let i = 0; i < a.length; i++) {
        const j = (i + 1) % a.length
        face(color, a[i], a[j], b[j], b[i])
      }
    }
    face(color, ...rings.at(-1))
  }
  // Each section is [height, width, length, corner cut, longitudinal offset].
  function hull(color, x, z, ...sections) {
    loft(
      color,
      sections.map(([y, w, l, cut, dz = 0]) => {
        const a = w / 2,
          b = l / 2,
          c = Math.min(cut, a * 0.98, b * 0.98)
        return [
          [-a, -b + c],
          [-a, b - c],
          [-a + c, b],
          [a - c, b],
          [a, b - c],
          [a, -b + c],
          [a - c, -b],
          [-a + c, -b],
        ].map(([u, v]) => [x + u, y, z + dz + v])
      }),
    )
  }
  function box(color, x, y, z, w, h, l, pitch = 0, yaw = 0) {
    const s = Math.sin(pitch),
      c = Math.cos(pitch),
      t = Math.sin(yaw),
      d = Math.cos(yaw)
    loft(
      color,
      [-h / 2, h / 2].map((b) =>
        [
          [-1, -1],
          [-1, 1],
          [1, 1],
          [1, -1],
        ].map(([i, j]) => {
          const a = (i * w) / 2,
            f = (j * l) / 2,
            v = b * s + f * c
          return [x + a * d + v * t, y + b * c - f * s, z + v * d - a * t]
        }),
      ),
    )
  }
  function drum(color, x, y, z, r, length, axis = 'y', n = 10) {
    loft(
      color,
      [-length / 2, length / 2].map((h) =>
        Array.from({ length: n }, (_, i) => {
          const a = (-2 * Math.PI * i) / n,
            u = r * Math.cos(a),
            v = r * Math.sin(a)
          if (axis === 'x') return [x + h, y - u, z + v]
          if (axis === 'z') return [x + u, y - v, z + h]
          return [x + u, y + h, z + v]
        }),
      ),
    )
  }
  function mesh() {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    return new THREE.Mesh(geo, paint)
  }
  function translate(x, y, z) {
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] += x
      positions[i + 1] += y
      positions[i + 2] += z
    }
  }
  return { hull, box, drum, loft, mesh, translate }
}

const sides = [-1, 1]
function wheels({ drum }, x, zs, r, width, hub) {
  for (const z of zs)
    for (const s of sides) {
      drum(tire, s * (x - width / 2), r, z, r, width, 'x', 12)
      drum(steel, s * x, r, z, r * 0.65, 0.04, 'x')
      drum(hub, s * (x + 0.026), r, z, r * 0.36, 0.04, 'x', 6)
    }
}

function rider({ hull, box, drum }, biker) {
  const coat = biker ? pink : 0x1456a6,
    shell = biker ? ink : gold
  hull(coat, 0, 0, [0, 0.48, 0.42, 0.09], [0.38, 0.74, 0.47, 0.1, -0.06], [0.49, 0.55, 0.39, 0.08, -0.09])
  box(white, 0, 0.27, 0.197, 0.35, 0.08, 0.04)
  for (const s of sides) {
    box(coat, s * 0.36, 0.31, -0.21, 0.2, 0.24, 0.47, -0.24)
    box(ink, s * 0.36, 0.26, -0.51, 0.21, 0.22, 0.23)
    box(white, s * 0.36, 0.28, -0.38, 0.215, 0.23, 0.07)
  }
  drum(biker ? mint : red, 0, 0.48, -0.07, 0.34, 0.13)
  box(biker ? mint : red, -0.19, 0.45, 0.34, 0.16, 0.065, 0.53, 0.18, -0.34)
  hull(
    shell,
    0,
    -0.12,
    [0.52, 0.65, 0.61, 0.14],
    [0.66, 0.86, 0.81, 0.2],
    [1, 0.84, 0.79, 0.2],
    [1.15, 0.6, 0.57, 0.16],
  )
  hull(ink, 0, -0.25, [0.66, 0.88, 0.7, 0.19], [0.94, 0.89, 0.71, 0.19])
  hull(glass, 0, -0.32, [0.71, 0.84, 0.64, 0.17], [0.9, 0.85, 0.65, 0.17])
  box(glint, -0.12, 0.86, -0.648, 0.2, 0.04, 0.02)
  box(white, 0, 1.157, -0.12, 0.16, 0.02, 0.56)
  box(white, 0, 1.076, 0.225, 0.16, 0.024, 0.19, 0.94)
  box(white, 0, 0.834, 0.284, 0.16, 0.33, 0.022)
  for (const s of sides) drum(steel, s * 0.426, 0.78, -0.08, 0.115, 0.065, 'x', 8)
}

function car(b, player) {
  const { box, hull, drum } = b
  const body = player ? gold : 0x9046ff,
    highlight = player ? 0xffdf44 : 0xc784ff
  const trim = player ? ink : mint
  wheels(b, 1.09, [-1.3, 1.29], 0.437, 0.41, player ? gold : pink)
  hull(ink, 0, 0, [0.21, 1.85, 3.94, 0.23], [0.53, 2.09, 4.2, 0.21])
  hull(body, 0, 0, [0.43, 2.05, 4.14, 0.19], [0.82, 2.16, 4.1, 0.24], [0.986, 1.93, 3.88, 0.18])
  hull(ink, 0, 0.18, [0.96, 1.89, 2.52, 0.25], [1.48, 1.56, 1.42, 0.15, 0.08])
  hull(player ? glass : 0x5630a1, 0, 0.18, [1.009, 1.9, 2.49, 0.25], [1.456, 1.599, 1.52, 0.15, 0.08])
  hull(highlight, 0, 0.26, [1.438, 1.64, 1.57, 0.16], [1.529, 1.55, 1.46, 0.16])
  box(glint, 0, 1.386, 1.103, 1.17, 0.026, 0.075, 0.768)
  box(ink, 0, 0.687, 2.043, 1.82, 0.275, 0.09)
  box(ink, 0, 0.658, -2.047, 1.83, 0.31, 0.085)
  box(white, 0, 0.538, 2.099, 0.4, 0.15, 0.02)
  box(ink, 0, 0.582, 2.113, 0.35, 0.034, 0.015)
  for (const s of sides) {
    box(body, s * 1.013, 0.45, 0, 0.13, 0.165, 1.75)
    box(body, s * 1.005, 1.093, -0.637, 0.231, 0.15, 0.24)
    box(ink, s * 0.882, 1.233, 0.41, 0.08, 0.48, 0.11)
    box(trim, s * 0.248, 0.992, -1.505, 0.317, 0.022, 0.87)
    box(trim, s * 0.248, 1.535, 0.26, 0.317, 0.019, 1.395)
    box(trim, s * 0.248, 0.992, 1.683, 0.317, 0.022, 0.51)
    box(trim, s * 0.248, 0.904, -1.994, 0.317, 0.024, 0.193, -0.986)
    box(white, s * 0.705, 0.686, -2.101, 0.385, 0.151, 0.055)
    for (let i = 0; i < 3; i++) box(red, s * (0.425 + i * 0.18), 0.703, 2.101, 0.126, 0.173, 0.036)
    drum(chrome, s * 0.663, 0.339, 2.025, 0.111, 0.194, 'z', 8)
    drum(ink, s * 0.663, 0.339, 2.128, 0.076, 0.02, 'z', 8)
    box(ink, s * 0.62, 1.071, 1.803, 0.098, 0.245, 0.151)
    box(body, s * 0.94, 1.212, 1.79, 0.079, 0.18, 0.356)
  }
  box(ink, 0, 1.196, 1.79, 1.9, 0.097, 0.304, -0.138)
  box(trim, 0, 1.22, 1.929, 1.875, 0.06, 0.047)
  if (player) {
    drum(steel, 0, 1.541, 0.245, 0.56, 0.074)
    drum(ink, 0, 1.587, 0.245, 0.473, 0.036)
  } else {
    box(ink, 0, 1.045, -1.506, 1, 0.136, 0.56)
    for (const s of sides) box(pink, s * 0.621, 1.576, 0.293, 0.135, 0.076, 1.13)
  }
}

function bike(b) {
  const { box, drum, hull } = b
  rider(b, true)
  b.translate(0, 0.802, 0.085)
  for (const s of sides) {
    drum(tire, 0, 0.38, s * 0.86, 0.38, 0.34, 'x', 12)
    drum(pink, 0, 0.38, s * 0.86, 0.246, 0.357, 'x', 12)
    drum(ink, 0, 0.38, s * 0.86, 0.15, 0.386, 'x', 8)
    box(steel, s * 0.212, 0.668, -0.75, 0.077, 0.76, 0.094, 0.34)
    box(ink, s * 0.269, 0.502, 0, 0.245, 0.39, 0.426)
    drum(chrome, s * 0.3, 0.41, 0.665, 0.111, 0.871, 'z', 8)
    drum(ink, s * 0.3, 0.41, 1.105, 0.079, 0.034, 'z', 8)
  }
  hull(ink, 0, 0, [0.23, 0.39, 1.1, 0.12], [0.72, 0.683, 1.43, 0.14])
  hull(pink, 0, -0.446, [0.65, 0.58, 0.82, 0.125], [0.963, 0.783, 0.714, 0.214], [1.05, 0.45, 0.537, 0.134])
  box(ink, 0, 0.783, 0.3, 0.552, 0.15, 0.8)
  box(pink, 0, 0.826, 0.841, 0.512, 0.187, 0.619, -0.124)
  box(red, 0, 0.84, 1.149, 0.31, 0.096, 0.071)
  box(chrome, 0, 1.102, -0.44, 1.015, 0.082, 0.09)
  drum(white, 0, 0.878, -0.857, 0.181, 0.12, 'z', 8)
}

function truck(b, boss) {
  const { box, hull, drum } = b
  const w = boss ? 3.6 : 2.7,
    end = boss ? 3.5 : 2.7,
    h = boss ? 3.1 : 2.52
  const body = boss ? 0xf53342 : orange,
    accent = boss ? orange : gold
  wheels(b, w / 2 - 0.04, boss ? [-2.19, 1.01, 2.45] : [-1.69, 1.68], boss ? 0.685 : 0.517, 0.52, accent)
  hull(ink, 0, 0, [0.3, w - 0.51, end * 2 - 0.32, 0.32], [1.17, w - 0.15, end * 2, 0.26])
  hull(
    body,
    0,
    -end / 2,
    [0.78, w - 0.167, end, 0.19],
    [1.73, w - 0.12, end, 0.26],
    [1.89, w - 0.26, end - 0.21, 0.29],
  )
  hull(ink, 0, -end * 0.488, [1.83, w - 0.31, end - 0.29, 0.27], [h, w - 0.61, end - 1.14, 0.245, 0.34])
  hull(
    glass,
    0,
    -end * 0.488,
    [1.94, w - 0.29, end - 0.31, 0.27],
    [h - 0.083, w - 0.543, end - 1, 0.245, 0.34],
  )
  box(body, 0, h, -end * 0.388, w - 0.44, 0.18, end - 0.86)
  hull(
    body,
    0,
    end / 2,
    [0.96, w - 0.23, end, 0.17],
    [h, w - 0.23, end, 0.17],
    [h + 0.19, w - 0.49, end - 0.26, 0.14],
  )
  box(ink, 0, 1.309, -end, 1.54, 0.85, 0.16)
  for (let i = 0; i < 3; i++) box(steel, 0, 1.062 + i * 0.237, -end - 0.092, 1.39, 0.089, 0.05)
  box(steel, 0, 0.562, end, w - 0.26, 0.29, 0.178)
  box(ink, 0, h + 0.19, end * 0.5, w - 0.8, 0.095, end - 0.58)
  for (const s of sides) {
    box(white, s * (w * 0.5 - 0.5), 1.39, -end, 0.417, 0.257, 0.083)
    box(steel, s * (w * 0.5 - 0.125), 1.548, end * 0.51, 0.096, 0.29, end - 0.38)
    box(ink, s * (w * 0.5 - 0.398), 1.819, end, 0.365, 1.99, 0.126)
    box(red, s * (w * 0.5 - 0.398), 1.239, end + 0.077, 0.237, 0.65, 0.052)
    box(ink, s * 0.053, 1.832, end, 0.074, 1.944, 0.093)
    box(chrome, s * 0.239, 1.682, end + 0.065, 0.206, 0.119, 0.063)
    for (let i = 0; i < 3; i++)
      box(steel, s * (w * 0.5 - 0.126), 1.921, 0.455 + (i * (end - 0.91)) / 2, 0.149, h - 1.11, 0.163)
    if (boss) {
      drum(steel, s * 1.44, 2.69, -0.471, 0.207, 2.31)
      drum(ink, s * 1.44, 3.848, -0.471, 0.151, 0.028)
      drum(chrome, s * 1.44, 3.548, -0.471, 0.234, 0.158)
      box(ink, s * 1.13, 3.244, 1.693, 0.219, 0.266, 2.959)
    }
  }
  if (boss) {
    drum(steel, 0, h + 0.277, end * 0.5, 1.016, 0.173)
    drum(red, 0, h + 0.393, end * 0.5, 0.801, 0.084)
    drum(white, 0, h + 0.456, end * 0.5, 0.584, 0.056)
    drum(red, 0, h + 0.499, end * 0.5, 0.37, 0.047)
  } else {
    for (let i = 0; i < 4; i++) box(accent, 0, h + 0.255, 0.64 + i * 0.467, 1.54, 0.089, 0.201)
  }
}

function prop(b, kind) {
  const { box, drum, hull } = b
  switch (kind) {
    case 'hydrant':
      drum(red, 0, 0.72, 0, 0.307, 1.35)
      for (const y of [0.1, 1.159]) drum(red, 0, y, 0, 0.409, 0.162)
      drum(white, 0, 0.467, 0, 0.322, 0.134)
      drum(red, 0, 0.827, 0, 0.199, 1.071, 'x')
      for (const s of sides) drum(steel, s * 0.542, 0.827, 0, 0.14, 0.088, 'x', 6)
      drum(steel, 0, 1.43, 0, 0.111, 0.133, 'y', 6)
      break
    case 'cart':
      wheels(b, 0.98, [0], 0.339, 0.156, gold)
      box(0xab5033, 0, 0.583, 0, 1.8, 0.411, 1.23)
      for (const s of sides) {
        box(white, s * 0.837, 1.28, 0, 0.075, 1.656, 0.075)
        box(gold, 0, 0.768, s * 0.61, 1.827, 0.179, 0.078)
      }
      for (let i = -3; i <= 3; i++) {
        for (const s of sides)
          box(i % 2 ? white : red, i * 0.3, 1.952, s * 0.38, 0.302, 0.155, 0.814, s * 0.254)
        for (let j = -1; j <= 1; j++)
          drum([orange, 0x87e439, red][j + 1], i * 0.222, 0.87, j * 0.327, 0.122, 0.205, 'y', 6)
      }
      break
    case 'barrel':
      drum(red, 0, 0.751, 0, 0.548, 1.502, 'y', 12)
      for (const y of [0.081, 0.411, 1.091, 1.421]) drum(ink, 0, y, 0, 0.58, 0.088, 'y', 12)
      drum(gold, 0, 0.751, 0, 0.557, 0.281, 'y', 12)
      drum(ink, 0.276, 1.529, 0, 0.109, 0.078, 'y', 6)
      break
    case 'barrier':
      hull(chrome, 0, 0, [0, 2.5, 0.893, 0.081], [0.43, 2.48, 0.478, 0.068], [1.096, 2.45, 0.35, 0.048])
      for (let i = -2; i <= 2; i++) box(orange, i * 0.457, 1.111, 0, 0.237, 0.048, 0.437, 0, 0.398)
      for (const s of sides) box(orange, 0, 0.789, s * 0.219, 2.356, 0.394, 0.057, -s * 0.099)
      break
    case 'ramp':
      b.loft(
        steel,
        [0, 1].map((t) => [
          [-1.45, 1.28 * t, -2],
          [-1.45, 0.08 * t, 2],
          [1.45, 0.08 * t, 2],
          [1.45, 1.28 * t, -2],
        ]),
      )
      box(ink, 0, 0.68, 0, 3, 0.15, 4.16, 0.2915)
      for (const s of sides) {
        box(gold, s * 1.365, 0.778, 0, 0.189, 0.068, 4.15, 0.2915)
        for (let i = -1; i <= 1; i++) {
          const y = 0.79 - i * 0.31,
            z = i * 1.033
          const stripe = [
            [0, -0.4],
            [0, -0.1],
            [1, 0.4],
            [1, 0.1],
          ]
          if (s < 0) stripe.reverse()
          b.loft(
            mint,
            [0, 0.047].map((t) => stripe.map(([x, v]) => [s * x, y + t - 0.3 * v, z + v])),
          )
        }
      }
      break
    case 'repair':
      for (const s of [0, 1]) {
        box(0x0ac879, 0, 1.196, 0, s ? 1.387 : 0.512, s ? 0.512 : 1.387, 0.39)
        box(mint, 0, 1.196, 0, s ? 1.213 : 0.361, s ? 0.361 : 1.213, 0.407)
      }
      break
  }
}

function shadow(w, l) {
  const positions = [],
    colors = []
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12,
      b = a + Math.PI / 12
    for (const [angle, r, alpha] of [
      [a, 0, 0.49],
      [b, 0.7, 0.32],
      [a, 0.7, 0.32],
      [a, 0.7, 0.32],
      [b, 0.7, 0.32],
      [b, 1, 0],
      [a, 0.7, 0.32],
      [b, 1, 0],
      [a, 1, 0],
    ]) {
      positions.push(Math.cos(angle) * w * r * 0.695, 0.018, Math.sin(angle) * l * r * 0.631)
      colors.push(0.022, 0.011, 0.062, alpha)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  const blob = new THREE.Mesh(geo, shade)
  blob.name = 'shadow'
  return blob
}

function build(kind, replacement) {
  const root = new THREE.Group()
  root.name = kind
  root.add(shadow(...sizes[kind]))
  if (replacement) root.add(replacement)
  else {
    const b = batch()
    switch (kind) {
      case 'player':
      case 'escort':
        car(b, kind === 'player')
        break
      case 'bike':
        bike(b)
        break
      case 'convoy':
      case 'boss':
        truck(b, kind === 'boss')
        break
      default:
        prop(b, kind)
    }
    root.add(b.mesh())
  }
  if (kind === 'player' && !root.getObjectByName('gunner')) {
    const gunner = new THREE.Group()
    gunner.name = 'gunner'
    const person = batch()
    rider(person, false)
    gunner.add(person.mesh())
    gunner.position.set(0, replacement ? new THREE.Box3().setFromObject(replacement).max.y : 1.59, 0.245)
    root.add(gunner)
  }
  return root
}

export function model(kind) {
  if (!cache.has(kind)) cache.set(kind, build(kind))
  return cache.get(kind).clone()
}

export async function loadAssets() {
  if (location.protocol === 'file:' || location.href === 'about:srcdoc') return
  const manifest = await fetch('/models/manifest.json').then((r) => r.json())
  await Promise.all(
    Object.entries(manifest).map(async ([kind, file]) => {
      if (Object.hasOwn(sizes, kind)) await loadModel(kind, `/models/${file}`).catch(console.warn)
    }),
  )
  return cache.get('building')
}

// Static, -Z-facing GLBs. Existing instances and the fallback survive failed loads.
export async function loadModel(kind, url) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const { scene } = await new GLTFLoader().loadAsync(url)
  const bounds = new THREE.Box3().setFromObject(scene)
  const size = bounds.getSize(new THREE.Vector3())
  if (!size.x || !size.z) throw new Error(`Empty footprint: ${kind}`)
  const [w, l] = sizes[kind]
  const scale = Math.min(w / size.x, l / size.z)
  const center = bounds.getCenter(new THREE.Vector3())
  const wrapper = new THREE.Group()
  wrapper.scale.setScalar(scale)
  wrapper.position.set(-center.x, -bounds.min.y, -center.z).multiplyScalar(scale)
  wrapper.add(scene)
  cache.set(kind, build(kind, wrapper))
}
