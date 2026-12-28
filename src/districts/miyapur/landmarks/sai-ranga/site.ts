import { frame, type Point } from '../../geometry.ts'

// Fit to the four corners of w355958976. The long sign and wickets
// face the eastern lane. Photograph and height evidence in the dossier.
export const AT:Point=[-240.30,-46.45]
export const { align,world }=frame(AT,-105.813)
export const A=23.852,B=11.21
export const footprint:Point[]=[[-A,-B],[A,-B],[A,B],[-A,B]]
export const fence:[number,number][]=[[-24.31,-19.7],[-15.81,2.76],[9.437,16.65],[21.18,24.23]]
