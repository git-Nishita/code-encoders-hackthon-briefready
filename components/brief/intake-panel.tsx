'use client'

import { useRef, useState } from 'react'
import { ArrowRight, FileText, ImageIcon, Layers3, Mic, Paperclip, Palette, ShoppingBag, Sparkles, Square, X } from 'lucide-react'
import { SAMPLES } from '@/lib/samples'
import { cn } from '@/lib/utils'

export interface Attachment {
  name: string
  mediaType: string
  data: string
  size: number
}

const MAX_BYTES = 6 * 1024 * 1024

type SpeechResultEvent = {
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
}

type SpeechRecognitionLike = {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

function readAsBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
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
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const recordingRef = useRef(false)
  const recordingTextRef = useRef('')
  const transcriptRef = useRef('')
  const [recording, setRecording] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [activeSample, setActiveSample] = useState<string | null>(null)

  async function attachBlob(blob: Blob, name: string) {
    if (blob.size > MAX_BYTES) {
      setLocalError('That file is over 6 MB. Try a smaller screenshot or a shorter note.')
      return
    }
    if (blob.type && !/^(image\/(png|jpeg|webp|gif|heic)|application\/pdf|audio\/(webm|ogg|mpeg|mp4|wav|x-m4a|m4a|aac))(;.*)?$/i.test(blob.type)) {
      setLocalError(`This file type (${blob.type}) is not supported. Use an image, PDF, or audio file.`)
      return
    }
    setLocalError(null)
    try {
      onAttachmentChange({ name, mediaType: blob.type || 'application/octet-stream', data: await readAsBase64(blob), size: blob.size })
    } catch {
      setLocalError('This file could not be read in the browser. Try a different file.')
    }
  }

  async function toggleRecording() {
    if (recording) {
      recordingRef.current = false
      recognitionRef.current?.stop()
      recorderRef.current?.stop()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const options = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((type) => MediaRecorder.isTypeSupported(type))
      const recorder = new MediaRecorder(stream, options ? { mimeType: options } : undefined)
      const chunks: Blob[] = []
      recordingTextRef.current = text
      transcriptRef.current = ''
      recordingRef.current = true

      const speechWindow = window as Window & {
        SpeechRecognition?: SpeechRecognitionConstructor
        webkitSpeechRecognition?: SpeechRecognitionConstructor
      }
      const SpeechRecognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
      if (SpeechRecognition) {
        try {
          const recognition = new SpeechRecognition()
          recognition.continuous = true
          recognition.interimResults = true
          recognition.lang = navigator.language || 'en-US'
          recognition.onresult = (event) => {
            const finalParts: string[] = []
            const interimParts: string[] = []
            for (let i = 0; i < event.results.length; i++) {
              const result = event.results[i]
              const words = result?.[0]?.transcript?.trim()
              if (!words) continue
              ;(result.isFinal ? finalParts : interimParts).push(words)
            }
            const prefix = recordingTextRef.current.trimEnd()
            const available = Math.max(0, 12000 - prefix.length - (prefix ? 2 : 0))
            transcriptRef.current = [...finalParts, ...interimParts].join(' ').trim().slice(0, available)
            onTextChange([prefix, transcriptRef.current].filter(Boolean).join(prefix ? '\n\n' : ''))
          }
          recognition.onerror = () => {
            // Keep the audio recording running; the user can still submit it for server-side transcription.
          }
          recognition.start()
          recognitionRef.current = recognition
        } catch {
          recognitionRef.current = null
        }
      }

      recorder.ondataavailable = (e) => chunks.push(e.data)
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        // Give the recognizer time to deliver its final result after stop() is called.
        await new Promise((resolve) => window.setTimeout(resolve, 300))
        if (transcriptRef.current.trim()) {
          setLocalError(null)
          onAttachmentChange(null)
          return
        }
        const blob = new Blob(chunks, { type: recorder.mimeType.split(';')[0] || 'audio/webm' })
        await attachBlob(blob, 'Voice note')
      }
      recorderRef.current = recorder
      recorder.start()
      setRecording(true)
      setLocalError(null)
    } catch {
      recordingRef.current = false
      recognitionRef.current?.stop()
      recognitionRef.current = null
      setLocalError('Microphone access was blocked. You can attach an audio file instead.')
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
  const sampleIcons = [Layers3, ShoppingBag, Palette]

  return (
    <div className="intake-surface group/intake relative flex flex-col gap-5 rounded-3xl border border-white/10 bg-card p-5 shadow-[0_1px_2px_rgba(40,30,20,0.04)] transition-all duration-200 focus-within:border-accent/45 focus-within:shadow-[0_0_32px_rgba(217,138,108,0.13)] md:p-7">
      <div>
        <label htmlFor="request" className="sr-only">
          Client request
        </label>
        <textarea
          id="request"
          value={text}
          onChange={(e) => {
            onTextChange(e.target.value)
            if (!recordingRef.current) recordingTextRef.current = e.target.value
            setActiveSample(null)
          }}
          maxLength={12000}
          placeholder="Paste the client's message here — typos, emojis and all."
          className="intake-message min-h-56 w-full resize-y rounded-2xl border border-input bg-background/60 p-4 text-[15px] leading-relaxed outline-none transition-all duration-200 placeholder:text-muted-foreground focus-visible:border-accent/60 focus-visible:ring-2 focus-visible:ring-accent/20"
        />
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>Or attach:</span>
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf,audio/*"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) attachBlob(f, f.name)
              e.target.value = ''
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={loading || recording}
            className="intake-action inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-accent/35 hover:bg-secondary"
          >
            <Paperclip className="size-3.5" aria-hidden />
            Screenshot, PDF or audio
          </button>
          <button
            type="button"
            onClick={toggleRecording}
            disabled={loading}
            aria-pressed={recording}
            className={cn(
              'intake-action inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 transition-all duration-200',
              recording ? 'border-risk/40 bg-risk/10 text-risk' : 'border-border bg-card text-foreground hover:bg-secondary',
            )}
          >
            {recording ? <Square className="size-3.5 fill-current" aria-hidden /> : <Mic className="size-3.5" aria-hidden />}
            {recording ? 'Stop recording' : 'Record voice note'}
          </button>
        </div>
        {recording && <p className="mt-2 text-xs text-muted-foreground" role="status">Your words will appear here as you speak. Audio recording is kept as a fallback.</p>}
        {attachment && (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-border bg-secondary/60 px-3 py-2 text-sm">
            <AttachIcon className="size-4 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">
              {attachment.name} <span className="text-muted-foreground">· {(attachment.size / 1024).toFixed(0)} KB</span>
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
              {s.label}<ArrowRight className="size-3 opacity-50 transition-all duration-200 group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
            </button>
          )})}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSubmit}
          className={cn('hero-cta inline-flex h-12 items-center justify-center gap-2 rounded-full px-6 font-bold transition-all duration-200 disabled:cursor-not-allowed', hasContent ? 'bg-[#D98A6C] text-[#14110F] shadow-[0_5px_18px_rgba(217,138,108,0.18)] hover:-translate-y-0.5 hover:bg-[#e59a7c] hover:shadow-[0_8px_24px_rgba(217,138,108,0.28)]' : 'bg-secondary text-muted-foreground')}
        >
          {loading ? <span className="size-4 animate-pulse rounded-full border-2 border-[#14110F]/30 border-t-[#14110F]" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {loading ? 'Building your brief…' : 'Build the brief'}
          {!loading && <ArrowRight className="size-4" aria-hidden />}
        </button>
        {loading && (
          <div role="status" aria-live="polite" className="rounded-2xl border border-accent/20 bg-accent/5 px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-3 text-xs font-medium text-foreground">
              <span>{stages[loadingStage]}</span><span className="text-muted-foreground">0{loadingStage + 1} / 03</span>
            </div>
            <div role="progressbar" aria-label="Brief analysis progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={[28, 64, 92][loadingStage]} className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-accent transition-all duration-700" style={{ width: `${[28, 64, 92][loadingStage]}%` }} />
            </div>
            <div className="mt-2 flex gap-1.5" aria-hidden>
              {stages.map((_, i) => <span key={i} className={cn('h-1 flex-1 rounded-full transition-all duration-200', i <= loadingStage ? 'bg-accent' : 'bg-border')} />)}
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
