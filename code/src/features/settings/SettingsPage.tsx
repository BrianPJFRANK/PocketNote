import { useContext, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from "react-i18next"
import type { Locale, ModuleId } from '../../domain/types.ts'
import { Icon } from '../../components/Icon.tsx'
import appIcon from '../../assets/general_components/AppIcon.jpeg'
import { BottomSheet, Dialog, SheetHeader } from '../../components/Overlay.tsx'
import { Switch } from '../../components/Icon.tsx'
import { biometricAvailable, registerBiometric } from '../../lib/biometric.ts'
import { toCsv, toWorkbook, type ExportTable } from '../../lib/exportFile.ts'
import { sha256 } from '../../lib/hash.ts'
import { displayName } from '../../lib/label.ts'
import { formatStamp } from '../../lib/date.ts'
import { modulePath } from '../../lib/routes.ts'
import { restoreSnapshot } from '../../data/restore.ts'
import { toSnapshot } from '../../data/persist.ts'
import { downloadBackup, listRemoteBackups, uploadBackup, type RemoteBackup } from '../../platform/drive.ts'
import { consumeGoogleIntent, GoogleError, googleConfigured, signInGoogle, signOutGoogle } from '../../platform/google.ts'
import { saveExport } from '../../platform/shareFile.ts'
import { SessionContext } from '../../session.ts'
import { useStore } from '../../store/useStore.ts'
import { useUi } from '../../store/ui.ts'

const locales: Locale[] = ['zh-TW', 'zh-CN', 'en']
const modules: ModuleId[] = ['todo', 'ledger', 'memo']

export function SettingsPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const back = (location.state as { back?: string } | null)?.back
  const session = useContext(SessionContext)
  const settings = useStore((state) => state.settings)
  const setLocale = useStore((state) => state.setLocale)
  const setDefaultModule = useStore((state) => state.setDefaultModule)
  const enableLock = useStore((state) => state.enableLock)
  const disableLock = useStore((state) => state.disableLock)
  const setAppLock = useStore((state) => state.setAppLock)
  const setPasswordHash = useStore((state) => state.setPasswordHash)
  const setBiometric = useStore((state) => state.setBiometric)
  const setGoogleEmail = useStore((state) => state.setGoogleEmail)
  const setMailboxEmail = useStore((state) => state.setMailboxEmail)
  const transactions = useStore((state) => state.transactions)
  const tasks = useStore((state) => state.tasks)
  const memos = useStore((state) => state.memos)
  const categories = useStore((state) => state.categories)
  const accounts = useStore((state) => state.accounts)
  const showToast = useUi((state) => state.showToast)
  const flashBlink = useUi((state) => state.flashBlink)
  const [sheet, setSheet] = useState<'lang' | 'home' | 'backup' | 'signin' | null>(null)
  const [lockMode, setLockMode] = useState<'enable' | 'disable' | 'change' | null>(null)
  const [bioOk, setBioOk] = useState(true)
  const [backupPhase, setBackupPhase] = useState<'ask' | 'run' | 'done' | null>(null)
  const [restorePhase, setRestorePhase] = useState<'ask' | 'run' | 'done' | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [restoredModule, setRestoredModule] = useState<ModuleId | null>(null)
  const [restoreId, setRestoreId] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [afterLogin, setAfterLogin] = useState<'backup' | 'restore' | null>(null)
  const [remote, setRemote] = useState<RemoteBackup[]>([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    void biometricAvailable().then(setBioOk)
  }, [])

  function signIn(next: 'backup' | 'restore' | null) {
    setAfterLogin(next)
    setNotice('')
    setSheet('signin')
  }

  useEffect(() => {
    const intent = consumeGoogleIntent()
    if (intent === 'backup') setBackupPhase('ask')
    if (intent === 'restore') void openRestore()
  }, [])

  function googleMessage(error: unknown): string {
    if (error instanceof GoogleError && error.code === 'missing-client') return t('settings.googleMissing')
    if (error instanceof GoogleError && error.code === 'auth') return t('settings.signedOut')
    return t('settings.backupFailed')
  }

  async function runSignIn() {
    setBusy(true)
    setNotice('')
    try {
      const result = await signInGoogle(afterLogin ?? 'account')
      if (result === 'redirect') return
      setGoogleEmail(result.email)
      setSheet(null)
      if (afterLogin === 'backup') setBackupPhase('ask')
      if (afterLogin === 'restore') await openRestore()
    } catch (error) {
      setNotice(googleMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function openRestore() {
    setNotice('')
    try {
      const files = await listRemoteBackups()
      if (!files.length) {
        setNotice(t('settings.noBackup'))
        return
      }
      setRemote(files)
      setSheet('backup')
    } catch (error) {
      setNotice(error instanceof GoogleError && error.code === 'auth' ? t('settings.signedOut') : t('settings.restoreFailed'))
    }
  }

  async function confirmBackup() {
    setBusy(true)
    setNotice('')
    setBackupPhase('run')
    try {
      await uploadBackup(toSnapshot(useStore.getState()))
      setBackupPhase('done')
    } catch (error) {
      setBackupPhase(null)
      setNotice(googleMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function confirmRestore() {
    if (!restoreId) return
    setBusy(true)
    setNotice('')
    setRestorePhase('run')
    try {
      const snapshot = await downloadBackup(restoreId)
      const restored = await restoreSnapshot(snapshot)
      session?.unlock()
      flashBlink()
      setRestoredModule(restored.defaultModule)
      setRestorePhase('done')
    } catch (error) {
      setRestorePhase(null)
      setNotice(error instanceof GoogleError && error.code === 'missing-client' ? t('settings.googleMissing') : t('settings.restoreFailed'))
    } finally {
      setBusy(false)
    }
  }

  function finishRestore() {
    const next = restoredModule
    setRestorePhase(null)
    setRestoreId(null)
    setRestoredModule(null)
    setSheet(null)
    if (next) navigate(modulePath(next), { replace: true })
  }

  function tables(): ExportTable[] {
    const txRows = transactions.map((tx) => {
      const category = categories.find((item) => item.id === tx.categoryId)
      const account = accounts.find((item) => item.id === tx.accountId)
      return [tx.type, String(tx.amount), tx.date, category ? displayName(category, t) : '', account ? displayName(account, t) : '', tx.note]
    })
    const taskRows = tasks.map((task) => [task.title, task.dueDate ?? '', task.done ? '1' : '0', task.note])
    const memoRows = memos.filter((memo) => !memo.deletedAt).map((memo) => [memo.title, memo.body, memo.pinned ? '1' : '0', memo.categories.join('|'), memo.tags.join('|')])
    return [
      { name: t('nav.ledger'), headers: [t('common.category'), t('common.amount'), t('common.date'), t('common.category'), t('common.account'), t('common.note')], rows: txRows },
      { name: t('nav.todo'), headers: [t('common.name'), t('common.date'), t('common.done'), t('common.note')], rows: taskRows },
      { name: t('nav.memo'), headers: [t('memo.title'), t('memo.write'), t('memo.pinned'), t('memo.categories'), t('memo.tags')], rows: memoRows },
    ]
  }

  function exportFile(kind: 'csv' | 'xls' | 'json') {
    const data = tables()
    const note = t('settings.emptyFile')
    const file =
      kind === 'json'
        ? {
            name: 'pocketnote.json',
            blob: new Blob(
              [JSON.stringify({ transactions, tasks, memos, empty: transactions.length + tasks.length + memos.filter((memo) => !memo.deletedAt).length === 0 ? note : null }, null, 2)],
              { type: 'application/json' },
            ),
          }
        : kind === 'csv'
          ? { name: 'pocketnote.csv', blob: new Blob([toCsv(data, note)], { type: 'text/csv;charset=utf-8' }) }
          : { name: 'pocketnote.xls', blob: new Blob([toWorkbook(data, note)], { type: 'application/vnd.ms-excel' }) }
    void saveExport(file.name, file.blob).then(() => showToast(t('common.saved')))
  }

  const moduleLabel: Record<ModuleId, string> = { todo: t('nav.todo'), ledger: t('nav.ledger'), memo: t('nav.memo') }

  return (
    <div className="page">
      <div className="page-head">
        <button type="button" className="icon-btn" aria-label={t('common.back')} onClick={() => navigate(back || modulePath(settings.defaultModule))}><Icon name="back" /></button>
        <strong className="head-title">{t('settings.title')}</strong>
        <span className="icon-spacer" />
      </div>
      <div className="settings-mascot"><img className="brand-mark" src={appIcon} alt="" /></div>
      <section className="card">
        <button type="button" className="row-btn" onClick={() => setSheet('lang')}><span>{t('settings.language')}</span><em>{t(`lang.${settings.locale}`)} ›</em></button>
      </section>
      <section className="card">
        <button type="button" className="row-btn" onClick={() => setSheet('home')}><span>{t('settings.defaultHome')}</span><em>{moduleLabel[settings.defaultModule]} ›</em></button>
      </section>
      <section className="card">
        {settings.passwordHash ? (
          <>
            <div className="row-btn static">
              <span>{t('settings.password')}</span>
              <em>{t('settings.passwordSet')}</em>
            </div>
            <p className="muted pad-copy">{t('settings.passwordHint')}</p>
            <button type="button" className="row-btn" onClick={() => setLockMode('change')}><span>{t('settings.changePassword')}</span><em>›</em></button>
            <div className="row-btn static">
              <span>{bioOk ? t('settings.biometric') : t('settings.noBiometric')}</span>
              <Switch
                on={settings.biometricEnabled}
                disabled={!bioOk}
                label={t('settings.biometric')}
                onClick={() => {
                  if (!bioOk) return
                  if (settings.biometricEnabled) setBiometric(false, null)
                  else {
                    void registerBiometric().then((credentialId) => {
                      if (!credentialId) setBioOk(false)
                      else setBiometric(true, credentialId)
                    })
                  }
                }}
              />
            </div>
            <div className="row-btn static">
              <span>{t('settings.lock')}</span>
              <Switch on={settings.appLockEnabled} label={t('settings.lock')} onClick={() => setAppLock(!settings.appLockEnabled)} />
            </div>
            <p className="muted pad-copy">{t('settings.appLockHint')}</p>
          </>
        ) : (
          <button type="button" className="row-btn" onClick={() => setLockMode('enable')}><span>{t('settings.setPassword')}</span><em>›</em></button>
        )}
      </section>
      <section className="card stack">
        <h3>{t('settings.backup')}</h3>
        <p className="muted">{t('settings.backupBody')}</p>
        <p className="muted">{t('settings.backupLocal')}</p>
        <button type="button" className="row-btn" onClick={() => (settings.googleEmail ? setSheet(null) : signIn(null))}>
          <span>{t('settings.account')}</span>
          <em>{settings.googleEmail ?? t('settings.signedOut')} ›</em>
        </button>
        {settings.googleEmail ? (
          <button
            type="button"
            className="text-btn left"
            onClick={() => {
              setSigningOut(true)
              void signOutGoogle()
                .then(() => {
                  setGoogleEmail(null)
                  setMailboxEmail(null)
                })
                .finally(() => setSigningOut(false))
            }}
          >
            {t('settings.signOut')}
          </button>
        ) : null}
        <button type="button" className="row-btn" onClick={() => (settings.googleEmail ? setBackupPhase('ask') : signIn('backup'))}><span>{t('settings.backupAction')}</span><em>›</em></button>
        <button type="button" className="row-btn" onClick={() => {
          if (!settings.googleEmail) signIn('restore')
          else void openRestore()
        }}><span>{t('settings.restore')}</span><em>›</em></button>
        {notice ? <p className="error">{notice}</p> : null}
      </section>
      <section className="card">
        <h3 className="pad-title">{t('settings.export')}</h3>
        <p className="muted pad-copy">{t('settings.exportBody')}</p>
        <button type="button" className="row-btn" onClick={() => exportFile('csv')}><span>{t('settings.csv')}</span><em>›</em></button>
        <button type="button" className="row-btn" onClick={() => exportFile('xls')}><span>{t('settings.excel')}</span><em>›</em></button>
        <button type="button" className="row-btn" onClick={() => exportFile('json')}><span>{t('settings.json')}</span><em>›</em></button>
      </section>
      <BottomSheet open={sheet === 'lang' || sheet === 'home'} onClose={() => setSheet(null)} closeLabel={t('common.close')}>
        <SheetHeader title={sheet === 'lang' ? t('settings.language') : t('settings.defaultHome')} onClose={() => setSheet(null)} closeLabel={t('common.close')} />
        <div className="sheet-body">
          {sheet === 'lang' ? locales.map((item) => (
            <button key={item} type="button" className={settings.locale === item ? 'row-btn on' : 'row-btn'} onClick={() => { setLocale(item); setSheet(null) }}>
              <span>{t(`lang.${item}`)}</span>{settings.locale === item ? <Icon name="check" size={18} /> : null}
            </button>
          )) : modules.map((item) => (
            <button key={item} type="button" className={settings.defaultModule === item ? 'row-btn on' : 'row-btn'} onClick={() => { setDefaultModule(item); setSheet(null) }}>
              <span>{moduleLabel[item]}</span>{settings.defaultModule === item ? <Icon name="check" size={18} /> : null}
            </button>
          ))}
        </div>
      </BottomSheet>
      <BottomSheet open={sheet === 'signin'} onClose={() => setSheet(null)} closeLabel={t('common.close')}>
        <SheetHeader title={t('ledger.authTitle')} onClose={() => setSheet(null)} closeLabel={t('common.close')} />
        <div className="sheet-body stack">
          <p className="muted">{googleConfigured() ? t('settings.backupBody') : t('settings.googleMissing')}</p>
          {notice ? <p className="error">{notice}</p> : null}
          <button type="button" className="btn primary" disabled={busy || !googleConfigured()} onClick={() => void runSignIn()}>{t('ledger.signIn')}</button>
        </div>
      </BottomSheet>
      <BottomSheet open={sheet === 'backup'} onClose={() => setSheet(null)} closeLabel={t('common.close')}>
        <SheetHeader title={t('settings.pickBackup')} onClose={() => setSheet(null)} closeLabel={t('common.close')} />
        <div className="sheet-body">
          {remote.map((item) => (
            <button key={item.id} type="button" className="row-btn" onClick={() => { setRestoreId(item.id); setRestorePhase('ask') }}>
              <span>{formatStamp(item.createdAt, i18n.language)}</span>
            </button>
          ))}
        </div>
      </BottomSheet>
      <Dialog
        open={backupPhase !== null}
        title={backupPhase === 'done' ? t('settings.backupDone') : t('settings.backupAction')}
        body={backupPhase === 'run' ? t('settings.backupWorking') : backupPhase === 'ask' ? t('settings.backupAsk') : undefined}
        onClose={backupPhase === 'ask' ? () => setBackupPhase(null) : undefined}
        closeLabel={t('common.cancel')}
      >
        {backupPhase === 'ask' ? (
          <div className="quick-row">
            <button type="button" className="btn ghost" onClick={() => setBackupPhase(null)}>{t('common.cancel')}</button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void confirmBackup()}>{t('common.confirm')}</button>
          </div>
        ) : null}
        {backupPhase === 'run' ? <div className="spin" role="status" aria-label={t('settings.backupWorking')} /> : null}
        {backupPhase === 'done' ? (
          <>
            <div className="backup-ok" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="48" height="48">
                <path d="M5 12.5 10 17.5 19 7" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <button type="button" className="btn primary block" onClick={() => setBackupPhase(null)}>{t('common.confirm')}</button>
          </>
        ) : null}
      </Dialog>
      <Dialog
        open={restorePhase !== null}
        title={restorePhase === 'done' ? t('settings.restoreDone') : t('settings.restore')}
        body={restorePhase === 'run' ? t('settings.restoreWorking') : restorePhase === 'ask' ? t('settings.restoreAsk') : undefined}
        onClose={restorePhase === 'ask' ? () => { setRestorePhase(null); setRestoreId(null) } : undefined}
        closeLabel={t('common.cancel')}
      >
        {restorePhase === 'ask' ? (
          <div className="quick-row">
            <button type="button" className="btn ghost" onClick={() => { setRestorePhase(null); setRestoreId(null) }}>{t('common.cancel')}</button>
            <button type="button" className="btn primary" disabled={busy} onClick={() => void confirmRestore()}>{t('common.confirm')}</button>
          </div>
        ) : null}
        {restorePhase === 'run' ? <div className="spin" role="status" aria-label={t('settings.restoreWorking')} /> : null}
        {restorePhase === 'done' ? (
          <>
            <div className="backup-ok" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="48" height="48">
                <path d="M5 12.5 10 17.5 19 7" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </div>
            <button type="button" className="btn primary block" onClick={finishRestore}>{t('common.confirm')}</button>
          </>
        ) : null}
      </Dialog>
      <Dialog open={signingOut} title={t('settings.signOut')} body={t('settings.signingOut')} closeLabel={t('settings.signOut')}>
        <div className="spin" role="status" aria-label={t('settings.signingOut')} />
      </Dialog>
      <PasswordSheet mode={lockMode} onClose={() => setLockMode(null)} onEnable={enableLock} onDisable={disableLock} onChange={setPasswordHash} hash={settings.passwordHash} />
    </div>
  )
}

function PasswordSheet({
  mode,
  hash,
  onClose,
  onEnable,
  onDisable,
  onChange,
}: {
  mode: 'enable' | 'disable' | 'change' | null
  hash: string | null
  onClose: () => void
  onEnable: (hash: string) => void
  onDisable: () => void
  onChange: (hash: string) => void
}) {
  const { t } = useTranslation()
  return (
    <BottomSheet open={!!mode} onClose={onClose} closeLabel={t('common.close')}>
      {mode ? (
        <PasswordForm key={mode} mode={mode} hash={hash} onClose={onClose} onEnable={onEnable} onDisable={onDisable} onChange={onChange} />
      ) : null}
    </BottomSheet>
  )
}

function PasswordForm({
  mode,
  hash,
  onClose,
  onEnable,
  onDisable,
  onChange,
}: {
  mode: 'enable' | 'disable' | 'change'
  hash: string | null
  onClose: () => void
  onEnable: (hash: string) => void
  onDisable: () => void
  onChange: (hash: string) => void
}) {
  const { t } = useTranslation()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [step, setStep] = useState<'current' | 'next'>('current')
  const [error, setError] = useState('')
  async function submit() {
    setError('')
    if (mode === 'disable' || (mode === 'change' && step === 'current')) {
      if ((await sha256(current)) !== hash) {
        setError(t('lock.wrong'))
        return
      }
      if (mode === 'disable') {
        onDisable()
        onClose()
        return
      }
      setStep('next')
      return
    }
    if (!next.trim() || next !== again) {
      setError(t('settings.passwordAgain'))
      return
    }
    const digest = await sha256(next)
    if (mode === 'enable') onEnable(digest)
    else onChange(digest)
    onClose()
  }
  const changing = mode === 'change' && step === 'next'
  const setting = mode === 'enable' || changing
  return (
    <>
      <SheetHeader title={mode === 'enable' ? t('settings.setPassword') : mode === 'change' ? t('settings.changePassword') : t('settings.lock')} onClose={onClose} closeLabel={t('common.close')} />
      <form className="sheet-body stack" onSubmit={(event) => { event.preventDefault(); void submit() }}>
        {!setting ? <input className="field" type="password" value={current} placeholder={t('settings.currentPassword')} onChange={(event) => setCurrent(event.target.value)} /> : null}
        {setting ? (
          <>
            <input className="field" type="password" value={next} placeholder={t('settings.newPassword')} onChange={(event) => setNext(event.target.value)} />
            <input className="field" type="password" value={again} placeholder={t('settings.repeatPassword')} onChange={(event) => setAgain(event.target.value)} />
          </>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
        <button type="submit" className="btn primary">{t('common.confirm')}</button>
      </form>
    </>
  )
}
