// Twelve small surprises beside real roads. The spot is an OpenStreetMap point (n node, or an outline node of a place); the thing itself is made up.
import { GACHIBOWLI, MIYAPUR } from '../districts/active.ts'
import { GACHIBOWLI_SECRETS } from '../districts/gachibowli/routes.ts'
import { MIYAPUR_SECRETS } from '../districts/miyapur/routes.ts'
import { toX, toZ } from '../core/geo.ts'
export interface SecretDef { id: string; name: string; hint: string; found: string; lat: number; lon: number; osm: string; /** metres from the road's edge */ off: number; deck?: boolean; x: number; z: number }
const R: [id: string, name: string, hint: string, found: string, lat: number, lon: number, osm: string, off: number, deck?: 1][] = [
  ['tiffin', 'A biryani tiffin on a boulder', 'Somebody had lunch with a view of the lake, and left the best part on a rock near the jetty road.', 'Still warm. Whoever forgot it is having a very bad day.', 17.4328418, 78.3887185, 'n6986365810', 1.6],
  ['kite', 'A kite that lost its string', 'It flew from Jubilee Hills and gave up half way over the water. Walk your eyes along the railing.', 'Red paper, one bent stick, still proud.', 17.43177, 78.38994, 'w852586032', -0.9, 1],
  ['ball', 'A tennis ball wrapped in tape', 'The match in the Telecom Nagar park stopped for lack of a ball. It rolled further than they looked.', 'Red tape on one half, so it swings. The bowler was serious.', 17.434478, 78.366123, 'w122805508', 1.4],
  ['cassette', 'A cassette of old songs', 'Behind the big terracotta hall somebody still rewinds with a pencil.', 'Side A: love songs. Side B: the same love songs, louder.', 17.4511234, 78.3796392, 'n1242172628', 1.4],
  ['keyboard', 'One key from a keyboard', 'The oldest round tower of the new city. A programmer threw something out in 1998, or yesterday.', 'It is the Escape key. Somebody made it out.', 17.4502651, 78.3796629, 'n354353668', 1.3],
  ['bangles', 'A box of lac bangles', 'The crafts village sells them by the dozen. Look where the visitors get back on their bikes.', 'Twelve, and every one a different green.', 17.452572, 78.3798338, 'n321703208', 1.4],
  ['bus', 'A tin bus with two floors', 'Wait where the buses for HITEX wait, and look down, not up.', 'It runs on time. It is the only one that does.', 17.455136, 78.378188, 'n13308087733', 1.3],
  ['boat', 'A paper boat', 'It was made from an exam paper and it was meant to cross Timmidikunta.', 'Seven out of ten in maths, ten out of ten in boats.', 17.4579391, 78.3814128, 'n6911662517', 1.2],
  ['robot', 'A very small robot', 'It escaped from the place where people make things. It got as far as the kerb.', 'It waves. It has nowhere to be.', 17.4359247, 78.3778905, 'n12956243300', 1.2],
  ['feather', 'A blue feather', 'The state bird does not queue for a ticket at the Botanical Garden. It leaves by the front.', 'Palapitta blue. Seeing one is said to bring luck, so a feather should be worth half.', 17.4533846, 78.3634832, 'n320412062', 1.4],
  ['diya', 'A clay lamp that is still lit', 'Near the temple of Mahankali in Madhapur the evening leaves one light on.', 'No wind has found it yet. Leave it burning.', 17.440869, 78.388612, 'n7025820927', 1.2],
  ['chappal', 'One left chappal', 'Every bus stop keeps one. This one is at Khajaguda X Roads, and it has been there longer than the signal.', 'The right one is in Warangal, probably dancing.', 17.422995, 78.381276, 'n2166591638', 1.4],
]
/** The same twelve things lie in every area; in the journal each is known by its area. `thing` is what it looks like. */
const named = (area: string, list: readonly SecretDef[]): SecretDef[] => list.map(s => ({ ...s, id: area + s.id }))
export const thing = (id: string) => id.replace(/^[gm]-/, '')
export const SECRETS: readonly SecretDef[] = MIYAPUR ? named('m-', MIYAPUR_SECRETS) : [...GACHIBOWLI ? named('g-', GACHIBOWLI_SECRETS) : [], ...R.map(([id, name, hint, found, lat, lon, osm, off, deck]) => ({ id, name, hint, found, lat, lon, osm, off, deck: !!deck, x: toX(lon), z: toZ(lat) }))]
