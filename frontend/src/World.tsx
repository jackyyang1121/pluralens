import { useEffect, useState } from 'react'
import {
  ArrowRight,
  Bookmark,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Feather,
  Mail,
  MailOpen,
  PenLine,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { api, countLetters, go, t, topics, topicName, type Entry, type Feed, type Mode } from './data'
import {
  Again,
  AskButton,
  Back,
  Empty,
  HeartButton,
  Loading,
  Location,
  Meta,
  SaveButton,
  useSeen,
  Stamp,
} from './ui'

const modeNames = () => ({
  forYou: t('為你推薦', 'おすすめ', 'For you'),
  new: t('最新來信', '新着', 'Latest'),
  waiting: t('等待回信', '返事待ち', 'Unanswered'),
  saved: t('我的收藏', '保存した質問', 'Saved'),
  mine: t('我的提問', '自分の質問', 'My questions'),
  sent: t('寄出的回信', '送った返事', 'Sent letters'),
})
function Hero({ stories, change }: { stories: Entry[]; change: (entry: Entry) => void }) {
  const [slide, setSlide] = useState(0)
  const e = stories[slide % stories.length]
  const ref = useSeen('impression', e.id, 'featured')
  const pos = e.title.indexOf('，')
  const split = pos >= 5 && pos < 12 && e.title.length <= 22
  const url = '/q/' + e.id
  return (
    <section className="hero" ref={ref} aria-label={t('今日來信', '今日の手紙', "Today's letter")}>
      <div className="heroArt" aria-hidden />
      <div className="heroBody" key={e.id}>
        <div className="row heroMeta">
          <strong>
            <MailOpen size={18} />
            {t('今日來信', '今日の手紙', "Today's letter")}
          </strong>
          <i />
          <Location entry={e} />
          {e.demo && <small>{t('示例', '見本', 'Sample')}</small>}
        </div>
        <h1>
          <a
            href={url}
            onClick={(event) => {
              event.preventDefault()
              go(url, 'featured')
            }}
          >
            {split ? (
              <>
                {e.title.slice(0, pos + 1)}
                <br />
                {e.title.slice(pos + 1)}
              </>
            ) : (
              e.title
            )}
          </a>
        </h1>
        <p>{e.body.split('\n')[0]}</p>
        <div className="row heroActions">
          {!e.mine && !e.answered && (
            <button className="primary" onClick={() => go(url + '?write=1', 'featured')}>
              <PenLine />
              {t('寫回信', '返事を書く', 'Write back')}
            </button>
          )}
          <button
            className="readLink"
            onClick={() => go(url + (e.letters ? '?letter=first' : ''), 'featured')}
          >
            {e.letters
              ? t(
                  '讀 ' + countLetters(e.letters),
                  countLetters(e.letters) + 'を読む',
                  'Read ' + countLetters(e.letters),
                )
              : t('閱讀來信', '手紙を読む', 'Read story')}
            <ArrowRight size={18} />
          </button>
        </div>
      </div>
      <HeartButton entry={e} change={change} />
      {stories.length > 1 && (
        <div className="row carousel">
          <button
            className="icon"
            aria-label={t('上一封來信', '前の手紙', 'Previous story')}
            onClick={() => setSlide((slide + stories.length - 1) % stories.length)}
          >
            <ChevronLeft />
          </button>
          <button
            className="icon"
            aria-label={t('下一封來信', '次の手紙', 'Next story')}
            onClick={() => setSlide((slide + 1) % stories.length)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  )
}
function Card({ entry: e, source, change }: { entry: Entry; source: string; change: (e: Entry) => void }) {
  const ref = useSeen('impression', e.id, source)
  const url = '/q/' + e.id + (source === 'sent' ? '?letter=mine' : '')
  return (
    <div className="card" ref={ref}>
      <div className="cardTop">
        <Meta entry={e} />
        <Stamp id={e.stamp} />
      </div>
      <h3>
        <a
          href={url}
          onClick={(event) => {
            if (!event.ctrlKey && !event.metaKey) {
              event.preventDefault()
              go(url, source)
            }
          }}
        >
          {e.title}
        </a>
      </h3>
      <p>{e.body}</p>
      <div className="row cardBottom">
        <HeartButton entry={e} change={change} />
        <button
          className={'counter' + (e.letters ? '' : ' firstReply')}
          onClick={() =>
            go(
              url + (source === 'sent' ? '' : e.letters ? '?letter=first' : !e.mine ? '?write=1' : ''),
              source,
            )
          }
        >
          <Mail />
          {e.letters
            ? countLetters(e.letters)
            : e.mine
              ? t('等待回信', '返事待ち', 'Awaiting replies')
              : t('寫第一封回信', '最初の返事を書く', 'Be the first')}
        </button>
        <SaveButton entry={e} change={change} />
      </div>
    </div>
  )
}
export function World({
  initial = 'forYou',
  query = '',
  compact = false,
}: {
  initial?: Mode
  query?: string
  compact?: boolean
}) {
  const [feed, setFeed] = useState<Feed>()
  const [mode, setMode] = useState<Mode>(history.state?.mode || initial)
  const [topic, setTopic] = useState<string>(history.state?.topic || '')
  const [stories, setStories] = useState<Entry[]>([])
  const [page, setPage] = useState(0)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [retry, setRetry] = useState(0)
  const labels = modeNames()
  const source = query ? 'search' : mode
  const general = ['forYou', 'new', 'waiting'].includes(initial) && !query
  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    const params = new URLSearchParams({ mode, topic, page: String(page), q: query })
    api<Feed>('/world?' + params)
      .then((data) => {
        if (!active) return
        if (!page && data.featured)
          setStories([data.featured, ...data.items.filter((e) => e.letters > 0).slice(0, 4)])
        setFeed((prev) => (page && prev ? { ...data, items: [...prev.items, ...data.items] } : data))
        if (!page && history.state?.scroll)
          requestAnimationFrame(() => window.scrollTo(0, history.state?.scroll || 0))
      })
      .catch((err) => {
        if (active) setError(err.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [mode, page, topic, query, retry])
  function update(next: Entry) {
    setStories((prev) => prev.map((item) => (item.id === next.id ? next : item)))
    setFeed(
      (prev) =>
        prev && {
          ...prev,
          items: prev.items
            .map((item) => (item.id === next.id ? next : item))
            .filter((e) => mode !== 'saved' || e.saved),
        },
    )
  }
  function filter(next: Mode, group: string) {
    if (next === mode && group === topic) return
    setMode(next)
    setTopic(group)
    setPage(0)
    history.replaceState({ ...history.state, scroll: 0, mode: next, topic: group }, '')
    setFeed((prev) => (prev ? { ...prev, items: [], more: false } : prev))
  }
  const hero = general && stories.length > 0
  const rows = feed?.items || []
  const welcome = general && !hero && !topic && mode === 'forYou' && !rows.length && !!feed && !loading
  const Frame = compact ? 'div' : 'main'
  return (
    <Frame className={'wrap world' + (compact ? ' compact' : '')}>
      {hero && <Hero stories={stories} change={update} />}
      {welcome && (
        <section className="hero">
          <div className="heroArt" aria-hidden />
          <div className="heroBody">
            <div className="row heroMeta">
              <strong>
                <MailOpen size={18} />
                Pluralens
              </strong>
            </div>
            <h1>{t('你想問世界什麼？', '世界に何を聞きたい？', 'What would you ask the world?')}</h1>
            <p>
              {t(
                '把一個沒有標準答案的問題，寄給也曾走過這段路的人。',
                '同じ道を歩んだ誰かに、あなたの問いを届けよう。',
                'Ask someone who has been there before.',
              )}
            </p>
            <div className="heroActions">
              <AskButton />
            </div>
          </div>
        </section>
      )}
      {!general && !compact && (
        <>
          <Back />
          <div className="row pageTitle">
            {query ? (
              <h1>「{query}」</h1>
            ) : (
              <>
                <Bookmark />
                <h1>{labels[initial]}</h1>
              </>
            )}
          </div>
        </>
      )}
      {general && (
        <div className="row toolbar">
          <div className="row tabs">
            {(['forYou', 'new', 'waiting'] as const).map((k) => (
              <button key={k} aria-pressed={mode === k} onClick={() => filter(k, topic)}>
                {labels[k]}
              </button>
            ))}
          </div>
          <label className="filter">
            <SlidersHorizontal size={17} />
            <span>
              {topic ? topicName(topic as Entry['topic']) : t('所有主題', '全テーマ', 'All topics')}
            </span>
            <ChevronDown size={15} />
            <select
              aria-label={t('篩選主題', 'テーマ', 'Filter topics')}
              value={topic}
              onChange={(e) => filter(mode, e.target.value)}
            >
              <option value="">{t('所有主題', '全テーマ', 'All topics')}</option>
              {topics.map((k) => (
                <option value={k} key={k}>
                  {topicName(k)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {topic && (
        <button onClick={() => filter(mode, '')} className="textBtn clearTopic">
          {topicName(topic as Entry['topic'])}
          <X size={15} />
        </button>
      )}
      {rows.length > 0 && (
        <div className="grid">
          {rows.map((e) => (
            <Card key={e.id} entry={e} source={source} change={update} />
          ))}
        </div>
      )}
      {error ? (
        <Again error={error} retry={() => setRetry((x) => x + 1)} />
      ) : loading || !feed ? (
        <Loading />
      ) : !rows.length && (welcome || (hero && mode === 'forYou' && !topic)) ? null : !rows.length ? (
        <Empty
          label={
            query
              ? t('沒有找到相關的來信', '手紙が見つかりません', 'No matches')
              : mode === 'saved'
                ? t(
                    '收藏的提問會出現在這裡',
                    '保存した質問はここに表示されます',
                    'Saved questions appear here',
                  )
                : mode === 'sent'
                  ? t('你還沒有寄出回信', 'まだ返事を送っていません', 'No letters sent yet')
                  : mode === 'waiting'
                    ? t(
                        '每個問題都收到回信了',
                        'すべての質問に返事が届きました',
                        'Every question has a reply',
                      )
                    : t('這裡還沒有提問', 'まだ質問がありません', 'No questions here yet')
          }
          action={
            mode === 'saved' || mode === 'sent' ? (
              <button className="secondary" onClick={() => go('/')}>
                <Feather />
                {t('去看來信', '手紙を見る', 'Explore')}
              </button>
            ) : (
              <AskButton />
            )
          }
        />
      ) : (
        feed.more && (
          <button className="secondary more" onClick={() => setPage((x) => x + 1)}>
            {t('看更多來信', 'もっと見る', 'More questions')}
            <ChevronDown />
          </button>
        )
      )}
    </Frame>
  )
}
