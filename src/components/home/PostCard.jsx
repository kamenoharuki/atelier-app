// 投稿1件の表示（タイムラインと詳細画面の両方で使う）
//   アバター・名前・@ユーザーネーム・日時・本文・画像（解読モード）・音楽・リアクション
//   タイムラインでは、投稿を押すと詳細画面が開く（リアクションなどのボタンを押したときは開かない）
//   アイコンを押すと、投稿者のプロフィール画面が開く（onOpenProfile を渡したときだけ）
//   compact  : プロフィールの投稿一覧で使う。アイコン・名前・@ユーザーネームを省いて、日時だけ出す（同じ人の投稿が並ぶので）
//   concealed: 期限が過ぎた投稿をファンが見るとき。中身（本文・画像・音楽・リアクション）を出さず「期限が過ぎた投稿です」と出す
import { DEFAULT_AVATAR } from '../../constants';
import { formatRelative } from '../../utils/time';
import Avatar from '../common/Avatar';
import { ChatIcon } from '../common/icons';
import DecodeMedia from './DecodeMedia';
import MusicEmbed from './MusicEmbed';
import ReactionBar from './ReactionBar';
import './PostCard.css';

// 詳細画面で出す日時（例: 2026/10/26 14:05）
const formatFull = (date) =>
  date.toLocaleString('ja-JP', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });

export default function PostCard({
  post,
  avatar,
  handle,
  myUid,
  expired,
  commentCount,
  detail = false,
  onReact,
  onOpen,
  onOpenProfile,
  concealed = false,
  compact = false,
}) {
  if (concealed) {
    return (
      <article className={`post is-concealed ${compact ? 'is-compact' : ''}`} aria-label="期限が過ぎた投稿">
        {!compact && <Avatar avatar={avatar ?? DEFAULT_AVATAR} size={40} />}
        <div className="post__body">
          <div className="post__meta">
            {!compact && <span className="post__name">{post.name}</span>}
            {!compact && post.role === 'artist' && <span className="post__badge">アーティスト</span>}
            <time className="post__time" dateTime={post.createdAt.toISOString()}>
              {formatFull(post.createdAt)}
            </time>
          </div>
          <p className="post__concealed">
            期限が過ぎた投稿です
            {post.isArchive && <small>ガチャで出てくるかもしれません</small>}
          </p>
        </div>
      </article>
    );
  }
  // 投稿のどこを押しても詳細が開くようにする（ボタン・リンク・入力欄・プレイヤーは除く）
  const open = (e) => {
    if (detail || e.target.closest('button, a, input, iframe')) return;
    onOpen();
  };
  // アーティストが自分の投稿を見るときは、リアクションのボタンを出さない
  const showReactions = !(post.role === 'artist' && post.uid === myUid);
  const showCommentButton = !detail && post.role === 'artist' && post.commentsOpen;

  const openByKey = (e) => {
    if (!detail && e.target === e.currentTarget && e.key === 'Enter') onOpen();
  };

  return (
    <article
      className={`post ${post.role === 'artist' ? 'is-artist' : ''} ${detail ? 'is-detail' : 'is-link'} ${compact ? 'is-compact' : ''}`}
      onClick={open}
      onKeyDown={openByKey}
      tabIndex={detail ? undefined : 0}
      aria-label={detail ? undefined : `${post.name}の投稿の詳細を開く`}
    >
      {compact ? null : onOpenProfile ? (
        <button
          type="button"
          className="post__avatar"
          onClick={onOpenProfile}
          aria-label={`${post.name}さんのプロフィールを見る`}
        >
          <Avatar avatar={avatar ?? DEFAULT_AVATAR} size={detail ? 48 : 40} />
        </button>
      ) : (
        <Avatar avatar={avatar ?? DEFAULT_AVATAR} size={detail ? 48 : 40} />
      )}
      <div className="post__body">
        <div className="post__meta">
          {!compact && (
            <>
              <span className="post__name">{post.name}</span>
              {post.role === 'artist' && <span className="post__badge">アーティスト</span>}
              {/* @ユーザーネーム（未設定の人は uid の先頭8文字） */}
              <span className="post__id">@{handle ?? post.uid.slice(0, 8)}</span>
            </>
          )}
          {!detail && (
            <time className="post__time" dateTime={post.createdAt.toISOString()}>
              {compact ? formatFull(post.createdAt) : `· ${formatRelative(post.createdAt)}`}
            </time>
          )}
          {expired && (
            <span className="post__expired" title="ファンのタイムラインには表示されていません">
              期限切れ
            </span>
          )}
        </div>
        {post.text && <p className="post__text">{post.text}</p>}
        {post.image && (
          <DecodeMedia
            image={post.image}
            decodeGoal={post.decodeGoal}
            reactions={post.reactions}
            authorUid={post.uid}
            myUid={myUid}
          />
        )}
        {post.music && <MusicEmbed url={post.music} />}
        {detail && (
          <time className="post__full-time" dateTime={post.createdAt.toISOString()}>
            {formatFull(post.createdAt)}
          </time>
        )}
        {(showReactions || showCommentButton) && (
          <div className="post__actions">
            {showReactions && <ReactionBar reactions={post.reactions} myUid={myUid} onReact={onReact} />}
            {/* コメントはアーティストの投稿にだけ付けられる。押すと詳細画面へ */}
            {showCommentButton && (
              <button type="button" className="post__comments" onClick={onOpen} aria-label="コメントを見る・送る">
                <ChatIcon size={17} />
                {commentCount > 0 && <span>{commentCount}</span>}
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
