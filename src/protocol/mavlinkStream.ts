import metadata from './mavlink-metadata.json'
const messages: Record<number, number[]> = metadata
export function mavlinkChecksum(bytes: number[], extra: number) {
  let crc = 0xffff
  for (const byte of [...bytes, extra]) {
    let tmp = byte ^ (crc & 0xff)
    tmp ^= (tmp << 4) & 0xff
    crc = ((crc >> 8) ^ (tmp << 8) ^ (tmp << 3) ^ (tmp >> 4)) & 0xffff
  }
  return crc
}
function frameLength(bytes: number[]) {
  const header = bytes[0] === 0xfd ? 10 : 6
  return bytes.length < header ? undefined : header + bytes[1] + 2 + (header === 10 && (bytes[2] & 1) ? 13 : 0)
}
function decode(bytes: number[]) {
  const v2 = bytes[0] === 0xfd
  const header = v2 ? 10 : 6
  if (v2 && (bytes[2] & ~1)) return
  const messageId = v2 ? bytes[7] | (bytes[8] << 8) | (bytes[9] << 16) : bytes[5]
  const meta = messages[messageId]
  if (!meta) return
  const [extra, min, max] = meta
  const len = bytes[1]
  if (!len || (!v2 && len !== min)) return
  const end = header + len
  if (mavlinkChecksum(bytes.slice(1, end), extra) !== (bytes[end] | (bytes[end + 1] << 8))) return
  const payload = bytes.slice(header, end)
  while (payload.length < max) payload.push(0)
  return { messageId, payload, systemId: bytes[v2 ? 5 : 3], componentId: bytes[v2 ? 6 : 4] }
}
export class MavlinkStreamDecoder {
  private buffer: number[] = []
  push(bytes: number[]) {
    this.buffer.push(...bytes)
    const frames: { messageId: number; payload: number[]; systemId: number; componentId: number }[] = []
    while (this.buffer.length) {
      const start = this.buffer.findIndex(byte => byte === 0xfe || byte === 0xfd)
      if (start < 0) { this.buffer = []; break }
      this.buffer.splice(0, start)
      const len = frameLength(this.buffer)
      if (len === undefined) break
      if (this.buffer.length < len) {
        const recovery = this.buffer.findIndex((byte, index) => {
          if (!index || (byte !== 0xfe && byte !== 0xfd)) return false
          const candidate = this.buffer.slice(index)
          const size = frameLength(candidate)
          return size !== undefined && candidate.length >= size && !!decode(candidate.slice(0, size))
        })
        if (recovery < 0) break
        this.buffer.splice(0, recovery)
        continue
      }
      const frame = decode(this.buffer.slice(0, len))
      this.buffer.splice(0, frame ? len : 1)
      if (frame) frames.push(frame)
    }
    return frames
  }
}
