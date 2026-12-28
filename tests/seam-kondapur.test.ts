// The seam between HITEC City and Kondapur.
import { seamNorth } from './seam-north.ts'
/** What the test rider touches there stood or lay like that in HITEC City before the join: a house at the corner of a lane 3.4 m wide, and two lines of Hitex Road on top of each other. */
const known = /last build w356548251 |^tertiary Hitex Road x -6\d\d (west|east): fall: lowside - \(-6\d\d(\.\d)?, -23\d\d/
await seamNorth({ area: 'kondapur', south: 'hitec', z: -2435, x: [-2230, 2230], road: -1766, up: 15, down: 5 /* southwards only the underpass is near */, joined: 50, streets: 48, known,
  here: [[-60, 254], [-1800, -1500], [-2930, -1185]], there: [[-1950, -3035], [-951, -3649], [230, -3400], [1237, -4181]], end: [1900, -4327], out: [-2300, -3000] })
