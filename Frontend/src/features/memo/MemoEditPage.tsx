import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { Icon } from '../../components/Icon.tsx'
import { BottomSheet, Dialog, PopMenu, SheetHeader } from '../../components/Overlay.tsx'
import { formatStamp } from '../../lib/date.ts'
import { useStore } from '../../store/useStore.ts'

const tagPalette = ['#0EA5E9', '#F97316', '#22C55E', '#A855F7', '#E11D48', '#0891B2', '#CA8A04', '#4F46E5', '#14B8A6', '#FB7185']

function tagColor(name: string): string {
  let hash = 0
  for (const char of name) hash = (hash * 33 + char.charCodeAt(0)) >>> 0
  return tagPalette[hash % tagPalette.length]
}

export function MemoEditPage() {
  const { id } = useParams()
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const memos = useStore((state) => state.memos)
  const addMemo = useStore((state) => state.addMemo)
  const updateMemo = useStore((state) => state.updateMemo)
  const trashMemos = useStore((state) => state.trashMemos)
  const destroyMemo = useStore((state) => state.destroyMemo)
  const existing = memos.find((memo) => memo.id === id)
  const [title, setTitle] = useState(existing?.title ?? '')
  const [body, setBody] = useState(existing?.body ?? '')
  const [more, setMore] = useState(false)
  const [sheet, setSheet] = useState(false)
  const [askDelete, setAskDelete] = useState(false)
  const created = useRef<string | null>(id && id !== 'new' ? id : null)
  const bornHere = useRef(!id)
  const titleRef = useRef(title)
  const bodyRef = useRef(body)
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
    if (!created.current) {
      const memo = addMemo({ title, body })
      created.current = memo.id
      navigate(`/memo/edit/${memo.id}`, { replace: true })
      return
    }
    updateMemo(created.current, { title, body })
  }, [title, body, addMemo, updateMemo, navigate])

  const current = memos.find((memo) => memo.id === (created.current ?? id)) ?? existing
  const words = [...body].length

  return (
    <div className="page editor-page">
      <div className="page-head">
        <button type="button" className="icon-btn" aria-label={t('common.back')} onClick={() => navigate('/memo')}><Icon name="back" /></button>
        <span className="grow" />
        <button type="button" className={current?.pinned ? 'icon-btn on' : 'icon-btn'} aria-label={current?.pinned ? t('memo.unpin') : t('memo.pinned')} onClick={() => { if (current) updateMemo(current.id, { pinned: !current.pinned }) }}>
          <Icon name="pin" />
        </button>
        <div className="menu-anchor">
          <button type="button" className="icon-btn" aria-label={t('common.more')} onClick={() => setMore((open) => !open)}><Icon name="more" /></button>
          <PopMenu open={more} onClose={() => setMore(false)} label={t('common.close')}>
            <button type="button" className="menu-item" onClick={() => { setMore(false); setSheet(true) }}>{t('memo.sheet')}</button>
            <button type="button" className="menu-item" onClick={() => { setMore(false); setAskDelete(true) }}>{t('common.delete')}</button>
          </PopMenu>
        </div>
      </div>
      {current ? (
        <div className="memo-meta">
          {current.categories.map((item) => (
            <button key={`c-${item}`} type="button" className="memo-tag" onClick={() => setSheet(true)}>
              <i style={{ background: tagColor(item) }} />
              <span>{item}</span>
            </button>
          ))}
          {current.tags.map((item) => (
            <button key={`t-${item}`} type="button" className="memo-tag" onClick={() => setSheet(true)}>
              <i style={{ background: tagColor(item) }} />
              <span>#{item}</span>
            </button>
          ))}
          <button type="button" className="chip add-ghost" onClick={() => setSheet(true)}>+ {t('memo.sheet')}</button>
        </div>
      ) : null}
      <input className="title-input" value={title} placeholder={t('memo.title')} onChange={(event) => { dirty.current = true; setTitle(event.target.value) }} />
      <hr className="editor-rule" />
      <textarea className="body-input" value={body} placeholder={t('memo.write')} onChange={(event) => { dirty.current = true; setBody(event.target.value) }} />
      <div className="memo-footbar">
        <span>{current ? t('memo.lastEdited', { time: formatStamp(current.updatedAt, i18n.language) }) : ''}</span>
        <span>{t('memo.wordCount', { count: words })}</span>
      </div>
      {current ? <TagSheet memoId={current.id} open={sheet} onClose={() => setSheet(false)} /> : null}
      <Dialog open={askDelete} title={t('common.delete')} body={t('memo.deleteAsk')} onClose={() => setAskDelete(false)} closeLabel={t('common.cancel')}>
        <div className="quick-row">
          <button type="button" className="btn ghost" onClick={() => setAskDelete(false)}>{t('common.cancel')}</button>
          <button type="button" className="btn danger" onClick={() => { if (current) trashMemos([current.id]); navigate('/memo') }}>{t('common.delete')}</button>
        </div>
      </Dialog>
    </div>
  )
}

function TagSheet({ memoId, open, onClose }: { memoId: string; open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const memo = useStore((state) => state.memos.find((item) => item.id === memoId))
  const updateMemo = useStore((state) => state.updateMemo)
  const [category, setCategory] = useState('')
  const [tag, setTag] = useState('')
  if (!memo) return null
  function add(kind: 'categories' | 'tags', value: string) {
    const next = value.trim()
    if (!next || memo![kind].includes(next)) return
    updateMemo(memoId, { [kind]: [...memo![kind], next] })
  }
  return (
    <BottomSheet open={open} onClose={onClose} closeLabel={t('common.close')}>
      <SheetHeader title={t('memo.sheet')} onClose={onClose} closeLabel={t('common.close')} />
      <div className="sheet-body stack">
        <h3>{t('memo.categories')}</h3>
        <div className="chips">
          {memo.categories.map((item) => <span key={item} className="chip">{item}<button type="button" onClick={() => updateMemo(memoId, { categories: memo.categories.filter((entry) => entry !== item) })}>×</button></span>)}
          <input className="chip-input" value={category} placeholder={t('memo.addCategory')} onChange={(event) => setCategory(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { add('categories', category); setCategory('') } }} />
        </div>
        <h3>{t('memo.tags')}</h3>
        <div className="chips">
          {memo.tags.map((item) => <span key={item} className="chip">{item}<button type="button" onClick={() => updateMemo(memoId, { tags: memo.tags.filter((entry) => entry !== item) })}>×</button></span>)}
          <input className="chip-input" value={tag} placeholder={t('memo.addTag')} onChange={(event) => setTag(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { add('tags', tag); setTag('') } }} />
        </div>
      </div>
    </BottomSheet>
  )
}
