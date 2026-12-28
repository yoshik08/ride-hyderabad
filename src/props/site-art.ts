// Pin each design to existing structures by district, kind, original artwork
// and local metres. A changed or missing site keeps the map's own artwork.
interface Placement { picture: string; sites: readonly [x: number, z: number, original: string][] }
const streets: Record<string, Placement> = {
  hoarding_uni: { picture: 'nervWide', sites: [
    [-1167.24, -438.61, 'ad9'], // Mindspace Road
    [-526.59, 2030.27, 'ad9'], // Khajaguda Nanakramguda Road
  ] },
  median_box: { picture: 'nervBox', sites: [
    [-51.13, -1304.81, 'mbox1'], // Cyber Towers–Madhapur Main Road
    [1809.53, 7.25, 'mbox1'], // Road No. 36, Jubilee Hills
  ] },
  pole_banner: { picture: 'nervPole', sites: [
    [-2031.37, -1267.02, 'kiosk0'], // Gachibowli–Miyapur Road
    [-1208.44, 704.81, 'kiosk3'], // Bio-Diversity Park Level 1 Flyover
    [-1757.35, 2217.88, 'kiosk1'], // Khajaguda Nanakramguda Road
  ] },
  wall_paint: { picture: 'nervWall', sites: [
    [-1255.62, -1733.33, 'wallad2'], // HITEC City–Madhapur Road
    [619.09, -65.28, 'wallad1'], // Durgam Cheruvu Road
  ] },
  flex_banner: { picture: 'nervFlex', sites: [
    [-340.50, 63.84, 'flex3'], // Inorbit Mall Road
    [175.52, -2370.26, 'flex1'], // HITEC City–Kukatpally Main Road
    [1204.71, 1472.08, 'flex1'], // Road No. 52
    [1987.72, -1445.14, 'flex0'], // Madhapur–Borabanda Road
    [2104.74, 2143.83, 'flex4'], // Road No. 78, Jubilee Hills
    [-2108.27, 68.04, 'flex4'], // Outer Ring Road
    [976.24, -1037.26, 'flex5'], // Ayyappa Society Main Road
    [1512.44, -2322.62, 'flex0'], // CRMP Road
    [-422.51, 1143.30, 'flex0'], // Dallas Centre Road
  ] },
}
const miyapurStops: Record<string, Placement> = {
  bus_shelter: { picture: 'nervTall', sites: [
    [-433.83, -73.59, 'ad7'], // Miyapur Bus Stop
    [939.70, -126.81, 'film0'], // Metro Water Works Road
  ] },
}

export function sitePicture(miyapur: boolean, kind: string, x: number, z: number, usual: string) {
  const placement = (miyapur ? miyapurStops : streets)[kind]
  if (placement) for (const [sx, sz, original] of placement.sites) {
    if (usual === original && Math.abs(x - sx) < 0.25 && Math.abs(z - sz) < 0.25) return placement.picture
  }
  return usual
}
