import { useTranslation } from '../../node_modules/react-i18next/index'
import { ICON_CHOICES } from '../domain/icons.ts'
import { BottomSheet, SheetHeader } from './Overlay.tsx'

export function IconSheet({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (icon: string) => void }) {
  const { t } = useTranslation()
  return (
    <BottomSheet open={open} onClose={onClose} closeLabel={t('common.close')}>
      <SheetHeader title={t('todo.chooseCategory')} closeLabel={t('common.close')} onClose={onClose} />
      <div className="sheet-body">
        <div className="icon-grid">
          {ICON_CHOICES.map((item) => (
            <button
              key={item}
              type="button"
              className="icon-cell"
              onClick={() => {
                onPick(item)
                onClose()
              }}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
    </BottomSheet>
  )
}
