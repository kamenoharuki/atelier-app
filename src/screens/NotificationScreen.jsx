// 通知画面（お知らせ一覧と、応援ランキング）
//   応援ランキング：今までに付けたリアクションと送ったコメントの合計回数が多い順
//   投稿に関するお知らせ（アーティスト：コメント / ファン：投稿しました）は、押すとその投稿の詳細画面が開く
//   コメントのお知らせは、詳細画面でそのコメントまでスクロールして目立たせる
//   ランキングのファン（アーティストのみ）は、押すとそのファンのプロフィールが開く
//   アーティストは、お知らせを種類（すべて / コメント / 参加）で絞り込める
import { useState } from 'react';
import { formatRelative } from '../utils/time';
import './NotificationScreen.css';

// お知らせに出す最大件数（絞り込んだあとの件数）
const FEED_LIMIT = 100;

// アーティストのお知らせの絞り込み（'other' は以前の仕様のお知らせ。あるときだけ出す）
const NOTICE_FILTERS = [
  ['all', 'すべて'],
  ['comment', 'コメント'],
  ['join', '参加'],
  ['other', 'その他'],
];

// filter / onFilterChange: 絞り込み（投稿を開いて戻ってきても残るように、AtelierApp で覚えておく）
export default function NotificationScreen({
  role,
  notices: allNotices,
  ranking,
  filter,
  onFilterChange,
  onOpenPost,
  onOpenProfile,
}) {
  const [subTab, setSubTab] = useState('お知らせ');
  const isArtist = role === 'artist';
  const countOf = (kind) => allNotices.filter((n) => n.kind === kind).length;
  const filters = NOTICE_FILTERS.filter(([key]) => key !== 'other' || countOf('other') > 0);
  const notices = (isArtist && filter !== 'all' ? allNotices.filter((n) => n.kind === filter) : allNotices).slice(
    0,
    FEED_LIMIT,
  );
  const emptyText = {
    all: 'まだお知らせはありません。',
    comment: 'まだコメントは届いていません。',
    join: 'まだ参加したファンはいません。',
    other: 'その他のお知らせはありません。',
  };

  return (
    <div className="notification-screen">
      <div className="segmented glass" role="tablist">
        {['お知らせ', 'ランキング'].map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={subTab === tab}
            className={`segmented__item ${subTab === tab ? 'is-active' : ''}`}
            onClick={() => setSubTab(tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      {isArtist && subTab === 'お知らせ' && (
        <div className="notice-filter" role="tablist" aria-label="お知らせの種類">
          {filters.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={filter === key}
              className={`notice-filter__chip ${filter === key ? 'is-active' : ''}`}
              onClick={() => onFilterChange(key)}
            >
              {label}
              <span className="notice-filter__count">{key === 'all' ? allNotices.length : countOf(key)}</span>
            </button>
          ))}
        </div>
      )}

      {subTab === 'ランキング' && (
        <p className="notification-screen__caption">
          {role === 'artist'
            ? 'あなたを応援してくれているファンのランキングです（今までのリアクションとコメントの合計回数）。'
            : 'このルームの応援ランキングです（今までのリアクションとコメントの合計回数）。'}
        </p>
      )}

      <div className="notification-screen__list">
        {(subTab === 'お知らせ' ? notices : ranking).length === 0 && (
          <p className="notification-screen__caption">
            {subTab === 'お知らせ' ? emptyText[isArtist ? filter : 'all'] : 'まだ応援してくれたファンはいません。'}
          </p>
        )}
        {subTab === 'お知らせ'
          ? notices.map((notice) => {
              const body = (
                <>
                  <span className="notice-row__dot" aria-hidden="true" />
                  <div className="notice-row__body">
                    <p>{notice.text}</p>
                    <span className="notice-row__time">{formatRelative(notice.createdAt)}</span>
                  </div>
                </>
              );
              return notice.postId ? (
                <button
                  key={notice.id}
                  type="button"
                  className="notice-row notice-row--link glass"
                  onClick={() => onOpenPost(notice.postId, notice.commentId)}
                >
                  {body}
                </button>
              ) : (
                <div key={notice.id} className="notice-row glass">
                  {body}
                </div>
              );
            })
          : ranking.map((entry, i) => {
              const className = `rank-row glass ${i < 3 ? `is-top-${i + 1}` : ''} ${entry.isMe ? 'is-me' : ''}`;
              const body = (
                <>
                  <span className="rank-row__index">{i + 1}</span>
                  <span className="rank-row__name">
                    {entry.name}さん
                    {entry.isMe && <span className="rank-row__me">あなた</span>}
                  </span>
                  <span className="rank-row__count">{entry.count}回</span>
                </>
              );
              return role === 'artist' ? (
                <button
                  key={entry.id}
                  type="button"
                  className={`${className} rank-row--link`}
                  onClick={() => onOpenProfile(entry.id)}
                  aria-label={`${entry.name}さんのプロフィールを見る（${i + 1}位・${entry.count}回）`}
                >
                  {body}
                </button>
              ) : (
                <div key={entry.id} className={className}>
                  {body}
                </div>
              );
            })}
      </div>
    </div>
  );
}
