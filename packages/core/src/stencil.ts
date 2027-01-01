export type Stencil = {
  detail: number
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
  Fine: { detail: 0.68, weight: 0, shade: 0, subject: 'General' },
  Bold: { detail: 0.38, weight: 0.8, shade: 0, subject: 'General' },
  Portrait: { detail: 0.58, weight: 0.18, shade: 0.56, subject: 'Portrait' },
  Animal: { detail: 0.72, weight: 0.12, shade: 0.24, subject: 'Animal' },
  Flower: { detail: 0.63, weight: 0.26, shade: 0.15, subject: 'Flower' },
  Sculpture: { detail: 0.5, weight: 0.25, shade: 0.68, subject: 'Sculpture' },
  Drawing: { detail: 0.45, weight: 0, shade: 0, subject: 'Drawing' },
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
