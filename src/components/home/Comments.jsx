// 投稿の詳細画面のコメント（アーティストへの手紙）
//   CommentList: コメントの一覧。ファンには自分が送った分だけ、アーティストには全員分が届く（ファン同士では見えない）
//   CommentBox : 画面の下のコメント入力欄（ファンのみ・1日の回数はアーティストが決める。今日あと何回送れるかも表示）
//                アーティストが受付を休止中（または 0回）なら、入力欄の代わりに案内を出す
//                送る前に NGワード・URL・連投のチェックがある（引っかかるとエラーが出て、書いた文は残る）
import { useEffect, useRef, useState } from 'react';
import { COMMENT_MAX, DEFAULT_AVATAR } from '../../constants';
import { formatRelative } from '../../utils/time';
import Avatar from '../common/Avatar';
import { EyeOffIcon, FlagIcon, MoreIcon, SendIcon } from '../common/icons';
import './Comments.css';

// アーティストは、コメントの「…」から 非表示（ミュート） と 運営への報告 ができる
//   ファンのアイコンや名前を押すと、そのファンのプロフィールが開く（アーティストのみ）
export function CommentList({
  comments,
  focusCommentId = null,
  avatars,
  isArtist,
  reportedCommentIds = [],
  onMute,
  onReport,
  onOpenProfile,
}) {
  // 操作メニューを開いているコメント
  const [menuId, setMenuId] = useState(null);

  // お知らせから開いたコメント：画面の真ん中までスクロールして、しばらく光らせる（1回だけ）
  const focusRef = useRef(null);
  const focused = useRef(null);
  const hasFocus = comments.some((c) => c.id === focusCommentId);
  useEffect(() => {
    if (!hasFocus || focused.current === focusCommentId || !focusRef.current) return;
    focused.current = focusCommentId;
    focusRef.current.scrollIntoView({ block: 'center' });
  }, [hasFocus, focusCommentId]);

  const mute = (comment) => {
    setMenuId(null);
    const ok = window.confirm(
      `${comment.name}さんのコメントを非表示にしますか？\n\nこれまでのコメントも、これから届くコメントも、あなたの画面とお知らせに出なくなります。相手には知らされません。\n（設定画面の「ミュート中のファン」から元に戻せます）`,
    );
    if (ok) onMute(comment);
  };

  const report = (comment) => {
    setMenuId(null);
    const ok = window.confirm(
      'このコメントを運営に報告しますか？\n\nコメントの内容・送信日時・送信したファンの情報が運営に送られます。相手には知らされません。',
    );
    if (ok) onReport(comment);
  };

  return (
    <section className="comments" aria-label="コメント">
      <p className="comments__note">
        {isArtist
          ? `ファンからのコメント（${comments.length}件・あなたにだけ見えています）`
          : 'コメントはアーティストにだけ届きます（ほかのファンには見えません）'}
      </p>

      {comments.length === 0 ? (
        <p className="comments__empty">
          {isArtist ? 'まだコメントは届いていません' : 'まだコメントを送っていません。下の入力欄から送れます'}
        </p>
      ) : (
        <ul className="comments__list">
          {comments.map((comment) => (
            <li
              key={comment.id}
              ref={comment.id === focusCommentId ? focusRef : null}
              className={`comment ${comment.id === focusCommentId ? 'is-focused' : ''}`}
            >
              {isArtist && onOpenProfile ? (
                <button
                  type="button"
                  className="profile-link profile-link--avatar"
                  onClick={() => onOpenProfile(comment.uid)}
                  aria-label={`${comment.name}さんのプロフィールを見る`}
                >
                  <Avatar avatar={avatars[comment.uid] ?? DEFAULT_AVATAR} size={32} />
                </button>
              ) : (
                <Avatar avatar={avatars[comment.uid] ?? DEFAULT_AVATAR} size={32} />
              )}
              <div className="comment__body">
                <div className="comment__meta">
                  {isArtist && onOpenProfile ? (
                    <button
                      type="button"
                      className="profile-link comment__name"
                      onClick={() => onOpenProfile(comment.uid)}
                    >
                      {comment.name}
                    </button>
                  ) : (
                    <span className="comment__name">{isArtist ? comment.name : 'あなた'}</span>
                  )}
                  <time className="comment__time" dateTime={comment.createdAt.toISOString()}>
                    {formatRelative(comment.createdAt)}
                  </time>
                </div>
                <p className="comment__text">{comment.text}</p>
                {isArtist && menuId === comment.id && (
                  <div className="comment__menu">
                    <button type="button" className="comment__menu-item" onClick={() => mute(comment)}>
                      <EyeOffIcon size={16} />
                      非表示（ミュート）
                    </button>
                    {reportedCommentIds.includes(comment.id) ? (
                      <span className="comment__menu-item is-done">
                        <FlagIcon size={16} />
                        報告済み
                      </span>
                    ) : (
                      <button type="button" className="comment__menu-item is-danger" onClick={() => report(comment)}>
                        <FlagIcon size={16} />
                        運営に報告
                      </button>
                    )}
                  </div>
                )}
              </div>
              {isArtist && (
                <button
                  type="button"
                  className="comment__more"
                  onClick={() => setMenuId(menuId === comment.id ? null : comment.id)}
                  aria-expanded={menuId === comment.id}
                  aria-label={`${comment.name}さんのコメントの操作`}
                >
                  <MoreIcon size={18} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// status: { closed: この投稿はコメントを受け付けない, paused: 受付休止中（1日0回）か, limit: 1日の上限, remaining: 今日あと何回送れるか }
export function CommentBox({ status, onComment }) {
  const { closed, paused, limit, remaining } = status;
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const text = draft.trim();

  const submit = async (e) => {
    e.preventDefault();
    if (!text || sending || closed || paused || remaining <= 0) return;
    setSending(true);
    // 送れたら入力欄を空にする（失敗したら書いた文は残る）
    if (await onComment(text)) setDraft('');
    setSending(false);
  };

  if (closed) {
    return (
      <div className="comment-box">
        <p className="comment-box__limit" role="status">
          この投稿はコメントを受け付けていません
          <small>リアクションで応援できます</small>
        </p>
      </div>
    );
  }

  if (paused) {
    return (
      <div className="comment-box">
        <p className="comment-box__limit" role="status">
          現在アーティストはコメント受付を休止中です
          <small>リアクションで応援できます</small>
        </p>
      </div>
    );
  }

  if (remaining <= 0) {
    return (
      <div className="comment-box">
        <p className="comment-box__limit" role="status">
          本日のコメント上限（{limit}回）に達しました
        </p>
      </div>
    );
  }

  return (
    <form className="comment-box" onSubmit={submit}>
      <input
        className="input comment-box__input"
        maxLength={COMMENT_MAX}
        placeholder="コメントを入力..."
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        aria-label="コメントを入力"
      />
      <span className="comment-box__remaining">今日あと{remaining}回</span>
      <button
        type="submit"
        className="btn btn--primary comment-box__send"
        disabled={!text || sending}
        aria-label="コメントを送る"
      >
        <SendIcon size={16} />
      </button>
    </form>
  );
}
