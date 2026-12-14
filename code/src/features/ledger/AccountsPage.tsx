import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useTranslation } from '../../../node_modules/react-i18next/index'
import type { Account, AccountType, FixedExpense } from '../../domain/types.ts'
import { ACCOUNT_ICON } from '../../domain/icons.ts'
import { CategoryIcon } from '../../components/CategoryIcon.tsx'
import { CategorySheet } from '../../components/CategorySheet.tsx'
import { MenuButton } from '../../components/Icon.tsx'
import { BottomSheet, EmptyState, SheetHeader } from '../../components/Overlay.tsx'
import { Switch } from '../../components/Icon.tsx'
import { accountBalance, isLiability, netPosition } from '../../lib/finance.ts'
import { displayName } from '../../lib/label.ts'
import { formatHKD, roundMoney } from '../../lib/money.ts'
import { useFab } from '../../lib/useFab.ts'
import { accountInUse, useStore } from '../../store/useStore.ts'
import { useUi } from '../../store/ui.ts'
import { openTxn } from './shared.tsx'

const assetTypes: AccountType[] = ['cash', 'bank', 'ewallet']
const liabilityTypes: AccountType[] = ['credit', 'borrow', 'loan', 'debt']

export function AccountsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const setDrawer = useUi((state) => state.setDrawer)
  const accounts = useStore((state) => state.accounts)
  const transactions = useStore((state) => state.transactions)
  const fixedExpenses = useStore((state) => state.fixedExpenses)
  const categories = useStore((state) => state.categories)
  const addAccount = useStore((state) => state.addAccount)
  const updateAccount = useStore((state) => state.updateAccount)
  const deleteAccount = useStore((state) => state.deleteAccount)
  const saveFixed = useStore((state) => state.saveFixed)
  const deleteFixed = useStore((state) => state.deleteFixed)
  const [accountDraft, setAccountDraft] = useState<Account | 'asset' | 'liability' | null>(null)
  const [fixedDraft, setFixedDraft] = useState<FixedExpense | 'new' | null>(null)
  useFab(true, () => openTxn(navigate, location))
  const position = netPosition(accounts, transactions)
  const assets = accounts.filter((item) => !isLiability(item.type))
  const debts = accounts.filter((item) => isLiability(item.type))

  return (
    <div className="page">
      <div className="page-head">
        <MenuButton label={t('nav.openMenu')} onClick={() => setDrawer(true)} />
        <strong className="head-title">{t('nav.accounts')}</strong>
        <span className="icon-spacer" />
      </div>
      <article className={`report-hero net${position.net > 0 ? ' up' : position.net < 0 ? ' down' : ''}`}>
        <p className="report-card-title">{t('ledger.overview')}</p>
        <p className="report-hero-kicker">{t('ledger.netWorth')}</p>
        <p className="report-hero-amount">{formatHKD(position.net)}</p>
      </article>
      <div className="split">
        <article className="card account-mini">
          <span>{t('ledger.assets')}</span>
          <strong className={position.assets < 0 ? 'down' : 'up'}>{formatHKD(position.assets)}</strong>
        </article>
        <article className="card account-mini">
          <span>{t('ledger.liabilities')}</span>
          <strong className="down">{formatHKD(position.liabilities)}</strong>
        </article>
      </div>
      <section className="card">
        <div className="account-card-head">
          <h3 className="report-card-title">{t('ledger.assets')}</h3>
          <button type="button" className="account-add" onClick={() => setAccountDraft('asset')}>{t('common.add')}</button>
        </div>
        {assets.map((item) => (
          <AccountLine key={item.id} account={item} amount={accountBalance(item, transactions)} onClick={() => setAccountDraft(item)} />
        ))}
      </section>
      <section className="card">
        <div className="account-card-head">
          <h3 className="report-card-title">{t('ledger.liabilities')}</h3>
          <button type="button" className="account-add" onClick={() => setAccountDraft('liability')}>{t('common.add')}</button>
        </div>
        {debts.map((item) => (
          <AccountLine key={item.id} account={item} amount={accountBalance(item, transactions)} debt onClick={() => setAccountDraft(item)} />
        ))}
      </section>
      <section className="card">
        <div className="account-card-head">
          <h3 className="report-card-title">{t('ledger.fixed')}</h3>
          <button type="button" className="account-add" onClick={() => setFixedDraft('new')}>{t('common.add')}</button>
        </div>
        {fixedExpenses.length ? fixedExpenses.map((item) => {
          const category = categories.find((entry) => entry.id === item.categoryId)
          const account = accounts.find((entry) => entry.id === item.accountId)
          const meta = [
            category ? displayName(category, t) : '',
            account ? displayName(account, t) : '',
            t('todo.monthlyDay', { day: item.dayOfMonth }),
            item.addToTodo ? t('ledger.addedTodo') : t('ledger.notAddedTodo'),
          ].filter(Boolean).join(' · ')
          return (
            <button key={item.id} type="button" className="account-line" onClick={() => setFixedDraft(item)}>
              <CategoryIcon id={category?.id ?? item.categoryId} emoji={category?.icon ?? '✨'} size={48} />
              <span className="account-line-mid">
                <strong>{item.name}</strong>
                <em>{meta}</em>
              </span>
              <b className="account-amt down">{formatHKD(item.amount)}</b>
            </button>
          )
        }) : <EmptyState text={t('ledger.noneFixed')} compact />}
      </section>
      <AccountSheet
        draft={accountDraft}
        onClose={() => setAccountDraft(null)}
        used={(id) => accountInUse(id, { transactions, fixedExpenses })}
        onSave={(type, name, initial, id) => {
          if (id) updateAccount(id, { name, initialAmount: initial })
          else addAccount(type, name, initial)
        }}
        onDelete={deleteAccount}
      />
      <FixedSheet draft={fixedDraft} onClose={() => setFixedDraft(null)} onSave={saveFixed} onDelete={deleteFixed} />
    </div>
  )
}

function AccountLine({ account, amount, debt = false, onClick }: { account: Account; amount: number; debt?: boolean; onClick: () => void }) {
  const { t } = useTranslation()
  const typeLabel: Record<AccountType, string> = {
    cash: t('ledger.typeCash'),
    bank: t('ledger.typeBank'),
    ewallet: t('ledger.typeWallet'),
    credit: t('ledger.typeCredit'),
    borrow: t('ledger.typeBorrow'),
    loan: t('ledger.typeLoan'),
    debt: t('ledger.typeDebt'),
  }
  const title = displayName(account, t)
  const meta = debt ? t('ledger.debt') : title === typeLabel[account.type] ? '' : typeLabel[account.type]
  const tone = debt || amount < 0 ? 'down' : 'up'
  return (
    <button type="button" className="account-line" onClick={onClick}>
      <CategoryIcon id={`acc.${account.type}`} emoji={ACCOUNT_ICON[account.type]} size={48} />
      <span className="account-line-mid">
        <strong>{title}</strong>
        {meta ? <em>{meta}</em> : null}
      </span>
      <b className={`account-amt ${tone}`}>{formatHKD(amount)}</b>
    </button>
  )
}

function typeLabels(t: (key: string) => string): Record<AccountType, string> {
  return {
    cash: t('ledger.typeCash'),
    bank: t('ledger.typeBank'),
    ewallet: t('ledger.typeWallet'),
    credit: t('ledger.typeCredit'),
    borrow: t('ledger.typeBorrow'),
    loan: t('ledger.typeLoan'),
    debt: t('ledger.typeDebt'),
  }
}

function AccountSheet({
  draft,
  onClose,
  used,
  onSave,
  onDelete,
}: {
  draft: Account | 'asset' | 'liability' | null
  onClose: () => void
  used: (id: string) => boolean
  onSave: (type: AccountType, name: string, initial: number, id?: string) => void
  onDelete: (id: string) => void
}) {
  const { t } = useTranslation()
  const existing = draft && draft !== 'asset' && draft !== 'liability' ? draft : null
  const side: 'asset' | 'liability' = existing
    ? (isLiability(existing.type) ? 'liability' : 'asset')
    : draft === 'liability' ? 'liability' : 'asset'
  const choices = side === 'liability' ? liabilityTypes : assetTypes
  const blocked = existing ? used(existing.id) : false
  const title = existing ? t('ledger.editAccount') : side === 'liability' ? t('ledger.newLiability') : t('ledger.newAsset')
  return (
    <BottomSheet
      open={!!draft}
      onClose={onClose}
      closeLabel={t('common.close')}
    >
      <SheetHeader title={title} onClose={onClose} closeLabel={t('common.close')} />
      {draft ? (
        <AccountForm
          key={existing?.id ?? side}
          type={existing?.type ?? (side === 'liability' ? 'credit' : 'cash')}
          choices={choices}
          lockedType={!!existing}
          name={existing ? displayName(existing, t) : ''}
          initial={existing ? String(existing.initialAmount) : '0'}
          label={typeLabels(t)}
          blocked={blocked}
          onSubmit={(nextType, nextName, nextInitial) => {
            onSave(nextType, nextName, nextInitial, existing?.id)
            onClose()
          }}
          onDelete={existing && !blocked ? () => { onDelete(existing.id); onClose() } : undefined}
        />
      ) : null}
    </BottomSheet>
  )
}

function AccountForm({
  type,
  choices,
  lockedType,
  name,
  initial,
  label,
  blocked,
  onSubmit,
  onDelete,
}: {
  type: AccountType
  choices: AccountType[]
  lockedType: boolean
  name: string
  initial: string
  label: Record<AccountType, string>
  blocked: boolean
  onSubmit: (type: AccountType, name: string, initial: number) => void
  onDelete?: () => void
}) {
  const { t } = useTranslation()
  const [localType, setLocalType] = useState(type)
  const [localName, setLocalName] = useState(name)
  const [localInitial, setLocalInitial] = useState(initial)
  return (
    <div className="sheet-body stack">
      <div className="account-types">
        {choices.map((item) => (
          <button key={item} type="button" className={localType === item ? 'on' : ''} disabled={lockedType} onClick={() => setLocalType(item)}>
            <CategoryIcon id={`acc.${item}`} emoji={ACCOUNT_ICON[item]} size={40} />
            <span>{label[item]}</span>
          </button>
        ))}
      </div>
      <input className="field" value={localName} placeholder={t('common.name')} onChange={(event) => setLocalName(event.target.value)} />
      <label className="stack">
        <span className="muted">{isLiability(localType) ? t('ledger.debt') : t('ledger.initial')}</span>
        <input className="field" inputMode="decimal" value={localInitial} onChange={(event) => setLocalInitial(event.target.value)} />
      </label>
      <button type="button" className="btn primary" disabled={!localName.trim()} onClick={() => onSubmit(localType, localName.trim(), roundMoney(Number(localInitial) || 0))}>{t('common.save')}</button>
      {onDelete ? <button type="button" className="btn danger" onClick={onDelete}>{t('common.delete')}</button> : null}
      {blocked ? <p className="muted">{t('ledger.accountInUse')}</p> : null}
    </div>
  )
}

function FixedSheet({ draft, onClose, onSave, onDelete }: { draft: FixedExpense | 'new' | null; onClose: () => void; onSave: (draft: Omit<FixedExpense, 'id'> & { id?: string }) => void; onDelete: (id: string) => void }) {
  const { t } = useTranslation()
  const existing = draft && draft !== 'new' ? draft : null
  return (
    <BottomSheet open={!!draft} onClose={onClose} closeLabel={t('common.close')}>
      <SheetHeader title={existing ? t('ledger.editFixed') : t('ledger.newFixed')} onClose={onClose} closeLabel={t('common.close')} />
      {draft ? (
        <FixedForm
          key={existing?.id ?? 'new-fixed'}
          existing={existing}
          onDelete={existing ? () => { onDelete(existing.id); onClose() } : undefined}
          onSave={(value) => {
            onSave({ ...value, id: existing?.id })
            onClose()
          }}
        />
      ) : null}
    </BottomSheet>
  )
}

function FixedForm({
  existing,
  onDelete,
  onSave,
}: {
  existing: FixedExpense | null
  onDelete?: () => void
  onSave: (value: { name: string; amount: number; categoryId: string; accountId: string; dayOfMonth: number; addToTodo: boolean }) => void
}) {
  const { t } = useTranslation()
  const accounts = useStore((state) => state.accounts)
  const categories = useStore((state) => state.categories)
  const [name, setName] = useState(existing?.name ?? '')
  const [amount, setAmount] = useState(existing ? String(existing.amount) : '')
  const [categoryId, setCategoryId] = useState(existing?.categoryId ?? categories.find((item) => item.kind === 'expense')?.id ?? '')
  const [accountId, setAccountId] = useState(existing?.accountId ?? accounts[0]?.id ?? '')
  const [day, setDay] = useState(String(existing?.dayOfMonth ?? 1))
  const [addToTodo, setAddToTodo] = useState(existing?.addToTodo ?? false)
  const [pickingCategory, setPickingCategory] = useState(false)
  const [error, setError] = useState('')
  const category = categories.find((item) => item.id === categoryId)
  return (
    <>
      <div className="sheet-body fixed-form">
        <label className="fixed-field">
          <span>{t('common.name')}</span>
          <input className="field" value={name} placeholder={t('common.name')} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="fixed-field">
          <span>{t('common.amount')}</span>
          <span className="fixed-amount">
            <em>HK$</em>
            <input inputMode="decimal" value={amount} placeholder="0" onChange={(event) => setAmount(event.target.value)} />
          </span>
        </label>
        <button type="button" className="fixed-pick" onClick={() => setPickingCategory(true)}>
          <CategoryIcon id={category?.id ?? ''} emoji={category?.icon ?? '✨'} size={40} />
          <span>
            <small>{t('common.category')}</small>
            <strong>{category ? displayName(category, t) : t('ledger.chooseCategory')}</strong>
          </span>
        </button>
        <div className="fixed-field">
          <span>{t('common.account')}</span>
          <div className="fixed-accounts">
            {accounts.map((item) => (
              <button key={item.id} type="button" className={accountId === item.id ? 'on' : ''} onClick={() => setAccountId(item.id)}>
                <CategoryIcon id={`acc.${item.type}`} emoji={ACCOUNT_ICON[item.type]} size={28} />
                <span>{displayName(item, t)}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="fixed-field">
          <span>{t('ledger.dayOfMonth')}</span>
          <div className="fixed-days">
            {Array.from({ length: 31 }, (_, index) => String(index + 1)).map((item) => (
              <button key={item} type="button" className={day === item ? 'on' : ''} onClick={() => setDay(item)}>{item}</button>
            ))}
          </div>
        </div>
        <div className="fixed-todo">
          <span>
            <strong>{t('ledger.addTodo')}</strong>
            <small>{t('ledger.fixedTodoHint')}</small>
          </span>
          <Switch on={addToTodo} label={t('ledger.addTodo')} onClick={() => setAddToTodo(!addToTodo)} />
        </div>
        {error ? <p className="error">{error}</p> : null}
        <button
          type="button"
          className="btn primary"
          onClick={() => {
            const nextAmount = roundMoney(Number(amount))
            if (!name.trim() || !(nextAmount > 0) || !categoryId || !accountId) {
              setError(t('ledger.fixedInvalid'))
              return
            }
            onSave({ name: name.trim(), amount: nextAmount, categoryId, accountId, dayOfMonth: Number(day), addToTodo })
          }}
        >
          {t('common.save')}
        </button>
        {onDelete ? <button type="button" className="btn danger" onClick={onDelete}>{t('common.delete')}</button> : null}
      </div>
      <CategorySheet open={pickingCategory} kind="expense" onClose={() => setPickingCategory(false)} onPick={setCategoryId} />
    </>
  )
}
