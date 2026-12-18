import type { ApprovalRecord } from './brief-types'

const STORAGE_KEY = 'briefready-approvals-v1'

export function generateApprovalId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  let code = ''
  for (let i = 0; i < 6; i++) code += chars[bytes[i] % chars.length]
  return `BR-${code}`
}

export function loadLocalApprovals(): ApprovalRecord[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveLocalApproval(record: ApprovalRecord): void {
  if (typeof window === 'undefined') return
  try {
    const existing = loadLocalApprovals().filter((r) => r.id !== record.id)
    localStorage.setItem(STORAGE_KEY, JSON.stringify([record, ...existing].slice(0, 100)))
  } catch {
    // Ignore storage quota errors
  }
}

export async function persistApproval(record: ApprovalRecord): Promise<void> {
  saveLocalApproval(record)
  try {
    await fetch('/api/approvals', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(record),
    })
  } catch {
    // Local storage already saved the record
  }
}

export async function lookupApprovals(query: string): Promise<ApprovalRecord[]> {
  const q = query.trim().toLowerCase()
  const local = loadLocalApprovals()
  let remote: ApprovalRecord[] = []

  try {
    const res = await fetch(`/api/approvals?q=${encodeURIComponent(query.trim())}`)
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data.records)) remote = data.records
    }
  } catch {
    // Use local records if network fails
  }

  const byId = new Map<string, ApprovalRecord>()
  for (const r of [...remote, ...local]) {
    if (r?.id) byId.set(r.id, r)
  }

  const all = Array.from(byId.values()).sort(
    (a, b) => new Date(b.approvedAt).getTime() - new Date(a.approvedAt).getTime(),
  )

  if (!q) return all
  return all.filter(
    (r) =>
      r.id.toLowerCase().includes(q) ||
      r.briefTitle.toLowerCase().includes(q) ||
      r.clientName.toLowerCase().includes(q) ||
      r.studio.toLowerCase().includes(q),
  )
}
