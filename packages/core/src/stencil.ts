export type Stencil = { detail: number; weight: number; shade: number }
export const stencilPresets = {
  Fine: { detail: 0.68, weight: 0, shade: 0 },
  Bold: { detail: 0.38, weight: 0.8, shade: 0 },
  Portrait: { detail: 0.58, weight: 0.18, shade: 0.56 },
}
