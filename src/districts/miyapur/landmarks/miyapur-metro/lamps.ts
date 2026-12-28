import type { Ground } from '../../../../core/ground.ts'
import { stationLamps } from '../../../../landmarks/metro-stations/station-lamps.ts'
import { miyapur } from './index.ts'

export const lamps = (g:Ground) => stationLamps(g,[miyapur])
