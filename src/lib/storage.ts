// Where Gonna keeps things in localStorage, by mode, so demo data never mixes with real
// plans. Pure apart from the Storage passed in; unit-tested in storage.test.ts.
//
// Real mode (the default): gonna.real.plans, gonna.real.commitments, gonna.real.settings;
// time is the device's.
// Demo mode ("Try the demo" or ?demo=1): gonna.demo.plans, gonna.demo.commitments,
// gonna.demo.settings and the demo clock in gonna.demo.now.

export type Mode = 'real' | 'demo'

export const modeKey = 'gonna.mode'
// Set once the first-run screen has been answered ("Set up my week" or "Try the demo").
export const firstRunKey = 'gonna.firstRunDone'

export const storageKeys = (mode: Mode) => ({
  plans: `gonna.${mode}.plans`,
  commitments: `gonna.${mode}.commitments`,
  now: `gonna.${mode}.now`,
  settings: `gonna.${mode}.settings`,
  // Real mode: Home's "Add Gonna to your Home Screen" tip was dismissed.
  homeScreenTip: `gonna.${mode}.homeScreenTip`,
})

// Before real mode existed, everything was demo data under these keys.
export const legacyKeys = {
  plans: 'gonna.plans',
  commitments: 'gonna.commitments',
  now: 'gonna.now',
}

type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

// Moves data under the old keys to the demo keys (unless demo data already exists there),
// then removes the old keys, so it runs once.
export function migrateLegacyKeys(storage: StorageLike) {
  const demo = storageKeys('demo')
  let moved = false
  for (const name of ['plans', 'commitments', 'now'] as const) {
    const value = storage.getItem(legacyKeys[name])
    if (value === null) continue
    if (storage.getItem(demo[name]) === null) {
      storage.setItem(demo[name], value)
      moved = true
    }
    storage.removeItem(legacyKeys[name])
  }
  return moved
}

// The mode to open in: ?demo=1 turns demo mode on; otherwise whatever was stored, or real.
export function readMode(storage: StorageLike, search: string): Mode {
  if (new URLSearchParams(search).get('demo') === '1') return 'demo'
  return storage.getItem(modeKey) === 'demo' ? 'demo' : 'real'
}

// "Delete all my data": everything real mode keeps, and the first-run mark. The demo's data
// has its own reset and isn't touched.
export function deleteRealData(storage: StorageLike) {
  for (const key of [...Object.values(storageKeys('real')), firstRunKey]) storage.removeItem(key)
}

// Whether real mode has anything saved yet (a plan or a commitment).
export function hasRealData(storage: StorageLike) {
  const real = storageKeys('real')
  const count = (key: string) => {
    try {
      const value = JSON.parse(storage.getItem(key) ?? '[]')
      return Array.isArray(value) ? value.length : 0
    } catch {
      return 0
    }
  }
  return count(real.plans) + count(real.commitments) > 0
}
