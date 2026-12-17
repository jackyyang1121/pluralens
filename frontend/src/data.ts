export type Lang = 'zh-Hant' | 'ja' | 'en'
export const languages = { 'zh-Hant': '繁體中文', ja: '日本語', en: 'English' }
export let lang: Lang = 'zh-Hant'
export function setLang(next: Lang) {
  lang = next
  document.documentElement.lang = lang
}
export function t(zh: string, ja: string, en: string) {
  return lang === 'ja' ? ja : lang === 'en' ? en : zh
}
const names = {
  love: ['感情', '恋愛', 'Love'],
  work: ['職涯', '仕事', 'Career'],
  life: ['生活', '暮らし', 'Life'],
  friends: ['友情', '友情', 'Friendship'],
  family: ['家庭', '家族', 'Family'],
  self: ['自我', '自分', 'Identity'],
} as const
export type Topic = keyof typeof names
export const topics = Object.keys(names) as Topic[]
export const topicName = (topic: Topic) => names[topic][lang === 'ja' ? 1 : lang === 'en' ? 2 : 0]
export type Kind = 'question' | 'letter' | 'note' | 'update'
export type MarkType = 'save' | 'heart' | 'thanks'
export type Entry = {
  id: string
  kind: Kind
  parent: string | null
  title: string
  body: string
  original: { title: string; body: string } | null
  locale: Lang
  place: string
  topic: Topic
  stamp: number
  created: string
  mine: boolean
  demo: boolean
  hearts: number
  liked: boolean
  saved: boolean
  thanked: boolean
  letters: number
  answered: boolean
  updated: boolean
  match: string
}
export type Letter = Entry & { notes: (Entry & { asker: boolean })[]; turn: boolean }
export type Detail = { question: Entry; letters: Letter[]; updates: Entry[] }
export type Feed = { items: Entry[]; featured: Entry | null; more: boolean }
export type Me = {
  locale: Lang
  topics: Topic[]
  history: boolean
  invites: boolean
  habit: string
  unread: number
  ai: boolean
}
export type Notice = {
  id: number
  kind: string
  created: string
  read: boolean
  question: string
  letter: string | null
  title: string
  demo: boolean
  reason: string
}
export type Mode = 'forYou' | 'waiting' | 'new' | 'saved' | 'sent' | 'mine'
export const when = (date: string) => {
  const min = Math.floor((Date.now() - Date.parse(date)) / 60000)
  if (min < 1) return t('剛剛', 'たった今', 'Just now')
  if (min < 60) return min + t(' 分鐘前', '分前', 'm ago')
  if (min < 1440) return Math.floor(min / 60) + t(' 小時前', '時間前', 'h ago')
  if (min < 10080) return Math.floor(min / 1440) + t(' 天前', '日前', 'd ago')
  return new Intl.DateTimeFormat(lang, { month: 'short', day: 'numeric' }).format(new Date(date))
}
export const countLetters = (n: number) =>
  t(n + ' 封回信', n + ' 通の返事', n + (n === 1 ? ' letter' : ' letters'))

const endpoint = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '')
const key = 'pluralens:v1:identity'
export const getToken = () => localStorage.getItem(key) || ''
export function forget() {
  localStorage.removeItem(key)
  for (const item of Object.keys(localStorage))
    if (item.startsWith('pluralens:v1:draft:')) localStorage.removeItem(item)
}
export function message(code: string) {
  switch (code) {
    case 'identity':
      return t(
        '找不到這個信箱，請確認復原碼。',
        '復元コードを確認してください。',
        'Check the inbox recovery code.',
      )
    case 'contact':
      return t(
        '為了匿名，請移除連結、信箱或電話。',
        '連絡先やリンクは書かないでください。',
        'Please remove links and contact details.',
      )
    case 'answered':
      return t('這一題你已經回過信了。', '返信済みです。', 'You already wrote to this person.')
    case 'slow_down':
      return t('動作有點快，請稍後再試。', '少しお待ちください。', 'Please try again in a minute.')
    case 'missing':
      return t(
        '這封信已不存在或暫停公開。',
        'この手紙は現在非公開です。',
        'This letter is no longer available.',
      )
    case 'wait':
      return t('等對方回信後就能接著寫了。', '次の返事を待ちましょう。', 'Wait for their response first.')
    case 'suspended':
      return t('這個信箱目前無法使用。', 'この受信箱は利用できません。', 'This inbox is unavailable.')
    case 'invalid':
      return t('請確認內容和字數。', '文字数や内容を確認してください。', 'Please check your entries.')
    default:
      return t(
        '暫時無法連線，請再試一次。',
        '接続できません。もう一度お試しください。',
        'Connection failed. Please try again.',
      )
  }
}
export class ApiError extends Error {
  constructor(public code: string) {
    super(message(code))
  }
}
let visit = crypto.randomUUID()
let lastActive = Date.now()
export async function api<T>(
  path: string,
  body?: object,
  method = body ? 'POST' : 'GET',
  token = getToken(),
): Promise<T> {
  let res: Response
  try {
    res = await fetch(endpoint + path, {
      method,
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
      headers: {
        'X-Visit': visit,
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError('network')
  }
  const value = await res.json().catch(() => null)
  if (!res.ok || !value) throw new ApiError(value?.error || 'network')
  return value
}
export function log(name: string, entry?: string, source = '') {
  if (!getToken()) return
  lastActive = Date.now()
  void api('/log', { name, entry, source }).catch(() => {})
}
export function resume() {
  if (Date.now() - lastActive > 1800000) {
    visit = crypto.randomUUID()
    log('visit', undefined, 'direct')
  }
  lastActive = Date.now()
}
export async function recover(token: string) {
  const result = await api<Me>('/me', undefined, 'GET', token)
  forget()
  localStorage.setItem(key, token)
  return result
}
export async function bootstrap() {
  if (getToken()) return api<Me>('/me')
  const locale: Lang = navigator.language.startsWith('ja')
    ? 'ja'
    : navigator.language.startsWith('en')
      ? 'en'
      : 'zh-Hant'
  const result = await api<{ me: Me; token: string }>('/start', { locale })
  localStorage.setItem(key, result.token)
  return result.me
}
export const go = (url: string, source = 'direct', replace = false) => {
  history.replaceState({ ...history.state, scroll: scrollY }, '')
  const state = { source, internal: true, scroll: 0 }
  if (replace) history.replaceState(state, '', url)
  else history.pushState(state, '', url)
  window.dispatchEvent(new PopStateEvent('popstate'))
}
export function back() {
  if (history.state?.internal) history.back()
  else go('/', 'direct', true)
}
export function tell(text: string) {
  window.dispatchEvent(new CustomEvent('toast', { detail: text }))
}
export function warn(error: unknown) {
  tell(error instanceof Error ? error.message : message('network'))
}
