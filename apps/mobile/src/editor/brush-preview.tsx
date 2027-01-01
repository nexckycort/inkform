import type { Stroke } from '@inkform/core'
import { palette } from '@inkform/theme'
import { StyleSheet } from 'react-native'
import Svg, { Defs, Mask, Rect, Path } from 'react-native-svg'
import type { BrushState } from './brush-tools'

function path(stroke: Stroke, width: number, height: number) {
  const { points, pressures, size } = stroke
  const diameter = size * width
  if (!pressures?.length) {
    const d =
      points
        .map(
          ([x = 0, y = 0], i) => (i ? 'L' : 'M') + x * width + ' ' + y * height
        )
        .join(' ') + ' l0.01 0'
    return { d, diameter }
  }
  let d = ''
  let px = 0,
    py = 0,
    pr = 0
  for (const [i, [u = 0, v = 0]] of points.entries()) {
    const x = u * width,
      y = v * height
    const r = (diameter * (pressures[i] ?? 1)) / 2
    const distance = Math.hypot(x - px, y - py)
    if (i && distance) {
      const nx = (py - y) / distance,
        ny = (x - px) / distance
      d += `M${px + nx * pr} ${py + ny * pr}L${px - nx * pr} ${py - ny * pr}L${x - nx * r} ${y - ny * r}L${x + nx * r} ${y + ny * r}Z`
    }
    d += `M${x - r} ${y}a${r} ${r} 0 1 1 ${r * 2} 0a${r} ${r} 0 1 1 ${-r * 2} 0Z`
    px = x
    py = y
    pr = r
  }
  return { d, diameter: 0 }
}

type Props = Pick<
  BrushState,
  'mode' | 'strokes' | 'color' | 'tip' | 'opacity'
> & {
  w: number
  h: number
}
export function BrushPreview({
  strokes,
  w,
  h,
  mode,
  color,
  tip,
  opacity,
}: Props) {
  const draw = mode === 'Draw'
  const paths = strokes.map((stroke) => ({
    ...path(stroke, w, h),
    restore: stroke.restore,
  }))
  const masks =
    mode === 'Mask' && strokes.some((s) => s.restore)
      ? ['paint', 'reveal']
      : ['paint']
  return (
    <Svg
      pointerEvents='none'
      style={StyleSheet.absoluteFill}
      width={w}
      height={h}
    >
      <Defs>
        {masks.map((id) => (
          <Mask
            key={id}
            id={id}
            x={0}
            y={0}
            width={w}
            height={h}
            maskUnits='userSpaceOnUse'
          >
            {paths.map(({ d, diameter, restore }, i) => {
              const ink =
                (id === 'reveal') === restore ? palette.white : palette.black
              return (
                <Path
                  key={i}
                  d={d}
                  stroke={diameter ? ink : 'none'}
                  strokeWidth={diameter}
                  fill={diameter ? 'none' : ink}
                  strokeLinecap='round'
                  strokeLinejoin='round'
                />
              )
            })}
          </Mask>
        ))}
      </Defs>
      {masks.map((id) => (
        <Rect
          key={id}
          width={w}
          height={h}
          mask={'url(#' + id + ')'}
          fill={
            draw ? color : id === 'reveal' ? palette.mint : palette.selection
          }
          opacity={
            draw
              ? opacity * (tip === 'Pen' ? 1 : tip === 'Pencil' ? 0.75 : 0.36)
              : 0.64
          }
        />
      ))}
    </Svg>
  )
}
