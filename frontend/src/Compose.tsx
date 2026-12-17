import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ChevronDown, Globe2, Pencil, Send, Trash2 } from 'lucide-react'
import {
  api,
  back,
  go,
  lang,
  languages,
  log,
  t,
  tell,
  topicName,
  topics,
  type Entry,
  type Kind,
  type Lang,
  type Topic,
} from './data'
import { Back, Sheet, Stamp } from './ui'

type Draft = { title: string; body: string; place: string; topic: Topic; locale: Lang; stamp: number }
type Props = {
  kind: Kind
  parent?: Entry
  ai: boolean
  done?: (id: string) => void
  close?: () => void
  invites?: boolean
  onInvite?: () => void
}

function starters() {
  return [
    t('你有沒有過', 'あなたも経験したことは', 'Have you ever '),
    t('後來，你怎麼', 'その後、どうやって', 'How did you '),
    t('如果能重來，', 'もしやり直せたら、', 'If you could start over, '),
  ]
}
export function Compose({ kind, parent, ai, done, close, invites, onInvite }: Props) {
  const ask = kind === 'question',
    letter = kind === 'letter',
    update = kind === 'update'
  const key = 'pluralens:v1:draft:' + kind + ':' + (parent?.id || '')
  const [draft, setDraft] = useState<Draft>(() => {
    const local = localStorage.getItem(key)
    if (local)
      try {
        return JSON.parse(local)
      } catch {
        /* Ignore invalid local drafts. */
      }
    return {
      title: '',
      body: '',
      place: '',
      topic: parent?.topic || 'life',
      locale: lang,
      stamp: Math.floor(Math.random() * 9),
    }
  })
  const [preview, setPreview] = useState(false)
  const [optIn, opt] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [picking, setPicking] = useState(false)
  const started = useRef(false)
  const titleInput = useRef<HTMLTextAreaElement>(null)
  const heading = ask
    ? t('向世界提問', '世界に質問する', 'Ask the world')
    : letter
      ? t('寫一封回信', '返事を書く', 'Write a letter')
      : update
        ? t('分享後續', 'その後を書く', 'Share an update')
        : t('接著寫', '手紙を続ける', 'Continue the exchange')
  useEffect(() => {
    if (ask) log('ask_open')
  }, [ask])
  function edit(patch: Partial<Draft>) {
    if ((patch.title || patch.body) && !started.current && (letter || ask)) {
      started.current = true
      log(ask ? 'draft_question' : 'draft_letter', parent?.id)
    }
    const next = { ...draft, ...patch }
    setDraft(next)
    setError('')
    localStorage.setItem(key, JSON.stringify(next))
  }
  function discard() {
    localStorage.removeItem(key)
    setDraft({ ...draft, title: '', body: '', place: '' })
    setError('')
    setPreview(false)
  }
  async function send() {
    if (busy) return
    if (!preview) {
      setPreview(true)
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await api<{ id: string; question: string }>('/entries', {
        ...draft,
        kind,
        parent: parent?.id,
        inviteMe: optIn,
      })
      if (optIn) onInvite?.()
      localStorage.removeItem(key)
      tell(
        ask
          ? t(
              '已發出提問，回信會送到收件匣',
              '質問を公開しました',
              'Published. Watch your inbox for letters.',
            )
          : t('已寄出', '送りました', 'Sent'),
      )
      if (ask) go('/q/' + result.id, 'mine', true)
      else done?.(result.id)
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  const canSend = Boolean((ask ? draft.title : draft.body).trim())
  const form = (
    <form
      className="compose"
      onSubmit={(e) => {
        e.preventDefault()
        void send()
      }}
    >
      {parent && <div className="quote">{parent.title || parent.body.slice(0, 100)}</div>}
      {parent?.demo && (
        <p className="hint demo">
          {t(
            '示例信件。你的文字會公開，示例作者不會收到通知。',
            '見本への返事は公開されますが、架空の作者には届きません。',
            'Your reply will be public. The fictional author cannot respond.',
          )}
        </p>
      )}
      {!preview ? (
        <>
          {ask && (
            <>
              <div className="entryTitle">
                <textarea
                  aria-label={t('你的問題', '質問', 'Your question')}
                  ref={titleInput}
                  rows={2}
                  maxLength={100}
                  required
                  placeholder={t(
                    '你想問大家什麼？',
                    'みんなに聞きたいことは？',
                    'What would you like to ask?',
                  )}
                  value={draft.title}
                  onChange={(e) => edit({ title: e.target.value })}
                />
                <button
                  type="button"
                  className="pickStamp"
                  aria-expanded={picking}
                  onClick={() => setPicking(!picking)}
                  aria-label={t('選郵票', '切手を選ぶ', 'Choose stamp')}
                >
                  <Stamp id={draft.stamp} post={false} />
                  <ChevronDown size={14} />
                </button>
              </div>
              {picking && (
                <div className="choices stamps">
                  {Array.from({ length: 9 }, (_, stamp) => (
                    <button
                      key={stamp}
                      type="button"
                      aria-label={t('郵票', '切手', 'Stamp') + (stamp + 1)}
                      aria-pressed={stamp === draft.stamp}
                      onClick={() => {
                        edit({ stamp })
                        setPicking(false)
                      }}
                    >
                      <Stamp id={stamp} post={false} />
                    </button>
                  ))}
                </div>
              )}
              {!draft.title && (
                <div className="choices">
                  {starters().map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => {
                        edit({ title: s })
                        titleInput.current?.focus()
                      }}
                    >
                      {s}…
                    </button>
                  ))}
                </div>
              )}
              <label className="fieldLabel" htmlFor="story">
                {t('說說你的故事（選填）', '背景（任意）', 'Your story (optional)')}
              </label>
            </>
          )}
          {letter && (
            <input
              className="signature"
              placeholder={t(
                '匿名署名（選填），例如「也曾經等過的人」',
                '匿名の署名（任意）',
                'A pen name, e.g. Someone who also waited (optional)',
              )}
              aria-label={t('匿名署名', '署名', 'Pen name')}
              value={draft.title}
              onChange={(e) => edit({ title: e.target.value })}
              maxLength={32}
            />
          )}
          <textarea
            id="story"
            required={!ask}
            className="story"
            aria-label={t('內文', '本文', 'Message')}
            rows={ask || letter ? 6 : 4}
            maxLength={2000}
            value={draft.body}
            onChange={(e) => edit({ body: e.target.value })}
            placeholder={
              ask
                ? t('哪個瞬間，讓你想問這件事？', 'きっかけは何でしたか？', 'What brought this to mind?')
                : letter
                  ? t('我也曾經……', '私も以前…', 'I remember when…')
                  : update
                    ? t('後來，我……', 'その後、私は…', 'Since then…')
                    : t('我想再問問你……', 'もう少し話したいこと…', 'Something else I wanted to say…')
            }
          />
          <div className="row spread hint">
            <span>
              {(draft.title || draft.body) &&
                t('草稿已存於本機', '端末に下書きを保存', 'Draft saved on device')}
            </span>
            {draft.body.length} / 2000
          </div>
          {ask && (
            <>
              <span className="fieldLabel">{t('主題', 'テーマ', 'Topic')}</span>
              <div className="choices">
                {topics.map((topic) => (
                  <button
                    type="button"
                    key={topic}
                    aria-pressed={draft.topic === topic}
                    onClick={() => edit({ topic })}
                  >
                    {topicName(topic)}
                  </button>
                ))}
              </div>
            </>
          )}
          <div className="row fields">
            <label>
              <span>{t('書寫語言', '言語', 'Written in')}</span>
              <select value={draft.locale} onChange={(e) => edit({ locale: e.target.value as Lang })}>
                {Object.entries(languages).map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {(ask || letter) && (
              <label>
                <span>{t('來自（選填）', '場所（任意）', 'From (optional)')}</span>
                <input
                  placeholder={t('城市或地區', '都市や地域', 'City or region')}
                  maxLength={24}
                  value={draft.place}
                  onChange={(e) => edit({ place: e.target.value })}
                />
              </label>
            )}
          </div>
        </>
      ) : (
        <div className="preview">
          <Stamp id={draft.stamp} />
          {draft.title && <h2>{draft.title}</h2>}
          <p className="prose">{draft.body}</p>
          <small>
            {[ask ? topicName(draft.topic) : '', draft.place, languages[draft.locale]]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
      )}
      {preview && (ask || letter) && !invites && (
        <label className="check consent">
          <input type="checkbox" checked={optIn} onChange={(e) => opt(e.currentTarget.checked)} />
          {t(
            '我願意收到「' + topicName(draft.topic) + '」的回信邀請，每天最多一封',
            '「' + topicName(draft.topic) + '」への招待を受け取る（1日1通まで）',
            'Invite me to answer questions about ' + topicName(draft.topic) + ' (one per day at most)',
          )}
        </label>
      )}
      <div className="visibility">
        <Globe2 size={16} />
        <span>
          {t(
            '匿名公開，請略去真名和聯絡方式。',
            '匿名で公開します。個人情報は書かないでください。',
            'Public and anonymous. Leave out names and contact details.',
          )}
          {ai &&
            t(
              '發送後將交由 AI 翻譯與分析情境。',
              'AI が翻訳し、状況を分析します。',
              'AI will translate and classify your text.',
            )}
        </span>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="row spread">
        {preview ? (
          <button
            type="button"
            className="textBtn"
            disabled={busy}
            onClick={() => {
              setPreview(false)
              setError('')
            }}
          >
            <Pencil />
            {t('繼續編輯', '編集に戻る', 'Edit')}
          </button>
        ) : (
          <button
            type="button"
            className="icon"
            aria-label={t('清除草稿', '下書きを消去', 'Clear draft')}
            onClick={() => {
              if (confirm(t('清除這份草稿？', '下書きを消しますか？', 'Discard draft?'))) discard()
            }}
          >
            <Trash2 />
          </button>
        )}
        <button className="primary" disabled={!canSend || busy} type="submit">
          {busy ? (
            t('寄送中…', '送信中…', 'Sending…')
          ) : !preview ? (
            <>
              {t('預覽', 'プレビュー', 'Preview')}
              <ArrowRight />
            </>
          ) : (
            <>
              <Send />
              {ask ? t('匿名提問', '質問を公開', 'Publish') : t('匿名寄出', '送信', 'Send anonymously')}
            </>
          )}
        </button>
      </div>
    </form>
  )
  if (!ask)
    return (
      <Sheet
        title={heading}
        close={() => {
          if (!busy) close?.()
        }}
        wide
      >
        {form}
      </Sheet>
    )
  return (
    <main className="narrow">
      <Back />
      <section className="paper askPaper">
        <h1>{heading}</h1>
        {form}
      </section>
      <button className="textBtn later" onClick={back}>
        {t('晚點再寫', 'あとで書く', 'Write later')}
      </button>
    </main>
  )
}
