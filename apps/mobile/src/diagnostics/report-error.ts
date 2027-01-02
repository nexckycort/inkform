type Send = (error: Error, area: string) => void

const advice = new Set([
  'Add a non-reference layer before exporting.',
  'Add a quote before recording a deposit.',
  'Add an appointment first.',
  'Apply PSD masks before importing.',
  'Approval already recorded.',
  'Auto fit needs a flat background.',
  'Canvas already at maximum resolution.',
  'Choose a 203 or 300 dpi printer.',
  'Choose a PSD with 1 to 12 raster layers.',
  'Choose a Photoshop PSD file.',
  'Choose a design layer',
  'Choose a layer',
  'Choose a project up to 256 MiB.',
  'Choose a size between 1 and 150 cm.',
  'Choose a visible layer',
  'Choose an 8-bit RGB PSD up to 4096 px.',
  'Choose between 2 and 60 history steps',
  'Draw a line first.',
  'File picker closed.',
  'Give this project a name.',
  'Image exceeds 32 megapixels',
  'Increase Shadow dots before separating passes.',
  'Invalid Inkform file',
  'Keep both SVG dimensions within 150 cm.',
  'Leave more of the image around the area to fill.',
  'Line width outside the 1 to 32 pixel range at this size.',
  'Mark a smaller area on the selected layer.',
  'Move the design closer to the center of the limb and try again.',
  'No bare skin found. Try a closer, well-lit photo.',
  'No clear contour. Center the design on a well-lit area or use manual controls.',
  'No dark shapes found. Increase the stencil contrast.',
  'No distinct foreground and background.',
  'No ink detected. Use the full canvas.',
  'No subject found. Lower tolerance or mark the object.',
  'No visible ink',
  'PSD clipping groups are unsupported.',
  'PSD exceeds 256 MiB. Reduce the canvas or layer count.',
  'PSD exceeds 256 MiB.',
  'PSD requires RGB layers with normal blending.',
  'PSD requires RGB layers without masks.',
  'PSD requires raster layers up to 4096 px.',
  'Paint the area to edit',
  'Paint the area to fill.',
  'Place a visible design over a photo first.',
  'Project exceeds 256 MiB',
  'Project exceeds supported limits',
  'Reduce the size or choose larger paper for all three proofs.',
  'Reduce the size to use at most 36 sheets.',
  'Reduce thermal print size or switch to standard PDF.',
  'Remove a layer to add a drawing.',
  'Reset the canvas angle to use a flat photo.',
  'Select Stencil to adjust printed lines or separate passes.',
  'Show a non-reference layer first.',
  'The deposit exceeds the quote.',
  'The marks are connected. Paint an area in Select to extract it.',
  'The mask is unchanged. Paint over the selected layer.',
  'Too many paths. Reduce detail or remove shadow dots.',
  'Transparent edges. Mark the object to keep.',
  'Unsupported PSD compression.',
  'Update Inkform to open this project.',
  'Use a three-letter currency code such as USD.',
  'Version limit reached',
])

const maxRepeats = 3
let send: Send | undefined
const sent = new Map<string, number>()

export function sendErrorsTo(next: Send | undefined) {
  send = next
  sent.clear()
}

export function reportError(area: string, error: unknown) {
  const failure = error instanceof Error ? error : new Error(String(error))
  if (!send || advice.has(failure.message)) return
  const key = area + ':' + failure.message
  const times = sent.get(key) ?? 0
  if (times >= maxRepeats) return
  sent.set(key, times + 1)
  send(failure, area)
}
