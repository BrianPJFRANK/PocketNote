import type { CaptureDraft } from '../data/repository.ts'
import { replaceDrafts } from '../data/repository.ts'
import { GoogleError, requireToken } from './google.ts'
import { merchantFromHeader, parseReceipt } from './receipt.ts'

interface GmailHeader {
  name?: string
  value?: string
}

interface GmailMessage {
  snippet?: string
  payload?: { headers?: GmailHeader[] }
}

export async function fetchMailboxDrafts(): Promise<CaptureDraft[]> {
  const token = await requireToken('mail')
  const listed = await gmail<{ messages?: { id: string }[] }>(
    token,
    'https://gmail.googleapis.com/gmail/v1/users/me/messages?q=newer_than:30d&maxResults=12',
  )
  const drafts: Omit<CaptureDraft, 'id' | 'createdAt'>[] = []
  for (const message of listed.messages ?? []) {
    const detail = await gmail<GmailMessage>(token, `https://gmail.googleapis.com/gmail/v1/users/me/messages/${message.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`)
    const headers = detail.payload?.headers ?? []
    const subject = header(headers, 'Subject')
    const from = header(headers, 'From')
    const parsed = parseReceipt(`${subject}\n${detail.snippet ?? ''}`)
    const merchant = merchantFromHeader(from) || parsed.merchant
    if (parsed.amount == null && !merchant) continue
    drafts.push({
      source: 'email',
      amount: parsed.amount,
      date: parsed.date,
      merchant,
      rawText: detail.snippet ?? subject,
    })
    if (drafts.length >= 8) break
  }
  return replaceDrafts('email', drafts)
}

function header(headers: GmailHeader[], name: string): string {
  return headers.find((item) => item.name?.toLowerCase() === name.toLowerCase())?.value ?? ''
}

async function gmail<T>(token: string, url: string): Promise<T> {
  const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } })
  if (!response.ok) throw new GoogleError(response.status === 401 || response.status === 403 ? 'auth' : 'failed')
  return (await response.json()) as T
}
