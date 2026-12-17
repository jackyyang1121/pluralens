import { useState } from 'react'
import {
  api,
  forget,
  getToken,
  languages,
  recover,
  t,
  tell,
  topicName,
  topics,
  warn,
  type Me,
  type Lang,
} from './data'
import { CopyButton, Sheet } from './ui'

export function Recovery({ onSuccess }: { onSuccess: () => void }) {
  const [code, setCode] = useState('')
  return (
    <form
      className="recovery"
      onSubmit={(e) => {
        e.preventDefault()
        if (
          getToken() &&
          !confirm(
            t(
              '切換後會清掉本機草稿。請先保存目前的復原碼。',
              '現在の復元コードを保管してください。下書きは消去されます。',
              'Current drafts will be erased. Save your current code before switching.',
            ),
          )
        )
          return
        void recover(code.trim()).then(onSuccess).catch(warn)
      }}
    >
      <input
        aria-label={t('復原碼', '復元コード', 'Recovery code')}
        required
        type="password"
        autoComplete="off"
        placeholder={t('輸入另一個信箱的復原碼', '復元コードを入力', 'Enter a recovery code')}
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <button className="textBtn" type="submit">
        {t('取回信箱', '復元する', 'Restore')}
      </button>
    </form>
  )
}

export function Settings({ me, close, save }: { me: Me; close: () => void; save: (m: Me) => void }) {
  const [prefs, update] = useState(me)
  const [busy, setBusy] = useState(false)
  async function savePrefs() {
    setBusy(true)
    try {
      const result = await api<Me>('/me', prefs, 'PATCH')
      save(result)
      close()
      tell(t('已儲存偏好設定', '保存しました', 'Preferences saved'))
    } catch (e) {
      warn(e)
    } finally {
      setBusy(false)
    }
  }
  async function remove() {
    if (
      !confirm(
        t(
          '永久刪除信箱、提問、附屬回信、互動紀錄和本機草稿？無法復原。',
          '受信箱、投稿、関連の返事、履歴や下書きを完全に削除しますか？',
          'Permanently erase your inbox, posts, attached replies, activity, and drafts?',
        ),
      )
    )
      return
    try {
      await api('/me', undefined, 'DELETE')
      forget()
      location.replace('/')
    } catch (e) {
      warn(e)
    }
  }
  return (
    <Sheet title={t('偏好與隱私', '設定とプライバシー', 'Preferences & privacy')} close={close}>
      <div className="settings">
        <label className="row spread">
          {t('閱讀語言', '表示言語', 'Language')}
          <select
            value={prefs.locale}
            onChange={(e) => update({ ...prefs, locale: e.target.value as Lang })}
          >
            {Object.entries(languages).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <h3>{t('我想聊的主題', '関心のあるテーマ', 'Topics I care about')}</h3>
        <div className="choices">
          {topics.map((k) => (
            <button
              key={k}
              aria-pressed={prefs.topics.includes(k)}
              onClick={() =>
                update({
                  ...prefs,
                  topics: prefs.topics.includes(k)
                    ? prefs.topics.filter((topic) => topic !== k)
                    : [...prefs.topics, k],
                })
              }
            >
              {topicName(k)}
            </button>
          ))}
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={prefs.history}
            onChange={(e) => update({ ...prefs, history: e.target.checked })}
          />
          {t(
            '允許用我的提問與回信推薦相關問題',
            '自分の質問や返事からおすすめを受け取る',
            'Use my questions and letters for recommendations',
          )}
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={prefs.invites}
            onChange={(e) => update({ ...prefs, invites: e.target.checked })}
          />
          {t(
            '接收相關主題的回信邀請，每天至多一封',
            '関連のある質問への招待を受け取る（1日1回まで）',
            'Inbox invitations on relevant topics, at most one per day',
          )}
        </label>
        <label className="row spread">
          {t('平常會在網路上留言嗎？', '普段のコメント頻度', 'Do you usually comment?')}
          <select value={prefs.habit} onChange={(e) => update({ ...prefs, habit: e.target.value })}>
            <option value="">{t('不透露', '回答しない', 'Prefer not to say')}</option>
            <option value="read">{t('只看不留言', '読むだけ', 'Read only')}</option>
            <option value="sometimes">{t('偶爾', 'たまに', 'Sometimes')}</option>
            <option value="often">{t('經常', 'よく', 'Often')}</option>
          </select>
        </label>
        <button className="primary" disabled={busy} onClick={() => void savePrefs()}>
          {t('儲存設定', '保存', 'Save')}
        </button>
        <details>
          <summary>{t('換裝置或取回信箱', '端末の変更・復元', 'Switch device or restore inbox')}</summary>
          <p>
            {t(
              '這個匿名信箱保存在此瀏覽器。清除資料或換裝置前請先保存復原碼。持有復原碼的人可以完全使用信箱，請勿分享。',
              '復元コードは秘密に保管してください。持っている人は受信箱を操作できます。',
              'Keep the recovery code safe before clearing this browser. Anyone with it controls your inbox.',
            )}
          </p>
          <CopyButton value={getToken()} />
          <Recovery onSuccess={() => location.replace('/')} />
        </details>
        <details>
          <summary>{t('資料與刪除', 'データ・削除', 'Data & deletion')}</summary>
          <p>
            {t(
              '文字與自填地點會公開。站內記錄匿名閱讀、邀請與互動事件來評估服務，不記錄未寄出的草稿內文。撤回內容會一併刪除附屬回信。',
              '投稿と場所は公開されます。利用分析のため閲覧や行動を記録します。下書きは端末にのみ保存します。',
              'Posts and optional place are public. We log pseudonymous activity to evaluate the service. Drafts stay on this device.',
            )}
          </p>
          <button className="textBtn danger" onClick={() => void remove()}>
            {t('刪除信箱和所有資料', '受信箱とデータを削除', 'Delete inbox and data')}
          </button>
        </details>
      </div>
    </Sheet>
  )
}
