import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { Task } from '../domain/types.ts'
import i18n from '../i18n/index.ts'

const CHANNEL_ID = 'pocketnote-tasks'

let timer = 0
let queued: Task[] | null = null
let channelReady = false

export function rescheduleNotifications(tasks: Task[]): void {
  queued = tasks
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    const next = queued
    queued = null
    if (next) void applySchedule(next)
  }, 300)
}

async function applySchedule(tasks: Task[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) return
  const notifications = tasks.flatMap((task) => {
    const at = fireAt(task)
    if (!at) return []
    const title = task.title.trim() || 'Pocket Note'
    return [
      {
        id: notificationId(task.id),
        title: i18n.t('todo.notifyTitle'),
        body: title,
        channelId: CHANNEL_ID,
        smallIcon: 'ic_stat_pocketnote',
        largeIcon: 'ic_notify_large',
        iconColor: '#7C3AED',
        autoCancel: true,
        isExactNotification: true,
        schedule: { at, allowWhileIdle: true },
        extra: { taskId: task.id },
      },
    ]
  })
  try {
    const current = await LocalNotifications.checkPermissions()
    if (!notifications.length) {
      if (current.display === 'granted') await LocalNotifications.cancelAll()
      return
    }
    if (current.display !== 'granted') {
      if (current.display !== 'prompt' && current.display !== 'prompt-with-rationale') return
      const asked = await LocalNotifications.requestPermissions()
      if (asked.display !== 'granted') return
    }
    await ensureChannel()
    await LocalNotifications.cancelAll()
    await LocalNotifications.schedule({ notifications })
  } catch {
    /* a denied alarm permission still leaves the task on the list */
  }
}

async function ensureChannel(): Promise<void> {
  if (channelReady) return
  await LocalNotifications.createChannel({
    id: CHANNEL_ID,
    name: i18n.t('todo.notifyChannel'),
    description: i18n.t('todo.notifyChannelBody'),
    importance: 4,
    visibility: 1,
    vibration: true,
  })
  channelReady = true
}

function fireAt(task: Task): Date | null {
  if (task.done || !task.dueDate || task.reminder === 'none' || task.reminder === 'unset') return null
  const time = task.dueTime ?? '09:00'
  const [hour, minute] = time.split(':').map((part) => Number(part))
  const [year, month, day] = task.dueDate.split('-').map((part) => Number(part))
  if (!year || !month || !day) return null
  const at = new Date(year, month - 1, day, Number.isFinite(hour) ? hour : 9, Number.isFinite(minute) ? minute : 0, 0, 0)
  if (task.reminder === 'hour') at.setHours(at.getHours() - 1)
  if (task.reminder === 'day') at.setDate(at.getDate() - 1)
  if (at.getTime() <= Date.now() + 1000) return null
  return at
}

function notificationId(taskId: string): number {
  let hash = 0
  for (const char of taskId) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0
  const id = Math.abs(hash) % 2147483647
  return id || 1
}
