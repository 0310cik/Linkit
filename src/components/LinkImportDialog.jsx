import { useEffect, useRef, useState } from 'react'
import { supabase } from '../auth/supabase'
import { getLinkShareErrorMessage, parseLinkShareCode, prepareSharedLinks } from '../lib/linkShareCode'

function LinkImportDialog({ savedLinks, onClose, onImported }) {
  const dialogRef = useRef(null)
  const [code, setCode] = useState('')
  const [token, setToken] = useState('')
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const [pending, setPending] = useState('')
  const busy = Boolean(pending)
  const multiple = items.length > 1
  const availableCount = items.filter((item) => !item.reason).length
  const allSaved = items.length > 0 && availableCount === 0
  const selected = items.filter((item) => item.selected)
  const needsDescription = selected.some((item) => !item.text.trim() && !item.description.trim())
  const canSubmit = items.length ? selected.length > 0 && !needsDescription : code.length === 6

  function submitLabel() {
    if (pending === 'preview') return '확인 중…'
    if (pending === 'import') return '추가 중…'
    if (!items.length) return '코드 확인'
    return multiple ? `선택한 링크 ${selected.length}개 추가` : '내 링크에 추가'
  }

  useEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  function updateItem(position, changes) {
    setItems((current) => current.map((item) => (
      item.position === position ? { ...item, ...changes } : item
    )))
  }

  function selectAll(checked) {
    setItems((current) => current.map((item) => ({ ...item, selected: checked && !item.reason })))
  }

  function toggleCard(event, item) {
    // 제목과 체크박스는 기본 동작에 맡기고, 링크 열기나 설명 입력은 선택과 분리합니다.
    if (event.target.closest('a, label, input, textarea')) return
    updateItem(item.position, { selected: !item.selected })
  }

  async function preview() {
    const { data, error } = await supabase.rpc('get_link_share', { p_code: parseLinkShareCode(code) })
    if (error) throw error
    const cards = prepareSharedLinks(data, savedLinks)
    if (!data.import_token) throw new Error('공유 기능 설정이 필요해요. 잠시 후 다시 시도해 주세요.')
    setToken(data.import_token)
    setItems(cards)
  }

  async function importLinks() {
    // 카드 전체를 다시 보내지 않고, 고른 번호와 비어 있던 설명만 보냅니다.
    const descriptions = {}
    for (const item of selected) {
      if (!item.text.trim()) descriptions[item.position] = item.description.trim()
    }
    const { data, error } = await supabase.rpc('import_link_share', {
      p_code: code,
      p_token: token,
      p_positions: selected.map((item) => item.position),
      p_descriptions: descriptions,
    })
    if (error) throw error
    if (!Array.isArray(data) || data.length !== selected.length) {
      throw new Error('저장 결과를 확인하지 못했어요. 내 링크 목록을 새로고침해 주세요.')
    }
    onImported(data)
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || !canSubmit) return
    setError('')
    setPending(items.length ? 'import' : 'preview')
    try {
      if (items.length) await importLinks()
      else await preview()
    } catch (requestError) {
      setError(getLinkShareErrorMessage(requestError))
      if (requestError.code === '22023') setItems([])
    } finally {
      setPending('')
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="link-add-dialog link-import-dialog"
      aria-labelledby="link-import-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div className="link-add-dialog__header">
        <div>
          <h2 id="link-import-title">링크 불러오기</h2>
          <p>다른 계정에서 받은 6자리 코드를 입력해 주세요.</p>
        </div>
        <button className="link-add-dialog__close" type="button" aria-label="창 닫기" disabled={busy} onClick={onClose}>
          ×
        </button>
      </div>

      <form className="link-import-content" onSubmit={submit}>
        <label className="link-add-form__field">
          <span>카드 코드</span>
          <input
            type="text"
            maxLength={6}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck="false"
            value={code}
            onChange={(event) => {
              setCode(event.target.value.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase())
              setItems([])
              setError('')
            }}
            placeholder="예: A1B2C3"
            disabled={busy}
            autoFocus
          />
          <small>발급 후 30일 동안 코드를 가진 로그인 사용자만 가져올 수 있어요.</small>
        </label>

        {allSaved && (
          <p className="link-import-summary" role="status">
            {multiple ? `공유받은 링크 ${items.length}개가 모두 내 목록에 있어요.` : '내 목록에 이미 있는 링크예요.'}
            {' '}같은 주소는 다시 추가할 수 없어요.
          </p>
        )}

        {multiple && !allSaved && (
          <div className="link-import-controls">
            <strong>공유받은 링크 {items.length}개 중 {availableCount}개 추가 가능</strong>
            <button type="button" disabled={busy || selected.length === availableCount} onClick={() => selectAll(true)}>
              전체 선택
            </button>
            <button type="button" disabled={busy || !selected.length} onClick={() => selectAll(false)}>
              전체 선택 해제
            </button>
          </div>
        )}

        {items.length > 0 && (
          <div className="link-import-list">
            {items.map((item) => (
              <article
                key={item.position}
                className="link-import-preview"
                aria-label={item.title}
                onClick={multiple && !busy && !item.reason ? (event) => toggleCard(event, item) : undefined}
              >
                <h3>
                  {multiple ? (
                    <label>
                      <input
                        type="checkbox"
                        checked={item.selected}
                        disabled={busy || Boolean(item.reason)}
                        onChange={(event) => updateItem(item.position, { selected: event.target.checked })}
                      />
                      {item.title}
                    </label>
                  ) : item.title}
                </h3>
                {item.reason && <strong className="link-import-reason">{item.reason}</strong>}
                <a href={item.link} target="_blank" rel="noreferrer">{item.link}</a>
                {!item.text.trim() && item.selected ? (
                  <label className="link-add-form__field">
                    <span>저장하려면 설명을 입력해 주세요.</span>
                    <textarea
                      rows="2"
                      maxLength={2000}
                      value={item.description}
                      disabled={busy}
                      required
                      onChange={(event) => updateItem(item.position, { description: event.target.value })}
                    />
                  </label>
                ) : <p>{item.text.trim() ? item.text : '설명 없음'}</p>}
                <span className="link-import-preview__category">카테고리: {item.category}</span>
                {item.tags.length > 0 && (
                  <div className="link-import-preview__tags">
                    {item.tags.map((tag) => <span key={tag}>{tag}</span>)}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

        {error && <p className="link-add-form__error" role="alert">{error}</p>}
        <div className="link-add-form__actions">
          <button className="link-add-form__cancel" type="button" onClick={onClose} disabled={busy}>
            {allSaved ? '닫기' : '취소'}
          </button>
          {!allSaved && (
            <button className="link-add-form__submit" type="submit" disabled={busy || !canSubmit}>
              {submitLabel()}
            </button>
          )}
        </div>
      </form>
    </dialog>
  )
}

export default LinkImportDialog
