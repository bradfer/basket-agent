// Single home for date/time helpers (audit 29 Dec 2026). New code should
// import from here instead of scattering Date arithmetic; existing call
// sites keep their injected `now` parameters so tests stay deterministic.
export const nowMs = () => Date.now()
export const isValidMs = (n) => Number.isSafeInteger(n) && n >= 0
export const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10)
export const addMs = (ms, delta) => ms + delta
export const DAY_MS = 86_400_000
export const ageMs = (then, now) => now - then
export const isStale = (then, now, maxAgeMs) => ageMs(then, now) > maxAgeMs
