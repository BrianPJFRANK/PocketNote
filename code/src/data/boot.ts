import { openDatabase } from './db.ts'
import { pauseWrites, resumeWrites, watchStore } from './persist.ts'
import { prepareDatabase } from './repository.ts'
import i18n from '../i18n/index.ts'
import { finishGoogleRedirect } from '../platform/google.ts'
import { rescheduleNotifications } from '../platform/notify.ts'
import { startShell } from '../platform/shell.ts'
import { useStore } from '../store/useStore.ts'
import { snapshotState } from './restore.ts'

let opening: Promise<void> | null = null

export function openApp(): Promise<void> {
  if (!opening) {
    opening = boot().catch((error: unknown) => {
      opening = null
      console.error(error)
      throw error
    })
  }
  return opening
}

async function boot(): Promise<void> {
  await openDatabase()
  const snapshot = await prepareDatabase()
  pauseWrites()
  useStore.setState(snapshotState(snapshot))
  try {
    localStorage.setItem('pocketnote-locale', snapshot.settings.locale)
  } catch {
    /* the database copy is the one that is kept */
  }
  void i18n.changeLanguage(snapshot.settings.locale)
  resumeWrites()
  watchStore()
  startShell()
  const google = await finishGoogleRedirect()
  if (google?.email) {
    useStore.getState().setGoogleEmail(google.email)
    if (google.intent === 'mail') useStore.getState().setMailboxEmail(google.email)
  }
  rescheduleNotifications(useStore.getState().tasks)
}
