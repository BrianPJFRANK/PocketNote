import { Capacitor } from '@capacitor/core'
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera'
import { TextRecognition, Script } from '@capacitor-mlkit/text-recognition'
import type { CaptureDraft } from '../data/repository.ts'
import { deleteDrafts, insertDraft } from '../data/repository.ts'
import { parseReceipt } from './receipt.ts'

export type CaptureResult = { status: 'cancel' } | { status: 'fail' } | { status: 'ready'; draft: CaptureDraft }

export async function recognizeReceipt(source: 'camera' | 'photos'): Promise<CaptureResult> {
  let path = ''
  try {
    const photo = await Camera.getPhoto({
      quality: 85,
      allowEditing: false,
      resultType: CameraResultType.Uri,
      source: source === 'camera' ? CameraSource.Camera : CameraSource.Photos,
      webUseInput: true,
    })
    path = photo.path ?? ''
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (/cancel/i.test(message)) return { status: 'cancel' }
    return { status: 'fail' }
  }
  if (!Capacitor.isNativePlatform() || !path) return { status: 'fail' }
  try {
    const text = await recognize(path)
    if (!text.trim()) return { status: 'fail' }
    const parsed = parseReceipt(text)
    await deleteDrafts('photo')
    const draft = await insertDraft({
      source: 'photo',
      amount: parsed.amount,
      date: parsed.date,
      merchant: parsed.merchant,
      rawText: text.slice(0, 4000),
    })
    return { status: 'ready', draft }
  } catch {
    return { status: 'fail' }
  }
}

async function recognize(path: string): Promise<string> {
  const paths = path.startsWith('file://') ? [path, path.slice('file://'.length)] : [path]
  let last = ''
  for (const candidate of paths) {
    const parts: string[] = []
    for (const script of [Script.Chinese, Script.Latin]) {
      try {
        const result = await TextRecognition.processImage({ path: candidate, script })
        if (result.text.trim()) parts.push(result.text)
      } catch {
        /* try the next script or path */
      }
    }
    if (parts.length) return parts.join('\n')
    last = candidate
  }
  if (!last) return ''
  return ''
}
