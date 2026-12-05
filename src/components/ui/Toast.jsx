import { CheckCircle2, AlertCircle, Info } from 'lucide-react'
import { useToast } from '../../contexts/ToastContext.jsx'

const icons = {
  success: CheckCircle2,
  error: AlertCircle,
  info: Info,
}

const styles = {
  success: 'border-border-strong bg-brand-100 text-primary dark:bg-brand-900/60',
  error: 'border-border-strong bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-100',
  info: 'border-border-strong bg-lilac-soft text-primary',
}

export function ToastContainer() {
  const { toasts, removeToast } = useToast()

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-full max-w-sm flex-col gap-2" aria-live="polite" aria-label="Notifica??es">
      {toasts.map((toast) => {
        const Icon = icons[toast.type] || Info
        return (
          <button
            key={toast.id}
            type="button"
            onClick={() => removeToast(toast.id)}
            className={`pointer-events-auto flex min-h-11 items-start gap-3 rounded-[10px] border-2 p-4 text-left shadow-[4px_4px_0_0_var(--shadow-color)] ${styles[toast.type] || styles.info}`}
          >
            <Icon size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span className="text-sm font-semibold">{toast.message}</span>
          </button>
        )
      })}
    </div>
  )
}
