// 投稿の詳細画面と、投稿者のプロフィール画面を開く / 閉じる
//   画面は重ねて開ける（例: プロフィール → その人の投稿の詳細）。「戻る」で1つ前の画面に戻る
//   ブラウザやスマホの「戻る」でも閉じられるように、開くたびに履歴を1つ積む
//   閉じたら、開く前のスクロール位置に戻す
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export function usePostDetail(scrollRef) {
  // 開いている画面の重なり：[{ kind: 'post' | 'profile', id }]（最後が一番上）
  const [stack, setStack] = useState([]);
  // 最後の操作が「開く」だったか（開いたときだけ、プロフィールを右からスライドさせる。戻ってきたときは動かさない）
  const [justOpened, setJustOpened] = useState(false);
  const stackRef = useRef(stack);
  // 画面を開く前のスクロール位置（重なりの深さごと）と、次に戻すスクロール位置
  const savedScroll = useRef([]);
  const nextScroll = useRef(null);

  const update = useCallback((next, scroll) => {
    setJustOpened(next.length > stackRef.current.length);
    stackRef.current = next;
    nextScroll.current = scroll;
    setStack(next);
  }, []);

  // 指定した深さまで閉じる
  const closeTo = useCallback(
    (depth) => {
      if (depth >= stackRef.current.length) return;
      update(stackRef.current.slice(0, depth), savedScroll.current[depth] ?? 0);
    },
    [update],
  );

  // 「戻る」が押されたら、履歴に記録した深さまで閉じる
  useEffect(() => {
    const onPopState = (e) => closeTo(e.state?.atelierView ?? 0);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [closeTo]);

  useLayoutEffect(() => {
    if (nextScroll.current !== null && scrollRef.current) {
      scrollRef.current.scrollTop = nextScroll.current;
      nextScroll.current = null;
    }
  }, [stack, scrollRef]);

  const open = useCallback(
    (kind, id) => {
      const current = stackRef.current;
      const top = current[current.length - 1];
      if (top && top.kind === kind && top.id === id) return;
      savedScroll.current[current.length] = scrollRef.current?.scrollTop ?? 0;
      window.history.pushState({ atelierView: current.length + 1 }, '');
      update([...current, { kind, id }], 0);
    },
    [scrollRef, update],
  );

  const openPost = useCallback((postId) => open('post', postId), [open]);
  const openProfile = useCallback((uid) => open('profile', uid), [open]);

  // 一番上の画面を閉じる（開いたときに積んだ履歴を戻す。履歴が無ければそのまま閉じる）
  const closeView = useCallback(() => {
    if (window.history.state?.atelierView) window.history.back();
    else closeTo(stackRef.current.length - 1);
  }, [closeTo]);

  // 全部閉じる（タブを切り替えたとき）
  const closeAll = useCallback(() => {
    const depth = window.history.state?.atelierView ?? 0;
    if (depth > 0) window.history.go(-depth);
    else closeTo(0);
  }, [closeTo]);

  const top = stack[stack.length - 1] ?? null;
  return {
    openPostId: top?.kind === 'post' ? top.id : null,
    openProfileUid: top?.kind === 'profile' ? top.id : null,
    hasOpenView: stack.length > 0,
    justOpened,
    openPost,
    openProfile,
    closeView,
    closeAll,
  };
}
