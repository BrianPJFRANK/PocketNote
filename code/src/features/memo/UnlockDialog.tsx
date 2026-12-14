import { useEffect, useRef, useState } from 'react'
import { useTranslation } from "react-i18next"
import { Dialog } from '../../components/Overlay.tsx'
import { sha256 } from '../../lib/hash.ts'
import { verifyBiometric } from '../../lib/biometric.ts'

export function UnlockDialog({
  open,
  title,
  hash,
  biometric,
  credentialId,
  onClose,
  onSuccess,
}: {
  open: boolean
  title: string
  hash: string | null
  biometric: boolean
  credentialId: string | null
  onClose: () => void
  onSuccess: () => void
}) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [usePassword, setUsePassword] = useState(true)
  const onSuccessRef = useRef(onSuccess)
  onSuccessRef.current = onSuccess

  useEffect(() => {
    if (!open) return
    setPassword('')
    setError('')
    if (!biometric || !credentialId) {
      setUsePassword(true)
      return
    }
    setUsePassword(false)
    let live = true
    void verifyBiometric(credentialId).then((ok) => {
      if (!live) return
      if (ok) onSuccessRef.current()
      else setUsePassword(true)
    })
    return () => {
      live = false
    }
  }, [open, biometric, credentialId])

  async function verify() {
    if ((await sha256(password)) === hash) onSuccess()
    else setError(t('lock.wrong'))
  }

  return (
    <Dialog open={open} title={title} body={usePassword ? t('memo.lockHint') : t('lock.checking')} onClose={onClose} closeLabel={t('common.cancel')}>
      {usePassword ? (
        <>
          <input className="field" type="password" value={password} autoFocus placeholder={t('lock.password')} onChange={(event) => setPassword(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void verify() }} />
          {error ? <p className="field-error">{error}</p> : null}
          <button type="button" className="btn primary wide" onClick={() => void verify()}>{t('lock.unlock')}</button>
        </>
      ) : (
        <div className="spin" role="status" aria-label={t('lock.checking')} />
      )}
    </Dialog>
  )
}
