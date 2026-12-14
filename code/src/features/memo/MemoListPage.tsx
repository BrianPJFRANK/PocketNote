import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from '../../../node_modules/react-i18next/index'
import type { Memo } from '../../domain/types.ts'
import { Icon, MenuButton } from '../../components/Icon.tsx'
import { Dialog, EmptyState, PopMenu, SearchField } from '../../components/Overlay.tsx'
import { addDays, isoDate, parseISODate, todayISO } from '../../lib/date.ts'
import { sha256 } from '../../lib/hash.ts'
import { useFab } from '../../lib/useFab.ts'
import { useStore } from '../../store/useStore.ts'
import { useUi } from '../../store/ui.ts'

type SortMode = 'updated' | 'created' | 'title'
type Translate = ReturnType<typeof useTranslation>['t']

function caption(iso: string): string {
  const day = iso.slice(0, 10)
  const today = todayISO()
  if (day === today) return iso.slice(11, 16)
  const dd = String(Number(day.slice(8, 10)))
  const mm = String(Number(day.slice(5, 7)))
  if (day.slice(0, 4) === today.slice(0, 4)) return `${dd}/${mm}`
  return `${dd}/${mm}/${day.slice(2, 4)}`
}

function fallbackTitle(memo: Memo, t: Translate): string {
  const day = memo.createdAt.slice(0, 10)
  return `${t('memo.textNote')} ${Number(day.slice(8, 10))}/${Number(day.slice(5, 7))}`
}

export function MemoListPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const setDrawer = useUi((state) => state.setDrawer)
  const showToast = useUi((state) => state.showToast)
  const memos = useStore((state) => state.memos)
  const settings = useStore((state) => state.settings)
  const trashMemos = useStore((state) => state.trashMemos)
  const updateMemo = useStore((state) => state.updateMemo)
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('updated')
  const [sortOpen, setSortOpen] = useState(false)
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [stuck, setStuck] = useState(false)
  const [progress, setProgress] = useState(0)
  const [askDelete, setAskDelete] = useState(false)
  const [lockFlow, setLockFlow] = useState<{ mode: 'open' | 'unlock'; ids: string[] } | null>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const heroRef = useRef<HTMLDivElement>(null)
  const alive = memos.filter((memo) => !memo.deletedAt)
  useFab(!picking, () => navigate('/memo/new'))
  const filtered = alive.filter((memo) => {
    const needle = query.trim().toLowerCase()
    if (!needle) return true
    return `${memo.title}\n${memo.body}`.toLowerCase().includes(needle)
  })
  const pinned = sortMemos(filtered.filter((memo) => memo.pinned), sortMode, i18n.language)
  const groups = groupMemos(filtered.filter((memo) => !memo.pinned), sortMode, i18n.language, t)
  const empty = !alive.length
  const noMatch = !empty && !filtered.length
  const allPicked = filtered.length > 0 && picked.length === filtered.length
  const pillOn = picking && picked.length > 0

  const sortLabel: Record<SortMode, string> = {
    updated: t('memo.sortUpdated'),
    created: t('memo.sortCreated'),
    title: t('memo.sortTitle'),
  }

  useEffect(() => {
    const node = pageRef.current
    if (!node) return
    function onScroll() {
      const heroH = heroRef.current?.offsetHeight ?? 240
      const top = node!.scrollTop
      setProgress(Math.min(1, Math.max(0, top / heroH)))
      setStuck(top > heroH - 8)
    }
    node.addEventListener('scroll', onScroll, { passive: true })
    return () => node.removeEventListener('scroll', onScroll)
  }, [])

  function startPicking(id?: string) {
    setPicking(true)
    setPicked(id ? [id] : [])
  }

  function stopPicking() {
    setPicking(false)
    setPicked([])
  }

  function toggleAll() {
    setPicked(allPicked ? [] : filtered.map((memo) => memo.id))
  }

  function toggleGroup(ids: string[]) {
    const every = ids.every((id) => picked.includes(id))
    setPicked(every ? picked.filter((id) => !ids.includes(id)) : [...new Set([...picked, ...ids])])
  }

  function openMemo(memo: Memo) {
    if (memo.locked) {
      if (!settings.passwordHash) {
        showToast(t('memo.noPassword'))
        return
      }
      setLockFlow({ mode: 'open', ids: [memo.id] })
      return
    }
    navigate(`/memo/edit/${memo.id}`)
  }

  function lockPicked() {
    if (!settings.passwordHash) {
      showToast(t('memo.noPassword'))
      return
    }
    const targets = memos.filter((memo) => picked.includes(memo.id))
    if (targets.every((memo) => memo.locked)) setLockFlow({ mode: 'unlock', ids: picked })
    else {
      picked.forEach((id) => updateMemo(id, { locked: true }))
      stopPicking()
    }
  }

  function toTop() {
    pageRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const heroTitle = picking ? (picked.length ? t('memo.selected', { count: picked.length }) : t('memo.selectNotes')) : t('memo.allNotes')
  const lockLabel = memos.filter((memo) => picked.includes(memo.id)).every((memo) => memo.locked) ? t('memo.unlock') : t('memo.lock')

  return (
    <div className="page memo-page" ref={pageRef}>
      <div
        className="memo-hero"
        ref={heroRef}
        style={{ opacity: Math.max(0, 1 - Math.sqrt(progress) * 1.8), transform: `translateY(${-progress * 24}px)` }}
      >
        {!picking ? (
          <span className="memo-hero-menu">
            <MenuButton label={t('nav.openMenu')} onClick={() => setDrawer(true)} />
          </span>
        ) : null}
        <h1>{heroTitle}</h1>
        {!picking ? <p>{t('memo.notesCount', { count: alive.length })}</p> : null}
      </div>
      <div className={stuck ? 'memo-stick stuck' : 'memo-stick'}>
        <div className="memo-stick-search">
          <div className="grow"><SearchField value={query} onChange={setQuery} placeholder={t('common.search')} /></div>
        </div>
        <div className="memo-stick-opts">
          {stuck && !picking ? <MenuButton label={t('nav.openMenu')} onClick={() => setDrawer(true)} /> : null}
          {picking ? (
            <button type="button" className="select-all" onClick={toggleAll}>
              <span className={allPicked ? 'tick static on' : 'tick static'}>{allPicked ? <Icon name="check" size={14} /> : null}</span>
              {t('memo.selectAll')}
            </button>
          ) : null}
          <span className="grow" />
          {picking ? (
            <button type="button" className="text-btn" onClick={stopPicking}>{t('common.cancel')}</button>
          ) : (
            <>
              <button type="button" className="icon-btn" aria-label={t('memo.trash')} onClick={() => navigate('/memo/trash')}>
                <Icon name="trash" size={20} />
              </button>
              <div className="menu-anchor">
                <button type="button" className="icon-btn" aria-label={sortLabel[sortMode]} onClick={() => setSortOpen((open) => !open)}>
                  <Icon name="sort" size={20} />
                </button>
                <PopMenu open={sortOpen} onClose={() => setSortOpen(false)} label={t('common.close')}>
                  <button type="button" className={sortMode === 'updated' ? 'menu-item on' : 'menu-item'} onClick={() => { setSortMode('updated'); setSortOpen(false) }}>{t('memo.sortUpdated')}</button>
                  <button type="button" className={sortMode === 'created' ? 'menu-item on' : 'menu-item'} onClick={() => { setSortMode('created'); setSortOpen(false) }}>{t('memo.sortCreated')}</button>
                  <button type="button" className={sortMode === 'title' ? 'menu-item on' : 'menu-item'} onClick={() => { setSortMode('title'); setSortOpen(false) }}>{t('memo.sortTitle')}</button>
                </PopMenu>
              </div>
              <button type="button" className="icon-btn" aria-label={t('todo.multi')} onClick={() => startPicking()}>
                <Icon name="select" size={20} />
              </button>
            </>
          )}
        </div>
      </div>
      {empty || noMatch ? <EmptyState text={noMatch ? t('memo.noMatch') : t('memo.empty')} compact={noMatch} pose="memo-empty" /> : (
        <>
          {pinned.length ? <MemoGroup title={t('memo.pinned')} memos={pinned} picking={picking} picked={picked} onPick={(id) => setPicked(toggle(picked, id))} onGroup={toggleGroup} onLongPress={startPicking} onOpen={openMemo} onPin={(id, on) => updateMemo(id, { pinned: on })} /> : null}
          {groups.map((group) => (
            <MemoGroup key={group.key} title={group.label} memos={group.memos} picking={picking} picked={picked} onPick={(id) => setPicked(toggle(picked, id))} onGroup={toggleGroup} onLongPress={startPicking} onOpen={openMemo} onPin={(id, on) => updateMemo(id, { pinned: on })} />
          ))}
        </>
      )}
      {stuck && !pillOn ? (
        <button type="button" className="to-top" aria-label={t('common.back')} onClick={toTop}>↑</button>
      ) : null}
      {pillOn ? (
        <div className="memo-pill">
          <button type="button" onClick={lockPicked}>🔒 {lockLabel}</button>
          <button type="button" className="pill-danger" onClick={() => setAskDelete(true)}>🗑 {t('common.delete')}</button>
        </div>
      ) : null}
      <Dialog open={askDelete} title={t('common.delete')} body={t('memo.deleteAsk')} onClose={() => setAskDelete(false)} closeLabel={t('common.cancel')}>
        <div className="quick-row">
          <button type="button" className="btn ghost" onClick={() => setAskDelete(false)}>{t('common.cancel')}</button>
          <button type="button" className="btn danger" onClick={() => { trashMemos(picked); setAskDelete(false); stopPicking() }}>{t('common.delete')}</button>
        </div>
      </Dialog>
      <LockDialog
        flow={lockFlow}
        hash={settings.passwordHash}
        onClose={() => setLockFlow(null)}
        onSuccess={() => {
          if (!lockFlow) return
          if (lockFlow.mode === 'open') navigate(`/memo/edit/${lockFlow.ids[0]}`)
          else {
            lockFlow.ids.forEach((id) => updateMemo(id, { locked: false }))
            stopPicking()
          }
          setLockFlow(null)
        }}
      />
    </div>
  )
}

function LockDialog({ flow, hash, onClose, onSuccess }: { flow: { mode: 'open' | 'unlock'; ids: string[] } | null; hash: string | null; onClose: () => void; onSuccess: () => void }) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    setPassword('')
    setError('')
  }, [flow])
  async function verify() {
    if ((await sha256(password)) === hash) onSuccess()
    else setError(t('lock.wrong'))
  }
  return (
    <Dialog open={!!flow} title={flow?.mode === 'unlock' ? t('memo.unlock') : t('memo.lock')} body={t('memo.lockHint')} onClose={onClose} closeLabel={t('common.cancel')}>
      <input
        className="field"
        type="password"
        value={password}
        autoFocus
        placeholder={t('lock.password')}
        onChange={(event) => setPassword(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') void verify() }}
      />
      {error ? <p className="field-error">{error}</p> : null}
      <button type="button" className="btn primary wide" onClick={() => void verify()}>{t('lock.unlock')}</button>
    </Dialog>
  )
}

function MemoGroup({ title, memos, picking, picked, onPick, onGroup, onLongPress, onOpen, onPin }: { title: string; memos: Memo[]; picking: boolean; picked: string[]; onPick: (id: string) => void; onGroup: (ids: string[]) => void; onLongPress: (id: string) => void; onOpen: (memo: Memo) => void; onPin: (id: string, on: boolean) => void }) {
  const ids = memos.map((memo) => memo.id)
  const allOn = ids.every((id) => picked.includes(id))
  return (
    <section>
      <h3 className={picking ? 'group-label picking' : 'group-label'}>
        <span
          className={allOn ? 'gtick tick static on' : 'gtick tick static'}
          role="button"
          tabIndex={picking ? 0 : -1}
          onClick={() => onGroup(ids)}
          onKeyDown={(event) => { if (event.key === 'Enter') onGroup(ids) }}
        >
          {allOn ? <Icon name="check" size={14} /> : null}
        </span>
        <span className="group-text">{title}<small>{memos.length}</small></span>
      </h3>
      <div className="memo-grid">
        {memos.map((memo) => (
          <MemoCell key={memo.id} memo={memo} picking={picking} picked={picked.includes(memo.id)} onPick={onPick} onLongPress={onLongPress} onOpen={onOpen} onPin={onPin} />
        ))}
      </div>
    </section>
  )
}

function MemoCell({ memo, picking, picked, onPick, onLongPress, onOpen, onPin }: { memo: Memo; picking: boolean; picked: boolean; onPick: (id: string) => void; onLongPress: (id: string) => void; onOpen: (memo: Memo) => void; onPin: (id: string, on: boolean) => void }) {
  const { t } = useTranslation()
  const timer = useRef(0)
  const fired = useRef(false)
  const preview = memo.body.split('\n').filter((line) => line.trim()).slice(0, 4).join('\n')
  const title = memo.locked ? fallbackTitle(memo, t) : memo.title.trim() || fallbackTitle(memo, t)

  function down() {
    fired.current = false
    timer.current = window.setTimeout(() => {
      fired.current = true
      onLongPress(memo.id)
    }, 480)
  }
  function up() {
    window.clearTimeout(timer.current)
  }
  function open() {
    if (fired.current) {
      fired.current = false
      return
    }
    if (picking) onPick(memo.id)
    else onOpen(memo)
  }

  return (
    <div className="memo-cell">
      <div
        className={memo.locked ? 'memo-card locked' : 'memo-card'}
        role="button"
        tabIndex={0}
        onPointerDown={down}
        onPointerUp={up}
        onPointerLeave={up}
        onPointerCancel={up}
        onClick={open}
        onKeyDown={(event) => { if (event.key === 'Enter') open() }}
      >
        {picking ? (
          <span className={picked ? 'tick on' : 'tick'}>{picked ? <Icon name="check" size={14} /> : null}</span>
        ) : (
          <button
            type="button"
            className={memo.pinned ? 'memo-pin on' : 'memo-pin'}
            aria-label={memo.pinned ? t('memo.unpin') : t('memo.pinned')}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => { event.stopPropagation(); onPin(memo.id, !memo.pinned) }}
          >
            <Icon name="pin" size={15} />
          </button>
        )}
        <p className="memo-body">{preview || ' '}</p>
        {memo.locked ? <span className="memo-lock-emoji">🔒</span> : null}
      </div>
      <button type="button" className="memo-cap" onClick={open}>
        <strong>{title}</strong>
        <em>{caption(memo.updatedAt)}</em>
      </button>
    </div>
  )
}

function sortMemos(memos: Memo[], mode: SortMode, locale: string): Memo[] {
  return [...memos].sort((a, b) => {
    if (mode === 'title') return a.title.localeCompare(b.title, locale)
    if (mode === 'created') return b.createdAt.localeCompare(a.createdAt)
    return b.updatedAt.localeCompare(a.updatedAt)
  })
}

function groupMemos(memos: Memo[], mode: SortMode, locale: string, t: Translate): { key: string; label: string; memos: Memo[] }[] {
  const today = todayISO()
  const weekEdge = isoDate(addDays(parseISODate(today), -6))
  const thisMonth = today.slice(0, 7)
  const thisYear = today.slice(0, 4)
  const groups = new Map<string, { label: string; memos: Memo[] }>()
  const order: string[] = []
  function push(key: string, label: string, memo: Memo) {
    if (!groups.has(key)) {
      groups.set(key, { label, memos: [] })
      order.push(key)
    }
    groups.get(key)!.memos.push(memo)
  }
  ;[...memos]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .forEach((memo) => {
      const day = memo.updatedAt.slice(0, 10)
      if (day === today) push('today', t('common.today'), memo)
      else if (day >= weekEdge) push('week', t('todo.week'), memo)
      else if (day.slice(0, 7) === thisMonth) push('month', t('todo.month'), memo)
      else if (day.slice(0, 4) === thisYear) {
        const month = Number(day.slice(5, 7))
        push(`m-${day.slice(0, 7)}`, locale.startsWith('en') ? new Date(Number(thisYear), month - 1, 1).toLocaleDateString('en', { month: 'long' }) : `${month}月`, memo)
      } else push(`y-${day.slice(0, 4)}`, day.slice(0, 4), memo)
    })
  return order.map((key) => ({ key, label: groups.get(key)!.label, memos: sortMemos(groups.get(key)!.memos, mode, locale) }))
}

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id]
}
