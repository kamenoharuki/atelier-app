// 投稿の詳細画面（X の投稿詳細のように、上に投稿・その下にコメント・画面の下にコメント入力欄）
//   コメントを送れるのは、アーティストの投稿に対するファンだけ（アーティストへの手紙）
//   右上のゴミ箱ボタンで投稿を削除できる（投稿した本人と、アーティスト）
//   アーティストは自分の投稿で、コメントの受付をチェックマークで切り替えられる
//   UnavailablePost: お知らせなどから開いた投稿が、期限切れ（ファン）や削除済みで見られないときの画面
import { useState } from 'react';
import { ArrowLeftIcon, TrashIcon } from '../common/icons';
import { CommentBox, CommentList } from './Comments';
import PostCard from './PostCard';
import './PostDetail.css';

export default function PostDetail({
  post,
  avatars,
  handles,
  myUid,
  isArtist,
  comments,
  focusCommentId,
  reportedCommentIds,
  commentStatus,
  onBack,
  onReact,
  onComment,
  onMuteComment,
  onReportComment,
  onReplyComment,
  onDelete,
  onToggleComments,
  onOpenProfile,
}) {
  const acceptsComments = post.role === 'artist';
  // アーティストが「コメントを受け付けない」で投稿したもの
  const commentsClosed = acceptsComments && !post.commentsOpen;
  // 受付を切り替えられるのは、アーティストが自分の投稿を見ているとき
  const canToggleComments = isArtist && acceptsComments && post.uid === myUid;
  const [toggling, setToggling] = useState(false);

  const toggleComments = async (open) => {
    setToggling(true);
    await onToggleComments(open);
    setToggling(false);
  };
  const canDelete = isArtist || post.uid === myUid;
  const [deleting, setDeleting] = useState(false);

  const remove = async () => {
    if (!window.confirm('この投稿を削除しますか？削除すると元に戻せません。')) return;
    setDeleting(true);
    // 成功したら詳細画面は閉じられるので、失敗したときだけボタンを戻す
    if (!(await onDelete())) setDeleting(false);
  };

  return (
    <div className="post-detail">
      <div className="post-detail__bar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="前の画面に戻る" title="戻る">
          <ArrowLeftIcon size={20} />
        </button>
        <h2 className="post-detail__title">投稿</h2>
        {canDelete && (
          <button
            type="button"
            className="icon-btn post-detail__delete"
            onClick={remove}
            disabled={deleting}
            aria-label="この投稿を削除する"
            title="削除"
          >
            <TrashIcon size={20} />
          </button>
        )}
      </div>

      <div className="post-detail__scroll">
        <PostCard
          post={post}
          avatar={avatars[post.uid]}
          handle={handles[post.uid]}
          myUid={myUid}
          expired={isArtist && post.expiresAt.getTime() <= Date.now()}
          detail
          onReact={onReact}
          onOpenProfile={() => onOpenProfile(post.uid)}
        />
        {canToggleComments && (
          <label className="check-option post-detail__comments-toggle">
            <input
              type="checkbox"
              checked={post.commentsOpen}
              disabled={toggling}
              onChange={(e) => toggleComments(e.target.checked)}
            />
            <span>
              コメントを受け付ける
              <small>
                {post.commentsOpen
                  ? 'ファンがこの投稿にコメントを送れます'
                  : 'この投稿にはコメントできません（届いたコメントは残ります）'}
              </small>
            </span>
          </label>
        )}
        {commentsClosed && !canToggleComments && (
          <p className="post-detail__note">この投稿はコメントを受け付けていません</p>
        )}
        {/* 受付を止めた投稿でも、届いた（送った）コメントは見られる */}
        {acceptsComments && (!commentsClosed || isArtist || comments.length > 0) && (
          <CommentList
            comments={comments}
            focusCommentId={focusCommentId}
            avatars={avatars}
            isArtist={isArtist}
            reportedCommentIds={reportedCommentIds}
            onMute={onMuteComment}
            onReport={onReportComment}
            onReply={onReplyComment}
            replier={{ name: post.name, avatar: avatars[post.uid] }}
            onOpenProfile={onOpenProfile}
          />
        )}
        {!acceptsComments && <p className="post-detail__note">コメントはアーティストの投稿にだけ送れます</p>}
      </div>

      {acceptsComments && !isArtist && (
        <CommentBox status={{ ...commentStatus, closed: commentsClosed }} onComment={onComment} />
      )}
    </div>
  );
}

// kind: 'expired' 期限が過ぎた投稿（ファン） / 'missing' 削除された投稿
export function UnavailablePost({ kind, onBack }) {
  return (
    <div className="post-detail">
      <div className="post-detail__bar">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="前の画面に戻る" title="戻る">
          <ArrowLeftIcon size={20} />
        </button>
        <h2 className="post-detail__title">投稿</h2>
      </div>
      <div className="post-detail__scroll">
        <p className="post-detail__unavailable" role="status">
          {kind === 'expired' ? '期限が過ぎた投稿です' : 'この投稿は削除されました'}
          <small>
            {kind === 'expired'
              ? '投稿は7日でタイムラインから消えます。アーカイブに入った投稿は、ガチャで出てくることがあります'
              : 'アーティストが投稿を削除したため、表示できません'}
          </small>
        </p>
      </div>
    </div>
  );
}
