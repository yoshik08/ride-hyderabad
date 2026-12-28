// Named places in the play area. Positions are OpenStreetMap coordinates of the element in `osm` (data/raw/osm_*.json, ODbL).
// For large sites the point is a corner of the outline next to a public road; `n` numbers after the element are that node.
// Every fact has its source and the quoted sentence in docs/research/places.md. Nothing here may be a guess.
import { toX, toZ, toLat, toLon } from '../core/geo.ts'
import { ERRAGADDA, GACHIBOWLI, HAFEEZPET, HITEC_CITY, KONDAPUR, MIYAPUR, shiftOf, type Area } from '../districts/active.ts'
import gachibowli from '../districts/gachibowli/places.json' with { type: 'json' }
import erragadda from '../districts/erragadda/places.json' with { type: 'json' }
import hafeezpet from '../districts/hafeezpet/places.json' with { type: 'json' }
import kondapur from '../districts/kondapur/places.json' with { type: 'json' }
import colony from '../districts/miyapur/places.json' with { type: 'json' }

export type PlaceKind = 'landmark' | 'junction' | 'lake' | 'station' | 'chai' | 'culture' | 'learning' | 'health' | 'park' | 'food'
export interface Place {
  id: string; name: string; /** Telugu */ te: string; kind: PlaceKind; lat: number; lon: number; osm: string
  /** true and sourced */ fact: string
  /** on the flyover or bridge, not on the road below */ deck?: boolean
  x: number; z: number
}
type Row = [id: string, name: string, te: string, kind: PlaceKind, lat: number, lon: number, osm: string, fact: string, deck?: 1]
const ROWS: Row[] = [
  // Round the lake
  ['sattva', 'Sattva Knowledge City', 'సత్వ నాలెడ్జ్ సిటీ', 'landmark', 17.4315596, 78.3813143, 'w551147907 n13677230545', 'Its builders call it one of the largest platinum-rated green buildings in India.'],
  ['inorbit', 'Inorbit Mall Cyberabad', 'ఇనార్బిట్ మాల్ సైబరాబాద్', 'landmark', 17.4335306, 78.3861344, 'w68871414 n2962642265', 'The food court on the roof looks out over the lake and the cable bridge.'],
  ['bridge', 'Durgam Cheruvu Cable Bridge', 'దుర్గం చెరువు వంతెన', 'landmark', 17.43177, 78.38994, 'w852586032, mid-water', 'Its main span of 233.85 m has been claimed as a world record for a bridge of this kind built from precast concrete segments.', 1],
  ['lake', 'Durgam Cheruvu', 'దుర్గం చెరువు', 'lake', 17.4359500, 78.3891100, 'w28131043 n13308148654', 'People also call it the Secret Lake, because it lies hidden between Jubilee Hills, Madhapur and Raidurg.'],
  ['boats', 'Durgam Cheruvu boat jetty', '', 'lake', 17.4320700, 78.3889930, 'w68876751', 'Boating and a floating restaurant were opened on the lake in October 2020.'],
  ['rocks', 'Rocks of the Secret Lake', '', 'lake', 17.4328418, 78.3887185, 'w28131043 n6986365810', 'Some of the rock formations around Hyderabad are more than 2,500 million years old.'],
  ['itc', 'ITC Kohenur', '', 'landmark', 17.4321790, 78.3849980, 'n7097251734', 'The name Kohenur means “Mountain of Light” in Persian.'],
  ['vpark', 'The V, Ascendas IT Park', '', 'landmark', 17.4359053, 78.3866505, 'w29416621 n2963710019', 'This was once Vanenburg IT Park, until Ascendas took it over from a Dutch technology group.'],
  // Raidurg
  ['thub', 'T-Hub', 'టీ-హబ్', 'landmark', 17.4339233, 78.3785055, 'w1410023093 n12956240515', 'The building is shaped like a T and the whole of it stands on four pillars.'],
  ['tworks', 'T-Works', 'టీ-వర్క్స్', 'landmark', 17.4359247, 78.3778905, 'w1410024118 n12956243300', 'Makers can use more than 200 industry-grade tools here to build prototypes.'],
  ['raidurg', 'Raidurg metro station', 'రాయదుర్గ్', 'station', 17.4421800, 78.3771820, 'n7052069775', 'The last stop of the Blue Line. It opened on 29 November 2019.'],
  ['ikea', 'IKEA Hyderabad', '', 'landmark', 17.4391487, 78.3766325, 'w847994242 n7912950277', 'The first IKEA in India. When it opened in 2018, its 1,000-seat restaurant was the largest of any IKEA.'],
  ['mindspace-flyover', 'Mindspace Junction Flyover', '', 'junction', 17.4396573, 78.3771863, 'w687564589', 'It is 830 metres long, took 16 months to build and opened in November 2018.', 1],
  ['mindspace', 'Mindspace, Madhapur', 'మైండ్‌స్పేస్', 'landmark', 17.4402110, 78.3822760, 'w292816639', 'The campus grew from a 2004 joint venture between the Raheja group and the state’s industrial infrastructure corporation.'],
  ['bajji', 'Mindspace bus stop', '', 'chai', 17.4414200, 78.3769850, 'n655159152', 'Osmania biscuits are loved for being sweet and salty at once, and for going well with Irani chai.'],
  ['qualcomm', 'Commerzone, Raidurg', '', 'landmark', 17.4296877, 78.3816491, 'w1408793065 n12946604133', 'In October 2022 Qualcomm opened an office of 1.8 million square feet here.'],
  // HITEC City
  ['towers', 'Cyber Towers', 'సైబర్ టవర్స్', 'landmark', 17.4502651, 78.3796629, 'w31660146 n354353668 (building w68883448)', 'Built in 14 months although 24 were planned, and opened in November 1998.'],
  ['crossroads', 'HITEC City crossroads', '', 'junction', 17.4513490, 78.3808900, 'n13308035368', 'In January 2001 the government declared a “Cyberabad Development Area” with an authority of its own.'],
  ['hitec-flyover', 'HITEC City Flyover', 'హైటెక్ సిటీ ఫ్లైఓవర్', 'junction', 17.4528622, 78.3823916, 'w368749000', 'In 2012 it was painted with murals for a United Nations conference on biodiversity.', 1],
  ['gateway', 'Cyber Gateway', 'సైబర్ గేట్‌వే', 'landmark', 17.4478392, 78.3745917, 'w31522039 n352767180', 'More than 866,000 square feet of offices stand on 8 acres here.'],
  ['chai-gateway', 'Cyber Gateway bus stop', '', 'chai', 17.4472460, 78.3778990, 'n1802668812', 'For Irani chai the milk is boiled on its own, then poured into a strong brew of tea leaves.'],
  ['hitec-metro', 'HITEC City metro station', 'హైటెక్ సిటి', 'station', 17.4490050, 78.3831380, 'n6444553239', 'A skywalk leads from the station straight into the mall next door.'],
  ['nift', 'NIFT Hyderabad', '', 'learning', 17.4492675, 78.3832571, 'r5333682', 'India’s fashion institute came to Hyderabad in 1995 and moved to this campus in 1999.'],
  ['shilparamam', 'Shilparamam', 'శిల్పారామం', 'culture', 17.4525720, 78.3798338, 'w29251806 n321703208', 'Among the trees stands a rural museum: a typical Indian village in miniature.'],
  ['shilpakala', 'Shilpakala Vedika', 'శిల్పకళా వేదిక', 'culture', 17.4511234, 78.3796392, 'w108237849 n1242172628', 'This terracotta hall seats 2,500 people and was opened on 15 June 2002.'],
  ['night-bazaar', 'Shilparamam Night Bazaar', '', 'culture', 17.4545333, 78.3783191, 'w331358731 n3384179834', 'It was developed in 2012 with 106 stalls on two floors.'],
  ['bus-bay', 'Shilparamam bus bay', '', 'station', 17.4551360, 78.3781880, 'n13308087733', 'Hyderabad’s state bus service began in 1932 with 27 vehicles.'],
  ['hitex', 'HITEX', '', 'landmark', 17.4568992, 78.3770448, 'w1447127342 n13277591930', 'The exhibition ground is proud of the two elephant tusks at its entrance, each 30 feet tall.'],
  ['green', 'CII Green Business Centre', '', 'learning', 17.4568550, 78.3738250, 'w416944627', 'In late 2003 this became the first building rated Platinum under version 2 of the LEED green-building system.'],
  ['ccrt', 'Centre for Cultural Resources and Training', '', 'culture', 17.4578360, 78.3744820, 'r5333673', 'CCRT was set up in 1979 and has four regional centres. Hyderabad looks after the south.'],
  ['timmidi', 'Timmidikunta Lake', '', 'lake', 17.4579391, 78.3814128, 'w90770155 n6911662517', 'In 2025 Hyderabad built the tallest Bathukamma ever recorded, a stack of flowers more than 19 metres high.'],
  // Kothaguda and Kondapur
  ['kothaguda', 'Kothaguda Flyover', '', 'junction', 17.4576603, 78.3652827, 'w1251162564', 'This flyover on several levels, about 2.2 km long, was opened on New Year’s Day 2023.', 1],
  ['botanical', 'Botanical Garden', 'బొటానికల్ గార్డెన్', 'park', 17.4533846, 78.3634832, 'w29124485 n320412062', 'It opened in 2001 and was laid out in 19 parts called vanams, little forests.'],
  ['sarath', 'Sarath City Capital Mall', 'శరత్ సిటీ కాపిటల్ మాల్', 'landmark', 17.4583721, 78.3632624, 'w574673965 n5515666372', 'About 2.7 million square feet spread over eight floors.'],
  ['amb', 'AMB Cinemas', '', 'culture', 17.4573210, 78.3634760, 'n6771713703', 'This cinema with seven screens opened in December 2018.'],
  // Gachibowli
  ['aig', 'AIG Hospitals', '', 'health', 17.4440214, 78.3669195, 'r11902466', 'Its parent institute began as a day-care unit and grew into one of Asia’s largest centres for endoscopic treatment.'],
  ['pjr', 'PJR Flyover', '', 'junction', 17.4431229, 78.3627751, 'w1466377024 n12131046251', 'The flyover is 1.2 km long with six lanes, and was opened on 28 June 2025.'],
  ['gachibowli', 'Gachibowli Circle', 'గచ్చిబౌలి', 'junction', 17.4386760, 78.3637310, 'w747497207', 'Gachibowli is named after a well: gachi means limestone and bowli means well.'],
  ['shilpa', 'Shilpa Layout Flyover', '', 'junction', 17.4401326, 78.3668223, 'w824537727', 'Opened in November 2022, it splits into two flyovers that join the Outer Ring Road.', 1],
  ['police', 'Cyberabad Police Commissionerate', '', 'landmark', 17.4325050, 78.3701880, 'n2170579980', 'The Cyberabad police was formed in 2003 out of the Rangareddy district police.'],
  ['telecom', 'Telecom Nagar Park', '', 'park', 17.4344780, 78.3661230, 'w122805508', 'Telangana’s state bird is the palapitta. Legend says Rama saw one before he set out for Lanka.'],
  ['care', 'Care Hospitals', '', 'health', 17.4305350, 78.3721910, 'w630869585', 'The 108 ambulance service was launched on 15 August 2005, and it began in Hyderabad.'],
  ['biopark', 'Biodiversity Park', 'బయోడైవర్సిటీ పార్క్', 'park', 17.4293012, 78.3751523, 'w543750079 n5256368498', 'A limestone pylon 32 feet high shows the story of life from atoms to people. It was made for a UN conference in 2012.'],
  ['bio-flyover', 'Biodiversity Flyover', '', 'junction', 17.4303000, 78.3751500, 'w761521221', 'This flyover is 990 metres long and runs one way only. It opened in November 2019.', 1],
  ['khajaguda', 'Khajaguda Lake', 'ఖాజాగూడ చెరువు', 'lake', 17.4281795, 78.3722216, 'r1988398', 'The Khajaguda hills near here have climbing routes for beginners and for experts.'],
  ['esci', 'Engineering Staff College of India', '', 'learning', 17.4259063, 78.3715920, 'w547033112 n11466375667', 'A college where working engineers go back to class, run by the Institution of Engineers (India).'],
  ['manuu', 'Maulana Azad National Urdu University', '', 'learning', 17.4221050, 78.3714877, 'r11719542', 'Founded by an Act of Parliament in 1998 to promote and develop the Urdu language.'],
  ['malkam', 'Malkam Cheruvu', 'మల్కం చెరువు', 'lake', 17.4163843, 78.3842701, 'r1988399', 'The restored lake has a bird island, an open-air gym and an amphitheatre.'],
  ['haleem', 'Khajaguda X Roads', '', 'food', 17.4229950, 78.3812760, 'n2166591638', 'In 2010 Hyderabadi haleem became the first meat product in India with a protected geographical name.'],
  ['fddi', 'Footwear Design Institute', '', 'learning', 17.4191900, 78.3889640, 'w750398139', 'Students of shoe design work in more than ten laboratories here.'],
  // Madhapur and Jubilee Hills
  ['dc-metro', 'Durgam Cheruvu metro station', 'దుర్గం చెరువు', 'station', 17.4429470, 78.3875720, 'n6451675812', 'This station on the Blue Line opened on 20 March 2019.'],
  ['mcrhrd', 'Dr MCR HRD Institute', '', 'learning', 17.4408830, 78.3874390, 'r5314572', 'The institute goes back to 1976, when it began as the Institute of Administration.'],
  ['bonalu', 'Mahankali temple, Madhapur', '', 'culture', 17.4408690, 78.3886120, 'n7025820927', 'Bonam, the pot carried at the Bonalu festival, gets its name from a Sanskrit word for a meal or feast.'],
  ['autos', 'Madhapur auto stand', '', 'station', 17.4409850, 78.3899790, 'w752902857', 'In the early 1990s Madhapur was still a small, rocky village.'],
  ['biryani', 'Madhapur petrol pump', '', 'food', 17.4409650, 78.3913100, 'n349267780', 'For kacchi biryani the meat goes in raw after a night in spices, and the pot is sealed with dough.'],
  ['ayyappa', 'Ayyappa Society Park', '', 'park', 17.4509770, 78.3924800, 'w1111768226', 'Tangedu became Telangana’s state flower because women use it for Bathukamma.'],
  ['meher', 'Avatar Meher Baba Centre', '', 'culture', 17.4448050, 78.4016380, 'n7153697096', 'A cave in the Khajaguda hills is remembered as a place where Meher Baba meditated in 1951.'],
  ['lvp', 'L V Prasad Eye Institute, Madhapur', '', 'health', 17.4391260, 78.3958380, 'n6485848266', 'The institute says it gives more than half of its care entirely free.'],
  ['art', 'State Gallery of Art', '', 'culture', 17.4360199, 78.3976780, 'w122090771 n7025816909', 'The gallery, called Chitramayee, was opened on Republic Day 2004.'],
  ['madhapur-metro', 'Madhapur metro station', 'మాధాపూర్', 'station', 17.4372640, 78.4004260, 'n9144573053', 'This station opened on 13 April 2019.'],
  ['jubilee', 'Road No. 36, Jubilee Hills', 'జూబ్లీ హిల్స్', 'junction', 17.4358148, 78.4012659, 'w309354679', 'Jubilee Hills was first imagined in 1963. Its first resident moved in in 1967.'],
  ['braou', 'Dr B.R. Ambedkar Open University', '', 'learning', 17.4307821, 78.3969837, 'w277808163 n7955921746', 'The first open university in India, founded on 26 August 1982.'],
]
const types: Record<string,PlaceKind> = { school:'learning', metro:'station', junction:'junction', lake:'lake', park:'park', temple:'culture', food:'food', culture:'culture', health:'health', bus:'landmark' }
const by = (list: typeof gachibowli | typeof kondapur | typeof hafeezpet | typeof erragadda | typeof colony, [dx, dz]: readonly [number, number]): Place[] => list.map(({ id, name, te, src, x, z, kind, fact }) => ({ id, name, te, x: x + dx, z: z + dz, fact, osm: src, lat: toLat(z + dz), lon: toLon(x + dx), kind: types[kind] ?? 'landmark', deck: false }))
/** Places by the area they belong to; every id is used only once in the whole city. */
export const OF_AREA: Partial<Record<Area['id'], readonly Place[]>> = {
  ...MIYAPUR ? { miyapur: by(colony, shiftOf('miyapur')) } : {},
  ...GACHIBOWLI ? { gachibowli: by(gachibowli, shiftOf('gachibowli')) } : {},
  ...KONDAPUR ? { kondapur: by(kondapur, shiftOf('kondapur')) } : {},
  ...HAFEEZPET ? { hafeezpet: by(hafeezpet, shiftOf('hafeezpet')) } : {},
  ...ERRAGADDA ? { erragadda: by(erragadda, shiftOf('erragadda')) } : {},
  ...HITEC_CITY ? { hitec: ROWS.map(([id, name, te, kind, lat, lon, osm, fact, deck]) => ({ id, name, te, kind, lat, lon, osm, fact, deck: !!deck, x: toX(lon), z: toZ(lat) })) } : {},
}
export const PLACES: readonly Place[] = [...OF_AREA.hitec ?? [], ...OF_AREA.gachibowli ?? [], ...OF_AREA.kondapur ?? [], ...OF_AREA.hafeezpet ?? [], ...OF_AREA.erragadda ?? [], ...OF_AREA.miyapur ?? []]
const byId = new Map(PLACES.map(p => [p.id, p]))
export const place = (id: string) => { const p = byId.get(id); if (!p) throw new Error('no place ' + id); return p }
/** Icon by kind, from the marker atlas. */
export const PLACE_ICON: Record<PlaceKind, string> = { landmark: 'flag', junction: 'flag', lake: 'wave', station: 'metro', chai: 'chai', culture: 'book', learning: 'book', health: 'cross', park: 'leaf', food: 'tiffin' }
