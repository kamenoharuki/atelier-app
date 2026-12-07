// アーティストがコメント（ファンからの手紙）の回数を決める設定
//   1日に1人が送れる回数（0・1・3・5回）を選ぶ。0回にすると、すべての投稿でコメントの受付をおやすみする
//   投稿ごとにコメントを受け付けるかどうかは、投稿するときにチェックマークで選ぶ（PostForm）
//   「保存する」を押すとファンの画面にすぐ反映される（ファンへの通知は送らない）
import { useState } from 'react';
import { COMMENT_LIMIT_OPTIONS } from '../../constants';
import { errorMessage } from '../../utils/errors';
import './CommentSettingsCard.css';

export default function CommentSettingsCard({ settings, onSave }) {
  const [commentLimit, setCommentLimit] = useState(settings.commentLimit);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null); // { type: 'saved' | 'error', text }

  const changed = commentLimit !== settings.commentLimit;
  const paused = commentLimit === 0;

  const save = async () => {
    setBusy(true);
    setStatus(null);
    try {
      // 以前の「全体のおやすみ」（commentsOpen）は使わなくなったので、保存するときに受付中へ戻しておく
      await onSave({ commentsOpen: true, commentLimit });
      setStatus({ type: 'saved', text: '保存しました' });
    } catch (err) {
      setStatus({ type: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-card glass">
      <h2 className="settings-card__title">コメントの回数</h2>
      <p className="settings-card__description">
        ファンからのコメントは、あなたにだけ届く手紙です。投稿ごとに受け付けるかどうかは、投稿するときに選べます。
      </p>

      <div className="comment-settings__limit">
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
              onClick={() => {
                setCommentLimit(n);
                setStatus(null);
              }}
            >
              {n}回
            </button>
          ))}
        </div>
        {commentLimit === 0 && (
          <p className="comment-settings__hint">0回にすると、すべての投稿でコメントの受付をおやすみします</p>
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
