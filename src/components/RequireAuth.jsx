import { Navigate, useLocation } from 'react-router'
import { useAuth } from '../auth/AuthContext'

function RequireAuth({ children, redirectTo = '/signin' }) {
  const { user, loading } = useAuth()
  const location = useLocation()

  if (loading) {
    return (
      <main className="auth-main">
        <p role="status">로그인 상태를 확인하고 있어요…</p>
      </main>
    )
  }

  if (!user) return <Navigate to={redirectTo} replace state={{ from: location }} />
  return children
}

export default RequireAuth
