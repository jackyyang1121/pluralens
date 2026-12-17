import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import { Bookmark, ChevronDown, Compass, Globe2, Mail, PenLine, Search, Settings2 } from 'lucide-react'
import { api, ApiError, bootstrap, forget, go, log, resume, setLang, t, type Me } from './data'
import { World } from './World'
import { Compose } from './Compose'
import { Reader } from './Reader'
import { Inbox } from './Inbox'
import { Recovery, Settings } from './Settings'
import { Again, Loading, Sheet } from './ui'
import '@fontsource-variable/newsreader'
import '@fontsource/noto-serif-tc/700.css'
import '@fontsource/noto-sans-tc/400.css'
import './style.css'
import './forms.css'
import './mobile.css'

function Header({ me, save, path }: { me: Me; save: (m: Me) => void; path: string }) {
  const [panel, setPanel] = useState('')
  const close = () => setPanel('')
  const [query, setQuery] = useState('')
  useEffect(() => setPanel(''), [path])
  return (
    <>
      <header className="top">
        <div className="wrap row spread topInner">
          <a
            className="brand"
            href="/"
            onClick={(e) => {
              e.preventDefault()
              go('/')
            }}
          >
            <img src="/plane.svg" alt="" />
            Pluralens
          </a>
          <nav className="row">
            <a
              href="/"
              aria-current={!['/ask', '/inbox'].includes(path) ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault()
                go('/')
              }}
            >
              <Globe2 />
              {t('世界', '世界', 'World')}
            </a>
            <a
              href="/ask"
              aria-current={path === '/ask' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault()
                go('/ask')
              }}
            >
              <PenLine />
              {t('提問', '質問', 'Ask')}
            </a>
            <a
              href="/inbox"
              aria-current={path === '/inbox' ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault()
                go('/inbox')
              }}
            >
              <span>
                <Mail />
                {me.unread > 0 && <b>{me.unread > 99 ? '99+' : me.unread}</b>}
              </span>
              {t('收件匣', '受信箱', 'Inbox')}
            </a>
          </nav>
          <div className="row utils">
            <button
              className="icon"
              aria-label={t('搜尋', '検索', 'Search')}
              onClick={() => setPanel('search')}
            >
              <Search />
            </button>
            <button
              className={'icon' + (path === '/saved' ? ' selected' : '')}
              aria-label={t('我的收藏', '保存した質問', 'Saved')}
              onClick={() => go('/saved')}
            >
              <Bookmark />
            </button>
            <button
              className="row avatar"
              aria-label={t('偏好與隱私', '設定とプライバシー', 'Preferences & privacy')}
              onClick={() => setPanel('settings')}
            >
              <i />
              <ChevronDown size={15} />
            </button>
          </div>
        </div>
      </header>
      {panel === 'settings' && <Settings me={me} close={close} save={save} />}
      {panel === 'search' && (
        <Sheet title={t('搜尋世界來信', '手紙を検索', 'Search questions')} close={close}>
          <form
            className="searchForm row"
            onSubmit={(e) => {
              e.preventDefault()
              if (query.trim()) {
                close()
                go('/search?q=' + encodeURIComponent(query.trim()))
              }
            }}
          >
            <input
              autoFocus
              type="search"
              required
              maxLength={80}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('輸入感興趣的字詞', 'キーワード', 'Enter a keyword')}
            />
            <button className="primary" disabled={!query.trim()}>
              <Search />
              {t('搜尋', '検索', 'Search')}
            </button>
          </form>
          <button className="textBtn prefs" onClick={() => setPanel('settings')}>
            <Settings2 />
            {t('設定我想聊的主題', '関心のあるテーマを選ぶ', 'Choose topics I like')}
          </button>
        </Sheet>
      )}
    </>
  )
}

function Toast() {
  const [text, set] = useState('')
  useEffect(() => {
    let timer: number
    const show = (e: Event) => {
      clearTimeout(timer)
      set((e as CustomEvent<string>).detail)
      timer = window.setTimeout(() => set(''), 3000)
    }
    window.addEventListener('toast', show)
    return () => {
      window.removeEventListener('toast', show)
      clearTimeout(timer)
    }
  }, [])
  return (
    <div className={'toast' + (text ? ' visible' : '')} role="status">
      {text}
    </div>
  )
}
function App() {
  const [me, setMe] = useState<Me>()
  const [error, setError] = useState<ApiError>()
  const [attempt, setAttempt] = useState(0)
  const [route, routeTo] = useState(0)
  const [offline, setOffline] = useState(!navigator.onLine)
  const path = location.pathname
  const search = new URLSearchParams(location.search)
  const query = search.get('q') || ''
  useEffect(() => {
    const pop = () => {
      routeTo((i) => i + 1)
      window.scrollTo(0, 0)
    }
    const online = () => {
      setOffline(false)
      setAttempt((n) => n + 1)
    }
    const disconnected = () => setOffline(true)
    const identityChanged = (e: StorageEvent) => {
      if (e.key === 'pluralens:v1:identity' && me) location.reload()
    }
    history.scrollRestoration = 'manual'
    window.addEventListener('popstate', pop)
    window.addEventListener('online', online)
    window.addEventListener('offline', disconnected)
    window.addEventListener('storage', identityChanged)
    return () => {
      window.removeEventListener('popstate', pop)
      window.removeEventListener('online', online)
      window.removeEventListener('offline', disconnected)
      window.removeEventListener('storage', identityChanged)
    }
  }, [Boolean(me)])
  useEffect(() => {
    let active = true
    setError(undefined)
    const start = () => bootstrap()
    const ready = navigator.locks ? navigator.locks.request('pluralens-start', start) : start()
    Promise.resolve(ready)
      .then((result) => {
        if (!active) return
        setLang(result.locale)
        setMe(result)
        const src = new URLSearchParams(location.search).get('via')
        log('visit', undefined, src === 'pwa' || src === 'share' ? src : 'direct')
      })
      .catch((e) => {
        if (active) setError(e)
      })
    return () => {
      active = false
    }
  }, [attempt])
  useEffect(() => {
    document.title = 'Pluralens · ' + t('世界來信', '世界の手紙', 'Letters from the world')
  }, [route])
  useEffect(() => {
    if (!me) return
    let active = true
    function sync() {
      if (document.hidden) return
      api<Me>('/me')
        .then((result) => {
          if (active)
            setMe((old) => (old && old.unread !== result.unread ? { ...old, unread: result.unread } : old))
        })
        .catch(() => {})
    }
    const timer = setInterval(sync, 30000)
    const returned = () => {
      if (!document.hidden) {
        resume()
        sync()
      }
    }
    document.addEventListener('visibilitychange', returned)
    document.addEventListener('pointerdown', resume)
    document.addEventListener('keydown', resume)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', returned)
      document.removeEventListener('pointerdown', resume)
      document.removeEventListener('keydown', resume)
    }
  }, [Boolean(me)])
  if (!me && offline)
    return (
      <>
        <main className="wrap offline">
          <Compass />
          {t(
            '目前離線，草稿會保留在此裝置。',
            'オフラインです。下書きは端末に保存します。',
            'Offline. Drafts stay on this device.',
          )}
        </main>
        <Compose kind="question" ai={false} />
      </>
    )
  if (!me && error)
    return (
      <main className="narrow">
        <Again error={error.message} retry={() => setAttempt((x) => x + 1)} />
        {error.code === 'identity' && (
          <>
            <Recovery onSuccess={() => location.reload()} />
            <button
              className="secondary"
              onClick={() => {
                forget()
                location.reload()
              }}
            >
              {t('使用新信箱', '新しい受信箱', 'New inbox')}
            </button>
          </>
        )}
      </main>
    )
  if (!me) return <Loading />
  const unread = (n: number) => setMe((old) => old && { ...old, unread: n })
  const prefs = {
    ai: me.ai,
    invites: me.invites,
    onInvite: () => {
      void api<Me>('/me')
        .then(setMe)
        .catch(() => {})
    },
  }
  return (
    <>
      <Header
        me={me}
        path={path}
        save={(value) => {
          setLang(value.locale)
          setMe(value)
          routeTo((x) => x + 1)
        }}
      />
      {offline && (
        <div className="offline">
          {t(
            '目前離線，草稿會保留在此裝置。',
            'オフラインです。下書きは端末に保存します。',
            'Offline. Drafts stay on this device.',
          )}
        </div>
      )}
      <div key={route}>
        {path.startsWith('/q/') ? (
          <Reader id={path.split('/')[2]} {...prefs} />
        ) : path === '/ask' ? (
          <Compose kind="question" {...prefs} />
        ) : path === '/inbox' ? (
          <Inbox unread={unread} />
        ) : path === '/saved' ? (
          <World initial="saved" />
        ) : (
          <World query={query} />
        )}
      </div>
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <>
    <App />
    <Toast />
  </>,
)
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js'))
}
