import type { Scene } from '@inkform/core'

export function videoPlan(frames: readonly Scene[]) {
  if (frames.length < 2 || frames.length > 60) {
    throw new Error('Choose between 2 and 60 history steps')
  }
  const last = frames[frames.length - 1]!
  const longest = Math.max(last.width, last.height)
  const align = (edge: number) =>
    Math.max(128, Math.ceil((edge * 720) / (longest * 16)) * 16)
  const width = align(last.width)
  const height = align(last.height)
  return {
    width,
    height,
    frames: frames.map((scene, index) => {
      const ratio = Math.min(width / scene.width, height / scene.height)
      return {
        scene,
        w: Math.max(1, Math.round(scene.width * ratio)),
        h: Math.max(1, Math.round(scene.height * ratio)),
        draft: false,
        timeMs: index * 350,
      }
    }),
    endMs: (frames.length - 1) * 350 + 1500,
  }
}

type Turntable = {
  rings: readonly (readonly [number, number, number, number])[]
  image: string
  rotation: number
  around: number
  coverage: number
  height: number
  vertical: number
  opacity: number
  skin: readonly number[]
  backdrop: readonly number[]
}

export function turntablePlan(body: Turntable) {
  const steps = 48
  const width = 576
  const height = 720
  return {
    width,
    height,
    frames: Array.from({ length: steps }, (_, index) => ({
      body: { ...body, rotation: body.rotation + (index * 360) / steps },
      w: width,
      h: height,
      timeMs: index * 100,
    })),
    endMs: steps * 100,
  }
}
