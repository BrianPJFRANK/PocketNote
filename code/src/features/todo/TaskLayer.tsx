import { useEffect, useMemo, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { useTranslation } from "react-i18next"
import type { Priority, ReminderKind, RepeatKind, Subtask, Task } from '../../domain/types.ts'
import { CategoryIcon } from '../../components/CategoryIcon.tsx'
import { Calendar } from '../../components/Calendar.tsx'
import { CategorySheet } from '../../components/CategorySheet.tsx'
import { IconSheet } from '../../components/IconSheet.tsx'
import { CheckBubble, Icon } from '../../components/Icon.tsx'
import { Dialog, BottomSheet, SheetHeader } from '../../components/Overlay.tsx'
import { TimeWheels } from '../../components/Wheel.tsx'
import { Switch } from '../../components/Icon.tsx'
import { addDays, formatMonthDay, isoDate, parseISODate, todayISO, weekdayLong, weekdayNarrow } from '../../lib/date.ts'
import { formatHKD } from '../../lib/money.ts'
import { displayName } from '../../lib/label.ts'
import { makeId } from '../../lib/id.ts'
import { isOverdue } from '../../lib/tasks.ts'
import { nextSortOrder, useStore } from '../../store/useStore.ts'

type Translate = ReturnType<typeof useTranslation>['t']

function dueText(date: string | null, today: string, locale: string, unset: string, todayWord: string, tomorrowWord: string): string {
  if (!date) return unset
  if (date === today) return todayWord
  if (date === isoDate(addDays(parseISODate(today), 1))) return tomorrowWord
  return formatMonthDay(parseISODate(date), locale)
}

function repeatText(task: Task, locale: string, t: Translate): string | null {
  if (!task.repeat || !task.dueDate) return null
  const date = parseISODate(task.dueDate)
  if (task.repeat === 'daily') return t('todo.repeatDaily')
  if (task.repeat === 'weekly') {
    const day = locale.startsWith('en') ? weekdayLong(date, locale) : weekdayNarrow(date, locale)
    return t('todo.repeatWeekly', { day })
  }
  return t('todo.repeatMonthly', { day: Number(task.dueDate.slice(8, 10)) })
}

function reminderText(task: Task, t: Translate): string {
  if (!task.dueDate) return t('common.unset')
  if (task.reminder === 'none') return t('todo.remindNone')
  if (task.reminder === 'hour') return t('todo.remindHour')
  if (task.reminder === 'day') return t('todo.remindDay')
  return t('todo.remindOnTime')
}

export function TaskCard({
  task,
  showDate,
  onOpen,
  onToggle,
  picked,
  onPick,
}: {
  task: Task
  showDate: boolean
  onOpen: () => void
  onToggle: () => void
  picked?: boolean
  onPick?: () => void
}) {
  const { t, i18n } = useTranslation()
  const categories = useStore((state) => state.categories)
  const category = categories.find((item) => item.id === task.categoryId)
  const doneCount = task.subtasks.filter((item) => item.done).length
  const today = todayISO()
  const overdue = isOverdue(task, today)
  const repeatLabel = repeatText(task, i18n.language, t)
  const remindOn = !!task.dueDate && task.reminder !== 'unset' && task.reminder !== 'none'
  const subPct = task.subtasks.length ? Math.round((doneCount / task.subtasks.length) * 100) : 0

  return (
    <article className="task" data-priority={task.priority ?? 'none'} onClick={onPick ?? onOpen}>
      {onPick ? <span className={picked ? 'tick on' : 'tick'}>{picked ? <Icon name="check" size={14} /> : null}</span> : null}
      <CategoryIcon id={category?.id ?? 'todo.other'} emoji={task.icon ?? category?.icon ?? '📌'} size={40} tint="transparent" />
      <div className="task-copy">
        <div className="task-badges">
          {task.subtasks.length ? (
            <span className="badge">
              <span className="mini-bar"><i style={{ width: `${subPct}%` }} /></span>
              {doneCount}/{task.subtasks.length}
            </span>
          ) : null}
          {showDate && task.dueDate ? (
            <span className={overdue ? 'badge overdue' : task.dueDate === today ? 'badge today' : 'badge'}>
              {dueText(task.dueDate, today, i18n.language, '', t('common.today'), t('common.tomorrow'))}
            </span>
          ) : null}
          {task.dueTime ? <span className="badge">{task.dueTime}</span> : null}
          {repeatLabel ? <span className="badge">🔁 {repeatLabel}</span> : null}
          {remindOn ? <span className="badge">🔔</span> : null}
          {task.tags.length ? <span className="badge"># {task.tags.length}</span> : null}
        </div>
        <strong className={task.done ? 'task-title done-title' : 'task-title'}>{task.title}</strong>
      </div>
      <CheckBubble on={task.done} label={t('common.done')} onClick={onToggle} />
    </article>
  )
}

export function TaskLayer({
  editing,
  viewId,
  recordId,
  deleteIds,
  onCloseEdit,
  onCloseView,
  onCloseRecord,
  onCloseDelete,
}: {
  editing: Task | 'new' | null
  viewId: string | null
  recordId: string | null
  deleteIds: string[] | null
  onCloseEdit: () => void
  onCloseView: () => void
  onCloseRecord: () => void
  onCloseDelete: () => void
}) {
  const tasks = useStore((state) => state.tasks)
  const view = tasks.find((item) => item.id === viewId) ?? null
  return (
    <>
      {editing ? <TaskEditor task={editing === 'new' ? null : editing} onClose={onCloseEdit} /> : null}
      {view ? <TaskDetail task={view} onClose={onCloseView} /> : null}
      {recordId ? <RecordDialog id={recordId} onClose={onCloseRecord} /> : null}
      {deleteIds ? <RepeatDelete ids={deleteIds} onClose={() => { onCloseDelete(); onCloseView() }} /> : null}
    </>
  )
}

function TaskEditor({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const categories = useStore((state) => state.categories)
  const tasks = useStore((state) => state.tasks)
  const addTask = useStore((state) => state.addTask)
  const updateTask = useStore((state) => state.updateTask)
  const fixed = Boolean(task?.fixedExpenseId)
  const fallback = categories.find((item) => item.id === 'todo.other') ?? categories.find((item) => item.kind === (fixed ? 'expense' : 'todo'))
  const [title, setTitle] = useState(task?.title ?? '')
  const [categoryId, setCategoryId] = useState(task?.categoryId ?? fallback?.id ?? '')
  const [priority, setPriority] = useState<Priority | null>(task?.priority ?? 'low')
  const [dueDate, setDueDate] = useState<string | null>(task?.dueDate ?? isoDate(addDays(parseISODate(todayISO()), 1)))
  const [dueTime, setDueTime] = useState<string | null>(task?.dueTime ?? null)
  const [repeat, setRepeat] = useState<RepeatKind | null>(task?.repeat ?? null)
  const [reminder, setReminder] = useState<ReminderKind>(task?.reminder ?? 'unset')
  const [tags, setTags] = useState<string[]>(task?.tags ?? [])
  const [subtasks, setSubtasks] = useState<Subtask[]>(task?.subtasks ?? [])
  const [note, setNote] = useState(task?.note ?? '')
  const [sheet, setSheet] = useState<'category' | 'date' | 'repeat' | 'time' | 'reminder' | 'icon' | 'tag' | null>(null)
  const [addingSub, setAddingSub] = useState(false)
  const [sub, setSub] = useState('')
  const [editingSub, setEditingSub] = useState<string | null>(null)
  const today = todayISO()
  const category = categories.find((item) => item.id === categoryId)
  const [iconEmoji, setIconEmoji] = useState(task?.icon ?? category?.icon ?? '📌')
  const allTags = useMemo(
    () => ['work', 'fitness', 'study', 'travel', 'cleaning', 'sleep', 'hobby', 'shopping'].map((item) => t(`cat.tag${item.charAt(0).toUpperCase()}${item.slice(1)}` as never)),
    [t],
  )
  const customTags = useMemo(() => [...new Set(tasks.flatMap((item) => item.tags))].filter((item) => !allTags.includes(item)), [tasks, allTags])

  useEffect(() => {
    document.getElementById('task-title')?.focus()
  }, [])

  function save() {
    const cleaned = title.trim()
    if (!cleaned) return
    const id = task?.id ?? makeId()
    const next: Task = {
      id,
      title: cleaned.slice(0, 50),
      categoryId,
      icon: iconEmoji,
      priority,
      dueDate,
      dueTime,
      repeat: dueDate ? repeat : null,
      reminder: dueDate ? (reminder === 'unset' ? 'onTime' : reminder) : 'unset',
      tags,
      subtasks,
      note,
      done: task?.done ?? false,
      completedAt: task?.completedAt ?? null,
      board: task?.board ?? 'todo',
      boardPlaced: task?.boardPlaced ?? false,
      sortOrder: task?.sortOrder ?? nextSortOrder(tasks),
      createdAt: task?.createdAt ?? new Date().toISOString(),
      repeatSeriesId: repeat && dueDate ? (task?.repeatSeriesId ?? id) : null,
      fixedExpenseId: task?.fixedExpenseId ?? null,
    }
    if (task) updateTask(id, next)
    else addTask(next)
    onClose()
  }

  const repeatLabel = (() => {
    if (fixed && dueDate) return t('todo.monthlyDay', { day: Number(dueDate.slice(8, 10)) })
    if (!repeat || !dueDate) return t('todo.repeatOff')
    if (repeat === 'daily') return t('todo.repeatDaily')
    if (repeat === 'weekly') {
      const day = i18n.language.startsWith('en') ? weekdayLong(parseISODate(dueDate), i18n.language) : weekdayNarrow(parseISODate(dueDate), i18n.language)
      return t('todo.repeatWeekly', { day })
    }
    return t('todo.repeatMonthly', { day: Number(dueDate.slice(8, 10)) })
  })()

  const reminderLabel = !dueDate
    ? t('common.unset')
    : reminder === 'none'
      ? t('todo.remindNone')
      : reminder === 'hour'
        ? t('todo.remindHour')
        : reminder === 'day'
          ? t('todo.remindDay')
          : t('todo.remindOnTime')

  return (
    <BottomSheet open closeLabel={t('common.close')} onClose={onClose}>
      <SheetHeader
        closeLabel={t('common.close')}
        onClose={onClose}
        right={
          <button type="button" className="text-btn" disabled={!title.trim()} onClick={save}>
            {task ? t('common.save') : t('common.create')}
          </button>
        }
      />
      <div className="sheet-body editor">
        <button type="button" className="cat-launch transparent" onClick={() => setSheet('icon')}>
          <CategoryIcon id={category?.id ?? categoryId} emoji={iconEmoji} size={56} tint="transparent" />
        </button>
        <input id="task-title" className="title-input" maxLength={50} value={title} placeholder={t('todo.newTask')} onChange={(event) => setTitle(event.target.value)} />
        <div className="prios">
          {(['high', 'medium', 'low'] as Priority[]).map((item) => (
            <button key={item} type="button" className={priority === item ? `prio-item on` : 'prio-item'} onClick={() => setPriority(priority === item ? null : item)}>
              <span className={priority === item ? `prio ${item} on` : `prio ${item}`} />
              {t(`priority.${item}`)}
            </button>
          ))}
        </div>
        <div className="card">
          <button type="button" className="row-btn" onClick={() => setSheet('date')}>
            <span className="row-label"><i className="row-ico">📅</i>{repeat && dueDate ? t('todo.next') : t('common.date')}</span>
            <em>{repeat && dueDate ? formatMonthDay(parseISODate(dueDate), i18n.language) : dueText(dueDate, today, i18n.language, t('common.unset'), t('common.today'), t('common.tomorrow'))} ›</em>
          </button>
          {fixed ? (
            <div className="row-btn static"><span className="row-label"><i className="row-ico">🔁</i>{t('todo.repeat')}</span><em>{repeatLabel}</em></div>
          ) : (
            <button type="button" className="row-btn" onClick={() => setSheet('repeat')}>
              <span className="row-label"><i className="row-ico">🔁</i>{t('todo.repeat')}</span><em>{repeatLabel} ›</em>
            </button>
          )}
          <button type="button" className="row-btn" onClick={() => setSheet('time')}>
            <span className="row-label"><i className="row-ico">⏰</i>{t('todo.time')}</span><em>{dueTime ?? t('common.unset')} ›</em>
          </button>
          <button type="button" className="row-btn" onClick={() => setSheet('reminder')}>
            <span className="row-label"><i className="row-ico">🔔</i>{t('todo.reminder')}</span><em>{reminderLabel} ›</em>
          </button>
          <button type="button" className="row-btn" onClick={() => setSheet('tag')}>
            <span className="row-label"><i className="row-ico">🏷️</i>{t('todo.tags')}</span>
            <em>{tags.length ? tags.join(' · ') : t('common.unset')} ›</em>
          </button>
        </div>
        <div className="card stack">
          <div className="card-head">
            {t('todo.subtask')}
            {subtasks.length ? <em>{subtasks.length}</em> : null}
          </div>
          {subtasks.map((item) => (
            <div key={item.id} className="sub-row">
              <button type="button" className="minus" onClick={() => setSubtasks(subtasks.filter((subtask) => subtask.id !== item.id))}>−</button>
              {editingSub === item.id ? (
                <input
                  className="field"
                  value={item.title}
                  autoFocus
                  onChange={(event) => setSubtasks(subtasks.map((subtask) => subtask.id === item.id ? { ...subtask, title: event.target.value } : subtask))}
                  onBlur={() => setEditingSub(null)}
                />
              ) : (
                <button type="button" className="sub-name" onClick={() => setEditingSub(item.id)}>{item.title}</button>
              )}
            </div>
          ))}
          {addingSub ? (
            <input
              className="field ghost-input"
              placeholder={t('todo.subtask')}
              value={sub}
              autoFocus
              onChange={(event) => setSub(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                const next = sub.trim()
                if (next) setSubtasks([...subtasks, { id: makeId(), title: next, done: false }])
                setSub('')
                setAddingSub(false)
              }}
            />
          ) : (
            <button type="button" className="text-btn left" onClick={() => setAddingSub(true)}>+ {t('todo.subtask')}</button>
          )}
        </div>
        <div className="card stack">
          <div className="card-head">{t('todo.note')}</div>
          <textarea className="textarea plain" placeholder={t('todo.note')} value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
      </div>
      <CategorySheet open={sheet === 'category'} kind={fixed ? 'expense' : 'todo'} onClose={() => setSheet(null)} onPick={setCategoryId} />
      <DateSheet
        open={sheet === 'date'}
        isNew={!task}
        value={dueDate}
        onClose={() => setSheet(null)}
        onChange={(next) => {
          setDueDate(next)
          if (!next) {
            setRepeat(null)
            setReminder('unset')
          } else if (reminder === 'unset') setReminder('onTime')
        }}
      />
      <RepeatSheet
        open={sheet === 'repeat'}
        value={repeat}
        dueDate={dueDate}
        onClose={() => setSheet(null)}
        onChange={(next) => {
          setRepeat(next)
          if (next && !dueDate) {
            setDueDate(today)
            if (reminder === 'unset') setReminder('onTime')
          }
        }}
      />
      <TimeSheet open={sheet === 'time'} value={dueTime} onClose={() => setSheet(null)} onChange={setDueTime} />
      <ReminderSheet open={sheet === 'reminder'} dueDate={dueDate} value={reminder} onClose={() => setSheet(null)} onChange={setReminder} />
      <IconSheet open={sheet === 'icon'} onClose={() => setSheet(null)} onPick={setIconEmoji} />
      <TagSheet
        open={sheet === 'tag'}
        tags={tags}
        presets={allTags}
        customs={customTags}
        onClose={() => setSheet(null)}
        onToggle={(tag) => setTags(tags.includes(tag) ? tags.filter((item) => item !== tag) : [...tags, tag])}
        onAdd={(tag) => { if (tag && !tags.includes(tag)) setTags([...tags, tag]) }}
      />
    </BottomSheet>
  )
}

function TagSheet({ open, tags, presets, customs, onClose, onToggle, onAdd }: { open: boolean; tags: string[]; presets: string[]; customs: string[]; onClose: () => void; onToggle: (tag: string) => void; onAdd: (tag: string) => void }) {
  const { t } = useTranslation()
  const [draft, setDraft] = useState('')
  const [adding, setAdding] = useState(false)
  return (
    <BottomSheet open={open} onClose={onClose} closeLabel={t('common.close')}>
      <SheetHeader title={t('todo.chooseTag')} closeLabel={t('common.close')} onClose={onClose} />
      <div className="sheet-body">
        <div className="tag-grid">
          {[...presets, ...customs].map((tag) => (
            <button key={tag} type="button" className={tags.includes(tag) ? 'tag-cell on' : 'tag-cell'} onClick={() => onToggle(tag)}>
              {tag}
            </button>
          ))}
          {adding ? (
            <input
              className="tag-cell tag-input"
              value={draft}
              autoFocus
              placeholder={t('todo.addTag')}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                const next = draft.trim()
                if (next) onAdd(next)
                setDraft('')
                setAdding(false)
              }}
              onBlur={() => { setAdding(false); setDraft('') }}
            />
          ) : (
            <button type="button" className="tag-cell add" onClick={() => setAdding(true)}>+ {t('todo.addTag')}</button>
          )}
        </div>
      </div>
    </BottomSheet>
  )
}

function DateSheet({ open, isNew, value, onClose, onChange }: { open: boolean; isNew: boolean; value: string | null; onClose: () => void; onChange: (value: string | null) => void }) {
  const { t, i18n } = useTranslation()
  const today = todayISO()
  const [cursor, setCursor] = useState(() => (value ? parseISODate(value) : new Date()))
  const now = new Date()
  const hidePrev = isNew && cursor.getFullYear() === now.getFullYear() && cursor.getMonth() === now.getMonth()
  const title = !value ? t('common.unset') : dueText(value, today, i18n.language, t('common.unset'), t('common.today'), t('common.tomorrow'))
  return (
    <BottomSheet open={open} onClose={onClose} closeLabel={t('common.close')}>
      <SheetHeader title={title} onClose={onClose} closeLabel={t('common.close')} />
      <div className="sheet-body">
        <Calendar cursor={cursor} onCursor={setCursor} selected={value} onSelect={onChange} minDate={isNew ? today : null} hidePrev={hidePrev} />
        <div className="quick-row">
          <button type="button" className="btn ghost" onClick={() => onChange(today)}>{t('common.today')}</button>
          <button type="button" className="btn ghost" onClick={() => onChange(isoDate(addDays(parseISODate(today), 1)))}>{t('common.tomorrow')}</button>
          <button type="button" className="btn ghost" onClick={() => onChange(null)}>{t('common.clear')}</button>
        </div>
      </div>
    </BottomSheet>
  )
}

function RepeatSheet({ open, value, dueDate, onClose, onChange }: { open: boolean; value: RepeatKind | null; dueDate: string | null; onClose: () => void; onChange: (value: RepeatKind | null) => void }) {
  const { t, i18n } = useTranslation()
  const anchor = dueDate ?? todayISO()
  const title = !value
    ? t('todo.repeatOff')
    : value === 'daily'
      ? t('todo.repeatDaily')
      : value === 'weekly'
        ? t('todo.repeatWeekly', { day: i18n.language.startsWith('en') ? weekdayLong(parseISODate(anchor), i18n.language) : weekdayNarrow(parseISODate(anchor), i18n.language) })
        : t('todo.repeatMonthly', { day: Number(anchor.slice(8, 10)) })
  return (
    <BottomSheet open={open} onClose={onClose} closeLabel={t('common.close')}>
      <SheetHeader title={title} onClose={onClose} closeLabel={t('common.close')} />
      <div className="sheet-body">
        <div className="card">
          <div className="row-btn static">
            <span className="row-label"><i className="row-ico">🔁</i>{t('todo.repeat')}</span>
            <Switch on={!!value} label={t('todo.repeat')} onClick={() => onChange(value ? null : 'daily')} />
          </div>
          {value ? (
            <>
              {(['daily', 'weekly', 'monthly'] as RepeatKind[]).map((item) => (
                <button key={item} type="button" className={value === item ? 'row-btn on' : 'row-btn'} onClick={() => onChange(item)}>
                  <span>{item === 'daily' ? t('todo.repeatDaily') : item === 'weekly' ? t('todo.repeatWeekly', { day: i18n.language.startsWith('en') ? weekdayLong(parseISODate(anchor), i18n.language) : weekdayNarrow(parseISODate(anchor), i18n.language) }) : t('todo.repeatMonthly', { day: Number(anchor.slice(8, 10)) })}</span>
                  {value === item ? <Icon name="check" size={18} /> : null}
                </button>
              ))}
            </>
          ) : null}
        </div>
      </div>
    </BottomSheet>
  )
}

function TimeSheet({ open, value, onClose, onChange }: { open: boolean; value: string | null; onClose: () => void; onChange: (value: string | null) => void }) {
  const { t } = useTranslation()
  const [hour, minute] = (value ?? '09:00').split(':')
  return (
    <BottomSheet open={open} onClose={onClose} closeLabel={t('common.close')}>
      <SheetHeader title={value ?? t('todo.noTime')} onClose={onClose} closeLabel={t('common.close')} />
      <div className="sheet-body">
        <div className="card">
          <div className="row-btn static">
            <span className="row-label"><i className="row-ico">⏰</i>{t('todo.dueTime')}</span>
            <Switch on={!!value} label={t('todo.dueTime')} onClick={() => onChange(value ? null : `${hour}:${minute}`)} />
          </div>
        </div>
        {value ? <TimeWheels hour={hour} minute={minute} onHour={(next) => onChange(`${next}:${minute}`)} onMinute={(next) => onChange(`${hour}:${next}`)} /> : null}
      </div>
    </BottomSheet>
  )
}

function ReminderSheet({ open, dueDate, value, onClose, onChange }: { open: boolean; dueDate: string | null; value: ReminderKind; onClose: () => void; onChange: (value: ReminderKind) => void }) {
  const { t } = useTranslation()
  const [perm, setPerm] = useState<'granted' | 'denied' | 'prompt'>('granted')
  const [exact, setExact] = useState(true)
  const options: ReminderKind[] = ['none', 'onTime', 'hour', 'day']
  const labelFor = (item: ReminderKind) => item === 'none' ? t('todo.remindNone') : item === 'hour' ? t('todo.remindHour') : item === 'day' ? t('todo.remindDay') : t('todo.remindOnTime')
  useEffect(() => {
    if (!open || !Capacitor.isNativePlatform()) return
    void LocalNotifications.checkPermissions().then((status) => {
      setPerm(status.display === 'granted' ? 'granted' : status.display === 'denied' ? 'denied' : 'prompt')
    })
    void LocalNotifications.checkExactNotificationSetting()
      .then((status) => setExact(status.exact_alarm === 'granted'))
      .catch(() => setExact(true))
  }, [open])
  return (
    <BottomSheet open={open} onClose={onClose} closeLabel={t('common.close')}>
      <SheetHeader title={t('todo.reminder')} onClose={onClose} closeLabel={t('common.close')} />
      <div className="sheet-body stack">
        {dueDate ? options.map((item) => (
          <button key={item} type="button" className={value === item ? 'row-btn on' : 'row-btn'} onClick={() => { onChange(item); onClose() }}>
            <span>{labelFor(item)}</span>
            {value === item ? <Icon name="check" size={18} /> : null}
          </button>
        )) : <p className="muted">{t('todo.remindNeedDue')}</p>}
        {Capacitor.isNativePlatform() && perm !== 'granted' ? (
          <>
            <p className="muted">{t('todo.noPermission')}</p>
            {perm === 'prompt' ? (
              <button type="button" className="btn ghost" onClick={() => {
                void LocalNotifications.requestPermissions().then((status) => {
                  setPerm(status.display === 'granted' ? 'granted' : 'denied')
                })
              }}>{t('todo.allowNotify')}</button>
            ) : null}
          </>
        ) : null}
        {Capacitor.isNativePlatform() && perm === 'granted' && !exact ? (
          <>
            <p className="muted">{t('todo.exactAlarmBody')}</p>
            <button type="button" className="btn ghost" onClick={() => {
              void LocalNotifications.changeExactNotificationSetting().then((status) => setExact(status.exact_alarm === 'granted'))
            }}>{t('todo.exactAlarm')}</button>
          </>
        ) : null}
      </div>
    </BottomSheet>
  )
}

function TaskDetail({ task, onClose }: { task: Task; onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const categories = useStore((state) => state.categories)
  const fixedExpenses = useStore((state) => state.fixedExpenses)
  const toggleSubtask = useStore((state) => state.toggleSubtask)
  const toggleTaskDone = useStore((state) => state.toggleTaskDone)
  const deleteTask = useStore((state) => state.deleteTask)
  const [editing, setEditing] = useState(false)
  const [ask, setAsk] = useState(false)
  const [record, setRecord] = useState(false)
  const category = categories.find((item) => item.id === task.categoryId)
  const fx = fixedExpenses.find((item) => item.id === task.fixedExpenseId)
  const doneCount = task.subtasks.filter((item) => item.done).length
  const subPct = task.subtasks.length ? Math.round((doneCount / task.subtasks.length) * 100) : 0
  const repeatLabel = repeatText(task, i18n.language, t)

  function toggleMain() {
    const result = toggleTaskDone(task.id)
    if (result === 'record') setRecord(true)
  }

  const cells: { key: string; label: string; value: string }[] = []
  if (task.dueDate) {
    cells.push({
      key: 'date',
      label: t('common.date'),
      value: dueText(task.dueDate, todayISO(), i18n.language, t('common.unset'), t('common.today'), t('common.tomorrow')),
    })
  } else {
    cells.push({ key: 'date', label: t('common.date'), value: t('todo.noDate') })
  }
  if (task.dueTime) cells.push({ key: 'time', label: t('todo.time'), value: task.dueTime })
  if (repeatLabel) cells.push({ key: 'repeat', label: t('todo.repeat'), value: repeatLabel })
  if (task.dueDate) cells.push({ key: 'reminder', label: t('todo.reminder'), value: reminderText(task, t) })
  if (category) cells.push({ key: 'category', label: t('common.category'), value: displayName(category, t) })
  cells.push({ key: 'priority', label: t('todo.priority'), value: t(task.priority ? `priority.${task.priority}` : 'priority.none') })
  if (fx) cells.push({ key: 'amount', label: t('common.amount'), value: formatHKD(fx.amount) })
  if (task.tags.length) cells.push({ key: 'tags', label: t('todo.tags'), value: task.tags.join(t('common.listSep')) })

  return (
    <>
      <BottomSheet open closeLabel={t('common.close')} onClose={onClose} size="half">
        <SheetHeader
          closeLabel={t('common.close')}
          onClose={onClose}
          title={category ? displayName(category, t) : ''}
        />
        <div className="sheet-body">
          <div className="detail-hero">
            <CategoryIcon id={category?.id ?? task.categoryId} emoji={task.icon ?? category?.icon ?? '📌'} size={48} tint="transparent" />
            <h2 className={task.done ? 'detail-title done-title' : 'detail-title'}>{task.title}</h2>
            <CheckBubble on={task.done} label={t('common.done')} onClick={toggleMain} />
          </div>
          <div className="detail-grid">
            {cells.map((cell) => (
              <div key={cell.key} className="detail-cell">
                <small>{cell.label}</small>
                <strong>{cell.value}</strong>
              </div>
            ))}
          </div>
          {task.subtasks.length ? (
            <div className="card stack">
              <div className="card-head">
                {t('todo.subtask')}
                <em>{doneCount}/{task.subtasks.length}</em>
              </div>
              <div className="sub-progress">
                <span className="bar"><span style={{ width: `${subPct}%` }} /></span>
                <em>{subPct}%</em>
              </div>
              {task.subtasks.map((item) => (
                <div key={item.id} className="sub-row clickable" role="button" tabIndex={0} onClick={() => toggleSubtask(task.id, item.id)} onKeyDown={(event) => { if (event.key === 'Enter') toggleSubtask(task.id, item.id) }}>
                  <CheckBubble on={item.done} label={item.title} onClick={() => toggleSubtask(task.id, item.id)} />
                  <span className={item.done ? 'sub-name done-title' : 'sub-name'}>{item.title}</span>
                </div>
              ))}
            </div>
          ) : null}
          {task.note ? (
            <div className="card stack">
              <div className="card-head">{t('todo.note')}</div>
              <p className="detail-note">{task.note}</p>
            </div>
          ) : null}
        </div>
        <div className="sheet-foot quick-row">
          <button type="button" className="btn primary" onClick={() => setEditing(true)}>{t('common.edit')}</button>
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              if (task.repeat && !task.fixedExpenseId) setAsk(true)
              else {
                deleteTask(task.id, 'single')
                onClose()
              }
            }}
          >
            {t('common.delete')}
          </button>
        </div>
      </BottomSheet>
      {editing ? <TaskEditor task={task} onClose={() => { setEditing(false); onClose() }} /> : null}
      {ask ? <RepeatDelete ids={[task.id]} onClose={() => { setAsk(false); onClose() }} /> : null}
      {record ? <RecordDialog id={task.id} onClose={() => setRecord(false)} /> : null}
    </>
  )
}

function RecordDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { t } = useTranslation()
  const task = useStore((state) => state.tasks.find((item) => item.id === id))
  const fx = useStore((state) => state.fixedExpenses.find((item) => item.id === task?.fixedExpenseId))
  const settleFixed = useStore((state) => state.settleFixed)
  if (!task || !fx) return null
  return (
    <Dialog open title={t('todo.recordTitle')} body={task.title} onClose={onClose} closeLabel={t('common.close')}>
      <p className="money">{formatHKD(fx.amount)}</p>
      <div className="stack">
        <button type="button" className="btn primary" onClick={() => { settleFixed(id, 'record'); onClose() }}>{t('todo.recordYes')}</button>
        <button type="button" className="btn ghost" onClick={() => { settleFixed(id, 'skip'); onClose() }}>{t('todo.recordNo')}</button>
      </div>
    </Dialog>
  )
}

function RepeatDelete({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { t } = useTranslation()
  const tasks = useStore((state) => state.tasks)
  const deleteTask = useStore((state) => state.deleteTask)
  function run(mode: 'single' | 'future') {
    ids.forEach((id) => {
      const task = tasks.find((item) => item.id === id)
      if (!task) return
      deleteTask(id, task.repeat && !task.fixedExpenseId ? mode : 'single')
    })
    onClose()
  }
  return (
    <Dialog open title={t('common.delete')} onClose={onClose} closeLabel={t('common.close')}>
      <div className="stack">
        <button type="button" className="btn primary" onClick={() => run('single')}>{t('todo.thisOnly')}</button>
        <button type="button" className="btn danger" onClick={() => run('future')}>{t('todo.andFuture')}</button>
      </div>
    </Dialog>
  )
}
