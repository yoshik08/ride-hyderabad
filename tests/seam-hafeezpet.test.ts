// The seam between Kondapur and Hafeezpet.
import { seamNorth } from './seam-north.ts'
await seamNorth({ area: 'hafeezpet', south: 'kondapur', z: -4330, x: [-2230, 1462], road: -2157, up: 5, down: 5, joined: 48, streets: 47, known: /last build w355916912 / /* its corner stands 30 cm from a bend of a lane 5.6 m wide, 30 m north of the seam: a cycle at full speed cuts the bend */,
  here: [[-60, 254], [-2930, -1185], [-1950, -3035], [1237, -4181]], there: [[-2100, -4900], [627, -5098], [-924, -4490], [1131, -5000]], end: [0, -5297], out: [-2600, -4200] })
