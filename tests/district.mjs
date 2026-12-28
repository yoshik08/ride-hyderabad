// Lets the whole-map scans run on another district: HYD_DISTRICT=gachibowli NODE_OPTIONS="--import ./tests/district.mjs" node tests/ride-scan.ts bullet
if (process.env.HYD_DISTRICT) Object.defineProperty(globalThis, 'self', { value: { name: 'hyd:' + process.env.HYD_DISTRICT }, configurable: true })
