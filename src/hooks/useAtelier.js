// プロフィールとアトリエのデータをリアルタイムで購読する
import { useState } from 'react';
import { collection, doc, limit, orderBy, query, where } from 'firebase/firestore';
import { COMMENT_LIMIT_DEFAULT, DEFAULT_AVATAR, POST_LIFETIME_DAYS } from '../constants';
import { db } from '../firebase/config';
import { toDate, useDocSnapshot, useQuerySnapshot } from './useSnapshot';

const NOTICE_LIMIT = 50;
// 読み込むメンバー（ファン）の最大人数（応援ランキングは、この中で並べる）
const MEMBER_LIMIT = 500;
const POST_PAGE = 50; // アーティストが「さらに読み込む」を押すたびに増やす件数
const COMMENT_LIMIT = 300;
const GACHA_POOL_LIMIT = 300; // ガチャに入る投稿として読み込む最大件数

const mapUser = (data) => ({
  role: data.role,
  name: data.name ?? '',
  avatar: data.avatar ?? DEFAULT_AVATAR,
  handle: data.handle ?? null,
  bio: data.bio ?? '',
  atelierId: data.atelierId ?? null,
  lastSeenAt: toDate(data.lastSeenAt),
});

// 投稿1件をリアルタイムで読む（読み込み済みの一覧に無い投稿を、お知らせなどから開いたとき）
export function usePost(atelierId, postId) {
  return useDocSnapshot(
    atelierId && postId ? `${atelierId}/post/${postId}` : null,
    () => doc(db, 'ateliers', atelierId, 'posts', postId),
    (data) => mapPost(postId, data),
  );
}

export function useUserDoc(uid) {
  return useDocSnapshot(uid, () => doc(db, 'users', uid), mapUser);
}

// 投稿1件のデータを、画面で使う形にする（タイムラインとガチャで共通）
export function mapPost(id, data) {
  const createdAt = toDate(data.createdAt) ?? new Date();
  return {
    id,
    uid: data.uid,
    name: data.name ?? '',
    role: data.role,
    text: data.text ?? '',
    reactions: data.reactions ?? {},
    image: data.image ?? null,
    decodeGoal: data.decode?.goal ?? null,
    music: data.music ?? null,
    isArchive: Boolean(data.isArchive),
    // アーティストの投稿でコメントを受け付けるか（投稿時に選ぶ。以前の投稿には無いので受付中）
    commentsOpen: data.commentsOpen ?? true,
    createdAt,
    // 以前の投稿には expiresAt が無いので、作成日時から計算する
    expiresAt: toDate(data.expiresAt) ?? new Date(createdAt.getTime() + POST_LIFETIME_DAYS * 24 * 60 * 60 * 1000),
  };
}

// アトリエ1つ分のデータをまとめてリアルタイム購読する
export function useAtelier(atelierId, role, uid) {
  const atelier = useDocSnapshot(
    atelierId,
    () => doc(db, 'ateliers', atelierId),
    (data) => ({
      mood: data.mood ?? '',
      // 旧仕様のステータス「アトリエ解放中」は開放中として扱う
      isOpen: data.isOpen ?? data.status === 'アトリエ解放中',
      online: Boolean(data.online),
      lastActiveAt: toDate(data.lastActiveAt),
      // 1日のコメント回数（まだ設定していないアトリエは、1日3回）
      commentLimit: data.commentLimit ?? COMMENT_LIMIT_DEFAULT,
    }),
  );

  const artist = useUserDoc(atelierId);

  const items = useQuerySnapshot(
    atelierId,
    () => query(collection(db, 'ateliers', atelierId, 'items'), orderBy('createdAt', 'desc')),
    (id, data) => ({ id, tag: data.tag, text: data.text, done: Boolean(data.done) }),
  );

  const members = useQuerySnapshot(
    atelierId,
    () => query(collection(db, 'ateliers', atelierId, 'members'), limit(MEMBER_LIMIT)),
    (id, data) => ({
      id,
      name: data.name ?? '',
      avatar: data.avatar ?? DEFAULT_AVATAR,
      handle: data.handle ?? null,
      // ランキングの回数（まだ数えていない以前からのメンバーは null）
      reactionCount: data.reactionCount ?? null,
      commentCount: data.commentCount ?? null,
    }),
  );

  // 投稿（新しい順に POST_PAGE 件ずつ読み込む。「さらに読み込む」で増やす）
  //   ファン      : タイムラインには作成から7日以内の投稿だけを出す。プロフィールの投稿一覧には、期限が過ぎた投稿も
  //                 「期限が過ぎた投稿です」として並べる
  //   アーティスト: 期限切れも含めた過去の投稿すべて
  const [postLimit, setPostLimit] = useState(POST_PAGE);
  const posts = useQuerySnapshot(
    atelierId ? `${atelierId}/posts/${postLimit}` : null,
    () => query(collection(db, 'ateliers', atelierId, 'posts'), orderBy('createdAt', 'desc'), limit(postLimit)),
    mapPost,
    atelierId ? `${atelierId}/posts` : null,
  );

  const notices = useQuerySnapshot(
    atelierId && role === 'artist' ? `${atelierId}/notices` : null,
    () => query(collection(db, 'ateliers', atelierId, 'notices'), orderBy('createdAt', 'desc'), limit(NOTICE_LIMIT)),
    (id, data) => ({
      id,
      kind: data.kind,
      fromUid: data.fromUid,
      fromName: data.fromName ?? '',
      itemText: data.itemText,
      message: data.message,
      createdAt: toDate(data.createdAt) ?? new Date(),
    }),
  );

  const updates = useQuerySnapshot(
    atelierId && role === 'fan' ? `${atelierId}/updates` : null,
    () => query(collection(db, 'ateliers', atelierId, 'updates'), orderBy('createdAt', 'desc'), limit(NOTICE_LIMIT)),
    (id, data) => ({
      id,
      kind: data.kind,
      text: data.text ?? '',
      postId: data.postId ?? null,
      createdAt: toDate(data.createdAt) ?? new Date(),
    }),
  );

  // コメント（アーティストへの手紙）。アーティストは全員分、ファンは自分が書いた分だけ読める
  const comments = useQuerySnapshot(
    atelierId && uid ? `${atelierId}/comments/${role}/${uid}` : null,
    () => {
      const ref = collection(db, 'ateliers', atelierId, 'comments');
      // ファンは「自分の分」と条件を付けないとルールで拒否される（並べ替えは画面側で行う）
      return role === 'artist'
        ? query(ref, orderBy('createdAt', 'desc'), limit(COMMENT_LIMIT))
        : query(ref, where('uid', '==', uid), limit(COMMENT_LIMIT));
    },
    (id, data) => ({
      id,
      uid: data.uid,
      name: data.name ?? '',
      postId: data.postId,
      text: data.text ?? '',
      createdAt: toDate(data.createdAt) ?? new Date(),
      // アーティストの返信（無ければ null）
      reply: data.reply?.text ? { text: data.reply.text, createdAt: toDate(data.reply.createdAt) ?? new Date() } : null,
    }),
  );

  // 今日のコメント回数（ファンのみ）
  const commentQuota = useDocSnapshot(
    atelierId && uid && role === 'fan' ? `${atelierId}/commentQuota/${uid}` : null,
    () => doc(db, 'ateliers', atelierId, 'commentQuota', uid),
    (data) => ({ day: data.day, count: data.count ?? 0 }),
  );

  // ミュート中のファン（アーティストのみ。ファンには見えない）
  const mutes = useQuerySnapshot(
    atelierId && role === 'artist' ? `${atelierId}/mutes` : null,
    () => query(collection(db, 'ateliers', atelierId, 'mutes'), orderBy('createdAt', 'desc')),
    (id, data) => ({ id, name: data.name ?? '', createdAt: toDate(data.createdAt) ?? new Date() }),
  );

  // アーティストが追加したNGワード（アーティストのみ。ファンには見えない）
  const ngWords = useDocSnapshot(
    atelierId && role === 'artist' ? `${atelierId}/moderation/ngWords` : null,
    () => doc(db, 'ateliers', atelierId, 'moderation', 'ngWords'),
    (data) => data.words ?? [],
  );

  // ガチャ：アーティストが「期限後にアーカイブへ入れる」で投稿したもの（期限が過ぎたものだけが引ける。画面側で絞る）
  const archivePosts = useQuerySnapshot(
    atelierId ? `${atelierId}/archivePosts` : null,
    () =>
      query(collection(db, 'ateliers', atelierId, 'posts'), where('isArchive', '==', true), limit(GACHA_POOL_LIMIT)),
    mapPost,
  );

  // ガチャで引いた投稿（ファンのみ。自分の分だけ読める）と、今日もう引いたか
  const gachaPulls = useQuerySnapshot(
    atelierId && uid && role === 'fan' ? `${atelierId}/gachaPulls/${uid}` : null,
    () => query(collection(db, 'ateliers', atelierId, 'gachaPulls'), where('uid', '==', uid)),
    (id, data) => ({
      id,
      postId: data.postId,
      count: data.count ?? 1,
      firstAt: toDate(data.firstAt) ?? new Date(),
      lastAt: toDate(data.lastAt) ?? new Date(),
    }),
  );
  const gachaQuota = useDocSnapshot(
    atelierId && uid && role === 'fan' ? `${atelierId}/gachaQuota/${uid}` : null,
    () => doc(db, 'ateliers', atelierId, 'gachaQuota', uid),
    (data) => ({ day: data.day }),
  );

  // 運営に通報したコメント（アーティストのみ。自分が通報した分だけ読める）
  const reports = useQuerySnapshot(
    atelierId && uid && role === 'artist' ? `reports/${uid}` : null,
    () => query(collection(db, 'reports'), where('reporterUid', '==', uid)),
    (id, data) => ({ id, commentId: data.commentId }),
  );

  return {
    atelier: atelier.data,
    artist: artist.data,
    items: items.data,
    members: members.data,
    posts: posts.data,
    // さらに古い投稿があるかもしれない（読み込んだ件数が上限に達している）
    hasMorePosts: posts.data.length >= postLimit,
    morePostsLoading: posts.loading && posts.data.length > 0,
    loadMorePosts: () => setPostLimit((n) => n + POST_PAGE),
    notices: notices.data,
    updates: updates.data,
    comments: comments.data,
    commentQuota: commentQuota.data,
    mutes: mutes.data,
    archivePosts: archivePosts.data,
    gachaPulls: gachaPulls.data,
    gachaQuota: gachaQuota.data,
    gachaLoading: archivePosts.loading || gachaPulls.loading || gachaQuota.loading,
    ngWords: ngWords.data ?? [],
    reportedCommentIds: reports.data.map((r) => r.commentId),
    loading: atelier.loading || artist.loading || items.loading,
    // お知らせの読み込み中（アーティストのお知らせには届いたコメントも混ざる）
    feedLoading: role === 'artist' ? notices.loading || comments.loading : updates.loading,
    // 閲覧権限がない（アトリエから外された等）
    denied: atelier.error,
    // 読み込めたが、アトリエのドキュメント自体が無い
    missing: Boolean(atelierId) && !atelier.loading && !atelier.error && !atelier.data,
  };
}
