// ガチャ画面
//   ファン      : 1日1回ガチャを引ける。出るのは、アーティストが「期限後にアーカイブへ入れる」で投稿し、
//                 期限（7日）が過ぎた投稿。引いた投稿は「コレクション」に残り、いつでも見返せる
//   アーティスト: いまガチャに入っている投稿と、これから入る投稿（期限前）の数・一覧を見られる
import { useState } from 'react';
import PostCard from '../components/home/PostCard';
import { todayJst } from '../utils/time';
import './GachaScreen.css';

// カプセルが揺れる演出の長さ（引いた結果は、この時間がたってから見せる）
const ROLL_MS = 1400;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function GachaScreen({
  role,
  myUid,
  archivePosts,
  gachaPulls,
  gachaQuota,
  avatars,
  handles,
  onDraw,
  onReact,
}) {
  const now = Date.now();
  // アーティストの投稿で、期限が過ぎたものだけがガチャに入る
  const artistArchive = archivePosts.filter((post) => post.role === 'artist');
  const pool = artistArchive.filter((post) => post.expiresAt.getTime() <= now);
  const upcoming = artistArchive.filter((post) => post.expiresAt.getTime() > now);

  if (role === 'artist') {
    return <ArtistView pool={pool} upcoming={upcoming} avatars={avatars} handles={handles} myUid={myUid} />;
  }
  return (
    <FanView
      pool={pool}
      gachaPulls={gachaPulls}
      drawnToday={gachaQuota?.day === todayJst()}
      avatars={avatars}
      handles={handles}
      myUid={myUid}
      onDraw={onDraw}
      onReact={onReact}
    />
  );
}

function FanView({ pool, gachaPulls, drawnToday, avatars, handles, myUid, onDraw, onReact }) {
  const [phase, setPhase] = useState('idle'); // idle | rolling | result
  const [result, setResult] = useState(null); // { postId, isNew }

  const poolById = Object.fromEntries(pool.map((post) => [post.id, post]));
  // コレクション：引いた投稿を、最初に引いた日が新しい順に（削除された投稿は出さない）
  const collection = [...gachaPulls]
    .sort((a, b) => b.firstAt - a.firstAt)
    .map((pull) => ({ pull, post: poolById[pull.postId] }))
    .filter((entry) => entry.post);
  const pullCounts = Object.fromEntries(gachaPulls.map((pull) => [pull.postId, pull.count]));

  const draw = async () => {
    setPhase('rolling');
    setResult(null);
    const [drawn] = await Promise.all([
      onDraw(
        pool,
        gachaPulls.map((pull) => pull.postId),
      ),
      wait(ROLL_MS),
    ]);
    if (drawn) {
      setResult(drawn);
      setPhase('result');
    } else {
      setPhase('idle');
    }
  };

  const resultPost = result ? poolById[result.postId] : null;
  const canDraw = pool.length > 0 && !drawnToday && phase === 'idle';

  return (
    <div className="gacha-screen">
      <section className="gacha-machine glass" aria-label="今日のガチャ">
        <h2 className="gacha-machine__title">今日のガチャ</h2>
        <p className="gacha-machine__lead">
          アーティストの過去の投稿が、1日1回ランダムで出てきます。引いた投稿はコレクションに残ります。
        </p>

        <div className={`gacha-capsule ${phase === 'rolling' ? 'is-rolling' : ''}`} aria-hidden="true">
          <span className="gacha-capsule__top" />
          <span className="gacha-capsule__bottom" />
        </div>

        {pool.length === 0 ? (
          <p className="gacha-machine__note">まだガチャに入っている投稿はありません。お楽しみに！</p>
        ) : (
          <>
            <button type="button" className="btn btn--primary gacha-machine__button" onClick={draw} disabled={!canDraw}>
              {phase === 'rolling' ? 'ガチャを回しています…' : drawnToday ? '今日はもう引きました' : 'ガチャを引く'}
            </button>
            <p className="gacha-machine__note">
              {drawnToday && phase !== 'rolling'
                ? 'また明日引けます（日本時間の0時に戻ります）'
                : `ガチャに入っている投稿：${pool.length}件`}
            </p>
          </>
        )}
      </section>

      {phase === 'result' && resultPost && (
        <section className="gacha-result" aria-live="polite">
          <p className={`gacha-result__label ${result.isNew ? 'is-new' : ''}`}>
            {result.isNew
              ? 'NEW! コレクションに追加されました'
              : `もう持っている投稿です（${pullCounts[resultPost.id] ?? 1}回目）`}
          </p>
          <div className="gacha-result__card">
            <PostCard
              post={resultPost}
              avatar={avatars[resultPost.uid]}
              handle={handles[resultPost.uid]}
              myUid={myUid}
              detail
              onReact={(emoji, mine) => onReact(resultPost.id, emoji, mine)}
            />
          </div>
        </section>
      )}

      <section className="gacha-collection" aria-label="コレクション">
        <h2 className="gacha-collection__title">
          コレクション
          <span className="gacha-collection__count">
            {collection.length} / {pool.length}
          </span>
        </h2>
        {collection.length === 0 ? (
          <p className="gacha-collection__empty">まだ引いた投稿はありません</p>
        ) : (
          <ol className="gacha-collection__list">
            {collection.map(({ pull, post }) => (
              <li key={pull.id}>
                <PostCard
                  post={post}
                  avatar={avatars[post.uid]}
                  handle={handles[post.uid]}
                  myUid={myUid}
                  detail
                  onReact={(emoji, mine) => onReact(post.id, emoji, mine)}
                />
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

function ArtistView({ pool, upcoming, avatars, handles, myUid }) {
  return (
    <div className="gacha-screen">
      <section className="gacha-machine glass" aria-label="ガチャの状況">
        <h2 className="gacha-machine__title">ガチャ</h2>
        <p className="gacha-machine__lead">
          「期限後にアーカイブへ入れる」で投稿したものは、期限が過ぎるとガチャに入り、ファンが1日1回引けるようになります。
        </p>
        <div className="gacha-stats">
          <div className="gacha-stats__item">
            <span className="gacha-stats__number">{pool.length}</span>
            <span className="gacha-stats__label">ガチャに入っている投稿</span>
          </div>
          <div className="gacha-stats__item">
            <span className="gacha-stats__number">{upcoming.length}</span>
            <span className="gacha-stats__label">これから入る投稿（期限前）</span>
          </div>
        </div>
      </section>

      <section className="gacha-collection" aria-label="ガチャに入っている投稿">
        <h2 className="gacha-collection__title">ガチャに入っている投稿</h2>
        {pool.length === 0 ? (
          <p className="gacha-collection__empty">まだありません</p>
        ) : (
          <ol className="gacha-collection__list">
            {[...pool]
              .sort((a, b) => b.createdAt - a.createdAt)
              .map((post) => (
                <li key={post.id}>
                  <PostCard post={post} avatar={avatars[post.uid]} handle={handles[post.uid]} myUid={myUid} detail />
                </li>
              ))}
          </ol>
        )}
      </section>
    </div>
  );
}
