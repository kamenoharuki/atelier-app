// アプリ全体で使う定数
//
// ===== 扱うデータの形（Firestore の構造は firestore.rules の冒頭を参照） =====
//
// ユーザー（users/{uid}）
//   { role: 'artist' | 'fan', name, avatar, atelierId（ファンが参加中のアトリエ。アーティストの uid）, lastSeenAt,
//     handle: 投稿の名前の横に出る @ユーザーネーム（未設定なら null。uid の先頭8文字を代わりに表示）,
//     bio: 自己紹介文（プロフィール画面に出る。未設定なら空） }
//
// ユーザーネームの持ち主（handles/{ユーザーネーム}）
//   { uid }  同じユーザーネームを2人が使えないようにするための台帳
//
// アバター
//   { type: 'preset', preset: 'person' など AVATAR_PRESETS の id } または { type: 'image', src: 画像のデータURL }
//
// アトリエ（ateliers/{アーティストの uid}）
//   { mood: 最新のひとこと, isOpen: 開放中かどうか, online: サイトを開いているか, lastActiveAt: 最後に「まだいる」と記録した時刻,
//     commentsOpen: 以前の「全体のコメント受付」（今は使わない。保存するときは常に true）,
//     commentLimit: ファン1人が1日に送れるコメントの回数（COMMENT_LIMIT_OPTIONS のどれか。無ければ COMMENT_LIMIT_DEFAULT） }
//
// TODO・悩み（ateliers/{id}/items）
//   { id, tag: 'TODO' | '悩み', text, done }（以前の分には、今は使わない giftCount が残っている）
//
// コメント（ateliers/{id}/comments）  送ったファンとアーティストだけが読める
//   { uid, name, role, postId, text, createdAt, reply: { text, createdAt }（アーティストの返信。1件につき1つ・無いこともある） }
//
// タイムラインの投稿（ateliers/{id}/posts）
//   投稿できるのはアーティストだけ（以前のファンの投稿は残っている場合がある）
//   ファンには、期限（7日）が過ぎた投稿は中身を出さず「期限が過ぎた投稿です」と表示する（期限後はガチャで引ける）
//   { id, uid, name, role, text, createdAt, reactions: { ユーザーのuid: ['❤️', '🔥', ...] },
//     image: 画像のデータURL（アーティストのみ・任意）,
//     decode: { goal: 解読に必要な人数 }（解読モードのときだけ。画像付きの投稿のみ）,
//     expiresAt: 作成から7日後（これを過ぎるとタイムラインに出なくなる）,
//     isArchive: 期限後にガチャへ入れる投稿か（アーティストが選ぶ。期限が過ぎるとファンがガチャで引ける）,
//     music: Spotify / Apple Music の URL（任意。投稿カードに埋め込みプレイヤーを出す）,
//     commentsOpen: false ならこの投稿にコメントできない（アーティストが投稿時に選ぶ。無ければ受け付ける） }
//
// コメント（ateliers/{id}/comments/{ファンのuid_日付_その日の何回目}）
//   アーティストの投稿へ、ファンが送る「アーティストへの手紙」。アーティストと書いた本人にしか見えない
//   { id, uid, name, role: 'fan', postId: どの投稿へのコメントか, text, createdAt }
//
// コメントの回数（ateliers/{id}/commentQuota/{ファンのuid}）
//   { day: 日本時間の日付（20261026 のような数字）, count: その日に送った回数（最大はアーティストが決めた commentLimit）,
//     lastAt: 最後に送った時刻（COMMENT_INTERVAL_SECONDS 秒以内の連続送信を止める） }
//
// ミュート（ateliers/{id}/mutes/{ファンのuid}）  アーティストにしか見えない
//   { name: ミュートしたときのファンの名前, createdAt }
//   このファンのコメントは、アーティストの画面（コメント一覧・お知らせ）に出なくなる。ファンには知らされない
//
// ガチャ（ファンが1日1回引く。出るのは isArchive で期限の過ぎたアーティストの投稿）
//   今日引いたか（ateliers/{id}/gachaQuota/{ファンのuid}）: { day: 最後に引いた日（日本時間・20261208 のような数字） }
//   コレクション（ateliers/{id}/gachaPulls/{ファンのuid_投稿id}）: { uid, postId, count: 引いた回数, firstAt, lastAt }
//
// アーティストが追加したNGワード（ateliers/{id}/moderation/ngWords）  アーティストにしか見えない
//   { words: 追加した言葉の一覧, pattern: words をまとめた正規表現（ルールが、送られたコメントと照らし合わせる） }
//
// 運営への通報（reports/{アトリエid_コメントid}）  アーティストが作る。読めるのは通報した本人だけ（運営は Firebase コンソールで見る）
//   { atelierId, reporterUid, commentId, postId, commentText, commentCreatedAt, authorUid, authorName, reportedAt }
//
// 通知
//   アーティスト向け（notices）: { kind: 'join' | 'post' / 'cheer'（旧仕様）, fromName, message, createdAt }
//     以前のギフトのお知らせ（kind: 'gift'）が残っていても表示しない
//   ファン向け（updates）     : { kind: 'status' | 'mood' | 'item' | 'done', text, createdAt }

/* ===== ロール ===== */

export const ROLE_LABEL = {
  artist: 'アーティスト',
  fan: 'ファン',
};

/* ===== アーティストの状態（ヘッダー右上などに表示） ===== */

// 色は styles/theme.css の --status-* で定義
export const PRESENCE = {
  online: { label: 'オンライン', color: 'var(--status-online)' },
  offline: { label: 'オフライン', color: 'var(--status-offline)' },
};

export const OPEN_STATE = {
  open: { label: '開放中', color: 'var(--status-open)' },
  closed: { label: '閉鎖中', color: 'var(--status-closed)' },
};

// オンラインの自動記録：アーティストがサイトを開いている間、この間隔で「まだいる」と記録する
export const PRESENCE_HEARTBEAT_MS = 60 * 1000;

/* ===== アバター ===== */

export const AVATAR_PRESETS = [
  { id: 'person', label: 'シルエット', gradient: 'linear-gradient(135deg, #35496f, #1f2b45)' },
  { id: 'palette', label: 'パレット', gradient: 'linear-gradient(135deg, #2f6fd8, #1a4aa3)' },
  { id: 'brush', label: 'ブラシ', gradient: 'linear-gradient(135deg, #3a8fd0, #1f5fa8)' },
  { id: 'star', label: 'スター', gradient: 'linear-gradient(135deg, #5b8fe8, #2c56b8)' },
  { id: 'moon', label: 'ムーン', gradient: 'linear-gradient(135deg, #2b4f8f, #172d5c)' },
  { id: 'heart', label: 'ハート', gradient: 'linear-gradient(135deg, #4a7fd4, #284a96)' },
];

export const DEFAULT_AVATAR = { type: 'preset', preset: 'person' };

/* ===== タイムラインのリアクション ===== */

// 選べる絵文字（firestore.rules の validReactions と同じ並び・文字にすること）
export const REACTIONS = ['❤️', '🔥', '👏', '👍'];

/* ===== 投稿の期限・解読モード ===== */

// 投稿がタイムラインに出ている日数（firestore.rules の expiresAt と合わせる）
export const POST_LIFETIME_DAYS = 7;

// 解読モードで設定できる必要人数の上限（firestore.rules と合わせる）
export const DECODE_GOAL_MAX = 1000;

/* ===== 文字数・桁数 ===== */

// タイムラインの投稿の最大文字数（firestore.rules と合わせる）
export const POST_MAX = 140;

// コメントの最大文字数（firestore.rules と合わせる）
export const COMMENT_MAX = 140;

// ファン1人が1日（日本時間）に送れるコメントの回数。アーティストが設定画面で選ぶ（firestore.rules と合わせる）
export const COMMENT_LIMIT_OPTIONS = [0, 1, 3, 5];
export const COMMENT_LIMIT_DEFAULT = 3;

// コメントを続けて送るときに空けなければならない秒数（連投対策。firestore.rules と合わせる）
export const COMMENT_INTERVAL_SECONDS = 30;

// アーティストが追加できるNGワードの数と、1語の最大文字数（firestore.rules と合わせる）
export const NG_WORD_MAX = 50;
export const NG_WORD_LENGTH = 20;

// 音楽URLの最大文字数（firestore.rules と合わせる）
export const MUSIC_URL_MAX = 300;

// @ユーザーネームに使える文字：半角英小文字・数字・_ を3〜15文字（firestore.rules の validHandle と合わせる）
export const HANDLE_PATTERN = /^[a-z0-9_]{3,15}$/;
export const HANDLE_MAX = 15;

// 自己紹介文の最大文字数
export const BIO_MAX = 160;

// 鍵番号の桁数（firestore.rules と合わせる）
export const KEY_LENGTH = 12;
