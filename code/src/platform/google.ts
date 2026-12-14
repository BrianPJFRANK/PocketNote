import { Capacitor } from '@capacitor/core'
import { GoogleSignIn } from '@capawesome/capacitor-google-sign-in'
import { Preferences } from '@capacitor/preferences'

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file'
const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'
const TOKEN_KEY = 'pocketnote-google-token'
const TOKEN_AT = 'pocketnote-google-token-at'
const SCOPE_KEY = 'pocketnote-google-scopes'
const INTENT_KEY = 'pocketnote-google-intent'

export type GoogleIntent = 'account' | 'backup' | 'restore' | 'mail'

export class GoogleError extends Error {
  code: 'missing-client' | 'auth' | 'failed'
  constructor(code: 'missing-client' | 'auth' | 'failed') {
    super(code)
    this.code = code
  }
}

let memoryToken: string | null = null

export function googleConfigured(): boolean {
  return Boolean(import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID?.trim())
}

export async function signInGoogle(intent: GoogleIntent): Promise<'redirect' | { email: string }> {
  const clientId = client()
  const scopes = scopesFor(intent)
  sessionStorage.setItem(INTENT_KEY, intent)
  await GoogleSignIn.initialize({
    clientId,
    scopes,
    redirectUrl: redirectUrl(),
  })
  if (Capacitor.getPlatform() === 'web') {
    await GoogleSignIn.signIn()
    return 'redirect'
  }
  try {
    const result = await GoogleSignIn.signIn()
    if (!result.accessToken || !result.email) throw new GoogleError('auth')
    await storeToken(result.accessToken, scopes)
    return { email: result.email }
  } catch (error) {
    if (error instanceof GoogleError) throw error
    throw new GoogleError('auth')
  }
}

export async function finishGoogleRedirect(): Promise<{ email: string; intent: GoogleIntent | null } | null> {
  if (Capacitor.getPlatform() !== 'web') return null
  const query = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  if (!query.get('code') && !hash.get('code')) return null
  const clientId = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID?.trim()
  if (!clientId) return null
  const intent = readIntent()
  const scopes = scopesFor(intent)
  try {
    await GoogleSignIn.initialize({ clientId, scopes, redirectUrl: redirectUrl() })
    const result = await GoogleSignIn.handleRedirectCallback()
    if (!result.accessToken || !result.email) throw new GoogleError('auth')
    await storeToken(result.accessToken, scopes)
    window.history.replaceState({}, '', window.location.pathname)
    return { email: result.email, intent }
  } catch {
    window.history.replaceState({}, '', window.location.pathname)
    return null
  }
}

export function consumeGoogleIntent(): GoogleIntent | null {
  const intent = readIntent()
  sessionStorage.removeItem(INTENT_KEY)
  return intent
}

export async function signOutGoogle(): Promise<void> {
  memoryToken = null
  await Preferences.remove({ key: TOKEN_KEY })
  await Preferences.remove({ key: TOKEN_AT })
  await Preferences.remove({ key: SCOPE_KEY })
  await GoogleSignIn.signOut().catch(() => undefined)
}

export async function requireToken(kind: 'drive' | 'mail'): Promise<string> {
  const token = await readToken()
  const scopes = await readScopes()
  const needed = kind === 'mail' ? GMAIL_SCOPE : DRIVE_SCOPE
  if (!token || !scopes.includes(needed)) throw new GoogleError('auth')
  return token
}

async function storeToken(token: string, scopes: string[]) {
  memoryToken = token
  await Preferences.set({ key: TOKEN_KEY, value: token })
  await Preferences.set({ key: TOKEN_AT, value: String(Date.now()) })
  await Preferences.set({ key: SCOPE_KEY, value: scopes.join(' ') })
}

async function readToken(): Promise<string | null> {
  if (memoryToken) return memoryToken
  const stored = await Preferences.get({ key: TOKEN_KEY })
  const at = await Preferences.get({ key: TOKEN_AT })
  if (!stored.value || !at.value) return null
  if (Date.now() - Number(at.value) > 45 * 60 * 1000) return null
  memoryToken = stored.value
  return memoryToken
}

async function readScopes(): Promise<string[]> {
  const stored = await Preferences.get({ key: SCOPE_KEY })
  return stored.value?.split(' ').filter(Boolean) ?? []
}

function readIntent(): GoogleIntent | null {
  const value = sessionStorage.getItem(INTENT_KEY)
  if (value === 'account' || value === 'backup' || value === 'restore' || value === 'mail') return value
  return null
}

function scopesFor(intent: GoogleIntent | null): string[] {
  return intent === 'mail' ? [DRIVE_SCOPE, GMAIL_SCOPE] : [DRIVE_SCOPE]
}

function client(): string {
  const clientId = import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID?.trim()
  if (!clientId) throw new GoogleError('missing-client')
  return clientId
}

function redirectUrl(): string {
  const url = new URL(window.location.href)
  url.search = ''
  url.hash = ''
  return url.toString()
}
