import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { z } from 'zod'
import type { ApprovalRecord } from '@/lib/brief-types'

const approvalSchema = z.object({
  id: z.string().min(3).max(40),
  briefTitle: z.string().min(1).max(200),
  studio: z.string().max(120).default(''),
  email: z.string().max(200).default(''),
  clientName: z.string().min(1).max(150),
  status: z.enum(['approved', 'changes_requested']),
  note: z.string().max(2000).optional(),
  approvedAt: z.string().min(1).max(80),
  deliverablesCount: z.number().int().min(0).max(500),
  shareUrl: z.string().max(12000).optional(),
})

const memoryStore = new Map<string, ApprovalRecord>()

async function getStorePath(): Promise<string> {
  const localPath = path.join(process.cwd(), '.briefready-approvals.json')
  try {
    await fs.access(process.cwd(), fs.constants.W_OK)
    return localPath
  } catch {
    return path.join(os.tmpdir(), 'briefready-approvals.json')
  }
}

async function readRecords(): Promise<ApprovalRecord[]> {
  try {
    const file = await getStorePath()
    const raw = await fs.readFile(file, 'utf8')
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      for (const r of parsed) {
        if (r?.id) memoryStore.set(r.id, r)
      }
    }
  } catch {
    // First run or file not created yet
  }
  return Array.from(memoryStore.values()).sort(
    (a, b) => new Date(b.approvedAt).getTime() - new Date(a.approvedAt).getTime(),
  )
}

async function writeRecord(record: ApprovalRecord): Promise<void> {
  memoryStore.set(record.id, record)
  const records = Array.from(memoryStore.values()).slice(0, 200)
  try {
    const file = await getStorePath()
    await fs.writeFile(file, JSON.stringify(records, null, 2), 'utf8')
  } catch {
    // Memory store remains populated even if filesystem is read-only
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')?.trim().toLowerCase() ?? ''
  const q = searchParams.get('q')?.trim().toLowerCase() ?? ''
  const records = await readRecords()

  if (id) {
    const filtered = records.filter((r) => r.id.toLowerCase() === id)
    return Response.json({ records: filtered })
  }
  if (q) {
    const filtered = records.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        r.briefTitle.toLowerCase().includes(q) ||
        r.clientName.toLowerCase().includes(q) ||
        r.studio.toLowerCase().includes(q),
    )
    return Response.json({ records: filtered })
  }

  return Response.json({ records })
}

export async function POST(req: Request) {
  let body: z.infer<typeof approvalSchema>
  try {
    body = approvalSchema.parse(await req.json())
  } catch {
    return Response.json({ error: 'Invalid approval payload.' }, { status: 400 })
  }

  await writeRecord(body)
  return Response.json({ ok: true, record: body })
}
