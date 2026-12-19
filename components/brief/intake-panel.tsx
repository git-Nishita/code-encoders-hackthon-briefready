'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowRight, FileText, ImageIcon, Layers3, MessageCircle, Mic, Paperclip, Palette, ShoppingBag, Sparkles, Square, X } from 'lucide-react'
import { SAMPLES } from '@/lib/samples'
import { cn } from '@/lib/utils'

export interface Attachment {
  name: string
  mediaType: string
  data: string
  size: number
}

const MAX_BYTES = 5 * 1024 * 1024
const PLACEHOLDERS = [
  "Paste the client's message here — typos, emojis and all.",
  "Hey, can you make the site feel more premium? Need it before launch if possible...",
  'Bhaiya ek clean website chahiye next week tak, logo baad mein bhejunga 🙏',
]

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
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '')
      const separator = dataUrl.indexOf(',')
      if (separator < 0) return reject(new Error('Invalid file data'))
      resolve(dataUrl.slice(separator + 1))
    }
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
  onRetry,
  onStartFresh,
}: {
  text: string
  onTextChange: (v: string) => void
  attachment: Attachment | null
  onAttachmentChange: (a: Attachment | null) => void
  onSubmit: () => void
  loading: boolean
  loadingStage: number
  error: string | null
  onRetry: () => void
  onStartFresh: () => void
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const recordingRef = useRef(false)
  const recordingTextRef = useRef('')
  const transcriptRef = useRef('')
  const speechFailedRef = useRef(false)
  const speechStopPromiseRef = useRef<Promise<void> | null>(null)
  const placeholderPausedRef = useRef(false)
  const [recording, setRecording] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [activeSample, setActiveSample] = useState<string | null>(null)
  const [placeholderIndex, setPlaceholderIndex] = useState(0)
  const [placeholderFading, setPlaceholderFading] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [speechLanguage, setSpeechLanguage] = useState<'en' | 'hi'>('en')

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (placeholderPausedRef.current) return
      setPlaceholderFading(true)
      window.setTimeout(() => {
        if (placeholderPausedRef.current) return
        setPlaceholderIndex((current) => (current + 1) % PLACEHOLDERS.length)
        setPlaceholderFading(false)
      }, 220)
    }, 3500)
    return () => window.clearInterval(timer)
  }, [])

  async function attachBlob(blob: Blob, name: string) {
    if (blob.size > MAX_BYTES) {
      setLocalError('That file is over 5 MB. Try a smaller screenshot or a shorter note.')
      return
    }
    const extension = name.toLowerCase().split('.').pop() ?? ''
    const extensionTypes: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', pdf: 'application/pdf', webm: 'audio/webm', ogg: 'audio/ogg', mp3: 'audio/mpeg', mp4: 'audio/mp4', m4a: 'audio/mp4', wav: 'audio/wav', aac: 'audio/aac' }
    const mediaType = blob.type || extensionTypes[extension] || 'application/octet-stream'
    if (!/^(image\/(png|jpeg|webp|gif|heic)|application\/pdf|audio\/(webm|ogg|mpeg|mp4|wav|x-m4a|m4a|aac))(;.*)?$/i.test(mediaType)) {
      setLocalError(`This file type (${mediaType}) is not supported. Use PNG, JPEG, WebP, GIF, HEIC, PDF, WebM, Ogg, MP3, MP4/M4A, WAV, or AAC.`)
      return
    }
    setLocalError(null)
    try {
      onAttachmentChange({ name, mediaType, data: await readAsBase64(blob), size: blob.size })
    } catch {
      setLocalError('This file could not be read in the browser. Try a different file.')
    }
  }

  async function toggleRecording() {
    if (recording) {
      recordingRef.current = false
      const recognition = recognitionRef.current
      if (recognition) {
        speechStopPromiseRef.current = new Promise((resolve) => {
          let settled = false
          const finish = () => {
            if (settled) return
            settled = true
            resolve()
          }
          recognition.onend = finish
          window.setTimeout(finish, 1500)
          try {
            recognition.stop()
          } catch {
            finish()
          }
        })
      }
      recorderRef.current?.stop()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const options = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((type) => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type))
      const recorder = new MediaRecorder(stream, options ? { mimeType: options } : undefined)
      const chunks: Blob[] = []
      recordingTextRef.current = text
      transcriptRef.current = ''
      speechFailedRef.current = false
      speechStopPromiseRef.current = null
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
          recognition.lang = speechLanguage === 'hi' ? 'hi-IN' : 'en-IN'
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
            speechFailedRef.current = true
            // Keep recording audio so it can still be submitted for server-side transcription.
          }
          recognition.onend = () => {
            if (!recordingRef.current || speechFailedRef.current) return
            try {
              recognition.start()
            } catch {
              speechFailedRef.current = true
            }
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
        await speechStopPromiseRef.current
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

  const shortInput = text.trim().length > 0 && text.trim().length < 15 && !attachment
  const canSubmit = (text.trim().length > 0 || attachment) && !shortInput && !loading && !recording
  const hasContent = text.trim().length > 0 || Boolean(attachment)
  const AttachIcon = attachment?.mediaType.startsWith('image') ? ImageIcon : attachment?.mediaType.startsWith('audio') ? Mic : FileText
  const shownError = localError ?? error
  const stages = [
    'Analyzing inquiry...',
    'Structuring deliverables...',
    'Finalizing brief...',
  ]
  const sampleIcons = [Layers3, ShoppingBag, Palette, MessageCircle]

  return (
    <div className="intake-surface group/intake relative flex flex-col gap-5 rounded-3xl border border-white/10 bg-card p-5 shadow-[0_1px_2px_rgba(40,30,20,0.04)] transition-all duration-200 focus-within:border-emerald-500/40 md:p-7">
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
            if (localError) setLocalError(null)
            placeholderPausedRef.current = true
          }}
          maxLength={12000}
          onFocus={() => { placeholderPausedRef.current = true; setPlaceholderFading(false) }}
          placeholder={PLACEHOLDERS[placeholderIndex]}
          className={cn('intake-message min-h-56 w-full resize-y rounded-2xl border border-input bg-background/60 p-4 text-[15px] leading-relaxed outline-none transition-all duration-200 placeholder:text-muted-foreground focus-visible:border-emerald-500/60 focus-visible:ring-4 focus-visible:ring-emerald-500/10', placeholderFading && 'placeholder-fading')}
        />
        {shortInput && <p role="status" className="mt-2 rounded-xl border border-unclear/30 bg-unclear/10 px-3 py-2 text-sm text-foreground">Add at least 15 characters so BriefReady can find real requirements, or pick a sample inquiry below.</p>}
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
          <div
            role="group"
            aria-label="Attachment dropzone"
            onDragOver={(event) => { event.preventDefault(); if (!loading && !recording) setDragOver(true) }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragOver(false) }}
            onDrop={(event) => {
              event.preventDefault()
              setDragOver(false)
              if (loading || recording) return
              const file = event.dataTransfer.files[0]
              if (file) attachBlob(file, file.name)
            }}
            className={cn('attachment-dropzone flex flex-wrap items-center gap-1.5 rounded-2xl border border-dashed p-1.5 transition-all duration-200', dragOver ? 'is-dragging border-emerald-500/60 bg-emerald-500/10 ring-4 ring-emerald-500/10' : 'border-border/70 bg-background/25')}
          >
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={loading || recording}
              className="intake-action inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-foreground transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-500/50 hover:bg-secondary"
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
                'intake-action inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 transition-all duration-200 hover:-translate-y-0.5',
                recording ? 'border-risk/40 bg-risk/10 text-risk' : 'border-border bg-card text-foreground hover:border-emerald-500/50 hover:bg-secondary',
              )}
            >
              {recording ? <Square className="size-3.5 fill-current" aria-hidden /> : <Mic className="size-3.5" aria-hidden />}
              {recording ? 'Stop recording' : 'Record voice note'}
            </button>
            <span className={cn('px-1 text-xs text-emerald-100/80 transition-opacity', dragOver ? 'opacity-100' : 'sr-only')}>Drop file to attach</span>
          </div>
          <span className="text-xs text-muted-foreground">Max 5 MB</span>
          {(text || attachment) && !loading && !recording && <button type="button" onClick={() => { setLocalError(null); onStartFresh() }} className="ml-auto rounded-full px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-secondary hover:text-foreground">Start fresh</button>}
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
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Try an instant demo:</p>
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
                'sample-chip group inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-500/45 hover:shadow-md',
                activeSample === s.label
                  ? 'border-primary bg-primary text-primary-foreground'
                  : s.label === 'Messy Hinglish chat'
                    ? 'sample-chip--hinglish border-amber-500/30 bg-amber-500/[0.06] text-foreground hover:border-amber-400/70 hover:bg-amber-500/10'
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
        <div className="flex items-center gap-2.5">
          <label className="sr-only" htmlFor="speech-language">Voice note language</label>
          <select
            id="speech-language"
            value={speechLanguage}
            onChange={(event) => setSpeechLanguage(event.target.value as 'en' | 'hi')}
            disabled={loading || recording}
            className="h-12 min-w-32 rounded-full border border-border bg-secondary/70 px-4 text-sm font-medium text-foreground outline-none transition-all focus-visible:border-emerald-500/60 focus-visible:ring-4 focus-visible:ring-emerald-500/10 disabled:opacity-60"
          >
            <option value="en">EN</option>
            <option value="hi">Hinglish</option>
          </select>
        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSubmit}
          className={cn('hero-cta inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-full px-6 font-bold transition-all duration-200 disabled:cursor-not-allowed', hasContent ? 'bg-emerald-500 text-[#07120e] shadow-[0_5px_22px_rgba(16,185,129,0.22)] hover:-translate-y-0.5 hover:bg-emerald-400 hover:shadow-[0_8px_28px_rgba(16,185,129,0.32)]' : 'border border-white/10 bg-[#292b29] text-[#8b928e]')}
        >
          {loading ? <span className="size-4 animate-pulse rounded-full border-2 border-[#07120e]/30 border-t-[#07120e]" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {loading ? 'Extracting brief…' : 'Extract Brief'}
          {!loading && <ArrowRight className="size-4" aria-hidden />}
        </button>
        </div>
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
          <div role="alert" className="flex flex-col gap-2 rounded-xl border border-risk/20 bg-risk/10 px-3 py-2 text-sm text-risk sm:flex-row sm:items-center sm:justify-between">
            <span>{shownError}</span>
            {!shortInput && !localError && <button type="button" disabled={loading} onClick={onRetry} className="w-fit rounded-full border border-risk/30 px-3 py-1 text-xs font-semibold hover:bg-risk/10 disabled:opacity-60">Retry</button>}
          </div>
        )}
      </div>
    </div>
  )
}
