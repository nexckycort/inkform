export const title = "Beat detection"
export const state = (vars) => vars.phase
export const step = (action) => action.split(/(?=[A-Z])/).join(" ")
