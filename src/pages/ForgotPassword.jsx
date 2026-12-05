import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { AuthLayout } from '../components/auth/AuthLayout.jsx'
import { Button } from '../components/ui/Button.jsx'
import { resetPassword } from '../services/authService.js'
import { useToast } from '../contexts/ToastContext.jsx'
import { SEO } from '../components/seo/SEO'
import { toUserMessage } from '../utils/errors.js'

export default function ForgotPassword() {
  const { showError, showSuccess } = useToast()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setLoading(true)

    try {
      await resetPassword(email)
      setSent(true)
      showSuccess('Email de recuperação enviado!')
    } catch (error) {
      showError(toUserMessage(error, 'Não foi possível enviar o email de recuperação.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <>
    <SEO title="Recuperar Senha" description="Recupere o acesso à sua conta WebStart Academy." url="/recuperar-senha" />
    <AuthLayout title="Recuperar senha" subtitle="Enviaremos um link para redefinir sua senha.">
      {sent ? (
        <div className="text-center">
          <p className="mb-4 text-sm text-secondary">
            Verifique sua caixa de entrada em <strong>{email}</strong>.
          </p>
          <Link to="/login" className="font-bold text-accent hover:underline">
            Voltar ao login
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="mb-1 block text-sm font-bold">Email</label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border-2 border-border-strong bg-surface px-3 py-2 text-primary dark:bg-surface-muted"
            />
          </div>

          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <Loader2 className="animate-spin" size={18} /> : 'Enviar link'}
          </Button>

          <p className="text-center text-sm">
            <Link to="/login" className="font-bold text-accent hover:underline">
              Voltar ao login
            </Link>
          </p>
        </form>
      )}
    </AuthLayout>
    </>
  )
}
