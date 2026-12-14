// 投稿者のプロフィール画面（投稿のアイコンを押すと、ヘッダーと下のタブも隠した全画面の別ページで開く）
//   アイコン・名前・@ユーザーネーム・アーティストの印・自己紹介文と、その人の投稿の一覧
//   ファンに見えるのは、タイムラインと同じく作成から7日以内の投稿だけ。アーティストには過去の分も出る
import { DEFAULT_AVATAR } from '../constants';
import Avatar from '../components/common/Avatar';
import { ArrowLeftIcon } from '../components/common/icons';
import PostCard from '../components/home/PostCard';
import { useUserDoc } from '../hooks/useAtelier';
import './ProfileScreen.css';

export default function ProfileScreen({
  profileUid,
  slideIn,
  myUid,
  isArtist,
  posts,
  avatars,
  handles,
  commentCounts,
  onBack,
  onReact,
  onOpenPost,
}) {
  const { data: profile } = useUserDoc(profileUid);
  const now = Date.now();
  const theirPosts = posts.filter((post) => post.uid === profileUid && (isArtist || post.expiresAt.getTime() > now));

  // プロフィールが読めるまでは、投稿に書かれた名前などを使う
  const latest = theirPosts[0];
  const name = profile?.name || latest?.name || '';
  const role = profile?.role ?? latest?.role;
  const avatar = profile?.avatar ?? avatars[profileUid] ?? DEFAULT_AVATAR;
  const handle = profile?.handle ?? handles[profileUid] ?? profileUid.slice(0, 8);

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
        <section className="profile-screen__head" aria-label={`${name}さんのプロフィール`}>
          <Avatar avatar={avatar} size={88} />
          <div className="profile-screen__names">
            <p className="profile-screen__name">
              {name}
              {role === 'artist' && <span className="post__badge">アーティスト</span>}
            </p>
            <p className="profile-screen__handle">@{handle}</p>
            {profileUid === myUid && <p className="profile-screen__me">あなたのプロフィールです</p>}
          </div>
        </section>
        {profile?.bio && <p className="profile-screen__bio">{profile.bio}</p>}

        <section aria-label={`${name}さんの投稿`}>
          <h3 className="profile-screen__section">
            投稿
            <span className="profile-screen__count">{theirPosts.length}件</span>
            {!isArtist && <span className="profile-screen__hint">（直近7日間）</span>}
          </h3>
          {theirPosts.length === 0 ? (
            <p className="profile-screen__empty">表示できる投稿はありません</p>
          ) : (
            <ol className="profile-screen__list">
              {theirPosts.map((post) => (
                <li key={post.id}>
                  <PostCard
                    post={post}
                    avatar={avatar}
                    handle={handle}
                    myUid={myUid}
                    expired={isArtist && post.expiresAt.getTime() <= now}
                    commentCount={commentCounts[post.id] ?? 0}
                    onReact={(emoji, mine) => onReact(post.id, emoji, mine)}
                    onOpen={() => onOpenPost(post.id)}
                  />
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
