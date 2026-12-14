import type { Snapshot } from '../domain/types.ts'
import { normalizeSnapshot } from '../data/snapshot.ts'
import { GoogleError, requireToken } from './google.ts'

export interface RemoteBackup {
  id: string
  name: string
  createdAt: string
}

const FOLDER = 'PocketNote'
const LATEST = 'pocketnote-backup.json'

export async function listRemoteBackups(): Promise<RemoteBackup[]> {
  const token = await requireToken('drive')
  const folderId = await findFolder(token, false)
  if (!folderId) return []
  return listFiles(token, folderId)
}

export async function uploadBackup(snapshot: Snapshot): Promise<void> {
  const token = await requireToken('drive')
  const folderId = await findFolder(token, true)
  if (!folderId) throw new GoogleError('failed')
  const files = await listFiles(token, folderId)
  const latest = files.find((file) => file.name === LATEST)
  if (latest) {
    const stamp = latest.createdAt.replace(/[:.]/g, '-')
    await patchName(token, latest.id, `pocketnote-backup-${stamp}.json`)
  }
  await uploadFile(token, folderId, LATEST, snapshot)
  const after = await listFiles(token, folderId)
  for (const old of after.slice(5)) await removeFile(token, old.id)
}

export async function downloadBackup(id: string): Promise<Snapshot> {
  const token = await requireToken('drive')
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok) throw new GoogleError(response.status === 401 ? 'auth' : 'failed')
  const snapshot = normalizeSnapshot(await response.json())
  if (!snapshot) throw new GoogleError('failed')
  return snapshot
}

async function findFolder(token: string, create: boolean): Promise<string | null> {
  const q = encodeURIComponent(`name = '${FOLDER}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`)
  const listed = await driveJson<{ files?: { id: string }[] }>(token, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`)
  if (listed.files?.[0]) return listed.files[0].id
  if (!create) return null
  const created = await driveJson<{ id?: string }>(token, 'https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }),
  })
  if (!created.id) throw new GoogleError('failed')
  return created.id
}

async function listFiles(token: string, folderId: string): Promise<RemoteBackup[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false and name contains 'pocketnote-backup'`)
  const listed = await driveJson<{ files?: { id: string; name: string; createdTime?: string }[] }>(
    token,
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,createdTime)&orderBy=createdTime desc&pageSize=20&spaces=drive`,
  )
  return (listed.files ?? []).map((file) => ({
    id: file.id,
    name: file.name,
    createdAt: file.createdTime ?? new Date().toISOString(),
  }))
}

async function uploadFile(token: string, folderId: string, name: string, snapshot: Snapshot): Promise<void> {
  const boundary = 'pocketnote'
  const meta = JSON.stringify({ name, parents: [folderId] })
  const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(snapshot)}\r\n--${boundary}--`
  const response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  })
  if (!response.ok) throw new GoogleError(response.status === 401 ? 'auth' : 'failed')
}

async function patchName(token: string, id: string, name: string): Promise<void> {
  await driveJson(token, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  })
}

async function removeFile(token: string, id: string): Promise<void> {
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!response.ok && response.status !== 404) throw new GoogleError(response.status === 401 ? 'auth' : 'failed')
}

async function driveJson<T>(token: string, url: string, init?: { method?: string; body?: string }): Promise<T> {
  const response = await fetch(url, {
    method: init?.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init?.body,
  })
  if (!response.ok) throw new GoogleError(response.status === 401 ? 'auth' : 'failed')
  if (response.status === 204) return {} as T
  return (await response.json()) as T
}
