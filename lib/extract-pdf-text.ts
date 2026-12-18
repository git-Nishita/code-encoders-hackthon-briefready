import { inflateSync } from 'node:zlib'

function decodePdfLiteralString(raw: string): string {
  let out = ''
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch !== '\\') {
      out += ch
      continue
    }
    const next = raw[++i]
    if (next === undefined) break
    if (next === 'n') out += '\n'
    else if (next === 'r') out += '\r'
    else if (next === 't') out += '\t'
    else if (next === 'b') out += '\b'
    else if (next === 'f') out += '\f'
    else if (next === '(' || next === ')' || next === '\\') out += next
    else if (next === '\r') {
      if (raw[i + 1] === '\n') i++
    } else if (next === '\n') {
      // Escaped newline in PDF string literal is ignored
    } else if (/[0-7]/.test(next)) {
      let oct = next
      if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) oct += raw[++i]
      if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1])) oct += raw[++i]
      out += String.fromCharCode(parseInt(oct, 8))
    } else {
      out += next
    }
  }
  return out
}

function decodeHexBytes(hex: string): Buffer {
  const clean = hex.replace(/\s+/g, '')
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean
  return Buffer.from(padded, 'hex')
}

function decodePdfHexString(hex: string, cmap?: Map<string, string>): string {
  const clean = hex.replace(/\s+/g, '').toUpperCase()
  if (!clean) return ''

  if (cmap && cmap.size > 0) {
    // Try 4-hex-digit (2-byte CID) then 2-hex-digit lookups
    let mapped = ''
    let matchedAll = true
    if (clean.length % 4 === 0) {
      for (let i = 0; i < clean.length; i += 4) {
        const val = cmap.get(clean.slice(i, i + 4))
        if (val !== undefined) mapped += val
        else {
          matchedAll = false
          break
        }
      }
      if (matchedAll && mapped) return mapped
    }
    mapped = ''
    matchedAll = true
    if (clean.length % 2 === 0) {
      for (let i = 0; i < clean.length; i += 2) {
        const val = cmap.get(clean.slice(i, i + 2))
        if (val !== undefined) mapped += val
        else {
          matchedAll = false
          break
        }
      }
      if (matchedAll && mapped) return mapped
    }
  }

  const buf = decodeHexBytes(clean)
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    let out = ''
    for (let i = 2; i + 1 < buf.length; i += 2) {
      out += String.fromCharCode((buf[i] << 8) | buf[i + 1])
    }
    return out
  }
  return buf.toString('latin1')
}

function hexToUtf16(hex: string): string {
  const buf = decodeHexBytes(hex)
  if (buf.length >= 2 && buf.length % 2 === 0) {
    let out = ''
    for (let i = 0; i < buf.length; i += 2) {
      const code = (buf[i] << 8) | buf[i + 1]
      if (code > 0) out += String.fromCharCode(code)
    }
    return out
  }
  return buf.toString('utf8')
}

function parseToUnicodeCMap(streamText: string, cmap: Map<string, string>) {
  if (!streamText.includes('beginbfchar') && !streamText.includes('beginbfrange')) return

  const bfcharBlocks = streamText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)
  for (const block of bfcharBlocks) {
    const pairs = block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)
    for (const [, src, dst] of pairs) {
      cmap.set(src.toUpperCase(), hexToUtf16(dst))
    }
  }

  const bfrangeBlocks = streamText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)
  for (const block of bfrangeBlocks) {
    const lines = block[1].split(/\r?\n/)
    for (const line of lines) {
      const m = line.match(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/)
      if (!m) continue
      const start = parseInt(m[1], 16)
      const end = parseInt(m[2], 16)
      const dstStart = parseInt(m[3], 16)
      const hexLen = m[1].length
      if (end - start > 512) continue
      for (let code = start; code <= end; code++) {
        const key = code.toString(16).toUpperCase().padStart(hexLen, '0')
        cmap.set(key, String.fromCharCode(dstStart + (code - start)))
      }
    }
  }
}

function extractTextFromContentStream(content: string, cmap: Map<string, string>): string[] {
  const lines: string[] = []
  const btBlocks = content.matchAll(/BT\b([\s\S]*?)\bET/g)

  for (const [, block] of btBlocks) {
    let currentLine = ''
    let i = 0
    while (i < block.length) {
      const ch = block[i]
      if (ch === '(') {
        let depth = 1
        let raw = ''
        i++
        while (i < block.length && depth > 0) {
          const c = block[i]
          if (c === '\\') {
            raw += c
            if (i + 1 < block.length) raw += block[++i]
          } else if (c === '(') {
            depth++
            raw += c
          } else if (c === ')') {
            depth--
            if (depth > 0) raw += c
          } else {
            raw += c
          }
          i++
        }
        currentLine += decodePdfLiteralString(raw)
        continue
      }
      if (ch === '<' && block[i + 1] !== '<') {
        const end = block.indexOf('>', i + 1)
        if (end !== -1) {
          currentLine += decodePdfHexString(block.slice(i + 1, end), cmap)
          i = end + 1
          continue
        }
      }
      if (ch === '[') {
        // TJ array: strings interspersed with kerning numbers
        let arrEnd = i + 1
        let inParen = false
        while (arrEnd < block.length) {
          if (block[arrEnd] === '\\') {
            arrEnd += 2
            continue
          }
          if (block[arrEnd] === '(') inParen = true
          else if (block[arrEnd] === ')') inParen = false
          else if (!inParen && block[arrEnd] === ']') break
          arrEnd++
        }
        const inner = block.slice(i + 1, arrEnd)
        let j = 0
        while (j < inner.length) {
          if (inner[j] === '(') {
            let depth = 1
            let raw = ''
            j++
            while (j < inner.length && depth > 0) {
              const c = inner[j]
              if (c === '\\') {
                raw += c
                if (j + 1 < inner.length) raw += inner[++j]
              } else if (c === '(') {
                depth++
                raw += c
              } else if (c === ')') {
                depth--
                if (depth > 0) raw += c
              } else {
                raw += c
              }
              j++
            }
            currentLine += decodePdfLiteralString(raw)
          } else if (inner[j] === '<') {
            const end = inner.indexOf('>', j + 1)
            if (end !== -1) {
              currentLine += decodePdfHexString(inner.slice(j + 1, end), cmap)
              j = end + 1
            } else {
              j++
            }
          } else if (inner[j] === '-' && /\d/.test(inner[j + 1] ?? '')) {
            const numMatch = inner.slice(j).match(/^-\d+(?:\.\d+)?/)
            if (numMatch) {
              const kern = parseFloat(numMatch[0])
              if (kern <= -140 && currentLine && !currentLine.endsWith(' ')) currentLine += ' '
              j += numMatch[0].length
            } else {
              j++
            }
          } else {
            j++
          }
        }
        i = arrEnd + 1
        continue
      }
      if (ch === 'T' && (block[i + 1] === 'd' || block[i + 1] === 'D' || block[i + 1] === '*')) {
        if (currentLine.trim()) {
          lines.push(currentLine.trim())
          currentLine = ''
        }
        i += 2
        continue
      }
      i++
    }
    if (currentLine.trim()) lines.push(currentLine.trim())
  }

  return lines
}

function collectPdfStreams(pdfBuffer: Buffer): string[] {
  const raw = pdfBuffer.toString('latin1')
  const streams: string[] = []
  let pos = 0

  while (pos < raw.length) {
    const streamIdx = raw.indexOf('stream', pos)
    if (streamIdx === -1) break
    // Ensure 'stream' is preceded by whitespace or '>>'
    const prev = raw[streamIdx - 1] ?? ''
    if (!/[\s>]/.test(prev)) {
      pos = streamIdx + 6
      continue
    }

    let dataStart = streamIdx + 6
    if (raw[dataStart] === '\r' && raw[dataStart + 1] === '\n') dataStart += 2
    else if (raw[dataStart] === '\n' || raw[dataStart] === '\r') dataStart += 1
    else {
      pos = streamIdx + 6
      continue
    }

    const endIdx = raw.indexOf('endstream', dataStart)
    if (endIdx === -1) break

    const headerSlice = raw.slice(Math.max(0, streamIdx - 350), streamIdx)
    const isFlate = /\/FlateDecode\b/.test(headerSlice)
    const chunk = pdfBuffer.subarray(dataStart, endIdx)

    if (isFlate) {
      try {
        const inflated = inflateSync(chunk)
        streams.push(inflated.toString('latin1'))
      } catch {
        // Skip malformed or encrypted compressed stream
      }
    } else {
      streams.push(chunk.toString('latin1'))
    }

    pos = endIdx + 9
  }

  return streams
}

/**
 * Extracts selectable text from a base64-encoded PDF buffer (supporting both
 * uncompressed and FlateDecode streams, literal/hex strings, and ToUnicode CMaps).
 */
export function extractPdfText(base64Data: string): string {
  try {
    const buf = Buffer.from(base64Data, 'base64')
    if (buf.length < 8 || !buf.subarray(0, 5).toString('ascii').startsWith('%PDF')) {
      return ''
    }

    const streams = collectPdfStreams(buf)
    const cmap = new Map<string, string>()
    for (const s of streams) {
      parseToUnicodeCMap(s, cmap)
    }

    const lines: string[] = []
    for (const s of streams) {
      if (s.includes('BT') && (s.includes('Tj') || s.includes('TJ'))) {
        lines.push(...extractTextFromContentStream(s, cmap))
      }
    }

    const joined = lines
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length > 0 && /[a-zA-Z0-9\u0900-\u097F]/.test(l))
      .join('\n')
      .trim()

    return joined
  } catch {
    return ''
  }
}
