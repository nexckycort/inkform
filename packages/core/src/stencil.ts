export type Stencil = {
  detail: number
  preserve?: number
  weight: number
  shade: number
  subject?:
    | 'General'
    | 'Portrait'
    | 'Animal'
    | 'Flower'
    | 'Sculpture'
    | 'Drawing'
  pattern?: 'Solid' | 'Dash' | 'Dot'
  spacing?: number
}

export const stencilPresets = {
  Fine: {
    preserve: 0.65,
    detail: 0.68,
    weight: 0,
    shade: 0,
    subject: 'General',
  },
  Bold: {
    preserve: 0.18,
    detail: 0.38,
    weight: 0.8,
    shade: 0,
    subject: 'General',
  },
  Portrait: {
    preserve: 0.52,
    detail: 0.58,
    weight: 0.18,
    shade: 0.56,
    subject: 'Portrait',
  },
  Animal: {
    preserve: 0.78,
    detail: 0.72,
    weight: 0.12,
    shade: 0.24,
    subject: 'Animal',
  },
  Flower: {
    preserve: 0.6,
    detail: 0.63,
    weight: 0.26,
    shade: 0.15,
    subject: 'Flower',
  },
  Sculpture: {
    preserve: 0.45,
    detail: 0.5,
    weight: 0.25,
    shade: 0.68,
    subject: 'Sculpture',
  },
  Drawing: {
    preserve: 0.65,
    detail: 0.45,
    weight: 0,
    shade: 0,
    subject: 'Drawing',
  },
} satisfies Record<string, Stencil>

export type PrintOptions = {
  crop?: { x: number; y: number; width: number; height: number }
  axis: 'width' | 'height'
  paper: 'A4' | 'Letter' | 'A3' | 'Legal' | 'Tabloid'
  millimeters: number
  mirror: boolean
  format?: 'pdf' | 'svg'
  thermal?: 203 | 300
  strokeMm?: number
  separate?: boolean
  proofs?: boolean
}
