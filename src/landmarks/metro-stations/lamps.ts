import type { Ground } from '../../core/ground'
import { ALL } from './all'
import { stationLamps } from './station-lamps'

export const lamps = (g: Ground) => stationLamps(g, ALL)
