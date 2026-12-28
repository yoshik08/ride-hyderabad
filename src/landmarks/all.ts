// Every landmark of the areas at hand, by the path of its module; a folder's name is its landmark's id and is used only once in the whole city.
import { GACHIBOWLI, HITEC_CITY, MIYAPUR, shiftOf } from '../districts/active.ts'
import type { Landmark } from './index.ts'
import { moved } from './shift.ts'
type Files = Record<string, () => Promise<{ default?: Landmark; /** several places from one folder, each loaded for itself, instead of the default */ each?: Landmark[] }>>
export const models = (): Files => ({
  ...HITEC_CITY ? import.meta.glob<{ default?: Landmark; each?: Landmark[] }>('./*/index.ts') : {},
  ...GACHIBOWLI ? moved(import.meta.glob<{ default?: Landmark; each?: Landmark[] }>('../districts/gachibowli/landmarks/*/index.ts'), shiftOf('gachibowli')) : {},
  ...MIYAPUR ? moved(import.meta.glob<{ default?: Landmark; each?: Landmark[] }>('../districts/miyapur/landmarks/*/index.ts'), shiftOf('miyapur')) : {},
})
/** Which plain buildings they stand for, beyond those that name them. */
export const ids = (): Record<string, () => Promise<{ ids?: readonly string[] }>> => HITEC_CITY ? import.meta.glob<{ ids?: readonly string[] }>('./*/ids.ts') : {}
