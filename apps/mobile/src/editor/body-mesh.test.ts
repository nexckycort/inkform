import { expect, test } from 'bun:test'
import {
  bodies,
  coordinates,
  girth,
  project,
  shades,
  skin,
  surface,
  tones,
} from './body-mesh'

const view = { width: 320, height: 480 }
const ramp = shades(0.3)

test('only forward-facing triangles are drawn at every rotation', () => {
  for (const body of bodies) {
    const points = surface(body)
    for (const angle of [-180, -93, 0, 48, 90, 180]) {
      const { vertices, indices, colors } = project(points, view, angle, ramp)
      expect(
        vertices.every(
          ({ x, y }) => x >= 0 && x <= view.width && y >= 0 && y <= view.height
        )
      ).toBe(true)
      expect(colors.every((color) => /^#[0-9a-f]{6}$/.test(color))).toBe(true)
      expect(indices.length).toBeGreaterThan(0)
      for (let i = 0; i < indices.length; i += 3) {
        const a = vertices[indices[i]],
          b = vertices[indices[i + 1]],
          c = vertices[indices[i + 2]]
        if ((b.x - a.x) * (c.y - a.y) <= (c.x - a.x) * (b.y - a.y))
          throw new Error('Back face visible')
      }
    }
  }
})

test('a full sleeve joins opposing texture edges on the back without sampling across the seam', () => {
  const points = surface('Arm')
  const uv = coordinates(points, view, 1, 1, 0.5)
  const back = project(points, view, 180, ramp)
  const front = project(points, view, 0, ramp)
  expect(front.indices.every((i) => Math.abs(points[i].u) <= 0.25)).toBe(true)
  expect(back.indices.some((i) => uv[i].x === 0)).toBe(true)
  expect(back.indices.some((i) => uv[i].x === view.width)).toBe(true)
  for (let i = 0; i < back.indices.length; i += 3) {
    const us = back.indices.slice(i, i + 3).map((n) => uv[n].x)
    if (Math.max(...us) - Math.min(...us) > view.width / 10)
      throw new Error('Seam crossed')
  }
  expect(uv[0]).toEqual({ x: 0, y: 0 })
  expect(uv.at(-1)).toEqual({ x: view.width, y: view.height })
})

test('narrow placement leaves skin outside the design and aligns the center', () => {
  const points = surface('Arm')
  const uv = coordinates(points, view, 0.25, 0.3, 0.5)
  expect(uv[0].x).toBeLessThan(0)
  expect(uv.at(-1)!.y).toBeGreaterThan(view.height)
  expect(uv[points.findIndex((p) => p.u === 0 && p.v === 0.5)]).toEqual({
    x: 160,
    y: 240,
  })
})

test('moving a design around the body keeps its seam on the far side', () => {
  for (const body of bodies) {
    const points = surface(body, 90)
    const front = points.find((p) => p.u === 0)!
    expect(front.nx / Math.hypot(front.nx, front.nz)).toBeGreaterThan(0.9)
    const { indices } = project(points, view, -90, ramp)
    expect(indices.every((i) => Math.abs(points[i].u) < 0.3)).toBe(true)
  }
})

test('skin tones darken steadily and bodies keep plausible proportions', () => {
  const light = tones.map((tone) => skin(tone).reduce((a, b) => a + b))
  expect(light).toEqual(light.toSorted((a, b) => b - a))
  expect(skin(2)).toEqual(skin(1))
  expect(girth('Torso')).toBeGreaterThan(girth('Thigh'))
  expect(girth('Thigh')).toBeGreaterThan(girth('Calf'))
  expect(girth('Arm')).toBeCloseTo(0.54, 1)
})
