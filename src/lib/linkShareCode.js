const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const CODE_LENGTH = 6
export const MAX_LINK_TAGS = 4
export const MAX_LINK_TAG_LENGTH = 10
export const MAX_CATEGORY_LENGTH = 7

export function createLinkShareCode() {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('보안 코드 생성을 지원하지 않는 브라우저예요.')
  }

  let code = ''
  while (code.length < CODE_LENGTH) {
    const randomBytes = globalThis.crypto.getRandomValues(new Uint8Array(12))
    for (const byte of randomBytes) {
      // 252 is the largest multiple of the alphabet size below 256.
      if (byte >= 252) continue
      code += CODE_ALPHABET[byte % CODE_ALPHABET.length]
      if (code.length === CODE_LENGTH) break
    }
  }

  return code
}

export function parseLinkShareCode(value) {
  const code = String(value || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    throw new Error('영문자와 숫자로 된 6자리 코드를 입력해 주세요.')
  }
  return code
}

export function validateSharedLink(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('공유 카드 정보를 읽을 수 없어요.')
  }

  const title = typeof payload.title === 'string' ? payload.title.trim() : ''
  const link = typeof payload.link === 'string' ? payload.link.trim() : ''
  const text = typeof payload.text === 'string' ? payload.text : ''
  const category = typeof payload.category === 'string' ? payload.category.trim() : ''
  const tags = Array.isArray(payload.tags)
    ? [...new Set(payload.tags
      .filter((tag) => typeof tag === 'string')
      .map((tag) => tag.trim())
      .filter(Boolean))]
    : []

  if (!title || title.length > 120) throw new Error('공유된 제목 정보가 올바르지 않아요.')
  if (link.length > 2048) throw new Error('공유된 링크 주소가 너무 길어요.')
  try {
    const parsedUrl = new URL(link)
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error()
  } catch {
    throw new Error('공유된 링크 주소가 올바르지 않아요.')
  }
  if (text.length > 2000) throw new Error('공유된 설명이 너무 길어요.')
  if (!category || Array.from(category).length > MAX_CATEGORY_LENGTH) {
    throw new Error(`카테고리는 최대 ${MAX_CATEGORY_LENGTH}글자까지 가능합니다.`)
  }
  if (tags.length > MAX_LINK_TAGS) throw new Error('공유된 태그는 최대 4개까지만 가능합니다.')
  if (tags.some((tag) => Array.from(tag).length > MAX_LINK_TAG_LENGTH)) {
    throw new Error(`각 태그는 최대 ${MAX_LINK_TAG_LENGTH}글자까지 가능합니다.`)
  }

  return { title, link, text, category, tags }
}
