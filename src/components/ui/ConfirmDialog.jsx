import { useEffect } from 'react'
import { Loader2 } from 'lucide-react'

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) {
  useEffect(() => {
    if (!open) return undefined
    const handler = (event) => {
      if (event.key === 'Escape' && !loading) onCancel()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [open, loading, onCancel])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
      onClick={() => !loading && onCancel()}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-sm rounded-[14px] border-2 border-border-strong bg-surface p-6 shadow-[6px_6px_0_0_var(--shadow-color)]"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="mb-2 text-lg font-black text-primary">{title}</h3>
        <p className="mb-6 text-sm text-secondary">{message}</p>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="min-h-11 rounded-[10px] border-2 border-border-strong bg-surface px-4 py-2 font-bold text-primary shadow-[3px_3px_0_0_var(--shadow-color)] transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none hover:bg-surface-hover focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)] disabled:opacity-60 disabled:shadow-none"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 font-bold text-white shadow-[3px_3px_0_0_var(--shadow-color)] disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none ${
              danger ? 'border-2 border-border-strong bg-red-500 hover:bg-red-600' : 'border-2 border-border-strong bg-brand-500 hover:bg-brand-600'
            }`}
          >
            {loading && <Loader2 size={16} className="animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
