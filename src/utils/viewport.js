// 画面の高さを測って、CSS 変数 --app-height に入れる
//   iPhone の Safari などでは、100vh / 100dvh が「実際に見えている高さ」と合わず、下のタブが切れることがある
//   window.innerHeight はアドレスバーや下のツールバーを除いた、いま見えている高さなので、これを使う
export function watchAppHeight() {
  const update = () => {
    document.documentElement.style.setProperty('--app-height', `${window.innerHeight}px`);
  };
  update();
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  // 画面を回したあとなど、少し遅れて高さが変わるブラウザがあるので、もう一度測る
  window.addEventListener('pageshow', update);
}
