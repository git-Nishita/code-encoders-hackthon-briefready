interface TesseractStatic {
  recognize: (image: string, langs?: string) => Promise<{ data?: { text?: string } }>
}

let tesseractPromise: Promise<TesseractStatic> | null = null

function loadTesseract(): Promise<TesseractStatic> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('OCR can only run in the browser.'))
  }
  const existing = (window as unknown as { Tesseract?: TesseractStatic }).Tesseract
  if (existing) return Promise.resolve(existing)
  if (tesseractPromise) return tesseractPromise

  tesseractPromise = new Promise<TesseractStatic>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'
    script.async = true
    const timer = window.setTimeout(() => {
      tesseractPromise = null
      reject(new Error('Timed out loading browser OCR engine.'))
    }, 15000)

    script.onload = () => {
      window.clearTimeout(timer)
      const api = (window as unknown as { Tesseract?: TesseractStatic }).Tesseract
      if (api) resolve(api)
      else {
        tesseractPromise = null
        reject(new Error('Browser OCR engine did not initialize.'))
      }
    }
    script.onerror = () => {
      window.clearTimeout(timer)
      tesseractPromise = null
      reject(new Error('Could not load browser OCR engine.'))
    }
    document.head.appendChild(script)
  })

  return tesseractPromise
}

export async function extractTextFromImageClient(mediaType: string, base64Data: string): Promise<string> {
  const Tesseract = await loadTesseract()
  const dataUrl = `data:${mediaType};base64,${base64Data}`
  const result = await Tesseract.recognize(dataUrl, 'eng')
  return result.data?.text?.trim() ?? ''
}
