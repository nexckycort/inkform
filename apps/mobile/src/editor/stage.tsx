import {
  clamp,
  editLayer,
  pinchTransform,
  pinchSample,
  penPressure,
  type PenSample,
  pressureWidth,
  stabilizedPoint,
  wrapProfiles,
  Scene,
  Stroke,
  Layer,
} from '@inkform/core'
import { palette } from '@inkform/theme'
import Maximize from 'lucide-react-native/icons/maximize'
import Minus from 'lucide-react-native/icons/minus'
import Plus from 'lucide-react-native/icons/plus'
import SplitSquareHorizontal from 'lucide-react-native/icons/split-square-horizontal'
import React, { useRef, useState, useEffect } from 'react'
import {
  Animated,
  GestureResponderEvent,
  type PointerEvent,
  DeviceEventEmitter,
  Platform,
  StyleSheet,
  View,
} from 'react-native'
import Svg, { Circle, Defs, Pattern, Rect } from 'react-native-svg'
import { InkCanvas } from '../../modules/inkform-engine/src'
import { Button, s, mint } from '../components/ui'
import { Text, Pressable } from '../locale'
import { BrushPreview } from './brush-preview'
import type { BrushState } from './brush-tools'
import { type Draft, useDraft } from './draft'
import type { Frame } from './lamp-handles'

type Props = BrushState & {
  scene: Scene
  original: Scene
  draft: Draft
  tool: string
  selected: number
  setStrokes: (list: Stroke[]) => void
  move: (dx: number, dy: number) => void
  finish: () => void
  renderOverlay?: (frame: Frame) => React.ReactNode
}
const DotGrid = React.memo(() => (
  <Svg
    pointerEvents='none'
    style={StyleSheet.absoluteFill}
    width='100%'
    height='100%'
  >
    <Defs>
      <Pattern id='dots' width='17' height='17' patternUnits='userSpaceOnUse'>
        <Circle cx='8' cy='8' r='0.85' fill={palette.dot} />
      </Pattern>
    </Defs>
    <Rect width='100%' height='100%' fill='url(#dots)' />
  </Svg>
))
export default function Stage({
  scene,
  original,
  draft,
  tool,
  selected,
  strokes,
  brush,
  restore,
  mode,
  color,
  tip,
  opacity,
  smoothing,
  pressure: response,
  penOnly,
  setStrokes,
  move,
  finish,
  renderOverlay,
}: Props) {
  const [area, layout] = useState({ width: 0, height: 0 })
  const [compare, show] = useState(false)
  const [view, setView] = useState({ zoom: 1, x: 0, y: 0 })
  const { zoom, x, y } = view
  const pressure = useRef<PenSample[]>([])
  const pencil = useRef<number | undefined>(undefined)
  const [hover] = useState(() => new Animated.ValueXY({ x: -10000, y: -10000 }))
  function hidePen() {
    hover.setValue({ x: -10000, y: -10000 })
    pencil.current = undefined
  }
  function pencilSample({ nativeEvent }: PointerEvent) {
    if (tool !== 'brush' || nativeEvent.pointerType !== 'pen') return
    if (nativeEvent.buttons) {
      if (pencil.current === undefined) hidePen()
      pencil.current = nativeEvent.pressure
    } else {
      pencil.current = undefined
      hover.setValue({ x: nativeEvent.offsetX, y: nativeEvent.offsetY })
    }
  }
  useEffect(() => {
    if (Platform.OS !== 'android' || tool !== 'brush') return undefined
    const subscription = DeviceEventEmitter.addListener(
      'InkStylusPressure',
      (sample: PenSample) => {
        pressure.current.push(sample)
        if (pressure.current.length > 16) pressure.current.shift()
      }
    )
    return () => {
      subscription.remove()
      pressure.current = []
    }
  }, [tool])
  const gesture = useRef({
    x: 0,
    y: 0,
    zoom: 1,
    startX: 0,
    startY: 0,
    distance: 0,
    angle: 0,
    pair: '',
    active: undefined as Layer | undefined,
    prior: strokes,
    multi: false,
    layer: false,
  })
  const stroke = useRef<Stroke | null>(null)
  const [pending, previewStroke] = useState<Stroke | null>(null)
  const data = compare
    ? tool === 'wrap'
      ? editLayer(scene, selected, { wrap: wrapProfiles.Flat })
      : original
    : scene
  const scale = Math.max(
    0,
    Math.min((area.width - 44) / data.width, (area.height - 42) / data.height)
  )
  const cursor = Math.max(4, brush * data.width * scale * zoom)
  const w = data.width * scale,
    h = data.height * scale
  function changeZoom(z: number, tx = x, ty = y) {
    const k = clamp(z, 1, 10)
    const bx = Math.max(0, (w * k - area.width) / 2 + 28),
      by = Math.max(0, (h * k - area.height) / 2 + 28)
    setView({
      zoom: k,
      x: k === 1 ? 0 : clamp(tx, -bx, bx),
      y: k === 1 ? 0 : clamp(ty, -by, by),
    })
  }
  function touch(event: GestureResponderEvent, start = false) {
    if (w <= 0 || h <= 0) return
    const { locationX, locationY, touches } = event.nativeEvent
    if (start) {
      gesture.current = {
        x,
        y,
        zoom,
        startX: locationX,
        startY: locationY,
        distance: 0,
        angle: 0,
        pair: '',
        active: undefined,
        prior: strokes,
        multi: false,
        layer: false,
      }
      stroke.current = null
    }
    const g = gesture.current
    if (touches.length >= 2) {
      const sample = pinchSample(touches[0]!, touches[1]!)
      if (g.multi && g.pair !== sample.pair) return
      const { distance: d, angle: radians } = sample
      const mx = sample.x - area.width / 2 - g.x,
        my = sample.y - area.height / 2 - g.y
      if (!g.multi) {
        g.multi = true
        g.pair = sample.pair
        g.distance = Math.max(1, d)
        g.startX = mx
        g.startY = my
        g.angle = radians
        if (
          (tool === 'layers' || tool === 'wrap') &&
          scene.layers[selected]?.visible
        )
          g.active = (draft.read() ?? scene).layers[selected]
        if (stroke.current) {
          previewStroke(null)
          stroke.current = null
        }
        return
      }
      const ratio = d / g.distance
      if (g.active) {
        g.layer = true
        draft.update(
          editLayer(
            scene,
            selected,
            pinchTransform(
              g.active,
              w * g.zoom,
              h * g.zoom,
              { x: g.startX, y: g.startY },
              { x: mx, y: my },
              ratio,
              radians - g.angle
            )
          )
        )
      } else {
        const k = clamp(g.zoom * ratio, 1, 10) / g.zoom
        changeZoom(g.zoom * k, g.x + mx - g.startX * k, g.y + my - g.startY * k)
      }
      return
    }
    if (g.multi) return
    const dx = locationX - g.startX,
      dy = locationY - g.startY
    if (tool === 'brush') {
      const px = (locationX - area.width / 2 - x) / zoom / w + 0.5
      const py = (locationY - area.height / 2 - y) / zoom / h + 0.5
      if (!stroke.current && (px < 0 || px > 1 || py < 0 || py > 1)) return
      const raw = [clamp(px, 0, 1), clamp(py, 0, 1)]
      const prev = stroke.current
      const force =
        Platform.OS === 'android'
          ? (penPressure(
              pressure.current,
              event.nativeEvent.identifier,
              event.nativeEvent.timestamp
            ) ?? pencil.current)
          : (pencil.current ?? (penOnly ? undefined : event.nativeEvent.force))
      if (penOnly && force === undefined && !prev) {
        if (zoom > 1) changeZoom(zoom, g.x + dx, g.y + dy)
        return
      }
      const last = prev?.points[prev.points.length - 1]
      const next = stabilizedPoint(
        last,
        raw,
        touches.length ? smoothing : 0,
        w * zoom,
        h * zoom
      )
      if (last && last[0] === next[0] && last[1] === next[1]) return
      const pointWidth =
        touches.length && force !== undefined
          ? 1 - response * (1 - pressureWidth(force))
          : (prev?.pressures?.[prev.points.length - 1] ?? 1)
      const pressures =
        pointWidth !== 1 || prev?.pressures
          ? [
              ...(prev?.pressures ??
                Array<number>(prev?.points.length ?? 0).fill(1)),
              pointWidth,
            ]
          : undefined
      stroke.current = {
        size: brush,
        restore,
        points: [...(prev?.points ?? []), next],
        ...(pressures ? { pressures } : {}),
      }
      previewStroke(stroke.current)
    } else if (
      (tool === 'layers' || tool === 'wrap') &&
      scene.layers[selected]?.visible
    ) {
      if (!start) {
        g.layer = true
        move(dx / (w * zoom), dy / (h * zoom))
      }
    } else if (zoom > 1) changeZoom(zoom, g.x + dx, g.y + dy)
  }
  function end(event: GestureResponderEvent) {
    if (stroke.current && tool === 'brush' && !gesture.current.multi)
      touch(event)
    if (gesture.current.layer) finish()
    if (stroke.current) {
      setStrokes([...gesture.current.prior, stroke.current])
      previewStroke(null)
    }
    stroke.current = null
  }
  return (
    <View
      style={[
        s.fill,
        s.center,
        { backgroundColor: palette.stage, overflow: 'hidden' },
      ]}
      onLayout={(e) => layout(e.nativeEvent.layout)}
    >
      <DotGrid />
      {w > 0 && (
        <View
          pointerEvents='none'
          style={{
            width: w,
            height: h,
            backgroundColor: palette.white,
            borderRadius: 3,
            overflow: 'hidden',
            transform: [{ translateX: x }, { translateY: y }, { scale: zoom }],
          }}
        >
          <Preview base={data} compare={compare} store={draft} zoom={zoom} />
          {!compare && tool === 'brush' && (pending || strokes.length > 0) && (
            <BrushPreview
              strokes={pending ? [...strokes, pending] : strokes}
              mode={mode}
              color={color}
              tip={tip}
              opacity={opacity}
              w={w}
              h={h}
            />
          )}
        </View>
      )}
      <View
        style={StyleSheet.absoluteFill}
        onPointerDown={pencilSample}
        onPointerMove={pencilSample}
        onPointerUp={hidePen}
        onPointerCancel={hidePen}
        onPointerLeave={hidePen}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => touch(e, true)}
        onResponderStart={(e) => {
          if (e.nativeEvent.touches.length > 1) touch(e)
        }}
        onResponderMove={(e) => touch(e)}
        onResponderRelease={end}
        onResponderTerminate={() => {
          if (gesture.current.layer) draft.update()
          if (stroke.current) previewStroke(null)
          stroke.current = null
        }}
      />
      {!compare &&
        w > 0 &&
        renderOverlay?.({
          x: area.width / 2 + x,
          y: area.height / 2 + y,
          width: w * zoom,
          height: h * zoom,
          area,
        })}
      {tool === 'brush' && !compare && (
        <Animated.View
          pointerEvents='none'
          style={{
            position: 'absolute',
            left: -cursor / 2,
            top: -cursor / 2,
            width: cursor,
            height: cursor,
            borderRadius: cursor / 2,
            borderWidth: 1,
            borderColor: palette.black,
            transform: hover.getTranslateTransform(),
          }}
        >
          <View
            style={[
              s.fill,
              {
                borderWidth: 1,
                borderColor: palette.white,
                borderRadius: cursor / 2,
              },
            ]}
          />
        </Animated.View>
      )}
      <View
        style={{
          position: 'absolute',
          left: 10,
          top: 12,
          gap: 7,
          alignItems: 'center',
        }}
      >
        <Pressable
          accessibilityLabel='Fit to screen'
          onPress={() => changeZoom(zoom === 1 ? 1.5 : 1)}
          style={[s.row, s.floating, { gap: 6 }]}
        >
          <Maximize color={palette.zoom} size={14} />
          <Text
            style={{ color: palette.white, fontSize: 11, fontWeight: '700' }}
          >
            {Math.round(zoom * 100)}%
          </Text>
        </Pressable>
        {zoom > 1 && (
          <View style={[s.floating, { paddingHorizontal: 0 }]}>
            <Button
              variant='icon'
              label='Zoom in'
              icon={Plus}
              onPress={() => changeZoom(zoom + 0.5)}
            />
            <Button
              variant='icon'
              label='Zoom out'
              icon={Minus}
              onPress={() => changeZoom(zoom - 0.5)}
            />
          </View>
        )}
      </View>
      <Pressable
        accessibilityLabel={
          tool === 'wrap' ? 'Hold to compare flat design' : 'Hold to compare'
        }
        onPressIn={() => show(true)}
        onPressOut={() => show(false)}
        style={[
          s.floating,
          s.row,
          { position: 'absolute', right: 10, top: 12, gap: 5 },
        ]}
      >
        <SplitSquareHorizontal
          size={17}
          color={compare ? mint : palette.white}
        />
        {compare && (
          <Text style={s.text}>{tool === 'wrap' ? 'Flat' : 'Original'}</Text>
        )}
      </Pressable>
    </View>
  )
}

function Preview({
  base,
  compare,
  store,
  zoom,
}: {
  base: Scene
  compare: boolean
  store: Draft
  zoom: number
}) {
  const draft = useDraft(store)
  const data = compare ? base : (draft ?? base)
  const target = Math.min(
    1,
    (draft ? 460 : zoom > 1.2 ? 1800 : 1080) / Math.max(data.width, data.height)
  )
  const frameData = JSON.stringify({
    scene: data,
    w: Math.max(1, Math.round(data.width * target)),
    h: Math.max(1, Math.round(data.height * target)),
    draft: !!draft && !compare,
  })
  return <InkCanvas style={StyleSheet.absoluteFill} frameData={frameData} />
}
