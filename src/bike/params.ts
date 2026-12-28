// Vehicle constants for src/bike/physics.ts. SI units. Sources and reasoning: docs/research/physics.md.
// "guess" marks values nobody publishes for these machines; they are set so that the published results come out right.
export type VehicleId = 'cycle' | 'scooter' | 'bullet'

export const G = 9.81
/** Air at 560 m above sea level and 28 C: 94.8 kPa / (287 * 301 K). */
export const RHO = 1.10

export interface VehicleParams {
  id: VehicleId
  /** machine and rider, kg */ mass: number
  /** centre of gravity above the ground, m */ h: number
  /** wheelbase, and distance from the rear axle to the centre of gravity, m */ L: number; b: number
  /** roll, pitch and yaw inertia about the centre of gravity, kg m2 */ Ix: number; Iy: number; Iz: number
  /** mechanical trail m, head angle from vertical rad, inertia about the steering axis kg m2 (with arms) */ trail: number; caster: number; Is: number
  /** largest handlebar torque of the rider N m, and the steering stop rad */ steerTorque: number; steerStop: number
  /** wheel radius m, spin inertia kg m2, unsprung mass kg */ Rf: number; Rr: number; Iwf: number; Iwr: number; muf: number; mur: number
  /** suspension at the wheel: N/m, N s/m, m of bump travel. For the bicycle this is the rider's arms and legs. */
  kf: number; kr: number; cf: number; cr: number; travF: number; travR: number
  /** true when the frame has no springs, so the frame follows the wheels and only the rider moves */ rigid: boolean
  /** tyre radial stiffness N/m and damping N s/m */ kt: number; ct: number
  /** tyre slip stiffness per unit load: along, sideways (1/rad), camber; relaxation length m; tyre half width m */
  Ck: number; Ca: number; Cg: number; relax: number; crown: number
  /** drag area m2, and factor on the surface rolling resistance (1 = scooter tyre) */ CdA: number; crr: number
  /** lean where metal touches the road; lean above which the wheels slide away; pedal strike lean (rad) */ leanStrike: number; leanCrash: number; leanPedal: number
  /** tightest turning circle at walking pace m, and how much it opens per m/s of speed */ rMin: number; rGrow: number
  /** lean reference: natural frequency rad/s, top roll rate rad/s, top roll acceleration rad/s2; feedback frequency at low speed */ wRef: number; pMax: number; aMax: number; wCtl: number
  /** how sparing the rider is with the handlebar at speed (weight of steer against lean error) */ effort: number
  /** torque the rider gets from shifting body weight sideways, N m */ body: number
  /** how far the rider moves back under full braking, m */ shift: number
  /** deceleration the rider aims for with the lever fully pulled, m/s2 */ decel: number
  /** torque of one brake with the raw lever fully pulled, N m */ brakeF: number; brakeR: number
  /** collision capsule: half width m, height m */ rc: number; height: number
  /** highest step the wheel can climb, m; speed into a kerb edge that throws the rider, m/s */ climb: number; kerbCrash: number
  /** speed into a wall and landing speed that throw the rider, m/s. Owner, 25 December 2026: falling off has to be rare, so the rider holds on far longer than a real one would (a real one goes at 3 to 4 m/s) */ hitCrash: number; landCrash: number
  /** grip of the tyres against the plain values in surfaces.ts: a warm motorcycle tyre reaches a peak of about 1 on dry asphalt */ grip: number
  /** upward speed of a hop, m/s */ hop: number
  drive: BicycleDrive | CvtDrive | GearedDrive
}
export interface BicycleDrive {
  type: 'pedal'
  /** critical power W, sprint power W, work above critical power J */ cp: number; sprint: number; wPrime: number
  /** extra power when standing up to pull away, W */ start: number
  /** mean crank torque limit N m, cadence limit rad/s, chain efficiency */ torque: number; cadMax: number; eff: number
  /** wheel turns per crank turn */ gears: number[]
  /** motor power W and the speed where it stops, m/s (0 = plain bicycle) */ motor: number; motorCut: number
  /** speed the rider does not go beyond, m/s: he covers the brake downhill */ vmax: number
}
export interface CvtDrive {
  type: 'cvt'
  /** engine torque N m at rpm */ rpm: number[]; torque: number[]
  idle: number; clutch: number; /** rpm the variator holds, at small and full throttle */ holdLo: number; holdHi: number; max: number
  /** engine turns per wheel turn, lowest and highest gearing */ low: number; high: number; eff: number
  /** engine braking torque at the crank at 6000 rpm, N m */ drag: number; Ie: number
}
export interface GearedDrive {
  type: 'gears'
  rpm: number[]; torque: number[]
  idle: number; clutch: number; max: number
  /** engine turns per wheel turn for each gear */ gears: number[]; eff: number; drag: number; Ie: number
  /** seconds without drive in a gear change */ shift: number
  /** change up and down at these rpm: at small and at full throttle */ upLo: number; upHi: number; downLo: number; downHi: number
}

const D = Math.PI / 180
export const VEHICLES: Record<VehicleId, VehicleParams> = {
  // A plain Indian city bicycle: 17 kg, upright rider of 70 kg. The owner wants a top speed of 50 km/h (25 December 2026): sprint power and wPrime (energy above the steady 250 W) are those of a trained sprinter, set for that. Steady riding is an ordinary 30 km/h.
  cycle: {
    id: 'cycle', mass: 87, h: 1.02, L: 1.06, b: 0.44, Ix: 10, Iy: 12, Iz: 3.6,
    trail: 0.062, caster: 19 * D, Is: 0.22, steerTorque: 45, steerStop: 60 * D,
    Rf: 0.34, Rr: 0.34, Iwf: 0.15, Iwr: 0.17, muf: 6, mur: 10,
    kf: 9500, kr: 14000, cf: 620, cr: 900, travF: 0.22, travR: 0.2, rigid: true,
    kt: 110000, ct: 260, Ck: 18, Ca: 14, Cg: 0.95, relax: 0.18, crown: 0.02,
    CdA: 0.56, crr: 0.6, leanStrike: 40 * D, leanCrash: 56 * D, leanPedal: 25 * D,
    rMin: 1.45, rGrow: 0.24, wRef: 9, pMax: 100 * D, aMax: 13, wCtl: 9.5, effort: 0.1,
    body: 60, shift: 0.19, decel: 6.6, brakeF: 190, brakeR: 150, rc: 0.29, height: 1.75, climb: 0.25, kerbCrash: 14, hitCrash: 10.5, landCrash: 9, grip: 1.06, hop: 2.5,
    drive: { type: 'pedal', cp: 250, sprint: 1120, wPrime: 55000, start: 200, torque: 110, cadMax: 13.6, eff: 0.95, gears: [1.35, 1.7, 2.1, 2.5, 2.95, 3.4], motor: 0, motorCut: 25 / 3.6, vmax: 50 / 3.6 },
  },
  // 110 cc scooter in the mould of a Honda Activa: 106 kg, rider 72 kg.
  scooter: {
    id: 'scooter', mass: 178, h: 0.67, L: 1.26, b: 0.53, Ix: 17, Iy: 27, Iz: 17,
    trail: 0.075, caster: 26.5 * D, Is: 0.5, steerTorque: 90, steerStop: 42 * D,
    Rf: 0.233, Rr: 0.217, Iwf: 0.14, Iwr: 0.22, muf: 9, mur: 22,
    kf: 13500, kr: 17500, cf: 900, cr: 1150, travF: 0.08, travR: 0.075, rigid: false,
    kt: 150000, ct: 380, Ck: 20, Ca: 14, Cg: 0.98, relax: 0.18, crown: 0.045,
    CdA: 0.62, crr: 1.15, leanStrike: 37 * D, leanCrash: 53 * D, leanPedal: 9,
    rMin: 1.9, rGrow: 0.26, wRef: 8.2, pMax: 90 * D, aMax: 12.5, wCtl: 8.5, effort: 0.1,
    body: 90, shift: 0.03, decel: 9.6, brakeF: 330, brakeR: 230, rc: 0.33, height: 1.7, climb: 0.215, kerbCrash: 15, hitCrash: 12, landCrash: 9, grip: 1.12, hop: 0,
    drive: { type: 'cvt', rpm: [0, 1700, 3000, 4500, 5500, 6500, 7500, 8000, 8500, 9500], torque: [0, 5.5, 7.6, 8.7, 9.05, 8.7, 7.6, 6.9, 5.6, 0], idle: 1700, clutch: 3000, holdLo: 4200, holdHi: 6900, max: 9000, low: 28, high: 7.6, eff: 0.87, drag: 2.0, Ie: 0.006 },
  },
  // 350 cc motorcycle in the mould of a Royal Enfield Classic 350: 195 kg, rider 75 kg.
  bullet: {
    id: 'bullet', mass: 270, h: 0.66, L: 1.39, b: 0.66, Ix: 28, Iy: 46, Iz: 33,
    trail: 0.11, caster: 26 * D, Is: 0.85, steerTorque: 140, steerStop: 38 * D,
    Rf: 0.331, Rr: 0.3246, Iwf: 0.62, Iwr: 0.75, muf: 17, mur: 21,
    kf: 18500, kr: 25000, cf: 1350, cr: 1800, travF: 0.12, travR: 0.09, rigid: false,
    kt: 170000, ct: 480, Ck: 20, Ca: 15, Cg: 0.98, relax: 0.2, crown: 0.055,
    CdA: 0.69, crr: 1.25, leanStrike: 38 * D, leanCrash: 54 * D, leanPedal: 9,
    rMin: 2.35, rGrow: 0.28, wRef: 7.4, pMax: 80 * D, aMax: 10.5, wCtl: 7.8, effort: 0.1,
    body: 110, shift: 0.03, decel: 9.6, brakeF: 700, brakeR: 420, rc: 0.36, height: 1.7, climb: 0.25, kerbCrash: 17, hitCrash: 13.5, landCrash: 9.5, grip: 1.15, hop: 0,
    // Overall ratios are a guess, set so that the measured 0-40, 0-60, 0-100 and top speed come out and 115 km/h lies near 5300 rpm.
    drive: { type: 'gears', rpm: [0, 1000, 2000, 3000, 4000, 5000, 5500, 6100, 6600, 7200], torque: [0, 17, 23, 26, 27, 26, 25, 23.3, 19, 0], idle: 1000, clutch: 2300, max: 6600, gears: [18.6, 12.1, 8.9, 6.95, 5.67], eff: 0.94, drag: 7.5, Ie: 0.008, shift: 0.16, upLo: 2700, upHi: 6050, downLo: 1550, downHi: 3300 },
  },
}


/**
 * The same machines as the game rides them. The plain ones above are true to road tests, and a key pressed in them turns the bike by ten degrees after 0.6 to 0.9 s: right for a real motorcycle, dead for a player who
 * knows bikes from games (player's report, 28 December 2026). So here the rider throws the machine over faster and further, the tyres hold more and the engine pulls harder. Everything else, walls, kerbs, ground, stays as it is.
 */
export const forGame = (p: VehicleParams): VehicleParams => {
  const d = p.drive, k = p.id === 'bullet' ? 1.55 : 1.5
  return { ...p, wRef: p.wRef * 1.75, pMax: p.pMax * 2, aMax: p.aMax * 3, wCtl: p.wCtl * 1.35, effort: p.effort * .5, rGrow: p.rGrow * .72, leanStrike: 47 * D, leanCrash: 66 * D, grip: p.grip * 1.32, steerTorque: p.steerTorque * 1.6,
    drive: d.type === 'pedal' ? { ...d, sprint: d.sprint * 1.25, start: 520, torque: d.torque * 1.6 } : { ...d, torque: d.torque.map(t => t * k) } }
}

/** What the tests hold the model to. */
export interface Target { what: string; value: number; tol: number; unit: string; src: string }
export const TARGETS: Record<VehicleId, { top: Target; t60?: Target; t100?: Target; t40?: Target; stop: Target; from: number }> = {
  cycle: {
    top: { what: 'sprint speed from rest', value: 49.8, tol: 0.6, unit: 'km/h', src: 'owner, 25 December 2026: at most 50' },
    stop: { what: 'dry stop, mean deceleration', value: 0.555, tol: 0.155, unit: 'g', src: 'SAE 2020-01-0876: 0.40 to 0.71 g with both brakes, whole range accepted' }, from: 25,
  },
  scooter: {
    top: { what: 'top speed', value: 85, tol: 3, unit: 'km/h', src: 'Autocar India, Activa 110' },
    t40: { what: '0-40', value: 3.64, tol: 0.5, unit: 's', src: 'Autocar India 2025 road test' }, t60: { what: '0-60', value: 8.13, tol: 0.9, unit: 's', src: 'Autocar India 2025 road test' },
    stop: { what: '60-0', value: 17.2, tol: 1.2, unit: 'm', src: 'owner, 25 December 2026: sharper brakes. Autocar India 2025 road test: 18.43 m' }, from: 60,
  },
  bullet: {
    top: { what: 'top speed', value: 115, tol: 4, unit: 'km/h', src: 'Autocar India long-term test; maker says 114' },
    t60: { what: '0-60', value: 4.73, tol: 0.6, unit: 's', src: 'Autocar India performance test' }, t100: { what: '0-100', value: 14.68, tol: 1.8, unit: 's', src: 'Autocar India performance test' },
    stop: { what: '60-0', value: 16.6, tol: 1.2, unit: 'm', src: 'owner, 25 December 2026: sharper brakes; 0.85 g, what a skilled rider gets from good tyres. Autocar India measured 19.87 m' }, from: 60,
  },
}
