// Courses, small finds and street data of Gachibowli. Positions are written in metres round the middle of the area and moved to the city's metres here, by its `shift` (src/districts/gachibowli.json).
import { toLat, toLon } from '../../core/geo.ts'
import type { SecretDef } from '../../game/secrets.ts'
import type { TrialDef } from '../../game/trials.ts'

import { shiftOf } from '../active.ts'
const [DX, DZ] = shiftOf('gachibowli'), move = <T extends number[]>(l: T[]): T[] => l.map(([x, z, ...rest]) => [x + DX, z + DZ, ...rest] as T)
const trial = (id: string, name: string, about: string, points: [number, number][]): TrialDef => ({ id, name, about, via: points.map(([x, z]) => [toLat(z + DZ), toLon(x + DX)]) })
export const GACHIBOWLI_TRIALS: TrialDef[] = [
  trial('oldbombay', 'Old Bombay Road express', 'From the stadium down past IIIT, through the crossroads and on to Indira Nagar.', [[-329, -897], [119, -462], [300, -287], [640, -57], [1010, 115]]),
  trial('dlf', 'DLF dash', 'Up DLF Road, round the bend at gate 1 and out past the food carts.', [[292, -447], [366, -583], [570, -688], [1086, -680]]),
  trial('campus', 'Campus mile', 'Down ISB Road past Infosys and Microsoft, round at the end, and half the way back.', [[-176, 427], [-278, 640], [-560, 1135], [-521, 1038], [-393, 820]]),
]

const find = (id: string, name: string, hint: string, found: string, x: number, z: number, off = 1.2): SecretDef => ({ id, name, hint, found, x: x + DX, z: z + DZ, osm: 'made up, beside a real road', lat: toLat(z + DZ), lon: toLon(x + DX), off, deck: false })
export const GACHIBOWLI_SECRETS: SecretDef[] = [
  find('tiffin', 'Somebody’s lunch', 'The food carts of DLF Road feed thousands. One box never got there.', 'Lemon rice. Still in its steel box, still perfect.', 599, -685),
  find('ball', 'A tennis ball wrapped in tape', 'There is a cricket ground behind the shops of GPRA. Someone hit it very far.', 'Six runs, one ball, no more match.', 858, 471),
  find('robot', 'A very small robot', 'It left the robotics lab of IIIT by the front gate and turned the right way, towards the crossroads.', 'It passed every test except the one with the kerb.', 119, -462),
  find('keyboard', 'One key from a keyboard', 'Microsoft has thousands of them. Look on the road outside.', 'It is the Alt key. Somebody wanted an alternative.', -521, 1038),
  find('boat', 'A paper boat', 'Shanti Sarovar has a pond. This one missed it by one road.', 'It was folded from a yoga timetable.', 256, 497),
  find('kite', 'A kite that lost its string', 'It came down where the road climbs past the villas of Hill Ridge.', 'Green paper and a long tail. It saw more of the city than you.', -586, 37),
  find('feather', 'A shuttlecock feather', 'Champions train on ISB Road. Something light blew over the wall.', 'One of sixteen. The other fifteen are still working.', -176, 427),
  find('bus', 'A tin bus with two floors', 'Look down at the bus stop by the stadium, where the real ones roll past.', 'The conductor is painted on. He looks tired as well.', -155, -742),
  find('cassette', 'A cassette of old speeches', 'The library in Indira Nagar keeps everything. This one got away.', 'Side A: a speech. Side B: somebody taped a film song over it.', 989, 682),
  find('bangles', 'A box of glass bangles', 'Behind the bakeries of Gachibowli the lanes get narrow. Look near the temple.', 'Red and gold, a dozen, not one broken.', 650, 43),
  find('diya', 'A clay lamp that is still lit', 'Near the police station one light is never switched off.', 'Somebody fills it every evening. Nobody knows who.', 401, -203),
  find('chappal', 'One left chappal', 'Every bus stop keeps one. This one waits in Indira Nagar.', 'The right one took the 5:40 to Lingampally.', 1063, 150),
]

// OpenStreetMap: traffic_signals and bus_stop nodes inside the section.
export const GACHIBOWLI_SIGNALS: [number, number][] = move([[246, -331], [282.3, -301.5], [273.7, -267.6], [311.1, -259.8]])
export const GACHIBOWLI_STOPS: [number, number][] = move([[391, -226], [1099, 161], [1063, 170], [858, 471], [-163, -765], [-312, -859], [206, -339], [131, -412], [1146, 188]])
/** x, z, reach, horns a minute at the busiest hour. guess: the crossroads and the row of restaurants are the loud places */
export const GACHIBOWLI_HORNS: [number, number, number, number][] = move([[283, -290, 150, 34], [575, -685, 170, 20], [1000, 120, 220, 24], [-250, -820, 160, 14], [-450, 900, 260, 6]])
