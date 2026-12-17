import { useEffect, useRef, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Flag,
  HeartHandshake,
  MailOpen,
  PenLine,
  Send,
  Trash2,
} from 'lucide-react'
import {
  api,
  countLetters,
  go,
  log,
  t,
  tell,
  warn,
  when,
  type Detail,
  type Entry,
  type Kind,
  type Letter,
} from './data'
import {
  Again,
  Back,
  Empty,
  HeartButton,
  Loading,
  Location,
  Meta,
  SaveButton,
  Share,
  Sheet,
  Stamp,
  useMark,
  useOriginal,
  useSeen,
} from './ui'
import { Compose } from './Compose'

type Open = (kind: Kind, parent: Entry) => void
type Change = (e: Entry) => void

function More({ e, refresh }: { e: Entry; refresh: () => void }) {
  const [show, setShow] = useState(false)
  async function run(reason: string) {
    try {
      if (e.mine) {
        await api('/entries/' + e.id, undefined, 'DELETE')
        if (e.kind === 'question') go('/', 'direct', true)
        else refresh()
        tell(t('已撤回', '削除しました', 'Withdrawn'))
      } else {
        await api('/entries/' + e.id + '/report', { reason })
        tell(t('已送出檢舉，謝謝你', '通報を受け付けました', 'Report received'))
      }
      setShow(false)
    } catch (err) {
      warn(err)
    }
  }
  const reasons = {
    spam: t('廣告或垃圾訊息', 'スパム', 'Spam'),
    privacy: t('揭露個資', '個人情報', 'Privacy'),
    harm: t('騷擾或傷害', '嫌がらせ', 'Abuse'),
    other: t('其他', 'その他', 'Other'),
  }
  return (
    <>
      <button
        className="icon"
        onClick={() => setShow(true)}
        aria-label={t('更多選項', 'その他', 'More options')}
      >
        <Ellipsis />
      </button>
      {show && (
        <Sheet
          title={
            e.mine
              ? t('撤回這封信？', '削除しますか？', 'Withdraw this letter?')
              : t('檢舉原因', '通報理由', 'Report reason')
          }
          close={() => setShow(false)}
        >
          {e.mine ? (
            <>
              <p>
                {t(
                  '這會一併刪除附屬的回信或追問，無法復原。',
                  '関連する返事も削除され、元に戻せません。',
                  'This will also delete all replies to it. This cannot be undone.',
                )}
              </p>
              <button className="danger textBtn" onClick={() => void run('')}>
                <Trash2 />
                {t('確認撤回', '削除する', 'Delete permanently')}
              </button>
            </>
          ) : (
            <div className="menu">
              {Object.entries(reasons).map(([key, label]) => (
                <button key={key} onClick={() => void run(key)}>
                  <Flag />
                  {label}
                </button>
              ))}
            </div>
          )}
        </Sheet>
      )}
    </>
  )
}
function Thanks({ letter, change }: { letter: Letter; change: Change }) {
  const [show, set] = useState(false)
  const { mark, busy } = useMark(letter, change)
  const reasons = {
    understood: t('讓我覺得被理解', '共感してくれた', 'I felt understood'),
    new: t('看見沒想過的觀點', '新しい視点をくれた', 'A new perspective'),
    action: t('幫我想好下一步', '次の一歩が見えた', 'A next step'),
  }
  return (
    <>
      <button
        disabled={busy}
        className="textBtn"
        onClick={() => (letter.thanked ? void mark('thanks', false) : set(true))}
      >
        <HeartHandshake />
        {letter.thanked
          ? t('已感謝', 'お礼済み', 'Thanked')
          : t('謝謝這封信', 'お礼を伝える', 'Say thanks')}
      </button>
      {show && (
        <Sheet
          title={t('這封信如何幫到你？', '何が役立ちましたか？', 'How did this help?')}
          close={() => set(false)}
        >
          <div className="menu">
            {Object.entries(reasons).map(([key, label]) => (
              <button
                key={key}
                onClick={() => {
                  void mark('thanks', true, key)
                  set(false)
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </>
  )
}
function Note({ entry: e, refresh, author }: { entry: Entry; refresh: () => void; author: boolean }) {
  const { content, toggle, language } = useOriginal(e)
  const ref = useSeen('update_read', e.id)
  return (
    <div className="note" ref={e.kind === 'update' ? ref : undefined}>
      <div className="row">
        <strong>
          {e.kind === 'update'
            ? t('後來的故事', 'その後', 'An update')
            : author
              ? t('提問者', '質問した人', 'Asker')
              : t('回信者', '返事を書いた人', 'Writer')}
        </strong>
        <small>{when(e.created)}</small>
        <More e={e} refresh={refresh} />
      </div>
      <p lang={language} className="prose">
        {content.body}
      </p>
      {toggle}
    </div>
  )
}
function LetterView({
  letter: l,
  question: q,
  change,
  open,
  refresh,
}: {
  letter: Letter
  question: Entry
  change: Change
  open: Open
  refresh: () => void
}) {
  const { content, toggle, language } = useOriginal(l)
  const end = useSeen('letter_end', l.id)
  const start = useSeen('letter_open', l.id)
  return (
    <article className="paper replyPaper">
      <div className="letterhead" ref={start}>
        <Stamp id={l.stamp} />
        <div className="row meta">
          <Location entry={l} />
          <span>{when(l.created)}</span>
          {l.demo && <small>{t('示例', '見本', 'Sample')}</small>}
        </div>
        <h2 lang={language}>
          {l.mine
            ? t('我的回信', '自分の返事', 'My letter')
            : content.title || t('一位匿名的回信者', '匿名の人', 'An anonymous writer')}
        </h2>
      </div>
      <p className="prose" lang={language}>
        {content.body}
      </p>
      <div ref={end} className="row translateRow">
        {toggle}
      </div>
      <div className="row paperActions">
        <HeartButton entry={l} change={change} />
        {q.mine && <Thanks letter={l} change={change} />}
        <span className="space" />
        <Share entry={q} letter={l.id} />
        <More e={l} refresh={refresh} />
      </div>
      {l.notes.map((n) => (
        <Note key={n.id} entry={n} author={n.asker} refresh={refresh} />
      ))}
      {l.turn && (
        <button className="secondary continue" onClick={() => open('note', l)}>
          <Send />
          {q.mine
            ? t('追問這個人', 'もっと聞く', 'Ask a follow-up')
            : t('回覆追問', '返事を書く', 'Respond')}
        </button>
      )}
    </article>
  )
}
type Preferences = { ai: boolean; invites: boolean; onInvite: () => void }
function Correspondence({
  data,
  prefs,
  reload,
  target,
  write,
  change,
}: {
  data: Detail
  prefs: Preferences
  reload: (id?: string) => void
  target: string | null
  write: boolean
  change: Change
}) {
  const { question: q, letters, updates } = data
  const { content, toggle, language } = useOriginal(q)
  const canWrite = !q.answered && !q.mine
  const [compose, setCompose] = useState<{ kind: Kind; parent: Entry } | null>(() =>
    write && canWrite ? { kind: 'letter', parent: q } : null,
  )
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      letters.findIndex((l) => (target === 'mine' ? l.mine : l.id === target)),
    ),
  )
  const selected = letters[Math.min(letters.length - 1, index)]
  const book = useRef<HTMLElement>(null)
  const open: Open = (kind, parent) => setCompose({ kind, parent })
  const refresh = () => reload(selected?.id)
  useEffect(() => {
    if (write) history.replaceState(history.state, '', location.pathname)
    if (target && book.current) book.current.scrollIntoView({ block: 'start' })
  }, [target, write])
  function turn(direction: number) {
    const next = (index + direction + letters.length) % letters.length
    setIndex(next)
    history.replaceState(history.state, '', location.pathname + '?letter=' + letters[next].id)
  }
  return (
    <main className="narrow reader">
      <Back />
      <article className="paper question">
        <Stamp id={q.stamp} />
        <Meta entry={q} />
        <h1 lang={language}>{content.title}</h1>
        <div className="row sub">
          <Location entry={q} />
          {toggle}
        </div>
        {content.body && (
          <p lang={language} className="prose">
            {content.body}
          </p>
        )}
        {updates.map((e) => (
          <Note key={e.id} entry={e} author refresh={refresh} />
        ))}
        <div className="row paperActions">
          <HeartButton entry={q} change={change} />
          <SaveButton entry={q} change={change} />
          <Share entry={q} />
          <More e={q} refresh={refresh} />
          <span className="space" />
          {q.mine ? (
            <button className="primary" onClick={() => open('update', q)}>
              <PenLine />
              {t('分享後續', 'その後を書く', 'Post update')}
            </button>
          ) : canWrite ? (
            <button className="primary" onClick={() => open('letter', q)}>
              <PenLine />
              {t('寫回信', '返事を書く', 'Write back')}
            </button>
          ) : (
            <button
              className="textBtn"
              onClick={() => {
                setIndex(letters.findIndex((l) => l.mine))
                book.current?.scrollIntoView()
              }}
            >
              {t('我的回信', '自分の返事', 'My letter')}
            </button>
          )}
        </div>
      </article>
      <section ref={book} className="book">
        {selected ? (
          <>
            <div className="row spread letterBar">
              <h2 className="row">
                <MailOpen />
                {countLetters(letters.length)}
              </h2>
              <div className="row pageBtns">
                <button
                  className="icon"
                  disabled={letters.length === 1}
                  aria-label={t('上一封回信', '前の返事', 'Previous letter')}
                  onClick={() => turn(-1)}
                >
                  <ChevronLeft />
                </button>
                <span aria-live="polite">
                  {index + 1} / {letters.length}
                </span>
                <button
                  className="icon"
                  disabled={letters.length === 1}
                  aria-label={t('下一封回信', '次の返事', 'Next letter')}
                  onClick={() => turn(1)}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
            <LetterView
              key={selected.id}
              letter={selected}
              question={q}
              change={change}
              open={open}
              refresh={refresh}
            />
            {canWrite && (
              <button className="secondary more" onClick={() => open('letter', q)}>
                <PenLine />
                {t('我也想回信', '私も返事を書く', 'Write my own letter')}
              </button>
            )}
          </>
        ) : (
          <Empty
            label={
              q.mine
                ? t(
                    '第一封回信會出現在這裡',
                    '最初の返事はここに届きます',
                    'Your first reply will appear here',
                  )
                : t('這封來信還在等第一個故事', '最初の返事を待っています', 'Waiting for a first letter')
            }
          />
        )}
      </section>
      {compose && (
        <Compose
          {...compose}
          {...prefs}
          close={() => setCompose(null)}
          done={(id) => {
            setCompose(null)
            reload(compose.kind === 'letter' ? id : compose.kind === 'note' ? compose.parent.id : '')
          }}
        />
      )}
    </main>
  )
}

export function Reader({ id, ...prefs }: { id: string } & Preferences) {
  const [data, setData] = useState<Detail>()
  const [error, setError] = useState('')
  const params = new URLSearchParams(location.search)
  const [target, setTarget] = useState(params.get('letter'))
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let active = true
    api<Detail>('/entries/' + id)
      .then((result) => {
        if (active) {
          setData(result)
          document.title = result.question.title + ' · Pluralens'
          if (!version) log('question_open', id, history.state?.source || 'link')
        }
      })
      .catch((e) => {
        if (active) setError(e.message)
      })
    return () => {
      active = false
    }
  }, [id, version])
  function reload(letter?: string) {
    setTarget(letter || null)
    setError('')
    setData(undefined)
    setVersion((x) => x + 1)
    history.replaceState(history.state, '', location.pathname + (letter ? '?letter=' + letter : ''))
  }
  function change(e: Entry) {
    setData(
      (prev) =>
        prev && {
          ...prev,
          question: prev.question.id === e.id ? e : prev.question,
          letters: prev.letters.map((l) => (l.id === e.id ? { ...l, ...e } : l)),
        },
    )
  }
  if (error)
    return (
      <main className="narrow">
        <Back />
        <Again error={error} retry={() => reload()} />
      </main>
    )
  if (!data) return <Loading />
  return (
    <Correspondence
      data={data}
      change={change}
      prefs={prefs}
      target={target}
      write={params.has('write')}
      reload={reload}
    />
  )
}
