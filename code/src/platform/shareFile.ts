import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { downloadBlob } from '../lib/download.ts'

export async function saveExport(filename: string, blob: Blob): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    downloadBlob(filename, blob)
    return
  }
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  const written = await Filesystem.writeFile({
    path: filename,
    data: btoa(binary),
    directory: Directory.Cache,
  })
  await Share.share({ title: filename, url: written.uri, dialogTitle: filename })
}
