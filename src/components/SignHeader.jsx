import { Link } from 'react-router'
import './Header.css'

function SignHeader() {
  return (
    <header className="site-header">
      <div className="site-header__main">
        <Link className="site-header__brand" to="/start" aria-label="Linkit 시작 화면">
          <span className="site-header__brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="m9.4 14.6 5.2-5.2M7.1 16.9l-1.4 1.4a4 4 0 0 1-5.7-5.7l4.2-4.2a4 4 0 0 1 5.7 0M16.9 7.1l1.4-1.4a4 4 0 0 1 5.7 5.7l-4.2 4.2a4 4 0 0 1-5.7 0" />
            </svg>
          </span>
          <span className="site-header__brand-name">Linkit</span>
        </Link>
      </div>
    </header>
  )
}

export default SignHeader
