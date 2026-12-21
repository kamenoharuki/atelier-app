// ログイン後のメイン画面。アトリエのデータを購読し、タブの切り替えと各操作をまとめる
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { signOut, updatePassword, updateProfile } from 'firebase/auth';
import AppHeader from './components/layout/AppHeader';
import TabBar from './components/layout/TabBar';
import ProfileModal from './components/common/ProfileModal';
import ComposeButton from './components/home/ComposeButton';
import Toaster from './components/common/Toaster';
import GachaScreen from './screens/GachaScreen';
import HomeScreen from './screens/HomeScreen';
import NoAtelierScreen from './screens/NoAtelierScreen';
import NotificationScreen from './screens/NotificationScreen';
import ProfileScreen from './screens/ProfileScreen';
import SettingsScreen from './screens/SettingsScreen';
import { COMMENT_LIMIT_DEFAULT } from './constants';
import { useAtelier, usePost } from './hooks/useAtelier';
import { usePostDetail } from './hooks/usePostDetail';
import { usePresence } from './hooks/usePresence';
import { useToasts } from './hooks/useToasts';
import * as api from './firebase/database';
import { auth } from './firebase/config';
import { errorMessage } from './utils/errors';
import { todayJst } from './utils/time';

// アーティストに届く通知の文面
const artistNoticeText = (notice) => {
  switch (notice.kind) {
    case 'cheer':
      return `${notice.fromName}さんから応援メッセージ：「${notice.message}」`;
    case 'post':
      return `${notice.fromName}さんがタイムラインに投稿しました：「${notice.message}」`;
    case 'join':
      return `${notice.fromName}さんがルームに参加しました`;
  }
};

// ファンからのコメントのお知らせの文面（どの投稿へのコメントか分かるように、投稿の冒頭も付ける）
const commentNoticeText = (comment, postText) => {
  const about = postText ? `「${postText.length > 20 ? postText.slice(0, 20) + '…' : postText}」に` : '';
  return `${comment.name}さんから${about}コメント：「${comment.text}」`;
};

export default function AtelierApp({ authUser, user }) {
  const uid = authUser.uid;
  const role = user.role;
  const atelierId = role === 'artist' ? uid : user.atelierId;

  const {
    atelier,
    artist,
    items,
    members,
    posts,
    hasMorePosts,
    morePostsLoading,
    loadMorePosts,
    notices,
    updates,
    comments,
    commentQuota,
    mutes,
    archivePosts,
    gachaPulls,
    gachaQuota,
    gachaLoading,
    ngWords,
    reportedCommentIds,
    loading,
    feedLoading,
    denied,
    missing,
  } = useAtelier(atelierId, role, uid);
  const [tab, setTab] = useState('home');
  // コメントのお知らせから開いたとき、詳細画面でそのコメントまでスクロールして目立たせる：{ postId, commentId }
  const [focusComment, setFocusComment] = useState(null);
  // お知らせの絞り込み（アーティストのみ。'all' / 'comment' / 'join' / 'other'）
  const [noticeFilter, setNoticeFilter] = useState('all');
  // プロフィール編集を開いているか（開くときに、最初に入力する欄 'name' / 'handle' を入れる）
  const [profileFocus, setProfileFocus] = useState(null);
  const { toasts, push, dismiss } = useToasts();
  const contentRef = useRef(null);
  // 投稿の詳細画面と、投稿者のプロフィール画面（重ねて開ける）
  const { openPostId, openProfileUid, hasOpenView, justOpened, openPost, openProfile, closeView, closeAll } =
    usePostDetail(contentRef, setTab);
  // 投稿を閉じたら、目立たせるコメントも忘れる（あとでホームから開いたときは光らせない）
  //   （前回開いていた投稿と比べて、閉じたと分かったときに消す）
  const [lastOpenPostId, setLastOpenPostId] = useState(openPostId);
  if (lastOpenPostId !== openPostId) {
    setLastOpenPostId(openPostId);
    if (!openPostId && focusComment) setFocusComment(null);
  }

  const isOpen = Boolean(atelier?.isOpen);
  // アーティスト本人は、見ている時点でオンライン
  usePresence(role === 'artist' ? uid : null);

  // アーティストのアトリエが消えていたら作り直す（無いままだと開放の切り替えなどが権限エラーになる）
  useEffect(() => {
    if (role === 'artist' && missing) api.restoreAtelier(uid).catch(() => undefined);
  }, [role, missing, uid]);

  // プロフィールの名前を、ログイン情報（Firebase Authentication）の表示名にも写しておく
  //   パスワード再設定メールの「〇〇 様」（テンプレートの %DISPLAY_NAME%）に使われる
  useEffect(() => {
    if (user.name && authUser.displayName !== user.name) {
      updateProfile(authUser, { displayName: user.name }).catch(() => undefined);
    }
  }, [authUser, user.name]);
  const artistName = artist?.name ?? '';
  const hasAtelier = Boolean(atelierId) && !denied;

  // 詳細画面で開いている投稿（期限切れなどで見つからなければタイムラインに戻る）
  //   読み込み済みの一覧に無い投稿（古い投稿・お知らせから開いた投稿）は、1件だけ読みに行く
  const loadedPost = openPostId ? (posts.find((p) => p.id === openPostId) ?? null) : null;
  const fetchedPost = usePost(atelierId, openPostId && !loadedPost ? openPostId : null);
  const openedPost = loadedPost ?? fetchedPost.data ?? null;
  // 開けない投稿：'missing' 削除された / 'expired' 期限が過ぎた（ファンには中身を見せない）
  const unavailablePost = !openPostId
    ? null
    : !openedPost
      ? fetchedPost.loading
        ? null
        : 'missing'
      : role === 'fan' && openedPost.expiresAt.getTime() <= Date.now()
        ? 'expired'
        : null;
  const detailOpen = tab === 'home' && hasAtelier && !loading && Boolean(openedPost || unavailablePost);
  // プロフィールは、どのタブからでも開ける（ホームの投稿、通知のランキング、設定のミュート中のファン）
  const profileOpen = hasAtelier && !loading && Boolean(openProfileUid);

  // 1日のコメント回数（アーティストが設定画面で決める。ファンの画面にもリアルタイムで反映される）
  //   投稿ごとにコメントを受け付けるかどうかは、各投稿の commentsOpen（アーティストが投稿時に選ぶ）
  const commentLimit = atelier?.commentLimit ?? COMMENT_LIMIT_DEFAULT;
  // ファンのコメントの状況：受付休止中か・1日の上限・今日あと何回送れるか（ヘッダーのライフと詳細画面に表示）
  const usedToday = commentQuota?.day === todayJst() ? commentQuota.count : 0;
  const commentStatus =
    role === 'fan' && hasAtelier
      ? { paused: commentLimit === 0, limit: commentLimit, remaining: Math.max(commentLimit - usedToday, 0) }
      : null;

  // ミュートしたファンのコメントは、アーティストの画面（コメント一覧・お知らせ）に出さない
  const visibleComments = useMemo(() => {
    const muted = new Set(mutes.map((m) => m.id));
    return muted.size > 0 ? comments.filter((c) => !muted.has(c.uid)) : comments;
  }, [comments, mutes]);

  // 投稿ごとのコメントの数（プロフィール画面の投稿に出す）
  const commentCounts = useMemo(() => {
    const counts = {};
    visibleComments.forEach((c) => (counts[c.postId] = (counts[c.postId] ?? 0) + 1));
    return counts;
  }, [visibleComments]);

  const changeTab = (next) => {
    if (hasOpenView) closeAll();
    setTab(next);
  };

  // アーティストにはファンからの反応（参加・コメント）、ファンにはアーティストの更新を通知する
  const feed = useMemo(() => {
    if (role !== 'artist') {
      // 投稿のお知らせは、押すとその投稿が開く（以前のお知らせには投稿の情報が無いので、本文が同じ投稿を探す）
      const postIdOf = (u) => {
        if (u.postId) return u.postId;
        const quoted = u.kind === 'mood' && u.text.match(/^ひとことを投稿しました：「([\s\S]*)」$/);
        return quoted ? (posts.find((p) => p.role === 'artist' && p.text === quoted[1])?.id ?? null) : null;
      };
      // アーティストが自分のコメントに返信したら、お知らせに出す（押すと、そのコメントのところが開く）
      const replyNotices = comments
        .filter((c) => c.reply)
        .map((c) => ({
          id: `reply-${c.id}`,
          text: `${artistName}さんがあなたのコメントに返信しました：「${c.reply.text}」`,
          createdAt: c.reply.createdAt,
          postId: c.postId,
          commentId: c.id,
        }));
      return [
        ...updates.map((u) => ({
          id: u.id,
          text: `${artistName}さんが${u.text}`,
          createdAt: u.createdAt,
          postId: postIdOf(u),
        })),
        ...replyNotices,
      ].sort((a, b) => b.createdAt - a.createdAt);
    }
    // コメント（アーティストへの手紙）は通知用のデータを別に作らず、届いたコメントをそのままお知らせに混ぜる
    const postTexts = Object.fromEntries(posts.map((p) => [p.id, p.text]));
    const commentNotices = visibleComments.map((c) => ({
      id: `comment-${c.id}`,
      text: commentNoticeText(c, postTexts[c.postId]),
      createdAt: c.createdAt,
      postId: c.postId,
      commentId: c.id,
      kind: 'comment',
    }));
    // 以前のギフトのお知らせ（今はギフトの機能が無い）は出さない
    const shown = notices.filter((n) => n.kind !== 'gift');
    //   kind: お知らせ画面の絞り込み用（'comment' コメント / 'join' 参加 / 'other' 以前の仕様のお知らせ）
    //   件数は、お知らせ画面（NotificationScreen）で絞り込んだあとに上限までにする
    return [
      ...shown.map((n) => ({
        id: n.id,
        text: artistNoticeText(n),
        createdAt: n.createdAt,
        kind: n.kind === 'join' ? 'join' : 'other',
      })),
      ...commentNotices,
    ].sort((a, b) => b.createdAt - a.createdAt);
  }, [role, notices, updates, comments, visibleComments, posts, artistName]);

  // 画面を開いた後に届いた通知をトーストで知らせる
  const knownIds = useRef(null);
  useEffect(() => {
    if (!atelierId || feedLoading) return;
    if (knownIds.current?.atelierId !== atelierId) {
      knownIds.current = { atelierId, ids: new Set(feed.map((n) => n.id)) };
      return;
    }
    const known = knownIds.current.ids;
    const fresh = feed.filter((n) => !known.has(n.id));
    fresh.forEach((n) => known.add(n.id));
    fresh.reverse().forEach((n) => push(n.text));
  }, [atelierId, feed, feedLoading, push]);

  const lastSeen = user.lastSeenAt?.getTime() ?? 0;
  const unread = feed.filter((n) => n.createdAt.getTime() > lastSeen).length;

  useEffect(() => {
    if (tab === 'notification' && unread > 0) api.markNoticesSeen(uid).catch(() => undefined);
  }, [tab, unread, uid]);

  const run = useCallback(
    (action) => {
      action.catch((e) => push(errorMessage(e), 'error'));
    },
    [push],
  );

  // run と同じだが、成功したかどうか（true / false）を返す
  const tryRun = (action) =>
    action.then(
      () => true,
      (e) => {
        push(errorMessage(e), 'error');
        return false;
      },
    );

  const closeProfile = useCallback(() => setProfileFocus(null), []);
  // 以前からのメンバーは、ランキングの回数をまだ持っていないので、今までの実際の回数を数えて入れる（1回だけ）
  //   アーティストは全員分、ファンは自分の分
  const fillingCounts = useRef(false);
  const uncounted = members
    .filter((m) => (role === 'artist' || m.id === uid) && (m.reactionCount === null || m.commentCount === null))
    .map((m) => m.id)
    .join(',');
  useEffect(() => {
    if (!atelierId || !uncounted || fillingCounts.current) return;
    fillingCounts.current = true;
    api
      .fillActivityCounts(atelierId, uncounted.split(','), role === 'artist')
      .catch(() => undefined)
      .finally(() => (fillingCounts.current = false));
  }, [atelierId, uncounted, role]);

  const loadKey = useCallback(() => api.fetchMyKey(uid), [uid]);

  const logout = async () => {
    if (!window.confirm('ログアウトしますか？')) return;
    setProfileFocus(null);
    // ログアウト後は書き込めないので、先にオフラインを記録する
    if (role === 'artist') await api.updatePresence(uid, false).catch(() => undefined);
    signOut(auth);
  };

  const saveProfile = async (next) => {
    await api.saveProfile(uid, user, next);
    setProfileFocus(null);
  };

  const join = async (key) => {
    await api.joinAtelier(uid, user, key);
    setTab('home');
  };

  const findItem = (id) => items.find((item) => item.id === id);

  // 投稿者のアバター（メンバー一覧に載らない分は既定のアバターになる）
  const avatars = useMemo(() => {
    const map = {};
    members.forEach((m) => (map[m.id] = m.avatar));
    if (atelierId && artist) map[atelierId] = artist.avatar;
    map[uid] = user.avatar;
    return map;
  }, [members, atelierId, artist, uid, user.avatar]);

  // 投稿者の @ユーザーネーム（未設定の人は載らず、uid の先頭8文字が表示される）
  const handles = useMemo(() => {
    const map = {};
    members.forEach((m) => m.handle && (map[m.id] = m.handle));
    if (atelierId && artist?.handle) map[atelierId] = artist.handle;
    if (user.handle) map[uid] = user.handle;
    return map;
  }, [members, atelierId, artist, uid, user.handle]);

  // 応援ランキング：今までに付けたリアクションと送ったコメントの合計が多い順
  const ranking = members
    .map((m) => ({
      id: m.id,
      name: m.name,
      reactions: m.reactionCount ?? 0,
      comments: m.commentCount ?? 0,
      count: (m.reactionCount ?? 0) + (m.commentCount ?? 0),
      isMe: m.id === uid,
    }))
    .sort((a, b) => b.count - a.count);
  // 自分（ファン）のランキングの回数。まだ数えていなければ null（そのあいだはリアクションしても数えない）
  const myMember = role === 'fan' ? members.find((m) => m.id === uid) : null;
  const react = (postId, emoji, mine) =>
    run(api.toggleReaction(atelierId, postId, uid, emoji, mine, myMember?.reactionCount ?? null));

  const renderHome = () => {
    if (!atelierId || !hasAtelier) return <NoAtelierScreen denied={denied} onJoin={join} />;
    if (loading) return <div className="login__spinner" role="status" aria-label="読み込み中" />;
    return (
      <HomeScreen
        role={role}
        myUid={uid}
        posts={posts}
        avatars={avatars}
        handles={handles}
        items={items}
        comments={visibleComments}
        reportedCommentIds={reportedCommentIds}
        commentStatus={commentStatus}
        openPost={detailOpen && !unavailablePost ? openedPost : null}
        focusCommentId={focusComment && focusComment.postId === openPostId ? focusComment.commentId : null}
        unavailablePost={detailOpen ? unavailablePost : null}
        artistUid={atelierId}
        // タイムラインの「さらに読み込む」はアーティストだけ（ファンの過去の投稿は、プロフィールの一覧で見る）
        hasMorePosts={role === 'artist' && hasMorePosts}
        morePostsLoading={morePostsLoading}
        onLoadMorePosts={loadMorePosts}
        onOpenPost={openPost}
        onClosePost={closeView}
        onOpenProfile={openProfile}
        onReact={react}
        onComment={(postId, text) =>
          tryRun(
            api.addComment(
              atelierId,
              postId,
              uid,
              user,
              text,
              {
                commentsOpen: posts.find((p) => p.id === postId)?.commentsOpen ?? true,
                commentLimit,
                countComment: myMember?.commentCount != null,
              },
              comments.map((c) => c.text),
            ),
          )
        }
        onDeletePost={async (postId) => {
          const ok = await tryRun(api.deletePost(atelierId, postId));
          if (ok) {
            closeView();
            push('投稿を削除しました');
          }
          return ok;
        }}
        onToggleComments={async (postId, open) => {
          if (await tryRun(api.setPostCommentsOpen(atelierId, postId, open))) {
            push(open ? 'この投稿のコメントの受付を再開しました' : 'この投稿のコメントの受付を止めました');
          }
        }}
        onReplyComment={async (comment, text) => {
          try {
            await api.replyToComment(atelierId, comment.id, text);
            push(text ? `${comment.name}さんに返信しました` : '返信を削除しました');
          } catch (e) {
            push(errorMessage(e), 'error');
            throw e;
          }
        }}
        onMuteComment={async (comment) => {
          if (await tryRun(api.muteFan(atelierId, comment.uid, comment.name))) {
            push(`${comment.name}さんのコメントを非表示にしました`);
          }
        }}
        onReportComment={async (comment) => {
          if (await tryRun(api.reportComment(atelierId, uid, comment.id))) push('運営へ報告しました');
        }}
        onToggleDone={(id) => {
          const item = findItem(id);
          if (item) run(api.toggleDone(atelierId, item));
        }}
      />
    );
  };

  const renderGacha = () => {
    if (!atelierId || !hasAtelier) return <NoAtelierScreen denied={denied} onJoin={join} />;
    if (loading || gachaLoading) return <div className="login__spinner" role="status" aria-label="読み込み中" />;
    return (
      <GachaScreen
        role={role}
        myUid={uid}
        archivePosts={archivePosts}
        gachaPulls={gachaPulls}
        gachaQuota={gachaQuota}
        avatars={avatars}
        handles={handles}
        onDraw={(pool, ownedPostIds) =>
          api.drawGacha(atelierId, uid, pool, ownedPostIds).catch((e) => {
            push(errorMessage(e), 'error');
            return null;
          })
        }
        onNotify={push}
        onReact={react}
        // 投稿の詳細はホームに出す。閉じるとガチャに戻る
        onOpenPost={(postId) => {
          setTab('home');
          openPost(postId, 'gacha');
        }}
      />
    );
  };

  return (
    <div className="page">
      <div className="app">
        <AppHeader
          role={role}
          profile={user}
          showStatus={role === 'artist' && hasAtelier}
          isOpen={isOpen}
          // 受付休止中はライフを出さない
          lives={commentStatus && !commentStatus.paused ? commentStatus.remaining : null}
          livesMax={commentLimit}
          onOpenProfile={() => setProfileFocus('name')}
          onLogout={logout}
        />

        <main ref={contentRef} className={`app__content ${detailOpen ? 'app__content--detail' : ''}`}>
          {tab === 'home' && renderHome()}
          {tab === 'gacha' && renderGacha()}
          {tab === 'notification' && (
            <NotificationScreen
              role={role}
              notices={hasAtelier ? feed : []}
              ranking={hasAtelier ? ranking : []}
              filter={noticeFilter}
              onFilterChange={setNoticeFilter}
              // 投稿の詳細はホームに出す。閉じるとお知らせに戻る
              onOpenPost={(postId, commentId) => {
                setFocusComment(commentId ? { postId, commentId } : null);
                setTab('home');
                openPost(postId, 'notification');
              }}
              onOpenProfile={openProfile}
            />
          )}
          {tab === 'settings' && (
            <SettingsScreen
              role={role}
              profile={user}
              email={authUser.email}
              artistName={hasAtelier ? artistName : undefined}
              hasAtelier={hasAtelier}
              isOpen={isOpen}
              onChangeOpen={(next) => api.setAtelierOpen(uid, next)}
              commentLimit={commentLimit}
              onSaveCommentSettings={(next) => api.saveCommentSettings(uid, next)}
              mutes={mutes}
              onUnmute={(fanUid) => api.unmuteFan(uid, fanUid)}
              onOpenProfile={openProfile}
              ngWords={ngWords}
              onSaveNgWords={(words) => api.saveNgWords(uid, words)}
              myUid={uid}
              onEditProfile={() => setProfileFocus('name')}
              onEditHandle={() => setProfileFocus('handle')}
              onLogout={logout}
              onChangePassword={(password) => updatePassword(authUser, password)}
              onJoin={join}
              onLeave={() => (user.atelierId ? api.leaveAtelier(uid, user.atelierId) : Promise.resolve())}
              onLoadKey={loadKey}
              onChangeKey={(oldKey, newKey) => api.changeKey(uid, oldKey, newKey)}
            />
          )}
        </main>

        {/* 投稿・TODOを作れるのはアーティストだけ（ファンは投稿できない） */}
        {role === 'artist' && tab === 'home' && hasAtelier && !loading && !detailOpen && !profileOpen && (
          <ComposeButton
            isArtist
            me={user}
            placeholder="いま何してる？"
            onPost={(text, options) => run(api.createPost(atelierId, uid, user, text, options))}
            onAddItem={(tag, text) => run(api.addItem(atelierId, tag, text))}
          />
        )}

        <TabBar active={tab} onChange={changeTab} badges={{ notification: hasAtelier ? unread : 0 }} />

        {/* 投稿者のプロフィール：ヘッダーと下のタブも隠して、全画面の別ページとして重ねる */}
        {profileOpen && (
          <ProfileScreen
            profileUid={openProfileUid}
            slideIn={justOpened}
            myUid={uid}
            isArtist={role === 'artist'}
            posts={posts}
            avatars={avatars}
            handles={handles}
            commentCounts={commentCounts}
            ranking={ranking}
            comments={comments}
            mutedUids={mutes.map((m) => m.id)}
            hasMorePosts={hasMorePosts}
            morePostsLoading={morePostsLoading}
            onLoadMorePosts={loadMorePosts}
            onBack={closeView}
            onReact={react}
            // 投稿の詳細はホームに出すので、通知や設定から開いたプロフィールでもホームに切り替える（閉じると元のタブに戻る）
            onOpenPost={(postId) => {
              setTab('home');
              openPost(postId, tab === 'home' ? null : tab);
            }}
          />
        )}
      </div>

      {profileFocus && <ProfileModal profile={user} focus={profileFocus} onSave={saveProfile} onClose={closeProfile} />}
      <Toaster toasts={toasts} onDismiss={dismiss} />
    </div>
  );
}
