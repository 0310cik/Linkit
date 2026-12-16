import { useState } from 'react'
import colorStar from '../assets/colorStar.png'
import Star from '../assets/Star.png'
import './LinkCard.css'

function normalizeLink(value) {
  if (!value) return ''

  try {
    const valueWithProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`
    const url = new URL(valueWithProtocol)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}

function formatRelativeTime(value) {
  if (!value) return ''

  const timestamp = new Date(value).getTime()
  if (!Number.isFinite(timestamp)) return String(value)

  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60_000))
  if (minutes < 1) return '방금 전'
  if (minutes < 60) return `${minutes}분 전`

  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}시간 전`

  return `${Math.floor(hours / 24)}일 전`
}

function LinkCard({
  id,
  user_id,
  title,
  favorite = false,
  link,
  text,
  category,
  tags,
  tag,
  created_at,
  createdAt,
  onFavoriteChange,
  onCopyLink,
  onShare,
  onEdit,
  onDelete,
  onSelect,
  selected,
  sharing,
  favoriteDisabled = false,
  actionsDisabled = false,
}) {
  const [expanded, setExpanded] = useState(false)
  const isFavorite = Boolean(favorite)
  const href = normalizeLink(link)
  const faviconUrl = href ? `${new URL(href).origin}/favicon.ico` : ''
  const rawTags = Array.isArray(tags) ? tags : tags ? [tags] : tag ? [tag] : []
  const tagList = rawTags.slice(0, 4)
  const savedAt = created_at ?? createdAt
  const cardClasses = [
    'link-card',
    expanded && 'link-card--expanded',
    onSelect && 'link-card--selectable',
    selected && 'link-card--selected',
  ].filter(Boolean).join(' ')

  function selectCard(event) {
    // 버튼, 주소, 체크박스는 각자의 클릭만 처리해서 두 번 선택되지 않게 합니다.
    if (event.target.closest('button, a, input, label')) return
    onSelect(id)
  }

  function toggleFavorite(event) {
    event.stopPropagation()
    if (favoriteDisabled) return
    const nextValue = !isFavorite
    onFavoriteChange?.(nextValue)
  }

  function runAction(event, callback) {
    event.stopPropagation()
    callback?.({
      id,
      user_id,
      title,
      favorite: isFavorite,
      link,
      text,
      category,
      tags: rawTags,
      created_at: savedAt,
    })
  }

  return (
    <article
      className={cardClasses}
      onClick={onSelect ? selectCard : undefined}
      data-id={id}
      data-user-id={user_id}
      aria-label={title || '저장한 링크'}
    >
      <header className="link-card__header">
        <div className="link-card__title-wrap">
          {onSelect && (
            <input
              className="link-card__checkbox"
              type="checkbox"
              aria-label={`${title} 선택`}
              checked={selected}
              disabled={sharing}
              onChange={() => onSelect(id)}
            />
          )}
          <span className="link-card__favicon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none">
              <path d="m9.4 14.6 5.2-5.2M7.1 16.9l-1.4 1.4a4 4 0 0 1-5.7-5.7l4.2-4.2a4 4 0 0 1 5.7 0M16.9 7.1l1.4-1.4a4 4 0 0 1 5.7 5.7l-4.2 4.2a4 4 0 0 1-5.7 0" />
            </svg>
            {faviconUrl && (
              <img
                src={faviconUrl}
                alt=""
                onError={(event) => {
                  event.currentTarget.hidden = true
                }}
              />
            )}
          </span>
          <h3 className="link-card__title">{title || '제목 없음'}</h3>
        </div>

        <button
          className="link-card__favorite"
          type="button"
          aria-label={isFavorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
          aria-pressed={isFavorite}
          disabled={favoriteDisabled}
          onClick={toggleFavorite}
        >
          <img src={isFavorite ? colorStar : Star} alt="" />
        </button>
      </header>

      <div className="link-card__body">
        {href ? (
          <a className="link-card__url" href={href} target="_blank" rel="noreferrer">
            {link}
          </a>
        ) : (
          <span className="link-card__url link-card__url--empty">
            {link || '링크 없음'}
          </span>
        )}

        <p className="link-card__description" tabIndex={expanded ? 0 : undefined}>
          {text || '링크에 대한 설명이 없습니다.'}
        </p>

        <div className="link-card__expand-row">
          <button
            className="link-card__expand-space"
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((current) => !current)}
          >
            <span>{expanded ? '접기' : '자세히 보기'}</span>
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d={expanded ? 'm5 12 5-5 5 5' : 'm5 8 5 5 5-5'} />
            </svg>
          </button>
          {expanded && category && (
            <span className="link-card__category">카테고리: {category}</span>
          )}
        </div>
      </div>

      <footer className="link-card__footer">
        <div className="link-card__metadata">
          {tagList.length > 0 && (
            <div className="link-card__tags">
              {tagList.map((item, index) => (
                <span className="link-card__tag" key={`${item}-${index}`}>
                  {item}
                </span>
              ))}
            </div>
          )}
        </div>

        {(expanded || savedAt) && (
          <div className="link-card__footer-bottom">
            <div className="link-card__optional-actions">
              {expanded && (
                <>
                  <button
                    className="link-card__action--copy"
                    type="button"
                    disabled={actionsDisabled}
                    onClick={(event) => runAction(event, onCopyLink)}
                  >
                    링크 복사
                  </button>
                  <button
                    className="link-card__action--share"
                    type="button"
                    disabled={actionsDisabled}
                    onClick={(event) => runAction(event, onShare)}
                  >
                    {sharing && !onSelect ? '공유 중…' : '공유'}
                  </button>
                  <button
                    className="link-card__action--edit"
                    type="button"
                    disabled={actionsDisabled}
                    onClick={(event) => runAction(event, onEdit)}
                  >
                    수정
                  </button>
                  <button
                    className="link-card__action--delete"
                    type="button"
                    disabled={actionsDisabled}
                    onClick={(event) => runAction(event, onDelete)}
                  >
                    삭제
                  </button>
                </>
              )}
            </div>
            {savedAt && <time>{formatRelativeTime(savedAt)}</time>}
          </div>
        )}
      </footer>
    </article>
  )
}

export default LinkCard
