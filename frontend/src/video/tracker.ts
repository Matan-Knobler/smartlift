// Follows the plate through a whole set. Every place in every picture gets a score, and then the one smooth path
// with the best total is chosen, so a mistake in one picture doesn't pull the rest with it.
// Pictures are shrunk so the plate's radius is R0 pixels. No page and no canvas: it runs in a worker

// The radius of the plate in the small pictures, and the room added around them
const R0 = 12
export const EDGE = R0 + 2
const HALF = Math.ceil(R0)
// Only a strip around the tapped place is searched (in radiuses to each side), at every second pixel
const STRIP = 2.5
const STEP = 2
// A tap is never exact, so the work is done from five taps: [right, down, size], in radiuses. They have to agree
export const TAPS: [number, number, number][] = [[0, 0, 1], [.2, .1, 1], [-.2, -.1, 1], [0, .2, .85], [0, -.2, 1.15]]
// How many more pictures of the plate are learned on the way, and how sure a place must be to learn from it
const LEARN_MORE = 6
const LEARN_SURE = .72

export type Point = [number, number]

// A small picture from the video: the average of the source pixels under each small pixel.
// "source" has 4 numbers for each pixel (red, green, blue, unused), and the result has 3
export function shrink(source: Uint8ClampedArray, W: number, H: number, scale: number, w: number, h: number): Uint8Array {
  const fw = w + 2 * EDGE
  const out = new Uint8Array(fw * (h + 2 * EDGE) * 3)
  const row = new Float32Array(w * 3)
  const step = 1 / scale
  for (let y = 0; y < h; y++) {
    row.fill(0)
    const top = y * step, bottom = Math.min(H, (y + 1) * step)
    for (let sy = Math.floor(top); sy < bottom; sy++) {
      const high = Math.min(sy + 1, bottom) - Math.max(sy, top)
      for (let x = 0; x < w; x++) {
        const left = x * step, right = Math.min(W, (x + 1) * step)
        for (let sx = Math.floor(left); sx < right; sx++) {
          const part = high * (Math.min(sx + 1, right) - Math.max(sx, left))
          const p = (sy * W + sx) * 4
          row[x * 3] += source[p] * part
          row[x * 3 + 1] += source[p + 1] * part
          row[x * 3 + 2] += source[p + 2] * part
        }
      }
    }
    const area = scale * scale, o = ((y + EDGE) * fw + EDGE) * 3
    for (let i = 0; i < w * 3; i++) out[o + i] = row[i] * area + .5
  }
  // The edge pixels go on outward, so a plate that touches the side of the picture can still be scored
  for (let y = EDGE; y < h + EDGE; y++) {
    for (let x = 0; x < EDGE; x++) {
      for (let c = 0; c < 3; c++) {
        out[(y * fw + x) * 3 + c] = out[(y * fw + EDGE) * 3 + c]
        out[(y * fw + w + EDGE + x) * 3 + c] = out[(y * fw + w + EDGE - 1) * 3 + c]
      }
    }
  }
  const line = fw * 3
  for (let y = 0; y < EDGE; y++) {
    out.copyWithin(y * line, EDGE * line, (EDGE + 1) * line)
    out.copyWithin((h + EDGE + y) * line, (h + EDGE - 1) * line, (h + EDGE) * line)
  }
  return out
}

// What the plate looks like: "pixels" as it is, and "rings" only its rings of color, which stay the same
// when it turns. "offsets" says where each of those pixels is from the middle
type Template = { count: number; offsets: Int32Array; pixels: Float32Array; rings: Float32Array }

function middleValue(values: number[]): number {
  values.sort((a, b) => a - b)
  const n = values.length
  return n % 2 ? values[n >> 1] : (values[n / 2 - 1] + values[n / 2]) / 2
}

function template(image: Uint8Array, fw: number, fh: number, x: number, y: number): Template {
  // The color at a place between pixels
  const at = (px: number, py: number, c: number) => {
    const a = Math.min(fw - 2, Math.max(0, Math.floor(px))), b = Math.min(fh - 2, Math.max(0, Math.floor(py)))
    const u = px - a, v = py - b
    const g = (i: number, j: number) => image[(j * fw + i) * 3 + c]
    return (g(a, b) * (1 - u) + g(a + 1, b) * u) * (1 - v) + (g(a, b + 1) * (1 - u) + g(a + 1, b + 1) * u) * v
  }
  const cells: { dx: number; dy: number; ring: number; color: number[] }[] = []
  const byRing = Array.from({ length: HALF + 1 }, (): number[][] => [[], [], []])
  for (let dy = -HALF; dy <= HALF; dy++) {
    for (let dx = -HALF; dx <= HALF; dx++) {
      const distance = Math.hypot(dx, dy)
      // Inside the circle, every second pixel
      if (distance > R0 * .97 || (dx + dy + 2 * HALF) % 2) continue
      const ring = Math.min(Math.floor(distance), HALF)
      const color = [0, 1, 2].map((c) => at(x + dx, y + dy, c))
      color.forEach((value, c) => byRing[ring][c].push(value))
      cells.push({ dx, dy, ring, color })
    }
  }
  const ringColor = byRing.map((colors) => colors.map((values) => (values.length ? middleValue(values) : 0)))
  const count = cells.length
  const offsets = new Int32Array(count), pixels = new Float32Array(count * 3), rings = new Float32Array(count * 3)
  cells.forEach((cell, i) => {
    offsets[i] = (cell.dy * fw + cell.dx) * 3
    for (let c = 0; c < 3; c++) {
      pixels[i * 3 + c] = cell.color[c]
      rings[i * 3 + c] = ringColor[cell.ring][c]
    }
  })
  // Without the average and at length 1, so comparing doesn't depend on how bright the picture is
  const unit = (values: Float32Array) => {
    for (let c = 0; c < 3; c++) {
      let mean = 0
      for (let i = c; i < values.length; i += 3) mean += values[i]
      mean /= count
      for (let i = c; i < values.length; i += 3) values[i] -= mean
    }
    let energy = 0
    for (const value of values) energy += value * value
    const factor = 1 / Math.sqrt(energy + 1e-6)
    for (let i = 0; i < values.length; i++) values[i] *= factor
    return values
  }
  return { count, offsets, pixels: unit(pixels), rings: unit(rings) }
}

// The places that are searched
type Grid = { xs: number[]; ys: number[] }

// A round edge at the plate's distance from a place: how much the brightness changes across that circle
function circle(fw: number) {
  const list: number[][] = []
  let sum = 0
  for (let y = -HALF - 2; y <= HALF + 2; y++) {
    for (let x = -HALF - 2; x <= HALF + 2; x++) {
      const d = Math.hypot(x, y), weight = Math.exp(-(((d - R0) / 1.2) ** 2))
      sum += weight
      if (weight > .05) list.push([y * fw + x, weight * x / Math.max(d, 1), weight * y / Math.max(d, 1)])
    }
  }
  return {
    offsets: Int32Array.from(list, (q) => q[0]),
    kx: Float32Array.from(list, (q) => q[1] / sum),
    ky: Float32Array.from(list, (q) => q[2] / sum),
  }
}

type Buffers = { gray: Float32Array; soft: Float32Array; gx: Float32Array; gy: Float32Array }

// The direction of the change in brightness at every pixel
function edges(image: Uint8Array, fw: number, fh: number, { gray, soft, gx, gy }: Buffers) {
  for (let i = 0, p = 0; i < fw * fh; i++, p += 3) gray[i] = image[p] * .299 + image[p + 1] * .587 + image[p + 2] * .114
  for (let y = 1; y < fh - 1; y++) {
    for (let x = 1, i = y * fw + 1; x < fw - 1; x++, i++) {
      soft[i] = (4 * gray[i] + 2 * (gray[i - 1] + gray[i + 1] + gray[i - fw] + gray[i + fw])
        + gray[i - fw - 1] + gray[i - fw + 1] + gray[i + fw - 1] + gray[i + fw + 1]) / 16
    }
  }
  gx.fill(0)
  gy.fill(0)
  for (let y = 2; y < fh - 2; y++) {
    for (let x = 2, i = y * fw + 2; x < fw - 2; x++, i++) {
      const a = soft[i - fw - 1], b = soft[i - fw], c = soft[i - fw + 1], d = soft[i - 1]
      const e = soft[i + 1], f = soft[i + fw - 1], h = soft[i + fw], k = soft[i + fw + 1]
      const X = (c + 2 * e + k - a - 2 * d - f) / 8, Y = (f + 2 * h + k - a - 2 * b - c) / 8
      const m = 1 / (Math.sqrt(X * X + Y * Y) + 4)
      gx[i] = X * m
      gy[i] = Y * m
    }
  }
}

const clamp = (value: number) => (value < -.2 ? -.2 : value > 1 ? 1 : value)

// The first look at a picture: how much every place looks like the plate, and like its rings. "contrast" is kept:
// it belongs to the place and not to the template, so every later template needs only lookAgain
function firstLook(image: Uint8Array, fw: number, fh: number, { count, offsets, pixels, rings }: Template, grid: Grid,
  look: Float32Array, ringLook: Float32Array, contrast: Float32Array) {
  let o = 0
  for (const y of grid.ys) {
    for (const x of grid.xs) {
      let a = -1, b = -1, m = 0
      if (y >= HALF && x >= HALF && y < fh - HALF && x < fw - HALF) {
        const middle = (y * fw + x) * 3
        let r = 0, g = 0, l = 0, squares = 0, c = 0, d = 0
        for (let i = 0, k = 0; i < count; i++, k += 3) {
          const p = middle + offsets[i], u = image[p], v = image[p + 1], w = image[p + 2]
          r += u
          g += v
          l += w
          squares += u * u + v * v + w * w
          c += u * pixels[k] + v * pixels[k + 1] + w * pixels[k + 2]
          d += u * rings[k] + v * rings[k + 1] + w * rings[k + 2]
        }
        const energy = squares - (r * r + g * g + l * l) / count
        if (energy > 1) {
          m = 1 / Math.sqrt(energy)
          a = c * m
          b = d * m
        }
      }
      look[o] = clamp(a)
      ringLook[o] = clamp(b)
      contrast[o++] = m
    }
  }
}

// After one more picture of the plate: every place keeps its best likeness
function lookAgain(image: Uint8Array, fw: number, { count, offsets }: Template, pixels: Float32Array, grid: Grid,
  look: Float32Array, contrast: Float32Array) {
  let o = 0
  for (const y of grid.ys) {
    for (const x of grid.xs) {
      const m = contrast[o]
      if (m > 0) {
        const middle = (y * fw + x) * 3
        let c = 0
        for (let i = 0, k = 0; i < count; i++, k += 3) {
          const p = middle + offsets[i]
          c += image[p] * pixels[k] + image[p + 1] * pixels[k + 1] + image[p + 2] * pixels[k + 2]
        }
        const likeness = clamp(c * m)
        if (likeness > look[o]) look[o] = likeness
      }
      o++
    }
  }
}

function roundness(image: Uint8Array, fw: number, fh: number, ring: ReturnType<typeof circle>, buffers: Buffers,
  grid: Grid, out: Float32Array) {
  edges(image, fw, fh, buffers)
  const { gx, gy } = buffers
  let o = 0
  for (const y of grid.ys) {
    for (const x of grid.xs) {
      let ex = 0, ey = 0
      const at = y * fw + x
      if (y > HALF + 2 && x > HALF + 2 && y < fh - HALF - 3 && x < fw - HALF - 3) {
        for (let i = 0; i < ring.offsets.length; i++) {
          const p = at + ring.offsets[i]
          ex += gx[p] * ring.kx[i]
          ey += gy[p] * ring.ky[i]
        }
      }
      out[o++] = Math.abs(ex + ey)
    }
  }
}

// The smooth path with the best total (dynamic programming). "scores" holds all pictures, one after the other
function bestPath(scores: Float32Array, N: number, w: number, h: number): Int32Array {
  // How far the plate can move between two pictures, and what moving costs
  const REACH = Math.ceil(7 / STEP), COST = .02 * STEP * STEP
  const size = w * h, sideways = new Float32Array(size)
  const fromX = new Int8Array(N * size), fromY = new Int8Array(N * size)
  let best = scores.slice(0, size), next = new Float32Array(size)
  for (let f = 1; f < N; f++) {
    const at = f * size
    // The best place to come from, paying for the distance: first sideways, then up and down
    for (let j = 0; j < h; j++) {
      for (let k = 0; k < w; k++) {
        let top = -1e9, step = 0
        for (let o = Math.max(-REACH, -k), end = Math.min(REACH, w - 1 - k); o <= end; o++) {
          const value = best[j * w + k + o] - COST * o * o
          if (value > top) {
            top = value
            step = o
          }
        }
        sideways[j * w + k] = top
        fromX[at + j * w + k] = step
      }
    }
    for (let j = 0; j < h; j++) {
      for (let k = 0; k < w; k++) {
        let top = -1e9, step = 0
        for (let o = Math.max(-REACH, -j), end = Math.min(REACH, h - 1 - j); o <= end; o++) {
          const value = sideways[(j + o) * w + k] - COST * o * o
          if (value > top) {
            top = value
            step = o
          }
        }
        next[j * w + k] = top + scores[at + j * w + k]
        fromY[at + j * w + k] = step
      }
    }
    ;[best, next] = [next, best]
  }
  // From the best last place back to the first
  let i = 0
  for (let k = 1; k < size; k++) if (best[k] > best[i]) i = k
  const path = new Int32Array(N)
  for (let f = N - 1; f >= 0; f--) {
    path[f] = i
    if (f) {
      const at = f * size, j = fromY[at + i]
      i += j * w
      i += fromX[at + i]
    }
  }
  return path
}

// frames: small pictures. (x, y): the tapped place, in small pixels, in the first of them. Returns the path
export function trackPlate(frames: Uint8Array[], fw: number, fh: number, tapX: number, tapY: number): Point[] {
  const x = tapX + EDGE, y = tapY + EDGE
  const grid: Grid = { xs: [], ys: [] }
  for (let i = Math.round(x) % STEP; i < fw; i += STEP) if (Math.abs(i - x) <= STRIP * R0) grid.xs.push(i)
  for (let i = Math.round(y) % STEP; i < fh; i += STEP) grid.ys.push(i)
  const w = grid.xs.length, h = grid.ys.length, N = frames.length, size = w * h
  const plane = () => new Float32Array(fw * fh)
  const buffers: Buffers = { gray: plane(), soft: plane(), gx: plane(), gy: plane() }
  const plate = template(frames[0], fw, fh, x, y), ring = circle(fw)
  // look: the best likeness so far, to any of the pictures of the plate. rest: its rings and its round edge
  const look = new Float32Array(N * size), rest = new Float32Array(N * size)
  const contrast = new Float32Array(N * size), scores = new Float32Array(N * size)
  const ringLook = new Float32Array(size), round = new Float32Array(size)
  const of = (all: Float32Array, f: number) => all.subarray(f * size, (f + 1) * size)
  for (let f = 0; f < N; f++) {
    firstLook(frames[f], fw, fh, plate, grid, of(look, f), ringLook, of(contrast, f))
    roundness(frames[f], fw, fh, ring, buffers, grid, round)
    for (let i = 0; i < size; i++) rest[f * size + i] = .5 * ringLook[i] + .8 * round[i]
  }
  let path: Int32Array
  const learned = [0]
  for (let more = 0; ; more++) {
    for (let i = 0; i < scores.length; i++) scores[i] = .5 * look[i] + rest[i]
    // In the tapped picture the plate is where the finger was
    for (let j = 0, i = 0; j < h; j++) {
      for (let k = 0; k < w; k++, i++) scores[i] -= .5 * ((grid.xs[k] - x) ** 2 + (grid.ys[j] - y) ** 2)
    }
    path = bestPath(scores, N, w, h)
    if (more === LEARN_MORE) break
    // The plate turns, and then it looks different. A picture where it is still surely the plate, but already
    // looks different, teaches how it looks there
    const score = (f: number) => .5 * look[f * size + path[f]] + rest[f * size + path[f]]
    const start = score(0)
    let pick = -1, low = 9
    for (let f = 1; f < N; f++) {
      const q = score(f)
      if (q < LEARN_SURE * start) break
      if (q < low && learned.every((l) => Math.abs(l - f) > 5)) {
        low = q
        pick = f
      }
    }
    if (pick < 0) break
    learned.push(pick)
    const k = path[pick] % w, j = (path[pick] - k) / w
    const seen = template(frames[pick], fw, fh, grid.xs[k], grid.ys[j])
    for (let f = 0; f < N; f++) lookAgain(frames[f], fw, plate, seen.pixels, grid, of(look, f), of(contrast, f))
  }
  return Array.from(path, (i): Point => [grid.xs[i % w] - EDGE, grid.ys[(i - i % w) / w] - EDGE])
}

// The radius that the plate has in a small picture
export const SMALL_RADIUS = R0
