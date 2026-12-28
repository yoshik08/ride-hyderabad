// Math.hypot allocates an array and a boxed number on every call in V8, some hundred times a frame here. These are V8's own steps written
// out (scaled by the largest, Kahan sum), so every bit of the result stays what the simulations with a seed were tuned with; a plain square root would not.
export function hypot2(a: number, b: number) {
  a = Math.abs(a); b = Math.abs(b); const m = a > b ? a : b; if (a === Infinity || b === Infinity) return Infinity; if (a !== a || b !== b) return NaN; if (m === 0) return 0
  const p = a / m, q = b / m; return Math.sqrt(p * p + q * q) * m
}
export function hypot3(a: number, b: number, c: number) {
  a = Math.abs(a); b = Math.abs(b); c = Math.abs(c); let m = a > b ? a : b; if (c > m) m = c; if (a === Infinity || b === Infinity || c === Infinity) return Infinity; if (a !== a || b !== b || c !== c) return NaN; if (m === 0) return 0
  const p = a / m, q = b / m, r = c / m, s = p * p, t = q * q, u = s + t, w = r * r - ((u - s) - t); return Math.sqrt(u + w) * m
}
export function hypot4(a: number, b: number, c: number, d: number) {
  a = Math.abs(a); b = Math.abs(b); c = Math.abs(c); d = Math.abs(d); let m = a > b ? a : b; if (c > m) m = c; if (d > m) m = d; if (a === Infinity || b === Infinity || c === Infinity || d === Infinity) return Infinity; if (a !== a || b !== b || c !== c || d !== d) return NaN; if (m === 0) return 0
  const p = a / m, q = b / m, r = c / m, z = d / m, s = p * p, t = q * q, u = s + t, w = r * r - ((u - s) - t), v = u + w, y = z * z - ((v - u) - w); return Math.sqrt(v + y) * m
}
