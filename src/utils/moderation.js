// コメントを送る前の自動チェック（NGワード・URL・連投／スパム）
//   引っかかったら、送らずに理由（ファンに見せる文）を返す。問題なければ null
import { COMMENT_INTERVAL_SECONDS } from '../constants';
import { NG_WORDS } from '../ngWords';

// ファンに見せるメッセージ（どの言葉に引っかかったかは教えない）
export const BLOCKED_MESSAGE = '不適切な表現または連続送信のため送信できませんでした';

// 比べる前に表記を揃える：全角/半角・大文字/小文字・カタカナ→ひらがな・空白や記号を取り除く
export function normalizeForCheck(text) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[\s\p{P}\p{S}]/gu, '');
}

const NORMALIZED_NG_WORDS = NG_WORDS.map(normalizeForCheck);

// URL（http:// や www. 、「〇〇.com」のような書き方）
const URL_PATTERN = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|jp|io|xyz|me|ly|co|info|biz|link|top|site|app)\b)/i;

// 同じ文字の繰り返し（「ああああああああああ」など）
const REPEAT_PATTERN = /(.)\1{9,}/u;

// text: 送ろうとしている文 / previousTexts: 自分が今までに送ったコメントの本文 / lastSentAt: 前回送った時刻（Date か null）
export function checkComment(text, { previousTexts = [], lastSentAt = null, now = Date.now() } = {}) {
  const normalized = normalizeForCheck(text);
  if (NORMALIZED_NG_WORDS.some((word) => word && normalized.includes(word))) return BLOCKED_MESSAGE;
  if (URL_PATTERN.test(text.normalize('NFKC'))) return BLOCKED_MESSAGE;
  if (REPEAT_PATTERN.test(text.replace(/\s/g, ''))) return BLOCKED_MESSAGE;
  // 前と同じ内容の連投
  if (previousTexts.some((prev) => normalizeForCheck(prev) === normalized)) return BLOCKED_MESSAGE;
  // 短い間隔での連続送信（ルールでも同じ間隔を確かめる）
  if (lastSentAt && now - lastSentAt.getTime() < COMMENT_INTERVAL_SECONDS * 1000) return BLOCKED_MESSAGE;
  return null;
}
