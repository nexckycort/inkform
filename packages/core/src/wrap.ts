export type Wrap = {
  curve: number
  taper: number
  bend: number
  dome: number
}

export const wrapProfiles = {
  Flat: { curve: 0, taper: 0, bend: 0, dome: 0 },
  Arm: { curve: 0.82, taper: 0.36, bend: 0, dome: 0 },
  Leg: { curve: 0.68, taper: 0.51, bend: 0, dome: 0.16 },
  Shoulder: { curve: 0.77, taper: -0.16, bend: 0, dome: 0.94 },
  Back: { curve: 0.43, taper: 0.24, bend: 0, dome: 0.22 },
} satisfies Record<string, Wrap>
