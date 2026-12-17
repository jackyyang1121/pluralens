import { useEffect, useState } from 'react'
import { Bell, CheckCheck, Heart, HeartHandshake, Mail, MailPlus, MessagesSquare, Send } from 'lucide-react'
import { api, go, log, t, warn, when, type Notice } from './data'
import { Again, AskButton, Empty, Loading } from './ui'
import { World } from './World'

function label(n: Notice) {
  switch (n.kind) {
    case 'heart':
      return t('有人送給你一顆愛心', 'いいねが届きました', 'Someone sent a heart')
    case 'thanks':
      if (n.reason === 'new')
        return t(
          '你的回信讓提問者看見了新觀點',
          'あなたの返事が新しい視点を届けました',
          'You helped them see a new perspective',
        )
      if (n.reason === 'understood')
        return t(
          '你的回信讓提問者覺得被理解',
          'あなたの返事に共感を感じたそうです',
          'Your letter made them feel understood',
        )
      if (n.reason === 'action')
        return t(
          '你的回信幫提問者想好了下一步',
          'あなたの返事で次の一歩が見えたそうです',
          'You helped them find a next step',
        )
      return t('提問者感謝你的回信', 'お礼が届きました', 'The asker thanked you')
    case 'update':
      return t('提問者分享了後續', 'その後が届きました', 'The asker shared an update')
    case 'note':
      return t('你們的對話有新回覆', 'やりとりに新着があります', 'A new follow-up')
    case 'saved_letter':
      return t('收藏的提問收到新回信', '保存した質問に新着', 'New letter on a saved question')
    case 'invite':
      if (n.reason === 'different')
        return t(
          '你可能經歷過另一種選擇，願意聊聊嗎？',
          '別の選択をした経験を聞かせてくれませんか？',
          'Did you take a different path?',
        )
      if (n.reason === 'similar')
        return t(
          '你提過類似的經歷，後來怎麼了？',
          '似た経験があるあなた、その後はどうでしたか？',
          'You shared a similar story. What happened next?',
        )
      return n.reason
        ? t(
            '你選過這個主題，願意回信嗎？',
            '関心のあるテーマに返事を書きませんか？',
            'You chose this topic. Write back?',
          )
        : t(
            '有人想聽你的經歷，願意回信嗎？',
            'あなたの経験を聞きたい人がいます',
            'Someone wants to hear your story',
          )
    default:
      return t('你的提問收到一封回信', '返事が届きました', 'You received a letter')
  }
}
const icons: Record<string, typeof Mail> = {
  heart: Heart,
  thanks: HeartHandshake,
  letter: Mail,
  invite: MailPlus,
  note: MessagesSquare,
  update: Send,
}

export function Inbox({ unread }: { unread: (n: number) => void }) {
  const [tab, setTab] = useState<'alerts' | 'mine' | 'sent'>('alerts')
  const [items, setItems] = useState<Notice[]>()
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    let active = true
    if (!refresh) log('inbox_open')
    function load() {
      if (document.hidden) return
      api<{ items: Notice[] }>('/inbox')
        .then((data) => {
          if (active) {
            setItems(data.items)
            setError('')
          }
        })
        .catch((e) => {
          if (active) setError(e.message)
        })
    }
    load()
    const timer = setInterval(load, 20000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [refresh])
  async function read(n?: Notice, skip = false) {
    try {
      const result = await api<{ unread: number }>('/read', n ? { id: n.id, skip } : { all: true })
      unread(result.unread)
      setItems((prev) =>
        prev
          ?.map((row) => (!n || n.id === row.id ? { ...row, read: true } : row))
          .filter((row) => !skip || row.id !== n?.id),
      )
      if (n && !skip)
        go(
          '/q/' + n.question + (n.letter ? '?letter=' + n.letter : ''),
          n.kind === 'invite' ? 'invite' : 'inbox',
        )
    } catch (e) {
      warn(e)
    }
  }
  const tabs = {
    alerts: t('收到的信', '受信', 'Received'),
    mine: t('我的提問', '自分の質問', 'My questions'),
    sent: t('寄出的回信', '送信済み', 'Sent'),
  }
  return (
    <main className="wrap inbox">
      <div className="row spread">
        <h1>{t('收件匣', '受信箱', 'Inbox')}</h1>
        {tab === 'alerts' && items?.some((n) => !n.read) && (
          <button className="textBtn" onClick={() => void read()}>
            <CheckCheck />
            {t('全部已讀', 'すべて既読', 'Read all')}
          </button>
        )}
      </div>
      <div className="row tabs">
        {(Object.keys(tabs) as (keyof typeof tabs)[]).map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
            {tabs[k]}
          </button>
        ))}
      </div>
      {tab !== 'alerts' ? (
        <World key={tab} initial={tab} compact />
      ) : error ? (
        <Again error={error} retry={() => setRefresh((x) => x + 1)} />
      ) : !items ? (
        <Loading />
      ) : items.length === 0 ? (
        <Empty
          label={t(
            '還沒有新信。有人回信、追問或送愛心時，就會出現在這裡。',
            '返事やいいねが届くと、ここに表示されます。',
            'New letters, follow-ups and hearts will appear here.',
          )}
          action={<AskButton />}
        />
      ) : (
        <section className="paper inboxList">
          {items.map((n) => {
            const Icon = icons[n.kind] || Bell
            return (
              <div className={'row notice ' + (n.read ? '' : 'unread')} key={n.id}>
                <button className="row" onClick={() => void read(n)}>
                  <Icon className={n.kind} />
                  <div>
                    <strong>{label(n)}</strong>
                    <p>{n.title}</p>
                  </div>
                  <small>{when(n.created)}</small>
                </button>
                {n.kind === 'invite' && (
                  <button className="textBtn" onClick={() => void read(n, true)}>
                    {t('略過', 'スキップ', 'Skip')}
                  </button>
                )}
              </div>
            )
          })}
        </section>
      )}
    </main>
  )
}
