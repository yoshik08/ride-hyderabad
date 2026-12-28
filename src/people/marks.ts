// Marks: where people and vehicles belong round a landmark. Every src/landmarks/<id>/marks.ts is found by itself (form: src/landmarks/README.md).
// Shared by crowd and traffic. No three.js in here, so tests can read it.
import { GACHIBOWLI, HITEC_CITY, MIYAPUR, shiftOf } from '../districts/active.ts'

export interface Mark {
  /** middle of the group; for a `queue` its head, the place next to the door; for a `gate` the opening */ x: number; z: number
  /** where they look or drive, degrees, 0 = north, 90 = east */ h: number
  /** how many places at a busy hour */ n: number
  note?: string
  /** direction in degrees in which the places line up, if not the usual one of the kind */ row?: number
  /** metres between two places, if not the usual ones of the kind */ gap?: number
  /** only between these hours, e.g. [8, 21] or over midnight [18, 2] */ hours?: [number, number]
  /** height of the floor in world metres, only for places on a platform, plinth, terrace or deck. Whoever stands there is there from the start and stays: nobody walks up or down */ y?: number
}
export type Marks = Record<string, Mark[]>
export interface Found { /** folder of the landmark */ id: string; kind: string; key: string; m: Mark }
export const PEOPLE_KINDS = ['queue', 'sit', 'wait', 'work', 'view', 'exit', 'way', 'bus', 'tea', 'riders', 'cross', 'sweep', 'dogs'] as const
export const VEHICLE_KINDS = ['autos', 'cabs', 'officeCabs', 'cars', 'twoWheelers', 'delivery', 'trucks', 'buses', 'drop', 'gate'] as const
const number = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
/** What is wrong with a mark, or '' if it can be used. */
export function fault(m: Mark) { return !m || !number(m.x) || !number(m.z) || !number(m.h) ? 'needs x, z and h' : !number(m.n) || m.n < 1 || m.n > 60 ? 'n must be 1 to 60' : m.gap !== undefined && !(m.gap > 0.3) ? 'gap must be over 0.3 m' : m.hours && !(number(m.hours[0]) && number(m.hours[1])) ? 'hours must be [from, to]' : '' }
/** Sorts the marks of one file by kind; a kind or mark that cannot be used is reported once and left out. */
export function collect(id: string, all: Marks | undefined, kinds: readonly string[], warn: (s: string) => void): Found[] {
  const out: Found[] = []; for (const kind in all ?? {}) { if (!kinds.includes(kind)) { warn(`${id}: nobody knows the kind "${kind}" (${kinds.join(', ')})`); continue } all![kind].forEach((m, i) => { const e = fault(m); if (e) warn(`${id}: ${kind} ${i}: ${e}`); else out.push({ id, kind, key: `${id}/${kind}${i}`, m }) }) } return out
}
/** The n places of a mark in a straight row round its middle: x, z after each other. */
export function places(m: Mark, gap: number, row = m.h + 90): number[] { const g = m.gap ?? gap, a = (m.row ?? row) * Math.PI / 180, o: number[] = []; for (let k = 0; k < m.n; k++) { const q = (k - (m.n - 1) / 2) * g; o.push(m.x + Math.sin(a) * q, m.z - Math.cos(a) * q) } return o }
export const open = (m: Mark, hour: number) => { if (!m.hours) return true; const [a, b] = m.hours; return a <= b ? hour >= a && hour < b : hour >= a || hour < b }
/** A spot of a place: what it is, where, which way. Who is there, how many, when and what stands beside them follows from the kind (`spread`). That is all a new place has to list. */
export interface Spot {
  at: keyof typeof SPOT; x: number; z: number; /** degrees, 0 = north, 90 = east; every kind says below where to */ h: number
  /** width of the opening of a gate or door, metres */ w?: number; /** only if the usual is wrong */ n?: number; hours?: [number, number]; y?: number; note?: string
}
type Part = [kind: string, forward: number, right: number, n: number, more?: Partial<Mark> & { turn?: number }]
/** guess: numbers, hours and distances; what belongs to which kind of spot comes from docs/research/street/people.md and corridor-knowledge.md (guards at every gate, staff with lanyards on the kerb, riders at the gate, dogs by the tea stall and beside the night guard). */
const SPOT = {
  /** opening of a gate, looks out to the street: guard, people who come and go, sweeper early, a dog beside the guard at night */
  gate: (w: number): { people: Part[]; vehicles?: Part[] } => ({ people: [['work', 0.7, w / 2 + 0.7, 1], ['way', -2, -(w / 2 - 0.6), 6], ['sweep', 1.6, -w / 2 - 2, 1, { hours: [5, 9] }], ['dogs', 0.6, w / 2 + 2.4, 1, { hours: [21, 7] }]], vehicles: [['gate', 0, 0, 1, { turn: 180 }]] }),
  /** main entrance of an office, looks out of the door: staff step out, a guard, colleagues talk a few steps aside */
  door: (w: number) => ({ people: [['exit', 0.5, 0, 5], ['work', 0.8, w / 2 + 0.8, 1, { hours: [7, 23] }], ['wait', 4.5, -(w / 2 + 3), 5, { hours: [8, 22] }]] as Part[] }),
  /** middle of an open court: colleagues in rings, some alone with the phone */ forecourt: () => ({ people: [['wait', 0, 0, 9, { hours: [8, 22] }]] as Part[] }),
  /** bus or shuttle stop, looks to the road: people wait and get on; a shelter of the street furniture needs none */ stop: () => ({ people: [['bus', 0, 0, 8, { hours: [5, 23] }]] as Part[] }),
  /** where staff wait for a cab or an auto, looks to the road */ cabs: () => ({ people: [['wait', 0, 0, 6, { note: 'waiting for a cab' }]] as Part[] }),
  /** delivery riders, looks to the street: they stand with the phone behind their two-wheelers */ riders: () => ({ people: [['riders', 0, 0, 3, { hours: [8, 24] }]] as Part[], vehicles: [['delivery', 1.7, 0, 4, { hours: [8, 24] }]] as Part[] }),
  /** before a tea stall that is there already, looks to it: rings with glasses, dogs that hope for a biscuit */ tea: () => ({ people: [['tea', 0, 0, 9, { hours: [6, 23] }], ['dogs', -1.2, 3.4, 2]] as Part[] }),
  /** a wall, kerb or bench, looks away from its back; it must be in `solids` */ seat: () => ({ people: [['sit', 0, 0, 3, { hours: [7, 23] }]] as Part[] }),
  /** kerb where staff cross the road together, looks across; the way back is found by itself */ cross: () => ({ people: [['cross', 0, 0, 8, { hours: [7, 22] }]] as Part[] }),
  /** shade or warm ground where dogs lie */ dogs: () => ({ people: [['dogs', 0, 0, 2]] as Part[] }),
}
export const SPOT_KINDS = Object.keys(SPOT) as Spot['at'][]
/** Turns the spots of a place into marks for the crowd and the traffic. `n` and `hours` of a spot hold for its first line only, a height for all. */
export function spread(id: string, spots: readonly Spot[] | undefined, warn: (s: string) => void): { people: Found[]; vehicles: Found[] } {
  const people: Found[] = [], vehicles: Found[] = []
  ;(spots ?? []).forEach((s, i) => {
    const make = s && Object.hasOwn(SPOT, s.at) ? SPOT[s.at] as (w: number) => { people: Part[]; vehicles?: Part[] } : null, e = make ? fault({ x: s.x, z: s.z, h: s.h, n: s.n ?? 1, hours: s.hours }) : `nobody knows the spot "${s?.at}" (${SPOT_KINDS.join(', ')})`; if (e) { warn(`${id}: spot ${i}: ${e}`); return }
    const P = make!(s.w ?? (s.at === 'gate' ? 7 : 3)), a = s.h * Math.PI / 180, put = (list: Part[], out: Found[]) => list.forEach(([kind, f, r, n, more], k) => { const { turn = 0, ...rest } = more ?? {}, m: Mark = { x: s.x + Math.sin(a) * f + Math.cos(a) * r, z: s.z - Math.cos(a) * f + Math.sin(a) * r, h: (s.h + turn) % 360, n, note: s.note, ...rest }; if (!k) { if (s.n) m.n = s.n; if (s.hours) m.hours = s.hours } if (s.y !== undefined) m.y = s.y; out.push({ id, kind, key: `${id}/${s.at}${i}.${out === people ? kind : 'v' + kind}${k}`, m }) })
    put(P.people, people); put(P.vehicles ?? [], vehicles)
  })
  return { people, vehicles }
}
/** Reads all files; a broken one is reported and does not stop the others. Vite only (import.meta.glob). */
export async function loadMarks(what: 'PEOPLE' | 'VEHICLES', kinds: readonly string[], who: string): Promise<Found[]> {
  const own: Record<string, () => Promise<unknown>> = { ...HITEC_CITY ? import.meta.glob(['../landmarks/*/marks.ts', './around/marks.ts']) : {}, ...MIYAPUR ? import.meta.glob('../districts/miyapur/landmarks/*/marks.ts') : {} }, west: typeof own = GACHIBOWLI ? import.meta.glob('../districts/gachibowli/landmarks/*/marks.ts') : {}, [sx, sz] = shiftOf('gachibowli'), files = { ...own, ...west }, out: Found[] = [], warn = (s: string) => console.warn(`[${who}] marks: ${s}`)
  for (const f in files) { const id = f.split('/').at(-2) ?? f; try { const m = await files[f]() as Record<string, Marks | undefined> & { SPOTS?: Spot[] }, s = spread(id, m.SPOTS, warn); const got = [...collect(id, m[what], kinds, warn), ...(what === 'PEOPLE' ? s.people : s.vehicles).filter(q => kinds.includes(q.kind))]; out.push(...f in west ? got.map(q => ({ ...q, m: { ...q.m, x: q.m.x + sx, z: q.m.z + sz } })) : got) } catch (e) { warn(`${id} cannot be read: ${String(e).slice(0, 120)}`) } }
  return out
}
