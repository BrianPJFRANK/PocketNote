import { saveDiff } from './repository.ts'
import type { Snapshot } from '../domain/types.ts'
import { rescheduleNotifications } from '../platform/notify.ts'
import { useStore, type StoreData } from '../store/useStore.ts'

let accept = false
let watching = false

export function pauseWrites(): void {
  accept = false
}

export function resumeWrites(): void {
  accept = true
}

export function watchStore(): void {
  if (watching) return
  watching = true
  useStore.subscribe((state, prev) => {
    if (!accept) return
    void saveDiff(toSnapshot(prev), toSnapshot(state))
    if (JSON.stringify(prev.tasks) !== JSON.stringify(state.tasks)) rescheduleNotifications(state.tasks)
  })
}

export function toSnapshot(state: StoreData): Snapshot {
  return {
    settings: state.settings,
    accounts: state.accounts,
    categories: state.categories,
    transactions: state.transactions,
    fixedExpenses: state.fixedExpenses,
    budgetTotal: state.budgetTotal,
    budgetStart: state.budgetStart,
    budgetEnd: state.budgetEnd,
    budgetByCategory: state.budgetByCategory,
    tasks: state.tasks,
    memos: state.memos,
    period: state.period,
  }
}
