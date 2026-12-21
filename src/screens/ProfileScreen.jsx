// プロフィール画面（アイコンなどを押すと、ヘッダーと下のタブも隠した全画面の別ページで開く）
//   共通      : アイコン・名前・@ユーザーネーム・アーティストの印・自己紹介文
//   アーティスト: その人の投稿の一覧（過去の分まで。ファンには、期限が過ぎた投稿は「期限が過ぎた投稿です」と出す）
//                 ファンは「すべて / リアクションした投稿」で絞り込める
//   ファン      : アーティストが見たときだけ、応援ランキングの順位と、そのファンが送ったコメントの一覧（投稿は出さない）
import { useState } from 'react';
import { DEFAULT_AVATAR } from '../constants';
import Avatar from '../components/common/Avatar';
import { ArrowLeftIcon } from '../components/common/icons';
import PostCard from '../components/home/PostCard';
import { useUserDoc } from '../hooks/useAtelier';
import { formatRelative } from '../utils/time';
import './ProfileScreen.css';

// 投稿の冒頭（どの投稿へのコメントかを示す）
const snippet = (text) => (text.length > 24 ? text.slice(0, 24) + '…' : text);

export default function ProfileScreen({
  profileUid,
  slideIn,
  myUid,
  isArtist,
  posts,
  avatars,
  handles,
  commentCounts,
  ranking,
  comments,
  mutedUids,
  hasMorePosts,
  morePostsLoading,
  onLoadMorePosts,
  onBack,
  onReact,
  onOpenPost,
}) {
  const { data: profile } = useUserDoc(profileUid);
  const now = Date.now();
  // 投稿の絞り込み（ファンのみ）：'all' すべて / 'reacted' 自分がリアクションした投稿
  const [postFilter, setPostFilter] = useState('all');
  const theirPosts = posts.filter((post) => post.uid === profileUid);
  const reacted = (post) => (post.reactions[myUid] ?? []).length > 0;
  const shownPosts = !isArtist && postFilter === 'reacted' ? theirPosts.filter(reacted) : theirPosts;
  const isExpired = (post) => post.expiresAt.getTime() <= now;
  const theirComments = comments
    .filter((comment) => comment.uid === profileUid)
    .sort((a, b) => b.createdAt - a.createdAt);
  const rankIndex = ranking.findIndex((entry) => entry.id === profileUid);

  // プロフィールが読めるまでは、投稿・コメント・ランキングに書かれた名前などを使う
  const name = profile?.name || theirPosts[0]?.name || theirComments[0]?.name || ranking[rankIndex]?.name || '';
  const role = profile?.role ?? theirPosts[0]?.role ?? (theirComments.length > 0 || rankIndex >= 0 ? 'fan' : null);
  const avatar = profile?.avatar ?? avatars[profileUid] ?? DEFAULT_AVATAR;
  const handle = profile?.handle ?? handles[profileUid] ?? profileUid.slice(0, 8);
  const postTexts = Object.fromEntries(posts.map((post) => [post.id, post.text]));
  // ファンのプロフィールの詳しい内容（順位・コメント）は、アーティストにだけ見せる
  const showFanDetails = isArtist && role === 'fan';

  return (
    <div
      className={`profile-screen ${slideIn ? 'is-sliding-in' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={`${name}さんのプロフィール`}
    >
      <div className="profile-screen__bar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="前の画面に戻る" title="戻る">
          <ArrowLeftIcon size={20} />
        </button>
        <h2 className="profile-screen__title">プロフィール</h2>
      </div>

      <div className="profile-screen__scroll">
        {/* 上のカード：アイコン・名前・自己紹介と、数字（アーティスト：投稿・ファン / ファン：順位・リアクション・コメント） */}
        <section className="profile-card" aria-label={`${name}さんのプロフィール`}>
          <Avatar avatar={avatar} size={84} />
          <p className="profile-card__name">
            {name}
            {role === 'artist' && <span className="post__badge">アーティスト</span>}
          </p>
          <p className="profile-card__handle">@{handle}</p>
          {profileUid === myUid && <p className="profile-card__me">あなたのプロフィールです</p>}
          {profile?.bio && <p className="profile-card__bio">{profile.bio}</p>}
          {showFanDetails && mutedUids.includes(profileUid) && (
            <p className="profile-card__muted">ミュート中（投稿の詳細のコメント一覧とお知らせには出ません）</p>
          )}
          {role === 'artist' && (
            <dl className="profile-stats">
              <div>
                <dt>投稿</dt>
                <dd>
                  {theirPosts.length}
                  {hasMorePosts ? '+' : ''}
                </dd>
              </div>
              <div>
                <dt>ファン</dt>
                <dd>{ranking.length}</dd>
              </div>
            </dl>
          )}
          {showFanDetails && (
            <dl className="profile-stats" aria-label="応援ランキング">
              <div>
                <dt>応援ランキング</dt>
                <dd>{rankIndex >= 0 ? `${rankIndex + 1}位` : '圏外'}</dd>
              </div>
              <div>
                <dt>リアクション</dt>
                <dd>{rankIndex >= 0 ? ranking[rankIndex].reactions : '-'}</dd>
              </div>
              <div>
                <dt>コメント</dt>
                <dd>{rankIndex >= 0 ? ranking[rankIndex].comments : '-'}</dd>
              </div>
            </dl>
          )}
          {showFanDetails && (
            <p className="profile-card__note">
              {rankIndex >= 0
                ? `${ranking.length}人中${rankIndex + 1}位（今までのリアクションとコメントの合計 ${ranking[rankIndex].count}回）`
                : `ランキングに入っていません（ルームを抜けた、または上位${ranking.length}人の外）`}
            </p>
          )}
        </section>

        {showFanDetails && (
          <>
            <section aria-label={`${name}さんのコメント`}>
              <h3 className="profile-screen__section">
                コメント
                <span className="profile-screen__count">{theirComments.length}件・あなたにだけ見えています</span>
              </h3>
              {theirComments.length === 0 ? (
                <p className="profile-screen__empty">まだコメントはありません</p>
              ) : (
                <ol className="profile-screen__list">
                  {theirComments.map((comment) => {
                    const postText = postTexts[comment.postId];
                    return (
                      <li key={comment.id} className="profile-comment">
                        <div className="profile-comment__meta">
                          {postText !== undefined ? (
                            <button
                              type="button"
                              className="profile-link profile-comment__post"
                              onClick={() => onOpenPost(comment.postId)}
                            >
                              「{snippet(postText) || '画像・音楽の投稿'}」へ
                            </button>
                          ) : (
                            <span>削除された投稿、または古い投稿へ</span>
                          )}
                          <time dateTime={comment.createdAt.toISOString()}>{formatRelative(comment.createdAt)}</time>
                        </div>
                        <p className="profile-comment__text">{comment.text}</p>
                        {comment.reply && (
                          <p className="profile-comment__reply">
                            <span>あなたの返信</span>
                            {comment.reply.text}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </>
        )}

        {role === 'artist' && (
          <section aria-label={`${name}さんの投稿`}>
            <h3 className="profile-screen__section">
              投稿
              <span className="profile-screen__count">{shownPosts.length}件</span>
            </h3>
            {!isArtist && (
              <div className="profile-screen__filter" role="tablist" aria-label="投稿の絞り込み">
                {[
                  ['all', 'すべて'],
                  ['reacted', 'リアクションした投稿'],
                ].map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={postFilter === key}
                    className={`profile-screen__chip ${postFilter === key ? 'is-active' : ''}`}
                    onClick={() => setPostFilter(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
            {shownPosts.length === 0 ? (
              <p className="profile-screen__empty">
                {postFilter === 'reacted' && !isArtist
                  ? 'まだリアクションした投稿はありません'
                  : '表示できる投稿はありません'}
              </p>
            ) : (
              <ol className="profile-screen__list">
                {shownPosts.map((post) => (
                  <li key={post.id}>
                    <PostCard
                      post={post}
                      avatar={avatar}
                      handle={handle}
                      myUid={myUid}
                      compact
                      concealed={!isArtist && isExpired(post)}
                      expired={isArtist && isExpired(post)}
                      commentCount={commentCounts[post.id] ?? 0}
                      onReact={(emoji, mine) => onReact(post.id, emoji, mine)}
                      onOpen={() => onOpenPost(post.id)}
                    />
                  </li>
                ))}
              </ol>
            )}
            {hasMorePosts && (
              <button type="button" className="post-feed__more" onClick={onLoadMorePosts} disabled={morePostsLoading}>
                {morePostsLoading ? '読み込み中…' : 'さらに過去の投稿を読み込む'}
              </button>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
