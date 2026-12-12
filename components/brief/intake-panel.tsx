'use client'

import { useRef, useState } from 'react'
import { ArrowRight, FileText, ImageIcon, Loader2, Mic, Paperclip, Sparkles, Square, X } from 'lucide-react'
import { SAMPLES } from '@/lib/samples'
import { cn } from '@/lib/utils'

export interface Attachment {
  name: string
  mediaType: string
  data: string
  size: number
}

const MAX_BYTES = 6 * 1024 * 1024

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
  error,
}: {
  text: string
  onTextChange: (v: string) => void
  attachment: Attachment | null
  onAttachmentChange: (a: Attachment | null) => void
  onSubmit: () => void
  loading: boolean
  error: string | null
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const [recording, setRecording] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [activeSample, setActiveSample] = useState<string | null>(null)

  async function attachBlob(blob: Blob, name: string) {
    if (blob.size > MAX_BYTES) {
      setLocalError('That file is over 6 MB. Try a smaller screenshot or a shorter note.')
      return
    }
    setLocalError(null)
    onAttachmentChange({ name, mediaType: blob.type || 'application/octet-stream', data: await readAsBase64(blob), size: blob.size })
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop()
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => chunks.push(e.data)
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        setRecording(false)
        const blob = new Blob(chunks, { type: recorder.mimeType.split(';')[0] || 'audio/webm' })
        attachBlob(blob, 'Voice note')
      }
      recorderRef.current = recorder
      recorder.start()
      setRecording(true)
      setLocalError(null)
    } catch {
      setLocalError('Microphone access was blocked. You can attach an audio file instead.')
    }
  }

  const canSubmit = (text.trim().length > 0 || attachment) && !loading && !recording
  const AttachIcon = attachment?.mediaType.startsWith('image') ? ImageIcon : attachment?.mediaType.startsWith('audio') ? Mic : FileText
  const shownError = localError ?? error

  return (
    <div className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-5 shadow-[0_1px_2px_rgba(40,30,20,0.04)] md:p-7">
      <div>
        <label htmlFor="request" className="sr-only">
          Client request
        </label>
        <textarea
          id="request"
          value={text}
          onChange={(e) => {
            onTextChange(e.target.value)
            setActiveSample(null)
          }}
          maxLength={12000}
          placeholder="Paste the client's message here — typos, emojis and all."
          className="min-h-56 w-full resize-y rounded-2xl border border-input bg-background/60 p-4 text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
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
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-foreground transition-colors hover:bg-secondary"
          >
            <Paperclip className="size-3.5" aria-hidden />
            Screenshot, PDF or audio
          </button>
          <button
            type="button"
            onClick={toggleRecording}
            aria-pressed={recording}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 transition-colors',
              recording ? 'border-risk/40 bg-risk/10 text-risk' : 'border-border bg-card text-foreground hover:bg-secondary',
            )}
          >
            {recording ? <Square className="size-3.5 fill-current" aria-hidden /> : <Mic className="size-3.5" aria-hidden />}
            {recording ? 'Stop recording' : 'Record voice note'}
          </button>
        </div>
        {attachment && (
          <div className="mt-3 flex items-center gap-3 rounded-xl border border-border bg-secondary/60 px-3 py-2 text-sm">
            <AttachIcon className="size-4 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1 truncate">
              {attachment.name} <span className="text-muted-foreground">· {(attachment.size / 1024).toFixed(0)} KB</span>
            </span>
            <button
              type="button"
              onClick={() => onAttachmentChange(null)}
              className="rounded-full p-1 text-muted-foreground hover:bg-card hover:text-foreground"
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
          {SAMPLES.map((s) => (
            <button
              key={s.label}
              type="button"
              aria-pressed={activeSample === s.label}
              onClick={() => {
                onTextChange(s.text)
                setActiveSample(s.label)
              }}
              className={cn(
                'rounded-full border px-4 py-2 text-sm transition-colors',
                activeSample === s.label
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-secondary',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onSubmit}
          disabled={!canSubmit}
          className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-6 font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {loading ? 'Reading every word…' : 'Build the brief'}
          {!loading && <ArrowRight className="size-4" aria-hidden />}
        </button>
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
