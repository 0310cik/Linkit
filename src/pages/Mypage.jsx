import { useState } from 'react'
import { useNavigate } from 'react-router'
import Header from '../components/Header'
import { useAuth } from '../auth/AuthContext'
import { getAuthErrorMessage } from '../auth/authError'
import './Mypage.css'

function Mypage() {
  const { user, updatePassword, signIn, deleteAccount } = useAuth()
  const navigate = useNavigate()
  const [message, setMessage] = useState('')
  const [messageTone, setMessageTone] = useState('info')
  const [busy, setBusy] = useState(false)
  const [deletingAccount, setDeletingAccount] = useState(false)
  const [deleteError, setDeleteError] = useState('')

  async function handlePasswordChange(event) {
    event.preventDefault()
    const form = event.currentTarget
    const newPassword = form.elements.newPassword.value
    const confirmPassword = form.elements.confirmPassword.value

    if (newPassword !== confirmPassword) {
      setMessageTone('error')
      setMessage('새 비밀번호가 서로 일치하지 않습니다.')
      form.elements.confirmPassword.focus()
      return
    }

    setBusy(true)
    setMessage('')
    try {
      const { error } = await updatePassword(newPassword)
      if (error) throw error
      setMessageTone('info')
      setMessage('비밀번호를 변경했어요.')
      form.reset()
    } catch (error) {
      setMessageTone('error')
      setMessage(getAuthErrorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  async function handleAccountDeletion(event) {
    event.preventDefault()
    const form = event.currentTarget
    const password = form.elements.currentPassword.value
    const confirmation = form.elements.deleteConfirmation.value.trim()

    if (confirmation !== '탈퇴') {
      setDeleteError('확인 문구에 “탈퇴”를 입력해 주세요.')
      form.elements.deleteConfirmation.focus()
      return
    }

    if (!window.confirm('계정과 저장한 링크를 영구적으로 삭제할까요? 이 작업은 되돌릴 수 없습니다.')) {
      return
    }

    setDeletingAccount(true)
    setDeleteError('')
    try {
      const { error: reauthenticationError } = await signIn(user.email, password)
      if (reauthenticationError) {
        setDeleteError('비밀번호가 올바르지 않습니다. 다시 확인해 주세요.')
        return
      }

      const { error: deletionError } = await deleteAccount()
      if (deletionError) throw deletionError
      navigate('/start', { replace: true })
    } catch (error) {
      const errorMessage = error?.message || ''
      if (/function.*not found|non-2xx|\b404\b/i.test(errorMessage)) {
        setDeleteError('회원 탈퇴 서버 함수가 아직 배포되지 않았어요. README의 배포 안내를 확인해 주세요.')
      } else {
        setDeleteError(errorMessage || '회원 탈퇴를 처리하지 못했어요. 잠시 후 다시 시도해 주세요.')
      }
    } finally {
      setDeletingAccount(false)
    }
  }

  return (
    <>
      <Header showSearch={false} />
      <main className="mypage-main">
        <div className="mypage-content">
          <header className="mypage-heading">
            <h1>내 계정</h1>
            <p className="mypage-heading__description">
              계정 정보를 확인하고 비밀번호를 관리할 수 있어요.
            </p>
          </header>

          <div className="mypage-card">
            <section className="mypage-section" aria-labelledby="account-info-title">
              <div className="mypage-section__heading">
                <h2 id="account-info-title">계정 정보</h2>
                <p>현재 로그인한 계정 정보입니다.</p>
              </div>

              <div className="mypage-profile-fields">
                <label className="mypage-field">
                  <span className="mypage-field__label">이메일</span>
                  <input className="mypage-value" type="email" value={user?.email || ''} readOnly />
                </label>
              </div>
            </section>

            <section className="mypage-section mypage-section--password" aria-labelledby="password-title">
              <div className="mypage-section__heading">
                <h2 id="password-title">비밀번호 변경</h2>
                <p>새 비밀번호를 입력해 주세요. 8자 이상 사용해야 합니다.</p>
              </div>

              <form className="mypage-password-form" onSubmit={handlePasswordChange}>
                <label className="mypage-field">
                  <span className="mypage-field__label">새 비밀번호</span>
                  <input
                    className="mypage-value"
                    type="password"
                    name="newPassword"
                    autoComplete="new-password"
                    minLength={8}
                    disabled={busy}
                    required
                  />
                </label>
                <label className="mypage-field">
                  <span className="mypage-field__label">새 비밀번호 재입력</span>
                  <input
                    className="mypage-value"
                    type="password"
                    name="confirmPassword"
                    autoComplete="new-password"
                    minLength={8}
                    disabled={busy}
                    required
                  />
                </label>

                <div className="mypage-form-actions">
                  <p className={`mypage-message mypage-message--${messageTone}`} aria-live="polite">
                    {message}
                  </p>
                  <button className="mypage-submit" type="submit" disabled={busy}>
                    {busy ? '변경 중…' : '비밀번호 변경'}
                  </button>
                </div>
              </form>
            </section>

            <section className="mypage-section mypage-section--danger" aria-labelledby="delete-account-title">
              <div className="mypage-section__heading">
                <h2 id="delete-account-title">회원 탈퇴</h2>
                <p>계정과 저장한 링크 카드가 영구적으로 삭제되며, 복구할 수 없습니다.</p>
              </div>

              <form className="mypage-delete-form" onSubmit={handleAccountDeletion}>
                <label className="mypage-field">
                  <span className="mypage-field__label">현재 비밀번호</span>
                  <input
                    className="mypage-value"
                    type="password"
                    name="currentPassword"
                    autoComplete="current-password"
                    disabled={deletingAccount}
                    required
                  />
                </label>
                <label className="mypage-field">
                  <span className="mypage-field__label">확인을 위해 “탈퇴”를 입력해 주세요.</span>
                  <input
                    className="mypage-value"
                    type="text"
                    name="deleteConfirmation"
                    autoComplete="off"
                    disabled={deletingAccount}
                    required
                  />
                </label>
                {deleteError && <p className="mypage-delete-error" role="alert">{deleteError}</p>}
                <button className="mypage-delete-submit" type="submit" disabled={deletingAccount}>
                  {deletingAccount ? '계정 삭제 중…' : '회원 탈퇴'}
                </button>
              </form>
            </section>
          </div>
        </div>
      </main>
    </>
  )
}

export default Mypage
