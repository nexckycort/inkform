type Point = { x: number; y: number }

export function previewFocus(
  point: Point,
  size: { width: number; height: number }
) {
  return { x: offset(point.x, size.width), y: offset(point.y, size.height) }
}

export function canApprovePreview(
  loaded: boolean,
  signer: string,
  mirrored: boolean,
  focus: Point | null
) {
  return loaded && !!signer.trim() && !mirrored && focus === null
}

const offset = (position: number, length: number) =>
  length && Number.isFinite(position)
    ? Math.max(-0.5, Math.min(0.5, 0.5 - position / length))
    : 0
