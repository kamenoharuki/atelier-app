// ミュート中のファンの一覧（アーティストのみ）。「解除」を押すと、そのファンのコメントがまた表示される
//   ミュートしているファンがいないときは表示しない。名前を押すと、そのファンのプロフィールが開く
import { useState } from 'react';
import { errorMessage } from '../../utils/errors';

export default function MutedFansCard({ mutes, onUnmute, onOpenProfile }) {
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');

  if (mutes.length === 0) return null;

  const unmute = async (mute) => {
    if (
      !window.confirm(
        `${mute.name}さんのミュートを解除しますか？\nこれまでのコメントも、また表示されるようになります。`,
      )
    )
      return;
    setBusyId(mute.id);
    setError('');
    try {
      await onUnmute(mute.id);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="settings-card glass">
      <h2 className="settings-card__title">ミュート中のファン</h2>
      <p className="settings-card__description">
        このファンのコメントは、あなたの画面とお知らせに表示されません（相手には知らされません）。
      </p>
      {mutes.map((mute) => (
        <div key={mute.id} className="settings-row">
          <button type="button" className="profile-link" onClick={() => onOpenProfile(mute.id)}>
            {mute.name}さん
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => unmute(mute)}
            disabled={busyId === mute.id}
          >
            解除
          </button>
        </div>
      ))}
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
