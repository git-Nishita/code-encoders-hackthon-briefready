'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FileText, ImageIcon, Layers3, MessageSquareText, Mic, Paperclip, Palette, ShoppingBag, Sparkles, Square, X } from 'lucide-react'
import { SAMPLES } from '@/lib/samples'
import { cn } from '@/lib/utils'

export interface Attachment {
  name: string
  mediaType: string
  data: string
  size: number
}

interface SpeechRecognitionAlternativeLike {
  transcript: string
}

interface SpeechRecognitionResultLike {
  isFinal: boolean
  0: SpeechRecognitionAlternativeLike
}

interface SpeechRecognitionEventLike {
  resultIndex: number
  results: ArrayLike<SpeechRecognitionResultLike>
}

interface SpeechRecognitionLike {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechRecognitionEventLike) => void) | null
  onerror: ((event: { error?: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike

// Keep raw payload <= 3 MB (~4.1 MB base64 JSON) so serverless request limits (4.5 MB) never fail with 413
const MAX_BYTES = 3 * 1024 * 1024
const IMAGE_COMPRESS_THRESHOLD = 1.2 * 1024 * 1024
const MAX_IMAGE_DIM = 2000

const EXT_TO_MEDIA: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
  bmp: 'image/bmp',
  pdf: 'application/pdf',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  opus: 'audio/opus',
}

const SUPPORTED_MEDIA = /^(image\/(png|jpeg|webp|gif|heic|heif|bmp)|application\/pdf|audio\/(webm|ogg|mpeg|mp3|mp4|wav|x-wav|wave|x-m4a|m4a|aac|flac|opus))$/

const PREFERRED_AUDIO_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
]

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return ''
  return PREFERRED_AUDIO_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
}

function resolveMediaType(blob: Blob, name: string): string {
  let raw = (blob.type || '').split(';')[0].trim().toLowerCase()
  if (raw === 'image/jpg') raw = 'image/jpeg'
  if (raw === 'application/x-pdf') raw = 'application/pdf'
  if (raw && raw !== 'application/octet-stream') return raw

  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return EXT_TO_MEDIA[ext] ?? (raw || 'application/octet-stream')
}

async function compressImageIfNeeded(blob: Blob, mediaType: string): Promise<{ blob: Blob; mediaType: string }> {
  if (!mediaType.startsWith('image/') || mediaType === 'image/gif') {
    return { blob, mediaType }
  }
  const needsConvert = mediaType === 'image/bmp' || mediaType === 'image/heic' || mediaType === 'image/heif'
  if (blob.size <= IMAGE_COMPRESS_THRESHOLD && !needsConvert) {
    return { blob, mediaType }
  }

  try {
    const bitmapUrl = URL.createObjectURL(blob)
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Image decode failed'))
      el.src = bitmapUrl
    })
    URL.revokeObjectURL(bitmapUrl)

    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return { blob, mediaType }

    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)

    const targetType = 'image/jpeg'
    const compressed = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, targetType, 0.86))
    if (compressed && compressed.size > 0 && (compressed.size < blob.size || needsConvert)) {
      return { blob: compressed, mediaType: targetType }
    }
  } catch {
    // Fall back to original blob if browser canvas cannot decode HEIC etc.
  }
  return { blob, mediaType }
}

function readAsBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const str = typeof reader.result === 'string' ? reader.result : ''
      const comma = str.indexOf(',')
      resolve(comma >= 0 ? str.slice(comma + 1) : '')
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor
    webkitSpeechRecognition?: SpeechRecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

function describeMicError(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name: string }).name)
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      return 'Microphone permission was denied. Allow mic access in your browser address bar, or attach an audio file instead.'
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'No microphone was found on this device. Plug in a mic or attach an audio file instead.'
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Your microphone is busy in another app. Close the other app or attach an audio file instead.'
    }
    if (name === 'SecurityError') {
      return 'Voice recording requires HTTPS or localhost.'
    }
  }
  return 'Could not start voice recording. You can attach an audio file instead.'
}

export function IntakePanel({
  text,
  onTextChange,
  attachment,
  onAttachmentChange,
  onSubmit,
  loading,
  loadingStage,
  error,
}: {
  text: string
  onTextChange: (v: string) => void
  attachment: Attachment | null
  onAttachmentChange: (a: Attachment | null) => void
  onSubmit: () => void
  loading: boolean
  loadingStage: number
  error: string | null
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const timerRef = useRef<number | null>(null)
  const baseTextRef = useRef('')
  const finalTranscriptRef = useRef('')
  const textChangeRef = useRef(onTextChange)
  textChangeRef.current = onTextChange

  const [recording, setRecording] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [interimTranscript, setInterimTranscript] = useState('')
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'en-US' | 'hi-IN'>('en-IN')
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [activeSample, setActiveSample] = useState<string | null>(null)

  useEffect(() => {
    if (!attachment) {
      setAudioPreviewUrl(null)
      setImagePreviewUrl(null)
      return
    }
    if (attachment.mediaType.startsWith('image/')) {
      setAudioPreviewUrl(null)
      setImagePreviewUrl(`data:${attachment.mediaType};base64,${attachment.data}`)
      return
    }
    setImagePreviewUrl(null)
    if (!attachment.mediaType.startsWith('audio/')) {
      setAudioPreviewUrl(null)
      return
    }
    try {
      const binary = atob(attachment.data)
      const bytes = new Uint8Array(binary.length)
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
      const blob = new Blob([bytes], { type: attachment.mediaType })
      const url = URL.createObjectURL(blob)
      setAudioPreviewUrl(url)
      return () => URL.revokeObjectURL(url)
    } catch {
      setAudioPreviewUrl(null)
    }
  }, [attachment])

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      try {
        recognitionRef.current?.abort()
      } catch {
        // Ignore cleanup errors
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop()
        } catch {
          // Ignore cleanup errors
        }
      }
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  function stopVoiceHelpers() {
    if (timerRef.current) {
      window.clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop()
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null
    }
    setInterimTranscript('')
  }

  async function attachBlob(rawBlob: Blob, name: string) {
    if (rawBlob.size === 0) {
      setLocalError('That file appears empty. Please try another file or record again.')
      return
    }
    const resolvedType = resolveMediaType(rawBlob, name)
    if (!SUPPORTED_MEDIA.test(resolvedType)) {
      setLocalError(`Unsupported file type (${resolvedType}). Attach a PNG, JPEG, WebP, GIF, PDF, or audio file.`)
      return
    }

    const { blob, mediaType } = await compressImageIfNeeded(rawBlob, resolvedType)
    if (blob.size > MAX_BYTES) {
      setLocalError('That file is over 3 MB. Try a smaller PDF, a cropped screenshot, or a shorter voice note.')
      return
    }

    const data = await readAsBase64(blob)
    if (!data) {
      setLocalError('Could not read the attached file. Please try again.')
      return
    }
    setLocalError(null)
    onAttachmentChange({ name, mediaType, data, size: blob.size })
  }

  async function toggleRecording() {
    if (recording) {
      stopVoiceHelpers()
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop()
      } else {
        streamRef.current?.getTracks().forEach((t) => t.stop())
        setRecording(false)
      }
      return
    }

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setLocalError('Voice recording requires HTTPS or localhost. You can attach an audio file instead.')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setLocalError('Your browser does not support voice recording. You can attach an audio file instead.')
      return
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      streamRef.current = stream

      const preferredMime = pickRecorderMimeType()
      const recorder = preferredMime ? new MediaRecorder(stream, { mimeType: preferredMime }) : new MediaRecorder(stream)
      const chunks: Blob[] = []

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data)
      }
      recorder.onerror = () => {
        stopVoiceHelpers()
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        setLocalError('Recording stopped unexpectedly. Please try again or attach an audio file.')
      }
      recorder.onstop = () => {
        stopVoiceHelpers()
        stream.getTracks().forEach((t) => t.stop())
        streamRef.current = null
        recorderRef.current = null
        setRecording(false)

        const rawMime = recorder.mimeType || preferredMime || 'audio/webm'
        const cleanMime = rawMime.split(';')[0].trim() || 'audio/webm'
        const blob = new Blob(chunks, { type: cleanMime })
        void attachBlob(blob, 'Voice note')
      }

      const audioTrack = stream.getAudioTracks()[0]
      if (audioTrack) {
        audioTrack.onended = () => {
          if (recorder.state !== 'inactive') recorder.stop()
        }
      }

      baseTextRef.current = text.trim()
      finalTranscriptRef.current = ''
      setElapsedSec(0)
      setInterimTranscript('')

      const SpeechCtor = getSpeechRecognitionCtor()
      if (SpeechCtor) {
        try {
          const recognition = new SpeechCtor()
          recognition.continuous = true
          recognition.interimResults = true
          recognition.lang = voiceLang
          recognition.onresult = (event) => {
            let interim = ''
            for (let i = event.resultIndex; i < event.results.length; i++) {
              const res = event.results[i]
              const spoken = res[0]?.transcript ?? ''
              if (res.isFinal) {
                finalTranscriptRef.current = [finalTranscriptRef.current, spoken.trim()].filter(Boolean).join(' ')
              } else {
                interim += spoken
              }
            }
            setInterimTranscript(interim.trim())
            if (finalTranscriptRef.current) {
              const combined = [baseTextRef.current, finalTranscriptRef.current].filter(Boolean).join('\n\n')
              textChangeRef.current(combined)
              setActiveSample(null)
            }
          }
          recognition.onerror = () => {
            // Do not interrupt audio recording if SpeechRecognition fails or is offline
          }
          recognition.start()
          recognitionRef.current = recognition
        } catch {
          recognitionRef.current = null
        }
      }

      recorderRef.current = recorder
      recorder.start(250)
      timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 1), 1000)
      setRecording(true)
      setLocalError(null)
    } catch (err) {
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      setRecording(false)
      setLocalError(describeMicError(err))
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const items = e.clipboardData?.items
    if (!items) return
    for (const item of Array.from(items)) {
      if (item.kind === 'file') {
        const file = item.getAsFile()
        if (file) {
          e.preventDefault()
          void attachBlob(file, file.name || 'Pasted screenshot.png')
          return
        }
      }
    }
  }

  const canSubmit = (text.trim().length > 0 || attachment) && !loading && !recording
  const hasContent = text.trim().length > 0 || Boolean(attachment)
  const AttachIcon = attachment?.mediaType.startsWith('image') ? ImageIcon : attachment?.mediaType.startsWith('audio') ? Mic : FileText
  const shownError = localError ?? error
  const stages = [
    'Scanning exact client wording...',
    'Flagging vague adjectives & assumptions...',
    'Auditing missing scope & drafting client questions...',
  ]
  const sampleIcons = [Layers3, ShoppingBag, Palette, MessageSquareText]

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        const f = e.dataTransfer?.files?.[0]
        if (f) void attachBlob(f, f.name)
      }}
      className={cn(
        'intake-surface group/intake relative flex flex-col gap-5 rounded-3xl border border-white/10 bg-card p-5 shadow-[0_1px_2px_rgba(40,30,20,0.04)] transition-all duration-200 focus-within:border-accent/45 focus-within:shadow-[0_0_32px_rgba(217,138,108,0.13)] md:p-7',
        dragging && 'border-accent ring-2 ring-accent/35',
      )}
    >
      <div>
        <label htmlFor="request" className="sr-only">
          Client request
        </label>
        <textarea
          id="request"
          value={text}
          onPaste={handlePaste}
          onChange={(e) => {
            onTextChange(e.target.value)
            setActiveSample(null)
          }}
          maxLength={12000}
          placeholder="Paste the client's message or screenshot here (Ctrl+V) — typos, emojis, Hinglish chats and all."
          className="intake-message min-h-56 w-full resize-y rounded-2xl border border-input bg-background/60 p-4 text-[15px] leading-relaxed outline-none transition-all duration-200 placeholder:text-muted-foreground focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/20"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>Or attach:</span>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.heic,.heif,application/pdf,.pdf,audio/*"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void attachBlob(f, f.name)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="intake-action inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/35 hover:bg-secondary"
          >
            <Paperclip className="size-3.5" aria-hidden />
            Screenshot, PDF or audio
          </button>
          <button
            type="button"
            onClick={() => void toggleRecording()}
            aria-pressed={recording}
            className={cn(
              'intake-action inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 transition-all duration-200',
              recording ? 'border-risk/40 bg-risk/10 text-risk' : 'border-border bg-card text-foreground hover:bg-secondary',
            )}
          >
            {recording ? <Square className="size-3.5 fill-current" aria-hidden /> : <Mic className="size-3.5" aria-hidden />}
            {recording ? `Stop recording (${formatDuration(elapsedSec)})` : 'Record voice note'}
          </button>
          <label className="sr-only" htmlFor="voice-lang">
            Voice note language
          </label>
          <select
            id="voice-lang"
            value={voiceLang}
            disabled={recording}
            onChange={(e) => setVoiceLang(e.target.value as 'en-IN' | 'en-US' | 'hi-IN')}
            title="Voice transcription language"
            className="rounded-full border border-border bg-card px-2.5 py-1.5 text-xs text-foreground outline-none hover:bg-secondary disabled:opacity-50"
          >
            <option value="en-IN">EN / Hinglish</option>
            <option value="en-US">English (US)</option>
            <option value="hi-IN">Hindi</option>
          </select>
        </div>

        {recording && (
          <div role="status" aria-live="polite" className="mt-3 flex flex-col gap-1 rounded-xl border border-risk/30 bg-risk/5 px-3 py-2.5 text-sm">
            <div className="flex items-center gap-2 font-medium text-risk">
              <span className="size-2 animate-pulse rounded-full bg-risk" aria-hidden />
              Recording voice note · {formatDuration(elapsedSec)}
            </div>
            <p className="text-xs text-muted-foreground">
              {interimTranscript ? `Live transcript: "${interimTranscript}"` : 'Speak clearly — click Stop recording when finished.'}
            </p>
          </div>
        )}

        {attachment && (
          <div className="mt-3 flex flex-col gap-2 rounded-xl border border-border bg-secondary/60 px-3 py-2 text-sm">
            <div className="flex items-center gap-3">
              {imagePreviewUrl ? (
                <img src={imagePreviewUrl} alt={attachment.name} className="size-10 shrink-0 rounded-lg border border-border object-cover" />
              ) : (
                <AttachIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              )}
              <span className="min-w-0 flex-1 truncate">
                {attachment.name} <span className="text-muted-foreground">· {Math.max(1, Math.round(attachment.size / 1024))} KB</span>
              </span>
              <button
                type="button"
                onClick={() => onAttachmentChange(null)}
                className="rounded-full p-1 text-muted-foreground transition-all duration-200 hover:bg-card hover:text-foreground"
                aria-label="Remove attachment"
              >
                <X className="size-4" />
              </button>
            </div>
            {audioPreviewUrl && (
              <audio controls src={audioPreviewUrl} className="h-8 w-full" aria-label="Recorded voice note playback" />
            )}
          </div>
        )}
      </div>

      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Or load a sample inquiry</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {SAMPLES.map((s, index) => {
            const SampleIcon = sampleIcons[index] ?? Sparkles
            return (
              <button
                key={s.label}
                type="button"
                aria-pressed={activeSample === s.label}
                onClick={() => {
                  onTextChange(s.text)
                  setActiveSample(s.label)
                }}
                className={cn(
                  'sample-chip group inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md',
                  activeSample === s.label
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-card text-foreground hover:bg-secondary',
                )}
              >
                <SampleIcon className="size-3.5 transition-transform duration-200 group-hover:rotate-[-8deg]" aria-hidden />
                {s.label}
                <ArrowRight className="size-3 opacity-50 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSubmit}
          className={cn(
            'hero-cta inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 font-bold transition-all duration-200 disabled:cursor-not-allowed',
            hasContent
              ? 'bg-[#D98A6C] text-[#14110F] shadow-[0_5px_18px_rgba(217,138,108,0.18)] hover:-translate-y-0.5 hover:bg-[#e59a7c] hover:shadow-[0_8px_24px_rgba(217,138,108,0.28)]'
              : 'bg-secondary text-muted-foreground',
          )}
        >
          {loading ? <span className="size-4 animate-pulse rounded-full border-2 border-[#14110F]/30 border-t-[#14110F]" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {loading ? 'Building your brief…' : 'Build the brief'}
          {!loading && <ArrowRight className="size-4" aria-hidden />}
        </button>
        {loading && (
          <div role="status" aria-live="polite" className="rounded-2xl border border-accent/20 bg-accent/5 px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-3 text-xs font-medium text-foreground">
              <span>{stages[loadingStage]}</span>
              <span className="text-muted-foreground">0{loadingStage + 1} / 03</span>
            </div>
            <div role="progressbar" aria-label="Brief analysis progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={[28, 64, 92][loadingStage]} className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-accent transition-all duration-700" style={{ width: `${[28, 64, 92][loadingStage]}%` }} />
            </div>
            <div className="mt-2 flex gap-1.5" aria-hidden>
              {stages.map((_, i) => (
                <span key={i} className={cn('h-1 flex-1 rounded-full transition-all duration-200', i <= loadingStage ? 'bg-accent' : 'bg-border')} />
              ))}
            </div>
          </div>
        )}
        <p className="text-center text-xs text-muted-foreground">Quotes are matched back to your text — nothing is invented.</p>
        {shownError && (
          <p role="alert" className="rounded-xl bg-risk/10 px-3 py-2 text-sm text-risk">
            {shownError}
          </p>
        )}
      </div>
    </div>
  )
}
