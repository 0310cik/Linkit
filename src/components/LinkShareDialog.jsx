import { useEffect, useRef, useState } from 'react'
import { copyShareCode } from '../lib/linkShareCode'

function LinkShareDialog({ code, count, copyResult, onClose }) {
  const dialogRef = useRef(null)
  const codeRef = useRef(null)
  const [status, setStatus] = useState('copying')

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    copyResult.then(setStatus)
    return () => dialog.close()
  }, [copyResult])

  useEffect(() => {
    // 자동 복사가 막혀도 발급된 코드를 직접 복사할 수 있게 남겨 둡니다.
    if (status === 'manual') codeRef.current?.select()
  }, [status])

  return (
    <dialog ref={dialogRef} className="link-add-dialog" aria-labelledby="link-share-title" onCancel={onClose}>
      <div className="link-add-dialog__header">
        <div>
          <h2 id="link-share-title">링크 {count}개 공유</h2>
          <p>다른 계정의 링크 불러오기에 입력하세요. 코드는 30일간 유효해요.</p>
        </div>
        <button className="link-add-dialog__close" type="button" aria-label="창 닫기" onClick={onClose}>×</button>
      </div>
      <div className="link-import-content">
        <label className="link-add-form__field">
          <span>공유 코드</span>
          <input readOnly value={code} ref={codeRef} onClick={(event) => event.target.select()} />
        </label>
        <p role="status" className="link-share-status">
          {status === 'copied' ? '6자리 공유 코드를 복사했어요.'
            : status === 'manual' ? '자동 복사가 되지 않았어요. 위 코드를 직접 복사해 주세요.' : '공유 코드를 복사하는 중…'}
        </p>
        <div className="link-add-form__actions">
          <button className="link-add-form__cancel" type="button" onClick={onClose}>닫기</button>
          <button
            className="link-add-form__submit"
            type="button"
            disabled={status === 'copying'}
            onClick={() => {
              setStatus('copying')
              copyShareCode(code).then(setStatus)
            }}
          >
            코드 복사
          </button>
        </div>
      </div>
    </dialog>
  )
}

export default LinkShareDialog
