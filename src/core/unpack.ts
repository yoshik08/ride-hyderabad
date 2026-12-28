// The static build compresses public .bin files in place. The dev server
// serves a mixture of raw and already packed tiles. Browsers can also
// decode HTTP content-encoding before the bytes get here.
export async function unpackBin(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  const magic = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 2))
  if (magic[0] !== 0x1f || magic[1] !== 0x8b) return bytes
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(stream).arrayBuffer()
}
