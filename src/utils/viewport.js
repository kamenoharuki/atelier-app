// 画面の高さを測って、CSS 変数 --app-height に入れる
//   iPhone の Safari（特に iOS 26 以降）では、100vh / 100dvh / window.innerHeight が
//   下のツールバー（アドレスバー）の裏まで含んだ高さになり、下のタブがツールバーに隠れることがある
//   いちばん確かなのは visualViewport（実際に見えている範囲）の高さなので、まずそれを使う。
//   ほかの測り方とも比べて、いちばん小さい値（＝確実に見えている高さ）にする
function visibleHeight() {
  const heights = [window.innerHeight, document.documentElement.clientHeight];
  if (window.visualViewport) heights.push(window.visualViewport.height);
  return Math.floor(Math.min(...heights.filter((h) => h > 0)));
}

export function watchAppHeight() {
  let frame = 0;
  const update = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      document.documentElement.style.setProperty('--app-height', `${visibleHeight()}px`);
    });
  };
  update();
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  window.addEventListener('pageshow', update);
  // Safari のツールバーが出たり引っ込んだりしたとき
  window.visualViewport?.addEventListener('resize', update);
  // 画面を回したあとなど、少し遅れて高さが変わるブラウザがあるので、少したってからもう一度測る
  window.addEventListener('orientationchange', () => setTimeout(update, 400));
}
