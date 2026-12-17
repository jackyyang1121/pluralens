import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  Bookmark,
  Check,
  Copy,
  Heart,
  Languages,
  Link2,
  Mail,
  MapPin,
  Share2,
  X,
} from 'lucide-react'
import {
  api,
  back,
  go,
  lang,
  log,
  t,
  tell,
  warn,
  when,
  languages,
  type Entry,
  type MarkType,
  topicName,
} from './data'

export function Sheet({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'sheet wide' : 'sheet'}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <header className="row spread">
          <h2>{title}</h2>
          <button className="icon" onClick={close} aria-label={t('關閉', '閉じる', 'Close')}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
export function Stamp({ id, post = true }: { id: number; post?: boolean }) {
  const xy = (id % 3) * 50 + '% ' + Math.floor(id / 3) * 50 + '%'
  return (
    <span className={'stamp' + (post ? ' stamped' : '')} aria-hidden>
      <i>
        <b style={{ backgroundPosition: xy }} />
      </i>
      {post && (
        <svg viewBox="0 0 70 30">
          {[2, 8, 14, 20].map((y) => (
            <path
              key={y}
              d={
                'M1 ' +
                y +
                ' C14 ' +
                (y - 5) +
                ' 23 ' +
                (y + 10) +
                ' 39 ' +
                (y + 5) +
                ' S54 ' +
                (y - 1) +
                ' 68 ' +
                (y + 4)
              }
            />
          ))}
        </svg>
      )}
    </span>
  )
}
export function Meta({ entry: e }: { entry: Entry }) {
  return (
    <div className="row meta">
      <span className={'topic ' + e.topic}>{topicName(e.topic)}</span>
      <span>{when(e.created)}</span>
      {e.demo && <small>{t('示例', '見本', 'Sample')}</small>}
    </div>
  )
}
export function Location({ entry: e }: { entry: Entry }) {
  return (
    <span className="row location">
      {e.place ? (
        <>
          <MapPin size={15} />
          <span>{e.place}</span>
        </>
      ) : (
        t('匿名', '匿名', 'Anonymous')
      )}
    </span>
  )
}
export function Empty({ label, action }: { label: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <Mail size={34} strokeWidth={1.4} />
      <p>{label}</p>
      {action}
    </div>
  )
}
export function Back() {
  return (
    <button className="textBtn back" onClick={back}>
      <ArrowLeft />
      {t('返回', '戻る', 'Back')}
    </button>
  )
}
export function Loading() {
  return <div className="loading" role="status" aria-label={t('載入中', '読込中', 'Loading')} />
}
export function Again({ error, retry }: { error: string; retry: () => void }) {
  return (
    <Empty
      label={error}
      action={
        <button className="secondary" onClick={retry}>
          {t('重試', '再試行', 'Retry')}
        </button>
      }
    />
  )
}
export function useMark(e: Entry, change: (e: Entry) => void) {
  const [busy, setBusy] = useState(false)
  async function mark(kind: MarkType, active: boolean, reason = '') {
    if (busy) return
    setBusy(true)
    try {
      const updated = await api<Entry>('/entries/' + e.id + '/mark', { kind, active, reason })
      change({
        ...e,
        hearts: updated.hearts,
        liked: updated.liked,
        saved: updated.saved,
        thanked: updated.thanked,
      })
      if (kind === 'save')
        tell(
          active
            ? t(
                '已收藏，新回信會送到收件匣',
                '保存しました。新着は受信箱へ',
                'Saved. New letters will appear in your inbox.',
              )
            : t('已取消收藏', '保存を解除しました', 'Removed from saved'),
        )
      if (kind === 'thanks' && active) tell(t('已把感謝送給回信的人', 'お礼を送りました', 'Thanks sent'))
    } catch (err) {
      warn(err)
    } finally {
      setBusy(false)
    }
  }
  return { mark, busy }
}
export function HeartButton({ entry: e, change }: { entry: Entry; change: (e: Entry) => void }) {
  const { mark, busy } = useMark(e, change)
  return (
    <button
      className={'counter heart' + (e.liked ? ' liked' : '')}
      aria-label={t('愛心', 'いいね', 'Heart') + ' ' + e.hearts}
      aria-pressed={e.liked}
      disabled={busy || e.mine}
      onClick={() => void mark('heart', !e.liked)}
    >
      <Heart fill={e.liked ? 'currentColor' : 'none'} />
      {e.hearts}
    </button>
  )
}
export function SaveButton({ entry: e, change }: { entry: Entry; change: (e: Entry) => void }) {
  const { mark, busy } = useMark(e, change)
  return (
    <button
      className={'icon save' + (e.saved ? ' selected' : '')}
      disabled={busy}
      aria-pressed={e.saved}
      aria-label={e.saved ? t('取消收藏', '保存を解除', 'Unsave') : t('收藏', '保存', 'Save')}
      onClick={() => void mark('save', !e.saved)}
    >
      <Bookmark fill={e.saved ? 'currentColor' : 'none'} />
    </button>
  )
}
export function Share({ entry, letter }: { entry: Entry; letter?: string }) {
  const [show, setShow] = useState(false)
  const [copied, setCopied] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const url = location.origin + '/q/' + entry.id + '?via=share' + (letter ? '&letter=' + letter : '')
  async function share(native = false) {
    try {
      if (native) await navigator.share({ title: 'Pluralens', text: entry.title, url })
      else {
        await navigator.clipboard.writeText(url)
        setCopied(true)
      }
      log('share', entry.id)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        input.current?.focus()
        input.current?.select()
      }
    }
  }
  return (
    <>
      <button
        className="icon"
        aria-label={t('分享', '共有', 'Share')}
        onClick={() => {
          setCopied(false)
          setShow(true)
        }}
      >
        <Share2 />
      </button>
      {show && (
        <Sheet title={t('分享這封信', '手紙を共有', 'Share this letter')} close={() => setShow(false)}>
          <div className="shareCard">
            <h3>{entry.title}</h3>
            <span className="brand">
              <img src="/plane.svg" alt="" />
              Pluralens
            </span>
          </div>
          <label className="inlineField">
            <Link2 size={19} />
            <input
              ref={input}
              readOnly
              aria-label={t('分享連結', 'リンク', 'Share link')}
              value={url}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <div className="row shareActions">
            <button className="primary" onClick={() => void share()}>
              {copied ? <Check /> : <Copy />}
              {copied ? t('已複製', 'コピー済み', 'Copied') : t('複製連結', 'リンクをコピー', 'Copy link')}
            </button>
            {'share' in navigator && (
              <button className="secondary" onClick={() => void share(true)}>
                <Share2 />
                {t('分享', '共有', 'Share')}
              </button>
            )}
          </div>
        </Sheet>
      )}
    </>
  )
}
export function CopyButton({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      className="secondary"
      type="button"
      onClick={() =>
        navigator.clipboard
          .writeText(value)
          .then(() => setCopied(true))
          .catch(warn)
      }
    >
      {copied ? <Check /> : <Copy />}
      {copied
        ? t('已複製', 'コピー済み', 'Copied')
        : t('複製復原碼', 'コードをコピー', 'Copy recovery code')}
    </button>
  )
}
export function useOriginal(e: Entry) {
  const [original, set] = useState(false)
  const toggle = e.original && (
    <button
      className="textBtn translate"
      type="button"
      onClick={() => {
        set(!original)
        if (!original) log('original', e.id)
      }}
    >
      <Languages size={16} />
      {original
        ? t('看譯文', '翻訳を見る', 'Translation')
        : t('看原文', '原文を見る', 'View original')} · {languages[original ? lang : e.locale]}
    </button>
  )
  return {
    content: (original && e.original) || e,
    toggle,
    language: original || !e.original ? e.locale : lang,
  }
}
export function useSeen(name: string, id: string, source = '') {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const target = ref.current
    if (!target) return
    let timer: number | undefined
    const observer = new IntersectionObserver(
      ([row]) => {
        window.clearTimeout(timer)
        if (row.isIntersecting)
          timer = window.setTimeout(() => {
            if (document.visibilityState === 'visible') {
              log(name, id, source)
              observer.disconnect()
            }
          }, 650)
      },
      { threshold: 0.5 },
    )
    observer.observe(target)
    return () => {
      observer.disconnect()
      clearTimeout(timer)
    }
  }, [name, id, source])
  return ref
}
export function AskButton() {
  return (
    <button className="primary" onClick={() => go('/ask')}>
      {t('寫下我的問題', '質問を書く', 'Ask a question')}
    </button>
  )
}
