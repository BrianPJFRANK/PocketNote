import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from '../../../node_modules/react-i18next/index'
import { Icon } from '../../components/Icon.tsx'
import { Dialog, PopMenu } from '../../components/Overlay.tsx'
import { formatStamp } from '../../lib/date.ts'
import { sha256 } from '../../lib/hash.ts'
import { useStore } from '../../store/useStore.ts'
import { useUi } from '../../store/ui.ts'

const COLORS = ['#3B2A54', '#7C3AED', '#B91C1C', '#C2410C', '#2C624C', '#1D4ED8']
const INK = '#3B2A54'

export function MemoEditPage() {
  const { id } = useParams()
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const memos = useStore((state) => state.memos)
  const settings = useStore((state) => state.settings)
  const addMemo = useStore((state) => state.addMemo)
  const updateMemo = useStore((state) => state.updateMemo)
  const trashMemos = useStore((state) => state.trashMemos)
  const destroyMemo = useStore((state) => state.destroyMemo)
  const showToast = useUi((state) => state.showToast)
  const existing = memos.find((memo) => memo.id === id)
  const [title, setTitle] = useState(existing?.title ?? '')
  const [body, setBody] = useState(existing?.body ?? '')
  const [color, setColor] = useState(existing?.color ?? INK)
  const [fontSize, setFontSize] = useState(existing?.fontSize && existing.fontSize >= 6 && existing.fontSize <= 64 ? existing.fontSize : 17)
  const [titleOpen, setTitleOpen] = useState(false)
  const [reading, setReading] = useState(false)
  const [more, setMore] = useState(false)
  const [askDelete, setAskDelete] = useState(false)
  const [tool, setTool] = useState<'color' | 'size' | null>(null)
  const [lockAsk, setLockAsk] = useState(false)
  const [rev, setRev] = useState(0)
  const created = useRef<string | null>(id && id !== 'new' ? id : null)
  const bornHere = useRef(!id)
  const titleRef = useRef(title)
  const bodyRef = useRef(body)
  const history = useRef<string[]>([existing?.body ?? ''])
  const cursor = useRef(0)
  const titleInput = useRef<HTMLInputElement>(null)
  titleRef.current = title
  bodyRef.current = body
  const dirty = useRef(false)

  useEffect(() => {
    return () => {
      if (bornHere.current && created.current && !titleRef.current.trim() && !bodyRef.current.trim()) destroyMemo(created.current)
    }
  }, [destroyMemo])

  useEffect(() => {
    if (!dirty.current) return
    if (!title.trim() && !body.trim()) return
    const nextTitle = title.slice(0, 15)
    if (!created.current) {
      const memo = addMemo({ title: nextTitle, body })
      created.current = memo.id
      updateMemo(memo.id, { color, fontSize })
      navigate(`/memo/edit/${memo.id}`, { replace: true })
      return
    }
    updateMemo(created.current, { title: nextTitle, body, color, fontSize })
  }, [title, body, color, fontSize, addMemo, updateMemo, navigate])

  useEffect(() => {
    if (titleOpen) titleInput.current?.focus()
  }, [titleOpen])

  const current = memos.find((memo) => memo.id === (created.current ?? id)) ?? existing
  const canUndo = cursor.current > 0
  const canRedo = cursor.current < history.current.length - 1

  function writeBody(next: string) {
    dirty.current = true
    setBody(next)
    const stack = history.current
    if (stack[cursor.current] === next) return
    stack.splice(cursor.current + 1)
    stack.push(next)
    cursor.current = stack.length - 1
    setRev((value) => value + 1)
  }

  function undo() {
    if (cursor.current <= 0) return
    cursor.current -= 1
    dirty.current = true
    setBody(history.current[cursor.current])
    setRev((value) => value + 1)
  }

  function redo() {
    if (cursor.current >= history.current.length - 1) return
    cursor.current += 1
    dirty.current = true
    setBody(history.current[cursor.current])
    setRev((value) => value + 1)
  }

  function toggleLock() {
    if (!current) return
    if (!settings.passwordHash) {
      showToast(t('memo.noPassword'))
      return
    }
    if (current.locked) setLockAsk(true)
    else updateMemo(current.id, { locked: true })
  }

  return (
    <div className="page editor-page memo-editor-page">
      <div className="memo-editor">
        <header className={['memo-edit-head', titleOpen ? 'open' : '', more ? 'menu-open' : ''].filter(Boolean).join(' ')}>
          <div className="memo-edit-bar">
            <button
              type="button"
              className={titleOpen ? 'icon-btn memo-edit-back open' : 'icon-btn memo-edit-back'}
              aria-label={titleOpen ? t('common.close') : t('common.back')}
              onClick={() => (titleOpen ? setTitleOpen(false) : navigate('/memo'))}
            >
              <Icon name="back" />
            </button>
            <button type="button" className="memo-edit-title" onClick={() => setTitleOpen(true)}>
              {title.trim() || t('memo.title')}
            </button>
            <button
              type="button"
              className={reading ? 'icon-btn on' : 'icon-btn'}
              aria-label={reading ? t('memo.editMode') : t('memo.readMode')}
              aria-pressed={reading}
              onClick={() => setReading((value) => !value)}
            >
              <Icon name="eye" />
            </button>
            <button
              type="button"
              className={current?.pinned ? 'icon-btn on' : 'icon-btn'}
              aria-label={current?.pinned ? t('memo.unpin') : t('memo.pinned')}
              onClick={() => { if (current) updateMemo(current.id, { pinned: !current.pinned }) }}
            >
              <Icon name="pin" />
            </button>
            <div className="menu-anchor">
              <button type="button" className="icon-btn" aria-label={t('common.more')} onClick={() => setMore((open) => !open)}>
                <Icon name="more" />
              </button>
              <PopMenu open={more} onClose={() => setMore(false)} label={t('common.close')}>
                <button type="button" className="menu-item" onClick={() => { setMore(false); toggleLock() }}>{current?.locked ? t('memo.unlock') : t('memo.lock')}</button>
                <button type="button" className="menu-item" onClick={() => { setMore(false); setAskDelete(true) }}>{t('common.delete')}</button>
              </PopMenu>
            </div>
          </div>
          <div className="memo-edit-expand">
            <input
              ref={titleInput}
              className="memo-edit-name"
              maxLength={15}
              value={title.slice(0, 15)}
              placeholder={t('memo.title')}
              onChange={(event) => { dirty.current = true; setTitle(event.target.value.slice(0, 15)) }}
            />
            <div className="memo-edit-times">
              <span>{t('memo.lastEdited', { time: current ? formatStamp(current.updatedAt, i18n.language) : '—' })}</span>
              <span>{t('memo.createdStamp', { time: current ? formatStamp(current.createdAt, i18n.language) : '—' })}</span>
            </div>
          </div>
        </header>
        {titleOpen ? <button type="button" className="memo-edit-mask" aria-label={t('common.close')} onClick={() => setTitleOpen(false)} /> : null}
        <div className="memo-edit-scroll">
          <textarea
            className="memo-edit-body"
            style={{ color, fontSize }}
            readOnly={reading}
            value={body}
            placeholder={reading ? '' : t('memo.write')}
            onChange={(event) => writeBody(event.target.value)}
          />
        </div>
        <div className="memo-capsule-wrap">
          {tool ? (
            <div className="memo-capsule-pop">
              {tool === 'color'
                ? COLORS.map((item) => (
                  <button key={item} type="button" className={color === item ? 'swatch on' : 'swatch'} style={{ background: item }} aria-label={item} onClick={() => { dirty.current = true; setColor(item); setTool(null) }} />
                ))
                : (
                  <label className="size-slider">
                    <input type="range" min={6} max={64} value={fontSize} aria-label={t('memo.fontSize')} onChange={(event) => { dirty.current = true; setFontSize(Number(event.target.value)) }} />
                    <span>{fontSize}</span>
                  </label>
                )}
            </div>
          ) : null}
          <div className="memo-capsule" data-rev={rev}>
            <button type="button" aria-label={t('memo.fontColor')} onClick={() => setTool(tool === 'color' ? null : 'color')}>
              <i style={{ background: color }} />
            </button>
            <button type="button" aria-label={t('memo.fontSize')} onClick={() => setTool(tool === 'size' ? null : 'size')}>A</button>
            <button type="button" aria-label={t('memo.undo')} disabled={!canUndo || reading} onClick={undo}><Icon name="undo" size={18} /></button>
            <button type="button" aria-label={t('memo.redo')} disabled={!canRedo || reading} onClick={redo}><Icon name="redo" size={18} /></button>
          </div>
        </div>
      </div>
      <Dialog open={askDelete} title={t('common.delete')} body={t('memo.deleteAsk')} onClose={() => setAskDelete(false)} closeLabel={t('common.cancel')}>
        <div className="quick-row">
          <button type="button" className="btn ghost" onClick={() => setAskDelete(false)}>{t('common.cancel')}</button>
          <button type="button" className="btn danger" onClick={() => { if (current) trashMemos([current.id]); navigate('/memo') }}>{t('common.delete')}</button>
        </div>
      </Dialog>
      <UnlockDialog
        open={lockAsk}
        hash={settings.passwordHash}
        onClose={() => setLockAsk(false)}
        onSuccess={() => { if (current) updateMemo(current.id, { locked: false }); setLockAsk(false) }}
      />
    </div>
  )
}

function UnlockDialog({ open, hash, onClose, onSuccess }: { open: boolean; hash: string | null; onClose: () => void; onSuccess: () => void }) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    setPassword('')
    setError('')
  }, [open])
  async function verify() {
    if ((await sha256(password)) === hash) onSuccess()
    else setError(t('lock.wrong'))
  }
  return (
    <Dialog open={open} title={t('memo.unlock')} body={t('memo.lockHint')} onClose={onClose} closeLabel={t('common.cancel')}>
      <input className="field" type="password" value={password} placeholder={t('lock.password')} onChange={(event) => setPassword(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void verify() }} />
      {error ? <p className="field-error">{error}</p> : null}
      <button type="button" className="btn primary wide" onClick={() => void verify()}>{t('lock.unlock')}</button>
    </Dialog>
  )
}
