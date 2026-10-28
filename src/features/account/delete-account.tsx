import { Trash } from '@phosphor-icons/react'
import { useState } from 'react'
import { deleteAccount } from '@/shared/auth'
import { Button } from '@/shared/ui/button'
import { Card, CardDescription, CardTitle } from '@/shared/ui/card'
import { copyFor } from './copy'
import type { Lang } from './lang'

interface DeleteAccountProps {
  lang: Lang
  onDeleted: () => void
}

/** Self-service deletion (Q15): an explicit confirmation step, nothing is removed before it, and a failure loses nothing. */
export function DeleteAccount({ lang, onDeleted }: DeleteAccountProps) {
  const copy = copyFor(lang)
  const [step, setStep] = useState<'idle' | 'confirm' | 'deleting'>('idle')
  const [failed, setFailed] = useState(false)

  async function confirmDelete() {
    setStep('deleting')
    setFailed(false)
    const result = await deleteAccount()
    if (result.ok) {
      onDeleted()
    } else {
      setFailed(true)
      setStep('confirm')
    }
  }

  return (
    <Card>
      <CardTitle>{copy.dangerTitle}</CardTitle>
      <CardDescription>{copy.dangerBody}</CardDescription>
      {step === 'idle' ? (
        <Button type="button" variant="outline" className="self-start text-destructive" onClick={() => setStep('confirm')}>
          <Trash aria-hidden size={20} />
          {copy.dangerStart}
        </Button>
      ) : (
        <div role="group" aria-labelledby="delete-confirm-title" className="flex flex-col gap-3 rounded-lg border border-destructive p-3">
          <p id="delete-confirm-title" className="font-medium">
            {copy.dangerConfirmTitle}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={step === 'deleting'}
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={confirmDelete}
            >
              <Trash aria-hidden size={20} />
              {step === 'deleting' ? copy.deleting : copy.dangerConfirm}
            </Button>
            <Button type="button" variant="secondary" autoFocus disabled={step === 'deleting'} onClick={() => setStep('idle')}>
              {copy.dangerCancel}
            </Button>
          </div>
          <p role="alert" className="text-sm text-destructive empty:hidden">
            {failed ? copy.deleteFailed : ''}
          </p>
        </div>
      )}
    </Card>
  )
}
