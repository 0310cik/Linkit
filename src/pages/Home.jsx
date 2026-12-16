import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Header from '../components/Header'
import LinkCard from '../components/LinkCard'
import { useAuth } from '../auth/AuthContext'
import { supabase } from '../auth/supabase'
import {
  createLinkShareCode,
  MAX_CATEGORY_LENGTH,
  MAX_LINK_TAG_LENGTH,
  MAX_LINK_TAGS,
  parseLinkShareCode,
  validateSharedLink,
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

function getLinkShareErrorMessage(error) {
  if (
    ['PGRST202', 'PGRST205', '42P01', '42883'].includes(error?.code)
    || /link_shares|create_link_share|get_link_share/i.test(error?.message || '')
  ) {
    return 'Supabase에 공유 코드 설정이 없습니다. supabase/migrations/20261116_create_link_shares.sql을 SQL Editor에서 실행해 주세요.'
  }
  return error?.message || '공유 코드를 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'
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
  const [importCode, setImportCode] = useState('')
  const [importPreview, setImportPreview] = useState(null)
  const [importError, setImportError] = useState('')
  const [checkingImportCode, setCheckingImportCode] = useState(false)
  const [importing, setImporting] = useState(false)
  const [editingLink, setEditingLink] = useState(null)
  const [formValues, setFormValues] = useState({ ...EMPTY_FORM })
  const [saving, setSaving] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const [busyLinkIds, setBusyLinkIds] = useState(() => new Set())
  const busyLinkIdsRef = useRef(new Set())
  const addDialogRef = useRef(null)
  const importDialogRef = useRef(null)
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
    const dialog = importDialogRef.current
    if (!dialog) return

    if (isImportDialogOpen && !dialog.open) dialog.showModal()
    if (!isImportDialogOpen && dialog.open) dialog.close()
  }, [isImportDialogOpen])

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
    setEditingLink(null)
    setFormValues({ ...values })
    setDialogError('')
    setError('')
    setNotice('')
    setIsAddDialogOpen(true)
  }

  function openEditDialog(link) {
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

  function openImportDialog() {
    setImportCode('')
    setImportPreview(null)
    setImportError('')
    setError('')
    setNotice('')
    setIsImportDialogOpen(true)
  }

  function closeImportDialog() {
    if (checkingImportCode || importing) return
    setIsImportDialogOpen(false)
    setImportCode('')
    setImportPreview(null)
    setImportError('')
  }

  async function previewImportCode() {
    setImportError('')
    setImportPreview(null)
    try {
      const code = parseLinkShareCode(importCode)
      setCheckingImportCode(true)
      const { data, error: lookupError } = await supabase.rpc('get_link_share', {
        p_code: code,
      })
      if (lookupError) throw lookupError
      if (data?.error === 'rate_limited') {
        setImportError('코드 확인 요청이 너무 많아요. 1분 뒤 다시 시도해 주세요.')
        return
      }
      if (data?.error === 'not_found') {
        setImportError('코드가 올바르지 않거나 만료되었어요. 공유받은 코드를 다시 확인해 주세요.')
        return
      }
      setImportPreview(validateSharedLink(data))
    } catch (parseError) {
      setImportError(parseError?.code ? getLinkShareErrorMessage(parseError) : parseError.message)
    } finally {
      setCheckingImportCode(false)
    }
  }

  async function importLinkFromCode() {
    if (!importPreview || importing) return

    if (!importPreview.text.trim()) {
      closeImportDialog()
      openAddDialog(linkFormValues(importPreview))
      setDialogError('이 링크를 저장하려면 설명을 입력해 주세요.')
      return
    }

    setImporting(true)
    setImportError('')
    try {
      const { data, error: insertError } = await supabase.from('links')
        .insert({ ...importPreview, user_id: user.id, favorite: false })
        .select(LINK_FIELDS)
        .single()
      if (insertError) throw insertError

      const importedLink = toLinkCard(data)
      setLinks((currentLinks) => [importedLink, ...currentLinks])
      setSortMode('latest')
      setSelectedCategory('all')
      setSearchQuery('')
      setIsImportDialogOpen(false)
      setImportCode('')
      setImportPreview(null)
      setNotice('카드를 내 링크 목록에 추가했어요.')
    } catch (insertError) {
      setImportError(getLinkShareErrorMessage(insertError))
    } finally {
      setImporting(false)
    }
  }

  async function saveLink(event) {
    event.preventDefault()
    if (saving) return

    const values = {
      title: formValues.title.trim(),
      link: formValues.link.trim(),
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

  async function shareLink(link) {
    setError('')
    setNotice('')

    try {
      const shareValues = {
        p_title: link.title,
        p_link: link.link,
        p_text: link.text || '',
        p_category: link.category || '기타',
        p_tags: Array.isArray(link.tags) ? link.tags.slice(0, MAX_LINK_TAGS) : [],
      }

      let code = ''
      let saved = false
      for (let attempt = 0; attempt < 5; attempt += 1) {
        code = createLinkShareCode()
        const { error: saveError } = await supabase.rpc('create_link_share', {
          ...shareValues,
          p_code: code,
        })
        if (!saveError) {
          saved = true
          break
        }
        if (saveError.code !== '23505' || attempt === 4) throw saveError
      }
      if (!saved) throw new Error('공유 코드를 만들지 못했어요.')

      await navigator.clipboard.writeText(code)
      setNotice('6자리 공유 코드를 복사했어요. 다른 계정의 링크 불러오기에 입력하세요.')
    } catch (shareError) {
      setError(shareError?.code
        ? getLinkShareErrorMessage(shareError)
        : '공유 코드를 만들거나 복사하지 못했어요. 클립보드 권한을 확인해 주세요.')
    }
  }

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

          <div className="home-toolbar__actions">
            <button
              className="home-import-button"
              type="button"
              onClick={openImportDialog}
              disabled={loading}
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
            >
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M10 4v12M4 10h12" />
              </svg>
              링크 추가
            </button>
          </div>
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
                      favoriteDisabled={busyLinkIds.has(link.id)}
                      actionsDisabled={busyLinkIds.has(link.id)}
                      onFavoriteChange={(favorite) => handleFavoriteChange(link.id, favorite)}
                      onCopyLink={copyLink}
                      onShare={shareLink}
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
              onChange={(event) => setFormValues((current) => ({ ...current, link: event.target.value }))}
              disabled={saving}
              required
            />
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
            <button className="link-add-form__submit" type="submit" disabled={saving}>
              {saving ? '저장 중…' : editingLink ? '수정 저장' : '올리기'}
            </button>
          </div>
        </form>
      </dialog>

      <dialog
        ref={importDialogRef}
        className="link-add-dialog"
        aria-labelledby="link-import-title"
        onCancel={(event) => {
          event.preventDefault()
          closeImportDialog()
        }}
      >
        <div className="link-add-dialog__header">
          <div>
            <h2 id="link-import-title">링크 불러오기</h2>
            <p>다른 계정에서 받은 6자리 코드를 입력해 주세요.</p>
          </div>
          <button
            className="link-add-dialog__close"
            type="button"
            aria-label="창 닫기"
            disabled={checkingImportCode || importing}
            onClick={closeImportDialog}
          >
            ×
          </button>
        </div>

        <div className="link-import-content">
          <label className="link-add-form__field">
            <span>카드 코드</span>
            <input
              type="text"
              maxLength={6}
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck="false"
              value={importCode}
              onChange={(event) => {
                setImportCode(event.target.value.replace(/[^a-z0-9]/gi, '').slice(0, 6).toUpperCase())
                setImportPreview(null)
                setImportError('')
              }}
              placeholder="예: A1B2C3"
              disabled={checkingImportCode || importing}
              autoFocus
            />
            <small>코드는 암호화가 아닌 조회용 번호예요. 30일간 유효하며, 코드를 가진 로그인 사용자만 가져올 수 있어요.</small>
          </label>

          {importError && <p className="link-add-form__error" role="alert">{importError}</p>}

          {importPreview && (
            <article className="link-import-preview" aria-label="가져올 카드 미리보기">
              <h3>{importPreview.title}</h3>
              <a href={importPreview.link} target="_blank" rel="noreferrer">
                {importPreview.link}
              </a>
              <p>{importPreview.text || '설명 없음'}</p>
              <span className="link-import-preview__category">카테고리: {importPreview.category}</span>
              {importPreview.tags.length > 0 && (
                <div className="link-import-preview__tags">
                  {importPreview.tags.map((tag) => <span key={tag}>{tag}</span>)}
                </div>
              )}
            </article>
          )}

          <div className="link-add-form__actions">
            <button
              className="link-add-form__cancel"
              type="button"
              onClick={closeImportDialog}
              disabled={checkingImportCode || importing}
            >
              취소
            </button>
            {importPreview ? (
              <button
                className="link-add-form__submit"
                type="button"
                onClick={importLinkFromCode}
                disabled={importing}
              >
                {importing ? '추가 중…' : '내 링크에 추가'}
              </button>
            ) : (
              <button
                className="link-add-form__submit"
                type="button"
                onClick={previewImportCode}
                disabled={checkingImportCode || importing || importCode.trim().length !== 6}
              >
                {checkingImportCode ? '확인 중…' : '코드 확인'}
              </button>
            )}
          </div>
        </div>
      </dialog>
    </>
  )
}

export default Home
