// アーティストが、コメントで送らせたくない言葉（NGワード）を追加・削除する設定
//   基本のNGワード（暴言など。src/ngWords.js）は最初から止まる。ここではそれ以外を追加できる
//   追加した言葉はファンには見えない。当たったコメントは送れず、ファンには「不適切な表現…」とだけ出る
import { useState } from 'react';
import { NG_WORD_LENGTH, NG_WORD_MAX } from '../../constants';
import { errorMessage } from '../../utils/errors';
import { CloseIcon } from '../common/icons';
import './NgWordsCard.css';

export default function NgWordsCard({ words, onSave }) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null); // { type: 'saved' | 'error', text }

  const word = draft.trim();

  const save = async (next, savedText) => {
    setBusy(true);
    setStatus(null);
    try {
      await onSave(next);
      setStatus({ type: 'saved', text: savedText });
      return true;
    } catch (err) {
      setStatus({ type: 'error', text: errorMessage(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e) => {
    e.preventDefault();
    if (!word || busy) return;
    const same = (w) => w.normalize('NFKC').toLowerCase() === word.normalize('NFKC').toLowerCase();
    if (words.some(same)) {
      setStatus({ type: 'error', text: 'その言葉はもう追加されています' });
      return;
    }
    if (words.length >= NG_WORD_MAX) {
      setStatus({ type: 'error', text: `NGワードは${NG_WORD_MAX}個まで追加できます` });
      return;
    }
    if (await save([...words, word], `「${word}」を追加しました`)) setDraft('');
  };

  const remove = (target) =>
    save(
      words.filter((w) => w !== target),
      `「${target}」を削除しました`,
    );

  return (
    <section className="settings-card glass">
      <h2 className="settings-card__title">NGワード</h2>
      <p className="settings-card__description">
        ここに追加した言葉を含むコメントは、ファンが送れなくなります。暴言などの基本的な言葉は、最初から止まります。追加した言葉はファンには見えません。
      </p>

      <form className="ng-words__form" onSubmit={add}>
        <input
          className="input"
          value={draft}
          maxLength={NG_WORD_LENGTH}
          placeholder="追加する言葉"
          aria-label="追加するNGワード"
          onChange={(e) => {
            setDraft(e.target.value);
            setStatus(null);
          }}
        />
        <button type="submit" className="btn btn--primary" disabled={!word || busy}>
          追加
        </button>
      </form>
      <p className="ng-words__hint">
        ひらがな・カタカナ、大文字・小文字の違いは区別しません（{words.length} / {NG_WORD_MAX}個）
      </p>

      {words.length > 0 ? (
        <ul className="ng-words__list" aria-label="追加したNGワード">
          {words.map((w) => (
            <li key={w} className="ng-words__item">
              <span>{w}</span>
              <button
                type="button"
                className="ng-words__remove"
                onClick={() => remove(w)}
                disabled={busy}
                aria-label={`「${w}」を削除`}
              >
                <CloseIcon size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ng-words__empty">まだ追加した言葉はありません</p>
      )}

      {status && (
        <p
          className={status.type === 'saved' ? 'ng-words__saved' : 'field__error'}
          role={status.type === 'saved' ? 'status' : 'alert'}
        >
          {status.text}
        </p>
      )}
    </section>
  );
}
