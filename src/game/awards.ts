// Small honours with Hyderabadi humour. Pure: `earned` looks at numbers only.
import { ERRAGADDA, GACHIBOWLI, HAFEEZPET, KONDAPUR, MIYAPUR, SECTION } from '../districts/active.ts'
import { JOBS, RULES } from './jobs.ts'
import { OF_AREA, PLACES } from './places.ts'
import type { Save } from './save.ts'
import { SECRETS } from './secrets.ts'
import { TRIALS } from './trials.ts'
import { ERRAGADDA_JOBS } from '../districts/erragadda/jobs.ts'
import { HAFEEZPET_JOBS } from '../districts/hafeezpet/jobs.ts'
import { KONDAPUR_JOBS } from '../districts/kondapur/jobs.ts'
import { GACHIBOWLI_JOBS } from '../districts/gachibowli/jobs.ts'
import { GACHIBOWLI_TRIALS } from '../districts/gachibowli/routes.ts'
/** This ride only. */
export interface Ride { /** metres since the last fall */ clean: number; smooth: number; metres: number; hour: number; wet: number; speed: number; still: number; onBridge: boolean; atStation?: boolean }
export interface AwardDef { id: string; name: string; text: string; test: (s: Save, r: Ride) => boolean }
const count = (s: Save, kind: string) => { let n = 0; for (const j of JOBS) if (j.kind === kind) n += s.jobs[j.id]?.n ?? 0; return n }
const done = (s: Save) => { let n = 0; for (const k in s.jobs) n += s.jobs[k].n; return n }
/** Places, hidden things and courses of the area whose honour it is; the city's own ones when there are several. */
const HOME = OF_AREA.hitec ?? PLACES, THERE = OF_AREA.gachibowli ?? [], EAST = SECTION ? TRIALS : TRIALS.filter(t => !GACHIBOWLI_TRIALS.includes(t)), all = (have: string[], want: readonly { id: string }[]) => want.length > 0 && want.every(q => have.includes(q.id)), OWN = SECRETS.filter(q => !/^g-/.test(q.id))
const gold = (s: Save, list = TRIALS) => { let n = 0; for (const t of list) if (s.trials[t.id + '/cycle'] || s.trials[t.id + '/scooter'] || s.trials[t.id + '/bullet']) n++; return n }
const BASE: readonly AwardDef[] = [
  { id: 'first', name: 'Five minutes, boss', text: 'Your first job done. It took more than five minutes. It always does.', test: s => done(s) >= 1 },
  { id: 'ten', name: 'Light teesko', text: 'Ten jobs. Telugu for “take it easy”, and you still do.', test: s => done(s) >= 10 },
  { id: 'fifty', name: 'Everybody’s cousin', text: 'Fifty jobs. Somebody in every lane now calls you family.', test: s => done(s) >= 50 },
  { id: 'streak5', name: 'Hau, five in a row', text: 'Five jobs without one going wrong. Do not tell anybody, it brings bad luck.', test: s => s.bestStreak >= 5 },
  { id: 'streak12', name: 'Double dum', text: 'Twelve in a row. Cooked slowly, sealed tight, nothing lost.', test: s => s.bestStreak >= 12 },
  { id: 'chai', name: 'Not one drop, miya', text: 'Three chai runs. Irani cafes would like your number.', test: s => count(s, 'chai') >= 3 },
  { id: 'tiffin', name: 'Aunty’s favourite', text: 'Four tiffins. She has started to pack one for you.', test: s => count(s, 'tiffin') >= 4 },
  { id: 'rain', name: 'Waterproof', text: 'Two rides in the rain. Your shoes will be dry by Thursday.', test: s => count(s, 'rain') >= 2 },
  { id: 'every', name: 'Full meals', text: 'Every kind of job at least once. Unlimited, with extra papad.', test: s => Object.keys(RULES).every(k => count(s, k) > 0) },
  { id: 'places10', name: 'Left, then straight, then ask', text: 'Ten places found. You now give directions like a local.', test: s => s.places.length >= 10 },
  { id: 'places30', name: 'No map, no problem', text: 'Thirty places. Even the auto drivers ask you.', test: s => s.places.length >= 30 },
  { id: 'placesAll', name: 'Mayor of HITEC City', text: `All ${HOME.length} places. There is no such post, but if there were.`, test: s => all(s.places, HOME) },
  { id: 'secret1', name: 'Eyes like a kite', text: 'You found something nobody was looking for.', test: s => s.secrets.length >= 1 },
  { id: 'secret6', name: 'Lost and found department', text: 'Six small things. The counter is open from ten to ten thirty.', test: s => s.secrets.length >= 6 },
  { id: 'secretAll', name: 'Nothing gets past you', text: 'All twelve. Now please find my other chappal.', test: s => all(s.secrets, OWN) },
  { id: 'near10', name: 'Mirror fold', text: 'Ten close passes. Autos do this all day. They also have three wheels.', test: s => s.near >= 10 },
  { id: 'smooth', name: 'Like malai', text: 'Two kilometres so smooth that the cream did not notice.', test: (_, r) => r.metres > 2000 && r.smooth >= 92 },
  { id: 'clean', name: 'Both knees intact', text: 'Five kilometres without a fall. Your mother can stop calling.', test: (_, r) => r.clean >= 5000 },
  { id: 'fall', name: 'Tested the road', text: 'You fell. The road is fine. So are you.', test: s => s.falls >= 1 },
  { id: 'dist25', name: 'Mileage kitna deti hai', text: 'Twenty-five kilometres. “How much mileage does it give?” Now you know what to say.', test: s => s.metres >= 25000 },
  { id: 'dist100', name: 'Outer Ring legs', text: 'A hundred kilometres, and the city is still not finished. Neither is the road.', test: s => s.metres >= 100000 },
  { id: 'sunrise', name: 'Before the milk', text: 'On the cable bridge at sunrise. Only the walkers and you.', test: (_, r) => r.onBridge && r.hour > 5.8 && r.hour < 6.8 },
  { id: 'night', name: 'Raatko chai', text: 'Riding at three at night. The dogs have noted your number plate.', test: (_, r) => r.hour >= 2.9 && r.hour < 4 && r.speed > 3 },
  { id: 'signal', name: 'Patience is also a gear', text: 'You stood still for a whole minute. In HITEC City. Voluntarily.', test: (_, r) => r.still >= 60 && r.metres > 300 },
  { id: 'trial1', name: 'Timepass, but timed', text: 'You finished a time trial. The clock was honest about it.', test: s => gold(s) >= 1 },
  { id: 'trials', name: 'Four roads, one hurry', text: 'A time on every course round the lake and the flyover. The ghosts talk about you.', test: s => gold(s, EAST) >= EAST.length },
  { id: 'rich', name: 'Biryani for the whole lane', text: 'Five thousand rupees earned. Everybody has already heard.', test: s => s.rupees >= 5000 },
]
const WEST: AwardDef[] = [
  { id: 'g-placesAll', name: 'Mayor of Gachibowli', text: `All ${THERE.length} places west of the seam. HITEC City already has a mayor. There may be two.`, test: s => all(s.places, THERE) },
  { id: 'fit', name: 'Sports quota', text: 'The stadium, the pools and the badminton academy, all found. All without running.', test: s => ['stadium', 'aquatics', 'gopichand'].every(id => s.places.includes(id)) },
  { id: 'g-trials', name: 'Three roads, one hurry', text: 'A time on every course in Gachibowli. The ghosts there have a union.', test: s => gold(s, GACHIBOWLI_TRIALS) >= GACHIBOWLI_TRIALS.length },
  { id: 'g-all-jobs', name: 'Everybody knows your name', text: 'Every errand in Gachibowli, from the first tiffin to the last bajji.', test: s => GACHIBOWLI_JOBS.every(j => s.jobs[j.id]?.n > 0) },
  { id: 'g-secretAll', name: 'Twelve more', text: 'Everything that was lost in Gachibowli. The counter had to order a second shelf.', test: s => all(s.secrets, SECRETS.filter(q => /^g-/.test(q.id))) },
]
const UP: AwardDef[] = [
  { id: 'k-placesAll', name: 'Knows the north', text: `All ${OF_AREA.kondapur?.length ?? 0} places of Kondapur and Kothaguda. The bus drivers nod at you now.`, test: s => all(s.places, OF_AREA.kondapur ?? []) },
  { id: 'k-all-jobs', name: 'Last stop, all change', text: 'Every errand in Kondapur. The depot has kept a seat for you.', test: s => KONDAPUR_JOBS.every(j => s.jobs[j.id]?.n > 0) },
]
const FAR: AwardDef[] = [
  { id: 'h-placesAll', name: 'Beyond the railway', text: `All ${OF_AREA.hafeezpet?.length ?? 0} places of Hafeezpet and the west of KPHB Colony.`, test: s => all(s.places, OF_AREA.hafeezpet ?? []) },
  { id: 'h-all-jobs', name: 'Local train', text: 'Every errand in Hafeezpet. You stop everywhere, and people are glad.', test: s => HAFEEZPET_JOBS.every(j => s.jobs[j.id]?.n > 0) },
]
const EASTWARD: AwardDef[] = [
  { id: 'e-placesAll', name: 'Under the Red Line', text: `All ${OF_AREA.erragadda?.length ?? 0} places of Erragadda, Moti Nagar and Borabanda.`, test: s => all(s.places, OF_AREA.erragadda ?? []) },
  { id: 'e-all-jobs', name: 'Known at the market', text: 'Every errand in Erragadda. They no longer weigh your vegetables, they guess, and in your favour.', test: s => ERRAGADDA_JOBS.every(j => s.jobs[j.id]?.n > 0) },
]
const LOCAL: AwardDef[] = [
  { id:'rings', name:'A little space', text:'You brought Saturn and its rings to the MDAV science fair.', test:s=>!!s.jobs['science-fair']?.n },
  { id:'batch', name:'Class reunion', text:'A school photo, a bus lane and a group chat that’s awake again.', test:s=>!!s.jobs['dav-reunion']?.n },
  { id:'lakes', name:'Three shores', text:'You found Miyapur, Patel and Hafeezpet cheruvus.', test:s=>['miyapur-cheruvu','patel','hafeezpet-lake'].every(id=>s.places.includes(id)) },
  { id:'m-placesAll', name:'Miyapur regular', text:`All ${PLACES.length} places. The auto stand asks you for directions now.`, test:s=>all(s.places,PLACES) },
  { id:'dist100', name:'A hundred local kilometres', text:'A hundred kilometres, all in Miyapur.', test:s=>s.metres>=100000 },
  { id:'m-sunrise', name:'First light on the platform', text:'At Miyapur Metro between 6 and 7 in the morning.', test:(_,r)=>!!r.atStation && r.hour>=6 && r.hour<7 },
  { id:'signal', name:'One full minute', text:'A whole minute at a standstill. The chai had time to cool.', test:(_,r)=>r.still>=60 && r.metres>300 },
  { id:'m-all-jobs', name:'Everybody knows your name', text:'Every errand in Miyapur, from the fair to the last train.', test:s=>JOBS.every(j=>s.jobs[j.id]?.n>0) },
]
export const AWARDS: readonly AwardDef[] = MIYAPUR
  ? [...LOCAL,...BASE.filter(a=>!['places30','placesAll','dist100','sunrise','signal'].includes(a.id))]
  : GACHIBOWLI ? [...BASE, ...WEST, ...KONDAPUR ? UP : [], ...HAFEEZPET ? FAR : [], ...ERRAGADDA ? EASTWARD : []] : BASE
/** First new honour, or null. */
export function earned(s: Save, r: Ride): AwardDef | null { for (const a of AWARDS) if (!s.awards.includes(a.id) && a.test(s, r)) return a; return null }
