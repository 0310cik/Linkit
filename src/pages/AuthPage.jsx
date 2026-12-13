import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'
import SignHeader from '../components/SignHeader'
import { useAuth } from '../auth/AuthContext'
import { getAuthErrorMessage } from '../auth/authError'
import './AuthPage.css'

function AuthPage({ mode }) {
  const isSignup = mode === 'signup'
  const { user, loading, configured, signIn, signUp } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState('info')
  const [busy, setBusy] = useState(false)
  const destination = location.state?.from?.pathname || '/'

  if (loading) {
    return (
      <>
        <SignHeader />
        <main className="auth-main">
          <p role="status">로그인 상태를 확인하고 있어요…</p>
        </main>
      </>
    )
  }

  if (user) return <Navigate to={destination} replace />

  async function handleSubmit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const email = form.elements.email.value.trim()
    const password = form.elements.password.value

    if (isSignup && password !== form.elements.passwordConfirm.value) {
      setMessageTone('error')
      setMessage('비밀번호가 서로 일치하지 않습니다.')
      form.elements.passwordConfirm.focus()
      return
    }

    setBusy(true)
    setMessage('')

    try {
      if (isSignup) {
        const { data, error } = await signUp(email, password)
        if (error) throw error

        if (data.session) {
          navigate(destination, { replace: true })
          return
        }

        setMessageTone('info')
        setMessage('가입 요청을 보냈어요. 이메일의 인증 링크를 확인해 주세요.')
        form.reset()
      } else {
        const { error } = await signIn(email, password)
        if (error) throw error
        navigate(destination, { replace: true })
      }
    } catch (error) {
      setMessageTone('error')
      setMessage(getAuthErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <SignHeader />
      <main className="auth-main">
        <section className="auth-card" aria-label={isSignup ? '회원가입' : '로그인'}>
          <nav className="auth-tabs" aria-label="계정 메뉴">
            <Link
              className={`auth-tabs__link${!isSignup ? ' is-active' : ''}`}
              to="/signin"
              aria-current={!isSignup ? 'page' : undefined}
            >
              로그인
            </Link>
            <Link
              className={`auth-tabs__link${isSignup ? ' is-active' : ''}`}
              to="/signup"
              aria-current={isSignup ? 'page' : undefined}
            >
              회원가입
            </Link>
          </nav>

          <div className="auth-intro">
            <h1 className="auth-intro__title">Linkit 계정</h1>
            <p className="auth-intro__description">
              {isSignup
                ? '새 계정에 사용할 정보를 입력해 주세요.'
                : '이메일과 비밀번호를 입력해 주세요.'}
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="auth-field">
              <span className="auth-field__label">이메일</span>
              <input
                className="auth-field__input"
                type="email"
                name="email"
                autoComplete="email"
                disabled={!configured || busy}
                required
              />
            </label>

            <label className="auth-field">
              <span className="auth-field__label">비밀번호</span>
              <input
                className="auth-field__input"
                type="password"
                name="password"
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                disabled={!configured || busy}
                minLength={8}
                required
              />
            </label>

            {isSignup && (
              <label className="auth-field">
                <span className="auth-field__label">비밀번호 재확인</span>
                <input
                  className="auth-field__input"
                  type="password"
                  name="passwordConfirm"
                  autoComplete="new-password"
                  disabled={!configured || busy}
                  minLength={8}
                  required
                />
              </label>
            )}

            <button className="auth-submit" type="submit" disabled={!configured || busy}>
              {busy ? '처리 중…' : isSignup ? '회원가입' : '로그인'}
            </button>
            <p className={`auth-message auth-message--${messageTone}`} aria-live="polite">
              {message}
            </p>
          </form>
          {!configured && (
            <p className="auth-setup-message" role="status">
              Supabase 연결 설정이 필요해요. 프로젝트 루트의 <code>.env.local</code>에 URL과 publishable key를 입력한 뒤 개발 서버를 다시 시작해 주세요.
            </p>
          )}
        </section>
      </main>
    </>
  )
}

export default AuthPage
