import { toLat, toLon } from '../../core/geo.ts'
import type { SecretDef } from '../../game/secrets.ts'
import type { TrialDef } from '../../game/trials.ts'

// Points on the baked centre lines. The trials stay outside Matrusri DAV's
// school zone. The first one runs east on the northern carriageway of NH 65.
function trial(id:string, name:string, about:string, points:[number,number][]): TrialDef {
  return { id,name,about,via:points.map(([x,z])=>[toLat(z),toLon(x)]) }
}
export const MIYAPUR_TRIALS = [
  trial('red-line','Red Line express','Ride east from Patel Cheruvu, over X Roads and under the roof of Miyapur Metro.',
    [[-1000,57],[-698,-27],[-79,-185],[230,-183],[921,-182],[1220,-178]]),
  trial('horseshoe','Water Works horseshoe','Follow the long bend down Water Works Road. Round the southern tip and climb up Srila Park Pride Road.',
    [[1307.9,-142.9],[791.7,620.6],[729.7,760.7],[1278.3,428.4]]),
  trial('matinee','Matinee dash','A short run from Cine Town Lane to the western bank of Miyapur Cheruvu.',
    [[-850.5,-79.8],[-421.4,-716.2]]),
  trial('hig','HIG Colony circuit','Thread the turns south of Allwyn, take the long way back and finish where you started.',
    [[-1127,738],[-1228,184],[-1126.2,150.7],[-1127,738]]),
]

function find(id:string, name:string, hint:string, found:string, x:number,z:number,way:number,off=.43): SecretDef {
  return { id,name,hint,found,x,z,osm:'w'+way,lat:toLat(z),lon:toLon(x),off,deck:false }
}
// Existing little 3D collectibles, with a new story for each one.
// The way identifies the street. Placement along that way is fictional.
export const MIYAPUR_SECRETS = [
  find('ball','Last ball of the day','Take the road along MDAV’s south wall. A straight six went a long way.','One side is shiny with tape. Over the wall counts as out.',541.9,212.8,213155383),
  find('kite','A paper kite','A kite drifted over the school park. Try the lane along its west edge.','January flies again. Find Kite Season in Park views.',490.9,92.2,213155654),
  find('robot','Science fair runaway','Turn east from the community centre and look along the same street.','One red eye blinks. There’s still a little charge in it.',834.6,-68.9,354533688),
  find('bus','A bus in miniature','A tiny bus tried to race the metro. Look east of the station on Metro Water Works Road.','A double-decker. Somebody painted the upper seats one by one.',1307.9,-142.9,759785847),
  find('keyboard','One missing key','South of the metro, try the lanes just east of MRWA Park 2.','The Escape key. Now it’s waiting for a lift home.',1115.9,170.9,419149388),
  find('boat','Monsoon regatta','Along Miyapur Cheruvu, follow the western bank a little further north.','A paper boat folded from a shopping list. It says to buy more paper.',-421.4,-716.2,119715265),
  find('cassette','Interval music','Something fell out of a projectionist’s bag on Cine Town Lane.','A cassette with a pencil through the middle. Batteries optional.',-850.5,-79.8,119710741),
  find('bangles','Glass bangles','Look on the Bollaram Road side of Miyapur X Roads.','Green and gold. They jingle on the handlebar.',-29.2,-239.7,843452855),
  find('tiffin','One last idli','Try the lanes uphill to the northwest of Hafeezpet Cheruvu.','The little compartment at the top still has chutney.',-337.7,366.7,846796413),
  find('feather','A blue feather','Follow the lanes northeast from HIG Park and slow down before the next turn.','A streak of blue on the tarmac. The bird is long gone.',-1252,500.8,213495332),
  find('diya','A clay lamp','Find the long road between the metro and Calvary Temple. Look for a bend south of the colony.','A ring of petals has kept the wick dry.',791.7,620.6,759785844),
  find('chappal','Left behind','An auto turned off the highway at Allwyn. Check the first few lanes to the southwest.','One sandal, size eight. The other is still in the auto.',-1228.3,183.9,354534757),
]
