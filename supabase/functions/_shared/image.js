import { need } from './rules.js'
export function imageInfo(bytes) {
  const b = bytes,
    v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const match = (at, s) => at >= 0 && [...s].every((c, i) => b[at + i] === c.charCodeAt(0))
  let type, width, height
  if (match(0, 'GIF87a') || match(0, 'GIF89a')) {
    need(b.length >= 14 && b.at(-1) === 0x3b, 'Incomplete GIF')
    type = 'image/gif'
    width = v.getUint16(6, true)
    height = v.getUint16(8, true)
  } else if (b[0] === 137 && match(1, 'PNG\r\n\x1a\n')) {
    need(b.length >= 45 && match(12, 'IHDR') && match(b.length - 8, 'IEND'), 'Incomplete PNG')
    type = 'image/png'
    width = v.getUint32(16)
    height = v.getUint32(20)
  } else if (b[0] === 255 && b[1] === 216 && b[2] === 255) {
    type = 'image/jpeg'
    need(b.at(-2) === 255 && b.at(-1) === 217, 'Incomplete JPEG')
    let i = 2
    while (i + 9 < b.length) {
      if (b[i++] !== 255) break
      while (b[i] === 255) i++
      const marker = b[i++]
      if (
        [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(
          marker,
        )
      ) {
        height = v.getUint16(i + 3)
        width = v.getUint16(i + 5)
        break
      }
      if (marker === 0xda) break
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
      const len = v.getUint16(i)
      if (len < 2) break
      i += len
    }
  } else if (match(0, 'RIFF') && match(8, 'WEBP')) {
    need(b.length >= 25 && v.getUint32(4, true) + 8 <= b.length, 'Incomplete WebP')
    type = 'image/webp'
    if (match(12, 'VP8X') && b.length >= 30) {
      width = 1 + b[24] + 256 * b[25] + 65536 * b[26]
      height = 1 + b[27] + 256 * b[28] + 65536 * b[29]
    } else if (match(12, 'VP8L') && b[20] === 47) {
      width = 1 + (b[21] | ((b[22] & 63) << 8))
      height = 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 15) << 10))
    } else if (
      match(12, 'VP8 ') &&
      b.length >= 30 &&
      b[23] === 157 &&
      b[24] === 1 &&
      b[25] === 42
    ) {
      width = v.getUint16(26, true) & 16383
      height = v.getUint16(28, true) & 16383
    }
  } else throw Error('Choose a JPEG, PNG, WebP or GIF image')
  need(
    width > 0 && height > 0 && width * height <= 40000000,
    'Invalid image dimensions or shared copy exceeds 40 megapixels',
  )
  return { type, width, height }
}
