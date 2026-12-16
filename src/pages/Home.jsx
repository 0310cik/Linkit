import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Header from '../components/Header'
import LinkCard from '../components/LinkCard'
import LinkImportDialog from '../components/LinkImportDialog'
import LinkShareDialog from '../components/LinkShareDialog'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../auth/supabase'
import {
  copyShareCode,
  createLinkShareCode,
  getLinkShareErrorMessage,
  linkComparisonKey,
  linkComparisonPattern,
  MAX_CATEGORY_LENGTH,
  MAX_LINK_TAG_LENGTH,
  MAX_LINK_TAGS,
  MAX_SHARED_LINKS,
} from '../lib/linkShareCode'
import './Home.css'

const LINK_FIELDS = 'id, user_id, title, link, text, category, tags, favorite, created_at'
const EMPTY_FORM = {
  title: '',
  link: '',
  description: '',
  category: '기타',
  tags: '',
}

function linkFormValues(link) {
  return {
    title: link.title,
    link: link.link,
    description: link.text || '',
    category: link.category || '기타',
    tags: (link.tags || []).join(' '),
  }
}

function toLinkCard(record) {
  return record
}

function getLinkErrorMessage(error) {
  const message = error?.message || ''
  if (
    ['42P01', 'PGRST202', 'PGRST205'].includes(error?.code)
    || /links.*does not exist|could not find the table.*links/i.test(message)
  ) {
    return 'Supabase에 links 테이블이 없습니다. supabase/migrations/20261116_create_links.sql을 SQL Editor에서 실행해 주세요.'
  }
  if (error?.code === '42501') {
    return '링크 권한이 없습니다. Supabase에서 links 테이블의 RLS 정책을 확인해 주세요.'
  }
  return message || '링크를 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'
}

function parseTags(value) {
  return [...new Set(
    value
      .split(/[\s,]+/)
      .map((tag) => tag.replace(/^#+/, '').trim())
      .filter(Boolean),
  )]
}

function Home() {
  const { user } = useAuth()
  const [links, setLinks] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [sortMode, setSortMode] = useState('latest')
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [isCategoryOpen, setIsCategoryOpen] = useState(false)
  const [gridColumnCount, setGridColumnCount] = useState(() => {
    if (typeof window === 'undefined') return 1
    if (window.matchMedia('(min-width: 1024px)').matches) return 4
    return window.matchMedia('(min-width: 640px)').matches ? 2 : 1
  })
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false)
  const [isImportDialogOpen, setIsImportDialogOpen] = useState(false)
  // null은 일반 모드, 빈 배열은 아직 카드를 고르지 않은 선택 모드입니다.
  const [selectedIds, setSelectedIds] = useState(null)
  const [sharing, setSharing] = useState(false)
  const [shareResult, setShareResult] = useState(null)
  const [editingLink, setEditingLink] = useState(null)
  const [formValues, setFormValues] = useState({ ...EMPTY_FORM })
  const [saving, setSaving] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const [serverDuplicate, setServerDuplicate] = useState(null)
  const [busyLinkIds, setBusyLinkIds] = useState(() => new Set())
  const busyLinkIdsRef = useRef(new Set())
  const addDialogRef = useRef(null)
  const categoryRef = useRef(null)
  const categoryTriggerRef = useRef(null)

  const fetchLinks = useCallback(async (signal) => {
    if (!supabase) {
      throw new Error('Supabase 설정을 찾을 수 없습니다. .env.local을 확인해 주세요.')
    }

    let query = supabase
      .from('links')
      .select(LINK_FIELDS)
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
    if (signal) query = query.abortSignal(signal)

    const { data, error: queryError } = await query
    if (queryError) throw queryError
    return data.map(toLinkCard)
  }, [user.id])

  useEffect(() => {
    const controller = new AbortController()
    void fetchLinks(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return
        setLinks(rows)
        setLoadError('')
      })
      .catch((queryError) => {
        if (!controller.signal.aborted) setLoadError(getLinkErrorMessage(queryError))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [fetchLinks])

  useEffect(() => {
    const dialog = addDialogRef.current
    if (!dialog) return

    if (isAddDialogOpen && !dialog.open) dialog.showModal()
    if (!isAddDialogOpen && dialog.open) dialog.close()
  }, [isAddDialogOpen])

  useEffect(() => {
    function closeCategoryOnOutsideClick(event) {
      if (!categoryRef.current?.contains(event.target)) setIsCategoryOpen(false)
    }

    document.addEventListener('pointerdown', closeCategoryOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeCategoryOnOutsideClick)
  }, [])

  useEffect(() => {
    const largeScreen = window.matchMedia('(min-width: 1024px)')
    const mediumScreen = window.matchMedia('(min-width: 640px)')
    function updateGridColumnCount() {
      setGridColumnCount(largeScreen.matches ? 4 : mediumScreen.matches ? 2 : 1)
    }

    updateGridColumnCount()
    largeScreen.addEventListener('change', updateGridColumnCount)
    mediumScreen.addEventListener('change', updateGridColumnCount)
    return () => {
      largeScreen.removeEventListener('change', updateGridColumnCount)
      mediumScreen.removeEventListener('change', updateGridColumnCount)
    }
  }, [])

  const categories = useMemo(
    () => [...new Set(links.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ko')),
    [links],
  )

  const visibleLinks = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase('ko')
    let result = links

    if (selectedCategory !== 'all') {
      result = result.filter((item) => item.category === selectedCategory)
    }

    if (sortMode === 'favorites') result = result.filter((item) => item.favorite)
    if (query) {
      result = result.filter((item) => (
        [item.title, item.link, item.text, item.category, ...item.tags]
          .filter(Boolean)
          .some((value) => value.toLocaleLowerCase('ko').includes(query))
      ))
    }

    return [...result].sort((a, b) => {
      const timeA = new Date(a.created_at).getTime()
      const timeB = new Date(b.created_at).getTime()
      return sortMode === 'oldest' ? timeA - timeB : timeB - timeA
    })
  }, [links, searchQuery, selectedCategory, sortMode])

  const linkColumns = useMemo(
    () => Array.from({ length: gridColumnCount }, (_, columnIndex) => (
      visibleLinks.filter((_, index) => index % gridColumnCount === columnIndex)
    )),
    [gridColumnCount, visibleLinks],
  )
  // 검색 필터와 무관하게 검사하고, 수정 중인 카드 자신의 주소는 제외합니다.
  const enteredUrl = formValues.link.trim()
  const urlKey = linkComparisonKey(enteredUrl)
  const checkUrl = isAddDialogOpen && urlKey !== '' && (!editingLink || urlKey !== linkComparisonKey(editingLink.link))
  const duplicate = checkUrl
    ? links.find((item) => item.user_id === user.id && item.id !== editingLink?.id
      && linkComparisonKey(item.link) === urlKey) ?? serverDuplicate
    : null

  const formTags = parseTags(formValues.tags)
  const formTagCount = formTags.length
  const hasOverlongTag = formTags.some((tag) => Array.from(tag).length > MAX_LINK_TAG_LENGTH)

  function markLinkBusy(id, isBusy) {
    const nextIds = new Set(busyLinkIdsRef.current)
    if (isBusy) nextIds.add(id)
    else nextIds.delete(id)
    busyLinkIdsRef.current = nextIds
    setBusyLinkIds(nextIds)
  }

  function openAddDialog(values = EMPTY_FORM) {
    setServerDuplicate(null)
    setEditingLink(null)
    setFormValues({ ...values })
    setDialogError('')
    setError('')
    setNotice('')
    setIsAddDialogOpen(true)
  }

  function openEditDialog(link) {
    setServerDuplicate(null)
    setEditingLink(link)
    setFormValues(linkFormValues(link))
    setDialogError('')
    setError('')
    setNotice('')
    setIsAddDialogOpen(true)
  }

  function closeDialog() {
    if (saving) return
    setIsAddDialogOpen(false)
    setEditingLink(null)
    setFormValues({ ...EMPTY_FORM })
    setDialogError('')
  }

  function handleImported(rows) {
    setLinks((current) => [...rows, ...current])
    setSortMode('latest')
    setSelectedCategory('all')
    setSearchQuery('')
    setIsImportDialogOpen(false)
    setNotice(`링크 ${rows.length}개를 내 목록에 추가했어요.`)
  }

  function changeSelection(ids, message = '') {
    setSelectedIds(ids)
    setError('')
    setNotice(message)
  }

  function toggleSelected(id) {
    if (!selectedIds || sharing) return
    if (selectedIds.includes(id)) {
      changeSelection(selectedIds.filter((selectedId) => selectedId !== id))
    } else if (selectedIds.length === MAX_SHARED_LINKS) {
      setError(`링크는 최대 ${MAX_SHARED_LINKS}개까지 선택할 수 있어요.`)
      setNotice('')
    } else {
      changeSelection([...selectedIds, id])
    }
  }

  function selectVisibleLinks() {
    // 검색과 정렬을 마친 목록에서 화면 순서대로 고릅니다.
    const ids = visibleLinks.slice(0, MAX_SHARED_LINKS).map((link) => link.id)
    changeSelection(ids, visibleLinks.length > MAX_SHARED_LINKS
      ? `현재 목록의 앞 ${MAX_SHARED_LINKS}개만 선택했어요.` : '')
  }

  async function saveLink(event) {
    event.preventDefault()
    if (saving || duplicate) return

    const values = {
      title: formValues.title.trim(),
      link: enteredUrl,
      text: formValues.description.trim(),
      category: formValues.category.trim() || '기타',
      tags: parseTags(formValues.tags),
    }

    if (!values.text) {
      setDialogError('설명을 입력해 주세요.')
      return
    }

    if (Array.from(values.category).length > MAX_CATEGORY_LENGTH) {
      setDialogError(`카테고리는 최대 ${MAX_CATEGORY_LENGTH}글자까지 입력할 수 있습니다`)
      return
    }

    if (values.tags.some((tag) => Array.from(tag).length > MAX_LINK_TAG_LENGTH)) {
      setDialogError(`각 태그는 최대 ${MAX_LINK_TAG_LENGTH}글자까지 입력할 수 있습니다`)
      return
    }

    if (values.tags.length > MAX_LINK_TAGS) {
      setDialogError('태그는 최대 4개까지만 가능합니다')
      return
    }

    setSaving(true)
    setDialogError('')
    try {
      // 다른 탭에서 저장한 링크나 아직 화면에 없는 링크도 저장 직전에 확인합니다.
      if (checkUrl) {
        let lookup = supabase.from('links')
          .select('title, category')
          .eq('user_id', user.id)
          .regexMatch('link', linkComparisonPattern(urlKey))
        if (editingLink) lookup = lookup.neq('id', editingLink.id)
        const { data: match, error: lookupError } = await lookup.limit(1).maybeSingle()
        if (lookupError) throw lookupError
        if (match) {
          setServerDuplicate(match)
          return
        }
      }

      const request = editingLink
        ? supabase.from('links')
          .update(values)
          .eq('id', editingLink.id)
          .eq('user_id', user.id)
          .select(LINK_FIELDS)
          .single()
        : supabase.from('links')
          .insert({ ...values, user_id: user.id })
          .select(LINK_FIELDS)
          .single()

      const { data, error: saveError } = await request
      if (saveError) throw saveError

      const savedLink = toLinkCard(data)
      if (editingLink) {
        setLinks((currentLinks) => currentLinks.map((item) => (
          item.id === savedLink.id ? savedLink : item
        )))
      } else {
        setLinks((currentLinks) => [savedLink, ...currentLinks])
        setSortMode('latest')
        setSelectedCategory('all')
        setSearchQuery('')
      }
      setIsAddDialogOpen(false)
      setEditingLink(null)
      setFormValues({ ...EMPTY_FORM })
      setNotice(editingLink ? '링크를 수정했어요.' : '링크를 저장했어요.')
    } catch (saveError) {
      setDialogError(getLinkErrorMessage(saveError))
    } finally {
      setSaving(false)
    }
  }

  async function handleFavoriteChange(id, favorite) {
    if (busyLinkIdsRef.current.has(id)) return
    const currentLink = links.find((item) => item.id === id)
    if (!currentLink) return

    markLinkBusy(id, true)
    setError('')
    setNotice('')
    setLinks((currentLinks) => currentLinks.map((item) => (
      item.id === id ? { ...item, favorite } : item
    )))

    try {
      const { error: updateError } = await supabase.from('links')
        .update({ favorite })
        .eq('id', id)
        .eq('user_id', user.id)
        .select('id')
        .single()
      if (updateError) throw updateError
    } catch (updateError) {
      setLinks((currentLinks) => currentLinks.map((item) => (
        item.id === id ? { ...item, favorite: currentLink.favorite } : item
      )))
      setError(getLinkErrorMessage(updateError))
    } finally {
      markLinkBusy(id, false)
    }
  }

  async function deleteLink(link) {
    if (busyLinkIdsRef.current.has(link.id)) return
    if (!window.confirm(`“${link.title}” 링크를 삭제할까요?`)) return

    markLinkBusy(link.id, true)
    setError('')
    setNotice('')
    try {
      const { error: deleteError } = await supabase.from('links')
        .delete()
        .eq('id', link.id)
        .eq('user_id', user.id)
        .select('id')
        .single()
      if (deleteError) throw deleteError
      setLinks((currentLinks) => currentLinks.filter((item) => item.id !== link.id))
      setNotice('링크를 삭제했어요.')
    } catch (deleteError) {
      setError(getLinkErrorMessage(deleteError))
    } finally {
      markLinkBusy(link.id, false)
    }
  }

  async function copyLink(link) {
    setError('')
    setNotice('')

    try {
      await navigator.clipboard.writeText(link.link)
      setNotice('링크 주소를 복사했어요.')
    } catch {
      setError('링크를 복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.')
    }
  }

  async function shareLinks(ids) {
    if (!ids.length || sharing) return
    setSharing(true)
    setError('')
    setNotice('')
    try {
      // 코드가 이미 쓰였다면 새 코드를 만들어 최대 다섯 번 시도합니다.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = createLinkShareCode()
        const { error } = await supabase.rpc('create_link_share_batch', {
          p_code: code,
          p_link_ids: ids,
        })
        if (!error) {
          setSelectedIds(null)
          setShareResult({ code, count: ids.length, copyResult: copyShareCode(code) })
          return
        }
        if (error.code !== '23505' || attempt === 4) throw error
      }
    } catch (shareError) {
      setError(getLinkShareErrorMessage(shareError))
    } finally {
      setSharing(false)
    }
  }

  const hiddenCount = selectedIds
    ? selectedIds.length - visibleLinks.filter((link) => selectedIds.includes(link.id)).length
    : 0

  return (
    <>
      <Header searchValue={searchQuery} onSearchChange={setSearchQuery} />
      <main className="home-page">
        <section className="home-toolbar" aria-label="링크 목록 도구">
          <div className="home-toolbar__filters">
            <div className="home-sort" role="group" aria-label="링크 정렬">
              <button
                className={`home-sort__button${sortMode === 'latest' ? ' is-active' : ''}`}
                type="button"
                aria-pressed={sortMode === 'latest'}
                onClick={() => setSortMode('latest')}
              >
                최신순
              </button>
              <button
                className={`home-sort__button${sortMode === 'oldest' ? ' is-active' : ''}`}
                type="button"
                aria-pressed={sortMode === 'oldest'}
                onClick={() => setSortMode('oldest')}
              >
                오래된순
              </button>
              <button
                className={`home-sort__button${sortMode === 'favorites' ? ' is-active' : ''}`}
                type="button"
                aria-pressed={sortMode === 'favorites'}
                onClick={() => setSortMode('favorites')}
              >
                즐겨찾기
              </button>
            </div>

            <div
              className="home-category"
              ref={categoryRef}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && isCategoryOpen) {
                  setIsCategoryOpen(false)
                  categoryTriggerRef.current?.focus()
                }
              }}
            >
              <span className="home-category__label" id="home-category-label">카테고리</span>
              <button
                ref={categoryTriggerRef}
                className="home-category__trigger"
                type="button"
                aria-labelledby="home-category-label home-category-value"
                aria-expanded={isCategoryOpen}
                aria-controls="home-category-options"
                onClick={() => setIsCategoryOpen((open) => !open)}
              >
                <span id="home-category-value">
                  {selectedCategory === 'all' ? '전체 카테고리' : selectedCategory}
                </span>
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d={isCategoryOpen ? 'm5 12 5-5 5 5' : 'm5 8 5 5 5-5'} />
                </svg>
              </button>
              {isCategoryOpen && (
                <div
                  className="home-category__menu"
                  id="home-category-options"
                  role="group"
                  aria-label="카테고리 선택 항목"
                >
                  {[
                    { value: 'all', label: '전체 카테고리' },
                    ...categories.map((category) => ({ value: category, label: category })),
                  ].map((option) => (
                    <button
                      key={option.value}
                      className={`home-category__option${selectedCategory === option.value ? ' is-selected' : ''}`}
                      type="button"
                      aria-pressed={selectedCategory === option.value}
                      onClick={() => {
                        setSelectedCategory(option.value)
                        setIsCategoryOpen(false)
                        categoryTriggerRef.current?.focus()
                      }}
                    >
                      <span>{option.label}</span>
                      {selectedCategory === option.value && (
                        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                          <path d="m4 10 4 4 8-8" />
                        </svg>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {selectedIds ? (
            <div className="home-toolbar__actions home-selection" role="group" aria-label="링크 다중 선택">
              <strong aria-live="polite">
                {selectedIds.length}/{MAX_SHARED_LINKS}개 선택
                {hiddenCount > 0 && <small> (숨겨진 {hiddenCount}개 포함)</small>}
              </strong>
              <button className="home-import-button" type="button" disabled={sharing || !visibleLinks.length} onClick={selectVisibleLinks}>
                전체 선택
              </button>
              <button className="home-import-button" type="button" disabled={sharing || !selectedIds.length} onClick={() => changeSelection([])}>
                전체 선택 해제
              </button>
              <button className="home-add-button" type="button" disabled={sharing || !selectedIds.length} onClick={() => shareLinks(selectedIds)}>
                {sharing ? '공유 중…' : '선택한 링크 공유하기'}
              </button>
              <button className="home-import-button home-selection__cancel" type="button" disabled={sharing} onClick={() => changeSelection(null)}>
                선택 취소
              </button>
            </div>
          ) : (
            <div className="home-toolbar__actions">
              <button
                className="home-import-button"
                type="button"
                onClick={() => changeSelection([])}
                disabled={loading || sharing || busyLinkIds.size > 0}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <rect x="3" y="3" width="14" height="14" rx="3" />
                  <path d="m6.5 10 2.5 2.5 4.5-5" />
                </svg>
                다중 선택
              </button>
              <button
                className="home-import-button"
                type="button"
                onClick={() => {
                  setError('')
                  setNotice('')
                  setIsImportDialogOpen(true)
                }}
                disabled={loading || sharing}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M10 3v9m0 0 3.5-3.5M10 12 6.5 8.5M4 13v3h12v-3" />
                </svg>
                링크 불러오기
              </button>
              <button
                className="home-add-button"
                type="button"
                onClick={() => openAddDialog()}
                disabled={sharing}
              >
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <path d="M10 4v12M4 10h12" />
                </svg>
                링크 추가
              </button>
            </div>
          )}
        </section>

        {(error || notice) && (
          <div className="home-feedback" aria-live="polite">
            {error && <p className="home-feedback__error" role="alert">{error}</p>}
            {notice && <p className="home-feedback__notice" role="status">{notice}</p>}
          </div>
        )}

        {loading ? (
          <p className="home-empty-state" role="status">저장한 링크를 불러오는 중…</p>
        ) : loadError ? (
          <div className="home-load-error" role="alert">
            <p>{loadError}</p>
          </div>
        ) : visibleLinks.length > 0 ? (
          <div
            className="home-link-grid grid gap-6"
            style={{ gridTemplateColumns: `repeat(${gridColumnCount}, minmax(0, 1fr))` }}
          >
            {linkColumns.map((columnLinks, columnIndex) => (
              <div className="home-link-grid__column" key={`column-${columnIndex}`}>
                {columnLinks.map((link) => (
                  <div className="home-link-grid__cell" key={link.id}>
                    <LinkCard
                      {...link}
                      selected={selectedIds?.includes(link.id)}
                      onSelect={selectedIds ? toggleSelected : undefined}
                      sharing={sharing}
                      favoriteDisabled={busyLinkIds.has(link.id) || sharing}
                      actionsDisabled={busyLinkIds.has(link.id) || Boolean(selectedIds) || sharing}
                      onFavoriteChange={(favorite) => handleFavoriteChange(link.id, favorite)}
                      onCopyLink={copyLink}
                      onShare={() => shareLinks([link.id])}
                      onEdit={openEditDialog}
                      onDelete={deleteLink}
                    />
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <p className="home-empty-state">
            {links.length === 0 ? '아직 저장한 링크가 없어요. 첫 링크를 추가해 보세요.' : '조건에 맞는 링크가 없습니다.'}
          </p>
        )}
      </main>

      <dialog
        ref={addDialogRef}
        className="link-add-dialog"
        aria-labelledby="link-add-title"
        onCancel={(event) => {
          event.preventDefault()
          closeDialog()
        }}
      >
        <div className="link-add-dialog__header">
          <div>
            <h2 id="link-add-title">{editingLink ? '링크 수정' : '링크 추가'}</h2>
            <p>{editingLink ? '저장한 링크 정보를 수정해 주세요.' : '저장할 링크 정보를 입력해 주세요.'}</p>
          </div>
          <button
            className="link-add-dialog__close"
            type="button"
            aria-label="창 닫기"
            disabled={saving}
            onClick={closeDialog}
          >
            ×
          </button>
        </div>

        <form className="link-add-form" onSubmit={saveLink}>
          <label className="link-add-form__field">
            <span>제목</span>
            <input
              name="title"
              type="text"
              maxLength={120}
              placeholder="링크 제목"
              value={formValues.title}
              onChange={(event) => setFormValues((current) => ({ ...current, title: event.target.value }))}
              disabled={saving}
              required
              autoFocus
            />
          </label>
          <label className="link-add-form__field">
            <span>링크 주소</span>
            <input
              name="link"
              type="url"
              maxLength={2048}
              placeholder="https://example.com"
              value={formValues.link}
              onChange={(event) => {
                const link = event.target.value
                setServerDuplicate(null)
                setFormValues((current) => ({ ...current, link }))
              }}
              aria-invalid={Boolean(duplicate)}
              aria-describedby={duplicate ? 'link-duplicate-warning' : undefined}
              disabled={saving}
              required
            />
            {duplicate && (
              <small id="link-duplicate-warning" className="link-add-form__duplicate" role="alert">
                이미 저장된 링크예요. {duplicate.category || '기타'} · {duplicate.title}
              </small>
            )}
          </label>
          <label className="link-add-form__field">
            <span>설명</span>
            <textarea
              name="description"
              rows="3"
              maxLength={2000}
              placeholder="링크에 대한 설명을 적어주세요."
              value={formValues.description}
              onChange={(event) => setFormValues((current) => ({ ...current, description: event.target.value }))}
              disabled={saving}
              required
            />
          </label>
          <label className="link-add-form__field">
            <span>카테고리</span>
            <input
              name="category"
              type="text"
              list="link-category-options"
              maxLength={MAX_CATEGORY_LENGTH}
              placeholder="예: 개발, 공부, 디자인"
              value={formValues.category}
              onChange={(event) => setFormValues((current) => ({ ...current, category: event.target.value }))}
              disabled={saving}
              required
            />
            <small>최대 {MAX_CATEGORY_LENGTH}글자까지 입력할 수 있어요.</small>
            <datalist id="link-category-options">
              {categories.map((category) => <option key={category} value={category} />)}
            </datalist>
          </label>
          <label className="link-add-form__field">
            <span>태그 (선택)</span>
            <input
              name="tags"
              type="text"
              maxLength={500}
              placeholder="#태그 #태그, 태그"
              value={formValues.tags}
              onChange={(event) => {
                const { value } = event.target
                setFormValues((current) => ({ ...current, tags: value }))
                const tags = parseTags(value)
                if (
                  tags.length <= MAX_LINK_TAGS
                  && tags.every((tag) => Array.from(tag).length <= MAX_LINK_TAG_LENGTH)
                ) setDialogError('')
              }}
              disabled={saving}
            />
            <small>
              공백이나 쉼표로 구분됩니다. 태그당 최대 {MAX_LINK_TAG_LENGTH}글자, 총 {MAX_LINK_TAGS}개까지 입력할 수 있어요.
            </small>
            {hasOverlongTag && (
              <small className="link-add-form__tag-warning" role="alert">
                각 태그는 최대 {MAX_LINK_TAG_LENGTH}글자까지 입력할 수 있습니다
              </small>
            )}
            {formTagCount > MAX_LINK_TAGS && (
              <small className="link-add-form__tag-warning" role="alert">
                태그는 최대 4개까지만 가능합니다
              </small>
            )}
          </label>
          {dialogError && <p className="link-add-form__error" role="alert">{dialogError}</p>}
          <div className="link-add-form__actions">
            <button
              className="link-add-form__cancel"
              type="button"
              onClick={closeDialog}
              disabled={saving}
            >
              취소
            </button>
            <button className="link-add-form__submit" type="submit" disabled={saving || Boolean(duplicate)}>
              {saving ? '저장 중…' : editingLink ? '수정 저장' : '올리기'}
            </button>
          </div>
        </form>
      </dialog>

      {isImportDialogOpen && (
        <LinkImportDialog savedLinks={links} onClose={() => setIsImportDialogOpen(false)} onImported={handleImported} />
      )}
      {shareResult && (
        <LinkShareDialog {...shareResult} onClose={() => setShareResult(null)} />
      )}
    </>
  )
}

export default Home
