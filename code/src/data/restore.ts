import type { Snapshot } from '../domain/types.ts'
import { replaceAll } from './repository.ts'
import i18n from '../i18n/index.ts'
import { rescheduleNotifications } from '../platform/notify.ts'
import { useStore, type StoreData } from '../store/useStore.ts'
import { pauseWrites, resumeWrites } from './persist.ts'

export async function restoreSnapshot(snapshot: Snapshot): Promise<Snapshot['settings']> {
  pauseWrites()
  try {
    await replaceAll(snapshot)
    useStore.setState(snapshotState(snapshot))
    try {
      localStorage.setItem('pocketnote-locale', snapshot.settings.locale)
    } catch {
      /* locale still lives in the database */
    }
    void i18n.changeLanguage(snapshot.settings.locale)
  } finally {
    resumeWrites()
  }
  rescheduleNotifications(snapshot.tasks)
  return snapshot.settings
}

export function snapshotState(snapshot: Snapshot): Pick<StoreData, keyof Snapshot> {
  return {
    settings: snapshot.settings,
    accounts: snapshot.accounts,
    categories: snapshot.categories,
    transactions: snapshot.transactions,
    fixedExpenses: snapshot.fixedExpenses,
    budgetTotal: snapshot.budgetTotal,
    budgetStart: snapshot.budgetStart,
    budgetEnd: snapshot.budgetEnd,
    budgetByCategory: snapshot.budgetByCategory,
    tasks: snapshot.tasks,
    memos: snapshot.memos,
    period: snapshot.period,
  }
}
