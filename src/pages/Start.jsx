import { Link } from 'react-router'
import './Start.css'

function Start() {
  return (
    <main className="start-page">
      <section className="start-page__content" aria-labelledby="start-title">
        <h1 className="start-page__title" id="start-title">
          Linkit 이란?
        </h1>

        <p className="start-page__description">
          <span>인터넷에서 발견한 유용한 링크를</span>
          <span>저장 및 공유하는 웹</span>
        </p>

        <div className="start-page__actions">
          <Link className="start-page__button" to="/signup">
            Linkit 시작하기
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M4 10h11m-4-4 4 4-4 4" />
            </svg>
          </Link>
        </div>
      </section>
    </main>
  )
}

export default Start
