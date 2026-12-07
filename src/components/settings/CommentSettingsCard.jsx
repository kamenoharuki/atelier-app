// アーティストがコメント（ファンからの手紙）の受け付け方を決める設定
//   チェックON＝受付中 / OFF＝おやすみ（受付休止）。1日に1人が送れる回数（0・1・3・5回）も選べる
//   「保存する」を押すとファンの画面にすぐ反映される（ファンへの通知は送らない）
import { useState } from 'react';
import { COMMENT_LIMIT_OPTIONS } from '../../constants';
import { errorMessage } from '../../utils/errors';
import './CommentSettingsCard.css';

export default function CommentSettingsCard({ settings, onSave }) {
  const [commentsOpen, setCommentsOpen] = useState(settings.commentsOpen);
  const [commentLimit, setCommentLimit] = useState(settings.commentLimit);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null); // { type: 'saved' | 'error', text }

  const changed = commentsOpen !== settings.commentsOpen || commentLimit !== settings.commentLimit;
  const paused = !commentsOpen || commentLimit === 0;

  const edit = (apply) => {
    apply();
    setStatus(null);
  };

  const save = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await onSave({ commentsOpen, commentLimit });
      setStatus({ type: 'saved', text: '保存しました' });
    } catch (err) {
      setStatus({ type: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-card glass">
      <h2 className="settings-card__title">コメントの受付</h2>
      <p className="settings-card__description">
        ファンからのコメントは、あなたにだけ届く手紙です。忙しいときはおやすみにできます。
      </p>

      <label className="check-option comment-settings__open">
        <input type="checkbox" checked={commentsOpen} onChange={(e) => edit(() => setCommentsOpen(e.target.checked))} />
        <span>
          コメントを受け付ける
          <small>
            {commentsOpen
              ? '受付中：ファンがあなたの投稿にコメントを送れます'
              : 'おやすみ中：ファンはリアクションだけで応援できます'}
          </small>
        </span>
      </label>

      <div className={`comment-settings__limit ${commentsOpen ? '' : 'is-disabled'}`}>
        <span className="comment-settings__label" id="comment-limit-label">
          ファン1人が1日に送れる回数
        </span>
        <div className="comment-settings__options" role="radiogroup" aria-labelledby="comment-limit-label">
          {COMMENT_LIMIT_OPTIONS.map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={commentLimit === n}
              className={`comment-settings__option ${commentLimit === n ? 'is-selected' : ''}`}
              disabled={!commentsOpen}
              onClick={() => edit(() => setCommentLimit(n))}
            >
              {n}回
            </button>
          ))}
        </div>
        {commentsOpen && commentLimit === 0 && (
          <p className="comment-settings__hint">0回にすると、受付をおやすみしているのと同じになります</p>
        )}
      </div>

      <div className="comment-settings__footer">
        <span className={`comment-settings__state ${paused ? 'is-paused' : ''}`}>
          {paused ? 'いまの設定：おやすみ' : `いまの設定：1日${commentLimit}回まで`}
        </span>
        <button type="button" className="btn btn--primary" onClick={save} disabled={!changed || busy}>
          {busy ? '保存中…' : '保存する'}
        </button>
      </div>

      {status && (
        <p
          className={status.type === 'saved' ? 'comment-settings__saved' : 'field__error'}
          role={status.type === 'saved' ? 'status' : 'alert'}
        >
          {status.text}
        </p>
      )}
    </section>
  );
}
