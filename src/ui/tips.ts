// Small things worth knowing: one at a time in the menu. The loading screen (index.html) has a few of them in its own words, because it is there before any of this is loaded.
import { h } from './dom'
import { keyName, keyOf } from './keys'
/** Text with {action} where the key for it stands. */
export const TIPS = [
  '{up} puts you back on the road, wherever you got stuck.', '{time} takes you to the next moment of the day. Sunset over the cable bridge is worth it.', '{horn} rings the bell or honks. In Hyderabad that is a greeting.', '{camera} changes between first and third person, {back} looks behind you.',
  '{hop} is the handbrake. Hold it into a bend and the back comes round.', '{vehicle} swaps the motorbike for a scooter or a cycle. The cycle hops, and fits everywhere.', '{foot} stops and gets off. On foot the mouse turns you and the left button hits.', 'On the map, click any road and the game shows you the way there.',
  '{photo} stops time and lets the camera fly. The picture is saved in full size.', '{stop} gives up a job without any trouble. Nobody keeps score of that.', 'Amber diamonds on the map are jobs and time trials.', 'All areas but Miyapur are one city: you can ride from Hafeezpet to Erragadda without a stop.',
]
let next = Math.floor(Math.random() * TIPS.length)
export const tipFor = (): (Node | string)[] => TIPS[next++ % TIPS.length].split(/(\{\w+\})/).filter(Boolean).map(p => /^\{/.test(p) ? h('kbd', keyName(keyOf(p.slice(1, -1)))) : p)
