import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from '../../../node_modules/react-i18next/index'
import { Pie } from '../../components/Charts.tsx'
import { MenuButton } from '../../components/Icon.tsx'
import { Mascot } from '../../components/Mascot.tsx'
import { PopMenu } from '../../components/Overlay.tsx'
import { addDays, isoDate, parseISODate, startOfWeek, todayISO, weekdayNarrow } from '../../lib/date.ts'
import { tagColor } from '../../lib/label.ts'
import { streakCount } from '../../lib/tasks.ts'
import { useStore } from '../../store/useStore.ts'
import { useUi } from '../../store/ui.ts'

type Range = '7' | '30' | 'all'
type StatKind = 'done' | 'pending'

export function StatsPage() {
  const { t, i18n } = useTranslation()
  const tasks = useStore((state) => state.tasks)
  const setDrawer = useUi((state) => state.setDrawer)
  const [range, setRange] = useState<Range>('30')
  const [kind, setKind] = useState<StatKind>('done')
  const [rangeMenu, setRangeMenu] = useState(false)
  const [yearMenu, setYearMenu] = useState(false)
  const today = todayISO()
  const thisYear = Number(today.slice(0, 4))
  const [year, setYear] = useState(thisYear)
  const heatScroll = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const node = heatScroll.current
    if (node) node.scrollLeft = year === thisYear ? node.scrollWidth : 0
  }, [year, thisYear])

  // 完成率：近 30 天
  const monthAgo = isoDate(addDays(parseISODate(today), -29))
  const rateTasks = tasks.filter((task) => task.dueDate && task.dueDate >= monthAgo && task.dueDate <= today)
  const rateDone = rateTasks.filter((task) => task.done)
  const rate = rateTasks.length ? Math.round((rateDone.length / rateTasks.length) * 100) : null
  const streak = streakCount(tasks, today)

  // 餅圖：依標籤分組，可切換已完成 / 待完成與時間範圍
  const rangeStart = range === '7' ? isoDate(addDays(parseISODate(today), -6)) : range === '30' ? monthAgo : null
  const rangeLabel = range === '7' ? t('todo.range7') : range === '30' ? t('todo.range30') : t('todo.rangeAll')
  const pool = tasks.filter((task) => (kind === 'done' ? task.done : !task.done))
  const inRange = pool.filter((task) => {
    if (!rangeStart) return true
    const day = kind === 'done' ? (task.completedAt?.slice(0, 10) ?? task.dueDate) : task.dueDate
    return day != null && day >= rangeStart && day <= today
  })
  const counts = new Map<string, number>()
  inRange.forEach((task) => {
    const key = task.tags[0] ?? ''
    counts.set(key, (counts.get(key) ?? 0) + 1)
  })
  const slices = [...counts.entries()].sort((a, b) => b[1] - a[1])
  const total = slices.reduce((sum, item) => sum + item[1], 0)

  // 年度熱力圖：直行為星期、橫列為月份
  const years = useMemo(() => {
    const set = new Set<number>([thisYear])
    tasks.forEach((task) => {
      if (task.completedAt) set.add(Number(task.completedAt.slice(0, 4)))
    })
    return [...set].sort((a, b) => b - a)
  }, [tasks, thisYear])
  const perDay = new Map<string, number>()
  tasks
    .filter((task) => task.done && task.completedAt)
    .map((task) => task.completedAt!.slice(0, 10))
    .filter((day) => day.startsWith(String(year)))
    .forEach((day) => perDay.set(day, (perDay.get(day) ?? 0) + 1))
  const dows = useMemo(() => {
    const monday = startOfWeek(new Date(2024, 0, 1))
    return Array.from({ length: 7 }, (_, index) => weekdayNarrow(addDays(monday, index), i18n.language))
  }, [i18n.language])
  const weeks = useMemo(() => {
    const jan1 = `${year}-01-01`
    const dec31 = `${year}-12-31`
    const cols: (string | null)[][] = []
    let colStart = startOfWeek(parseISODate(jan1))
    while (isoDate(colStart) <= dec31) {
      const col: (string | null)[] = []
      for (let row = 0; row < 7; row += 1) {
        const day = isoDate(addDays(colStart, row))
        col.push(day >= jan1 && day <= dec31 ? day : null)
      }
      cols.push(col)
      colStart = addDays(colStart, 7)
    }
    return cols
  }, [year])
  const monthLabels = useMemo(
    () =>
      weeks.map((col) => {
        const first = col.find((day) => day != null && day.slice(8, 10) === '01')
        if (!first) return ''
        const month = Number(first.slice(5, 7))
        return i18n.language.startsWith('en')
          ? new Date(year, month - 1, 1).toLocaleDateString('en', { month: 'short' })
          : `${month}月`
      }),
    [weeks, year, i18n.language],
  )

  return (
    <div className="page">
      <div className="page-head">
        <MenuButton label={t('nav.openMenu')} onClick={() => setDrawer(true)} />
        <strong className="head-title">{t('nav.stats')}</strong>
        <span className="icon-spacer" />
      </div>
      <div className="split">
        <article className="card stat">
          <Mascot pose="celebrate" size="sm" />
          <strong>{streak}</strong>
          <span>{t('todo.streak')}</span>
          <em className="stat-sub">{t('todo.days', { count: streak })}</em>
        </article>
        <article className="card stat">
          <strong>{rate == null ? '—' : `${rate}%`}</strong>
          <span>{t('todo.rate')}</span>
          {rate == null ? (
            <em className="stat-sub">{t('todo.noStats')}</em>
          ) : (
            <>
              <div className="rate-bar"><span style={{ width: `${rate}%` }} /></div>
              <em className="stat-sub">{t('todo.progress', { done: rateDone.length, total: rateTasks.length })}</em>
            </>
          )}
        </article>
      </div>
      <article className="card stack">
        <div className="card-head-row">
          <h3>{t('todo.pie')}</h3>
          <div className="menu-anchor">
            <button type="button" className="text-btn" onClick={() => setRangeMenu(true)}>{rangeLabel} ▾</button>
            <PopMenu open={rangeMenu} onClose={() => setRangeMenu(false)} label={t('common.close')}>
              <button type="button" className={range === '7' ? 'menu-item on' : 'menu-item'} onClick={() => { setRange('7'); setRangeMenu(false) }}>{t('todo.range7')}</button>
              <button type="button" className={range === '30' ? 'menu-item on' : 'menu-item'} onClick={() => { setRange('30'); setRangeMenu(false) }}>{t('todo.range30')}</button>
              <button type="button" className={range === 'all' ? 'menu-item on' : 'menu-item'} onClick={() => { setRange('all'); setRangeMenu(false) }}>{t('todo.rangeAll')}</button>
            </PopMenu>
          </div>
        </div>
        <div className="seg">
          <button type="button" className={kind === 'done' ? 'on' : ''} onClick={() => setKind('done')}>{t('todo.statusDone')}</button>
          <button type="button" className={kind === 'pending' ? 'on' : ''} onClick={() => setKind('pending')}>{t('todo.statPending')}</button>
        </div>
        {total ? (
          <div className="chart-row">
            <div className="donut-wrap">
              <Pie donut slices={slices.map((item) => ({ amount: item[1], color: item[0] ? tagColor(item[0]) : '#8E8AA3' }))} />
              <div className="donut-center">
                <strong>{total}</strong>
                <small>{kind === 'done' ? t('todo.statusDone') : t('todo.statPending')}</small>
              </div>
            </div>
            <ul className="legend">
              {slices.slice(0, 5).map((item) => (
                <li key={item[0] || 'other'}>
                  <i style={{ background: item[0] ? tagColor(item[0]) : '#8E8AA3' }} />
                  {item[0] || t('cat.todoOther')}
                  <b>{item[1]} · {Math.round((item[1] / total) * 100)}%</b>
                </li>
              ))}
            </ul>
          </div>
        ) : <p className="muted">{t('todo.noStats')}</p>}
      </article>
      <article className="card stack">
        <div className="card-head-row">
          <h3>{t('todo.yearHeat')}</h3>
          <div className="menu-anchor">
            <button type="button" className="text-btn" onClick={() => setYearMenu(true)}>{year} ▾</button>
            <PopMenu open={yearMenu} onClose={() => setYearMenu(false)} label={t('common.close')}>
              {years.map((item) => (
                <button key={item} type="button" className={item === year ? 'menu-item on' : 'menu-item'} onClick={() => { setYear(item); setYearMenu(false) }}>{item}</button>
              ))}
            </PopMenu>
          </div>
        </div>
        <div className="year-heat-row">
          <div className="year-heat-dow">{dows.map((dow, index) => <span key={`${dow}-${index}`}>{dow}</span>)}</div>
          <div className="year-heat-scroll" ref={heatScroll}>
            <div className="year-heat">
              {weeks.map((col, colIndex) =>
                col.map((day, row) => {
                  if (!day) return <i key={`${colIndex}-${row}`} style={{ background: 'transparent' }} />
                  const count = perDay.get(day) ?? 0
                  const level = count >= 3 ? 'l3' : count === 2 ? 'l2' : count === 1 ? 'l1' : ''
                  return <i key={day} className={level} title={`${day} · ${count}`} />
                }),
              )}
            </div>
            <div className="year-heat-months">
              {monthLabels.map((label, index) => <span key={index}>{label}</span>)}
            </div>
          </div>
        </div>
        <div className="heat-legend">
          {t('todo.heatLess')} <i /> <i className="l1" /> <i className="l2" /> <i className="l3" /> {t('todo.heatMore')}
        </div>
      </article>
    </div>
  )
}
