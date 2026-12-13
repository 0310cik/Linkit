import { Link } from 'react-router'
import { useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { getAuthErrorMessage } from '../auth/authError'
import './Header.css'

function Header({ logoTo = '/', searchValue, onSearchChange, showSearch = true }) {
  const { user, signOut } = useAuth()
  const [signingOut, setSigningOut] = useState(false)
  const [authError, setAuthError] = useState('')
  const searchProps = onSearchChange
    ? { value: searchValue, onChange: (event) => onSearchChange(event.target.value) }
    : {}

  async function handleSignOut() {
    setSigningOut(true)
    setAuthError('')
    try {
      const { error } = await signOut()
      if (error) setAuthError(getAuthErrorMessage(error))
    } catch (error) {
      setAuthError(getAuthErrorMessage(error))
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <header className="site-header">
      <div className="site-header__main">
        <Link className="site-header__brand" to={logoTo} aria-label="Linkit 홈">
          <span className="site-header__brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="m9.4 14.6 5.2-5.2M7.1 16.9l-1.4 1.4a4 4 0 0 1-5.7-5.7l4.2-4.2a4 4 0 0 1 5.7 0M16.9 7.1l1.4-1.4a4 4 0 0 1 5.7 5.7l-4.2 4.2a4 4 0 0 1-5.7 0" />
            </svg>
          </span>
          <span className="site-header__brand-name">Linkit</span>
        </Link>

        {showSearch && (
          <label className="site-header__search">
            <svg className="site-header__search-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="10.8" cy="10.8" r="6.8" />
              <path d="m16 16 4.2 4.2" />
            </svg>
            <input type="search" aria-label="링크 검색" placeholder="검색어를 입력하세요" {...searchProps} />
          </label>
        )}

        <nav className="site-header__actions" aria-label="주요 메뉴">
          {user && (
            <Link className="site-header__button site-header__button--mypage" to="/mypage">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="10" cy="6.25" r="3" />
                <path d="M3.5 17c.35-3.1 2.7-5 6.5-5s6.15 1.9 6.5 5" />
              </svg>
              마이페이지
            </Link>
          )}
          {user ? (
            <button
              className="site-header__button site-header__button--signout"
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
            >
              {signingOut ? '로그아웃 중…' : '로그아웃'}
            </button>
          ) : (
            <Link className="site-header__button site-header__button--signin" to="/signin">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M11.5 3.5h3A1.5 1.5 0 0 1 16 5v10a1.5 1.5 0 0 1-1.5 1.5h-3" />
                <path d="M3.5 10h8m-3-3 3 3-3 3" />
              </svg>
              로그인
            </Link>
          )}
        </nav>
        {authError && <p className="site-header__auth-error" role="alert">{authError}</p>}
      </div>
    </header>
  )
}

export default Header
