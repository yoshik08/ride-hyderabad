import type { Marks } from '../../../../people/marks.ts'

// The south kerb runs westbound. Leave clear space around the covered
// landings and the yellow line. Counts are estimates, not passenger data.
export const PEOPLE: Marks = {
  exit:[
    { x:1099.6,z:-148.6,h:270,n:7,note:'West end of the south stair' },
    { x:1247.3,z:-147.2,h:90,n:6,note:'East end of the south stair' },
    { x:1091.8,z:-187.2,h:270,n:7,note:'West end of the north stair' },
    { x:1242.8,z:-186.3,h:90,n:6,note:'East end of the north stair' },
  ],
  wait:[
    { x:1154.8,z:-164.5,y:55.46,h:0,n:5,row:90,gap:1.05,hours:[6,23],note:'Platform below the daylight strip' },
    { x:1171.2,z:-164.5,y:55.46,h:0,n:5,row:90,gap:1.09,hours:[6,23],note:'Under the blue sign' },
    { x:1188.4,z:-164.41,y:55.46,h:0,n:5,row:90,gap:1.25,hours:[6,23],note:'Towards the east end' },
    { x:1159.1,z:-175.9,y:55.46,h:180,n:6,row:90,gap:1.03,hours:[6,23],note:'North platform centre' },
    { x:1184.1,z:-175.7,y:55.46,h:180,n:5,row:90,gap:1.35,hours:[6,23],note:'North platform east' },
    { x:1153.6,z:-163.6,y:48.18,h:115,n:4,row:90,gap:1.15,hours:[6,23],note:'Ticket hall' },
    { x:1167.9,z:-142.6,h:176,n:5,row:90,gap:1.46,hours:[6,23],note:'Auto pick up' },
    { x:1173.2,z:-195.2,h:356,n:4,row:90,gap:1.24,hours:[6,23],note:'Cab pick up' },
  ],
  work:[{ x:1147.6,z:-145.3,h:192,n:1,hours:[6,23],note:'Attendant' }],
}
export const VEHICLES: Marks = {
  autos:[
    { x:1173.2,z:-139.1,h:270,n:5,gap:3.45,hours:[6,23],note:'Roadside pickup below the station' },
    { x:1154.4,z:-199.9,h:89,n:4,gap:3.5,hours:[6,23],note:'Feeder stand, north side' },
  ],
  twoWheelers:[{ x:1227.9,z:-198.8,h:5,n:8,gap:1.12,note:'Cycles and scooters facing the service road' }],
}
