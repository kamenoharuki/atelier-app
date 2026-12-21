// Firestore への書き込み処理をまとめたファイル
// データ構造とアクセス権は firestore.rules に書いてある。ここを変えたらルールも合わせて更新すること
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { KEY_LENGTH, POST_LIFETIME_DAYS, REACTIONS } from '../constants';
import { UserFacingError } from '../utils/errors';
import { BLOCKED_MESSAGE, buildNgPattern, checkComment } from '../utils/moderation';
import { todayJst } from '../utils/time';
import { db } from './config';

const userRef = (uid) => doc(db, 'users', uid);
const atelierRef = (atelierId) => doc(db, 'ateliers', atelierId);
const keyRef = (key) => doc(db, 'atelierKeys', key);
const handleRef = (handle) => doc(db, 'handles', handle);
const memberRef = (atelierId, uid) => doc(db, 'ateliers', atelierId, 'members', uid);
const newDocIn = (atelierId, name) => doc(collection(db, 'ateliers', atelierId, name));

export const isValidKey = (key) => new RegExp(`^[0-9]{${KEY_LENGTH}}$`).test(key);

export function generateKey() {
  const digits = crypto.getRandomValues(new Uint8Array(KEY_LENGTH));
  return Array.from(digits, (n) => String(n % 10)).join('');
}

/* ===== アカウント ===== */

// 初回ログイン時にプロフィールを作成する。アーティストはアトリエと鍵番号も同時に作る
export async function createUserProfile(uid, role, profile) {
  const batch = writeBatch(db);
  batch.set(userRef(uid), {
    role,
    name: profile.name,
    avatar: profile.avatar,
    atelierId: null,
    lastSeenAt: null,
    createdAt: serverTimestamp(),
  });
  if (role === 'artist') {
    batch.set(atelierRef(uid), { mood: '', isOpen: false, online: true, lastActiveAt: serverTimestamp() });
    batch.set(keyRef(generateKey()), { artistUid: uid, createdAt: serverTimestamp() });
  }
  await batch.commit();
}

// アーティストのアトリエ（と鍵番号）が無くなっていたら作り直す
// 既にある場合に上書きしないよう、サーバー上の有無をトランザクションで確かめてから作る
export async function restoreAtelier(uid) {
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(atelierRef(uid));
    if (snap.exists()) return;
    tx.set(atelierRef(uid), { mood: '', isOpen: false, online: true, lastActiveAt: serverTimestamp() });
  });
  if (!(await fetchMyKey(uid))) await changeKey(uid, null, generateKey());
}

// プロフィール（名前・アバター・@ユーザーネーム）を保存する
//   ユーザーネームを変えたときは、台帳（handles）の新しい名前を自分のものにし、古い名前を手放す
export async function saveProfile(uid, user, profile) {
  const handle = profile.handle || null;
  const batch = writeBatch(db);
  batch.update(userRef(uid), { name: profile.name, avatar: profile.avatar, handle, bio: profile.bio ?? '' });
  if (handle !== user.handle) {
    if (handle) {
      const owner = await getDoc(handleRef(handle));
      if (owner.exists() && owner.data().uid !== uid) {
        throw new UserFacingError('このユーザーネームは既に使われています');
      }
      batch.set(handleRef(handle), { uid });
    }
    if (user.handle) batch.delete(handleRef(user.handle));
  }
  await batch.commit();

  // メンバー一覧（タイムラインの表示に使う）の名前なども揃える（アトリエから外されている場合は無視）
  if (user.role === 'fan' && user.atelierId) {
    await updateDoc(memberRef(user.atelierId, uid), { name: profile.name, avatar: profile.avatar, handle }).catch(
      () => undefined,
    );
  }
}

export function markNoticesSeen(uid) {
  return updateDoc(userRef(uid), { lastSeenAt: serverTimestamp() });
}

/* ===== アーティストの操作 ===== */

// アトリエの開放 / 閉鎖を切り替え、ファンに通知する
export async function setAtelierOpen(atelierId, isOpen) {
  const batch = writeBatch(db);
  batch.update(atelierRef(atelierId), { isOpen });
  batch.set(newDocIn(atelierId, 'updates'), {
    kind: 'status',
    text: isOpen ? 'ルームを開放しました' : 'ルームを閉鎖しました',
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

// ファン1人が1日に送れるコメントの回数を保存する（commentsOpen は以前の「全体のおやすみ」。今は常に true で保存する）
//   ファンには通知しない（コメント欄の案内と残り回数が、すぐに切り替わる）
export function saveCommentSettings(atelierId, { commentsOpen, commentLimit }) {
  return updateDoc(atelierRef(atelierId), { commentsOpen, commentLimit });
}

// オンライン表示の自動更新（hooks/usePresence.js から呼ぶ）
export function updatePresence(atelierId, online) {
  return updateDoc(atelierRef(atelierId), { online, lastActiveAt: serverTimestamp() });
}

export async function addItem(atelierId, tag, text) {
  const batch = writeBatch(db);
  batch.set(newDocIn(atelierId, 'items'), { tag, text, giftCount: 0, done: false, createdAt: serverTimestamp() });
  batch.set(newDocIn(atelierId, 'updates'), {
    kind: 'item',
    text: `${tag === 'TODO' ? 'タスク' : '悩み'}「${text}」を追加しました`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function toggleDone(atelierId, item) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'ateliers', atelierId, 'items', item.id), { done: !item.done });
  if (!item.done) {
    batch.set(newDocIn(atelierId, 'updates'), {
      kind: 'done',
      text: `タスク「${item.text}」を完了しました`,
      createdAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function fetchMyKey(artistUid) {
  const snap = await getDocs(query(collection(db, 'atelierKeys'), where('artistUid', '==', artistUid)));
  return snap.docs[0]?.id ?? null;
}

export async function changeKey(artistUid, oldKey, newKey) {
  const batch = writeBatch(db);
  if (oldKey) batch.delete(keyRef(oldKey));
  batch.set(keyRef(newKey), { artistUid, createdAt: serverTimestamp() });
  await batch.commit();
}

/* ===== ファンの操作 ===== */

export class KeyNotFoundError extends Error {}

export async function joinAtelier(uid, user, key) {
  const keySnap = await getDoc(keyRef(key));
  if (!keySnap.exists()) throw new KeyNotFoundError();
  const atelierId = keySnap.data().artistUid;
  if (user.atelierId === atelierId) return;

  const batch = writeBatch(db);
  if (user.atelierId) batch.delete(memberRef(user.atelierId, uid));
  batch.set(memberRef(atelierId, uid), {
    key,
    name: user.name,
    avatar: user.avatar,
    handle: user.handle ?? null,
    giftCount: 0,
    reactionCount: 0,
    commentCount: 0,
    joinedAt: serverTimestamp(),
  });
  batch.update(userRef(uid), { atelierId });
  batch.set(newDocIn(atelierId, 'notices'), {
    kind: 'join',
    fromUid: uid,
    fromName: user.name,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function leaveAtelier(uid, atelierId) {
  const batch = writeBatch(db);
  batch.delete(memberRef(atelierId, uid));
  batch.update(userRef(uid), { atelierId: null });
  await batch.commit();
}

export async function sendGift(atelierId, uid, fromName, item) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'ateliers', atelierId, 'items', item.id), { giftCount: increment(1) });
  batch.update(memberRef(atelierId, uid), { giftCount: increment(1) });
  batch.set(newDocIn(atelierId, 'notices'), {
    kind: 'gift',
    fromUid: uid,
    fromName,
    itemText: item.text,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

/* ===== タイムライン ===== */

// 投稿する（アーティストのみ。ファンは投稿できない）。ファンには「ひとことを投稿しました」と通知する
//   options: music 音楽URL / image 画像のデータURL / decodeGoal 解読に必要な人数（解読モード） / isArchive /
//            commentsOpen この投稿へのコメントを受け付けるか
export async function createPost(atelierId, uid, user, text, options = {}) {
  const { music, image, decodeGoal, isArchive = false, commentsOpen = true } = options;
  const post = {
    uid,
    name: user.name,
    role: user.role,
    text,
    reactions: {},
    createdAt: serverTimestamp(),
    // 有効期限：作成から7日後（ルールでもこの値になっているか確かめる）
    expiresAt: Timestamp.fromMillis(Date.now() + POST_LIFETIME_DAYS * 24 * 60 * 60 * 1000),
    isArchive,
  };
  if (image) post.image = image;
  if (image && decodeGoal) post.decode = { goal: decodeGoal };
  if (music) post.music = music;
  // コメントを受け付けない投稿だけ印を付ける
  if (!commentsOpen) post.commentsOpen = false;

  const batch = writeBatch(db);
  const postRef = newDocIn(atelierId, 'posts');
  batch.set(postRef, post);
  const summary = text || (image ? (decodeGoal ? '解読モードの画像' : '画像') : '音楽');
  if (text) batch.update(atelierRef(atelierId), { mood: text });
  batch.set(newDocIn(atelierId, 'updates'), {
    kind: 'mood',
    text: text ? `ひとことを投稿しました：「${text}」` : `${summary}を投稿しました`,
    // お知らせを押すと、この投稿が開く
    postId: postRef.id,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

// アーティストの投稿にコメント（アーティストへの手紙）を送る。ファンのみ・1日 settings.commentLimit 回まで
//   settings: { commentsOpen: その投稿がコメントを受け付けているか, commentLimit: アーティストが決めた1日の回数 }
//   その日の回数（commentQuota）を1増やすのと同時に書き込む。コメントのIDは「uid_日付_何回目」で、
//   ルールがこのIDと回数を照らし合わせるので、上限を超えて送ることはできない
//   送る前に NGワード・URL・連投を自動でチェックし、引っかかったら送らない（utils/moderation.js）
//   previousTexts: 自分が今までに送ったコメントの本文（同じ内容の連投を止める）
export async function addComment(atelierId, postId, uid, user, text, settings, previousTexts = []) {
  // countComment: ランキング用のコメントの回数を +1 する（まだ今までの回数を数えていないときは数えない）
  const { commentsOpen, commentLimit, countComment = false } = settings;
  if (!commentsOpen) throw new UserFacingError('この投稿はコメントを受け付けていません');
  if (commentLimit === 0) throw new UserFacingError('現在アーティストはコメント受付を休止中です');
  const quotaRef = doc(db, 'ateliers', atelierId, 'commentQuota', uid);
  await runTransaction(db, async (tx) => {
    const day = todayJst();
    const quota = (await tx.get(quotaRef)).data();
    const count = quota?.day === day ? quota.count + 1 : 1;
    if (count > commentLimit) {
      throw new UserFacingError(`本日のコメント上限（${commentLimit}回）に達しました`);
    }
    const problem = checkComment(text, { previousTexts, lastSentAt: quota?.lastAt?.toDate() ?? null });
    if (problem) throw new UserFacingError(problem);
    tx.set(quotaRef, { day, count, lastAt: serverTimestamp() });
    if (countComment) tx.update(memberRef(atelierId, uid), { commentCount: increment(1) });
    tx.set(doc(db, 'ateliers', atelierId, 'comments', `${uid}_${day}_${count}`), {
      uid,
      name: user.name,
      role: user.role,
      postId,
      text,
      createdAt: serverTimestamp(),
    });
  }).catch((error) => {
    // ここまでの確認を通っても拒否されたのは、アーティストが追加したNGワード（ルールで照らし合わせる）に当たったとき
    if (error.code === 'permission-denied') throw new UserFacingError(BLOCKED_MESSAGE);
    throw error;
  });
}

/* ===== 悪質なコメントへの対応（アーティストのみ） ===== */

// ファンをミュートする：そのファンのコメントがアーティストの画面に出なくなる（ファンには知らされない）
export function muteFan(atelierId, fanUid, fanName) {
  return setDoc(doc(db, 'ateliers', atelierId, 'mutes', fanUid), { name: fanName, createdAt: serverTimestamp() });
}

export function unmuteFan(atelierId, fanUid) {
  return deleteDoc(doc(db, 'ateliers', atelierId, 'mutes', fanUid));
}

// アーティストが追加したNGワードを保存する（ルールで使う正規表現も一緒に作る）
export function saveNgWords(atelierId, words) {
  return setDoc(doc(db, 'ateliers', atelierId, 'moderation', 'ngWords'), { words, pattern: buildNgPattern(words) });
}

// コメントを運営に通報する。コメントの内容・送信日時・送信者は、届いたコメントそのものから写す
//   （ルールでもコメントと一致するか確かめるので、内容を書き換えた通報はできない）。1つのコメントにつき1回まで
export async function reportComment(atelierId, reporterUid, commentId) {
  const commentRef = doc(db, 'ateliers', atelierId, 'comments', commentId);
  await runTransaction(db, async (tx) => {
    const comment = (await tx.get(commentRef)).data();
    if (!comment) throw new UserFacingError('このコメントは見つかりませんでした');
    tx.set(doc(db, 'reports', `${atelierId}_${commentId}`), {
      atelierId,
      reporterUid,
      commentId,
      postId: comment.postId,
      commentText: comment.text,
      commentCreatedAt: comment.createdAt,
      authorUid: comment.uid,
      authorName: comment.name,
      reportedAt: serverTimestamp(),
    });
  });
}

/* ===== ガチャ（ファンのみ・1日1回） ===== */

// ガチャを引く。期限が過ぎたアーカイブの投稿（pool）から1つを選び、コレクションに入れる
//   まだ持っていない投稿があれば、その中から選ぶ（全部そろったら、持っている投稿からもう一度出る）
//   今日引いた印（gachaQuota）と、引いた記録（gachaPulls/{uid_投稿id}）を同時に書き込む
//   ルールでも「今日まだ引いていない」「本当にガチャに入る投稿か」を確かめる
//   戻り値: { postId, isNew: 初めて引いた投稿か }
export async function drawGacha(atelierId, uid, pool, ownedPostIds) {
  if (pool.length === 0) throw new UserFacingError('まだガチャに入っている投稿はありません');
  const owned = new Set(ownedPostIds);
  const fresh = pool.filter((post) => !owned.has(post.id));
  const candidates = fresh.length > 0 ? fresh : pool;
  const post = candidates[Math.floor(Math.random() * candidates.length)];

  const quotaRef = doc(db, 'ateliers', atelierId, 'gachaQuota', uid);
  const pullRef = doc(db, 'ateliers', atelierId, 'gachaPulls', `${uid}_${post.id}`);
  return runTransaction(db, async (tx) => {
    const day = todayJst();
    const quota = (await tx.get(quotaRef)).data();
    if (quota?.day === day) throw new UserFacingError('今日はもうガチャを引きました。また明日引けます');
    const pull = await tx.get(pullRef);
    const count = pull.exists() ? (pull.data().count ?? 1) + 1 : 1;
    tx.set(quotaRef, { day });
    if (pull.exists()) {
      tx.update(pullRef, { count, lastAt: serverTimestamp() });
    } else {
      tx.set(pullRef, { uid, postId: post.id, count, firstAt: serverTimestamp(), lastAt: serverTimestamp() });
    }
    return { postId: post.id, isNew: !pull.exists(), count };
  });
}

// アーティストが、自分の投稿のコメントの受付を切り替える（投稿したあとでも変えられる）
export function setPostCommentsOpen(atelierId, postId, commentsOpen) {
  return updateDoc(doc(db, 'ateliers', atelierId, 'posts', postId), { commentsOpen });
}

// 投稿を削除する（投稿した本人と、アトリエのアーティストができる）
//   その投稿に届いたコメントは消さずに残す（アーティストへの手紙なので、お知らせには残る）
export function deletePost(atelierId, postId) {
  return deleteDoc(doc(db, 'ateliers', atelierId, 'posts', postId));
}

// 投稿へのリアクションを付ける / 外す（自分の分だけ書き換える）
//   mine: いま自分が付けている絵文字の一覧
// myCount: ファンのとき、自分のリアクションの回数（ランキング用。付けたら +1、外したら -1 する）
//          null のときは数えない（アーティスト、またはまだ今までの回数を数えていないとき）
export function toggleReaction(atelierId, postId, uid, emoji, mine, myCount = null) {
  // 以前の選択肢（🎨 💎 など）が残っているとルールで拒否されるので、いまの選択肢だけにしてから書き込む
  const current = mine.filter((e) => REACTIONS.includes(e));
  const adding = !current.includes(emoji);
  const next = adding ? [...current, emoji] : current.filter((e) => e !== emoji);
  const batch = writeBatch(db);
  batch.update(doc(db, 'ateliers', atelierId, 'posts', postId), {
    [`reactions.${uid}`]: next.length > 0 ? next : deleteField(),
  });
  if (myCount !== null && (adding || myCount > 0)) {
    batch.update(memberRef(atelierId, uid), { reactionCount: increment(adding ? 1 : -1) });
  }
  return batch.commit();
}

// ランキングの回数（リアクション・コメント）がまだ無いメンバーに、今までの実際の回数を入れる
//   以前からのメンバーは回数を持っていないので、投稿のリアクションとコメントを数えて入れる（1回だけ）
//   アーティスト: 全員分（コメントを全部読める） / ファン: 自分の分だけ（自分のコメントだけ読める）
export async function fillActivityCounts(atelierId, uids, asArtist) {
  if (uids.length === 0) return;
  const posts = await getDocs(collection(db, 'ateliers', atelierId, 'posts'));
  const comments = await getDocs(
    asArtist
      ? collection(db, 'ateliers', atelierId, 'comments')
      : query(collection(db, 'ateliers', atelierId, 'comments'), where('uid', '==', uids[0])),
  );
  for (const uid of uids) {
    const reactionCount = posts.docs.reduce(
      (n, p) => n + (p.data().reactions?.[uid] ?? []).filter((e) => REACTIONS.includes(e)).length,
      0,
    );
    const commentCount = comments.docs.filter((c) => c.data().uid === uid).length;
    // 数えているあいだに、ほかの端末が先に入れていたら何もしない
    await runTransaction(db, async (tx) => {
      const member = await tx.get(memberRef(atelierId, uid));
      if (!member.exists()) return;
      const fill = {};
      if (member.data().reactionCount === undefined) fill.reactionCount = reactionCount;
      if (member.data().commentCount === undefined) fill.commentCount = commentCount;
      if (Object.keys(fill).length > 0) tx.update(member.ref, fill);
    });
  }
}
