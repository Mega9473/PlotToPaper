import { icon } from "./icons.js";

const pageHelp = [
  ["#file-open", "ファイル", "図を新規作成したり、編集用のプロジェクトを開いたり保存できる", "pair"],
  ["[data-file='csv']", "CSVファイルを読み込む", "実験データのCSVを選び、列を確認して今の図に描く", "pair menu"],
  ["[data-file='new']", "新しい図", "グラフの種類を先に選んでから、CSVや手入力で図を作る", "pair menu"],
  ["[data-file='load']", "プロジェクトを開く", "保存したプロジェクトを読み込んで編集を続ける", "pair menu"],
  ["[data-file='save']", "プロジェクトを保存", "数式・表データ・体裁をまとめて編集用ファイルに保存する", "pair menu"],
  ["[data-file='save-format']", "体裁を記憶", "軸や書体、サイズなどの設定をこのブラウザーに記憶する", "pair menu"],
  ["[data-file='apply-format']", "記憶した体裁を適用", "記憶した書体やサイズを今の図に使う", "pair menu"],
  ["[data-file='help']", "使い方", "作図の手順とプレビュー操作を確認する", "pair menu"],
  [".history", "元に戻す・やり直す", "左で直前の変更を取り消す。右で取り消した変更を戻す", "inside"],
  ["#export", "図を出力", "今の図を書き出す。形式はWord向けEMF、SVG、TIFFなどから選べる", "pair"],
  ["#manage-comparisons", "有意差の注記", "比較する2群を選び、括弧の上にアスタリスクや p 値を記入する", "pair"],
  ["#expand", "大きく見る", "図全体をダイアログで大きく表示する"],
  ["#font-shortcut", "書体と文字サイズ", "編集対象を「図全体」に移し、文字サイズを選ぶ", "pair fonts"],
  [".zoom", "表示倍率と移動", "図の上でホイールを回すか、＋／−で拡大・縮小。ホイールボタンを押してドラッグすると移動でき、倍率を押すと全体表示に戻る", "inside"],
  ["#bulk", "系列の操作", "左端をドラッグすると凡例も同じ順に並ぶ。複数の線を揃えるには「線を一括編集」を選ぶ", "pair"],
  [".input-switch", "系列の入力方法", "数式か表データを選ぶ。表は手入力や貼り付けができ、CSVは上部の「CSVを開く」から読み込める", "inside"],
  ["#formula-pane .formula-heading > label:first-child", "数式の入力と関数キー", "例 ax^2 + b。横軸の変数は x から変更でき、係数の値は式の下で指定する。記号や関数はキーから入力できる"],
  [".data-chart-picker", "グラフの種類", "棒グラフは1群につき1行。箱ひげ図は測定値を1行ずつ、EMMは解析で得た推定値・信頼区間を1群1行で入力する", "inside"],
  [".data-preview-heading", "列と見出し", "行番号と列を確認する。開始行や見出しを変えるときは「読み込みの詳細」を開く", "inside"],
  ["#new-data-channel", "同じ表の別の列", "同じ横軸で、別のセンサー列を系列として追加する", "pair"],
  ["#hex", "線の色", "色見本で選ぶ。＋で任意の色を指定する", "pair"],
  ["[data-figure-style]", "分野のスタイル", "分野に合わせて書体・軸・線・凡例の見た目をまとめて設定する", "pair select"],
  ["[data-size-template]", "用紙のテンプレート", "Wordの段幅やPowerPointでの配置に合わせて、図の寸法・文字サイズ・線幅を設定する", "pair select"],
  [".fi-field:has([data-choice='fontLayout']) > span", "文字サイズ変更時の配置", "目盛を優先はまず文字の位置を調整し、収まらないときだけ描画領域を動かす。全体を調整は図全体を組み直し、位置を固定はラベルの配置も保つ", "pair font-layout"],
  [".fi-reset", "設定を初期値に戻す", "隣の欄で選んだ設定を初期値に戻す", "pair"],
];

const exportHelp = [
  [".format-grid", "保存形式", "EMFはWindowsのWord向け。SVGは拡大に強い。投稿用画像はTIFFやPNG。PDFは印刷画面から保存", "pair full formats"],
  ["#export-go", "保存を開始", "選んだ形式とサイズで保存する。画像形式は指定した解像度を使う", "pair"],
];

export function mountControlHelp() {
  const docs = new WeakMap();
  const popup = document.createElement("div");
  popup.id = "control-help-popup";
  popup.className = "control-help-popup";
  popup.setAttribute("role", "tooltip");
  popup.setAttribute("popover", "manual");
  popup.hidden = true;
  const title = document.createElement("strong");
  const detail = document.createElement("p");
  popup.append(title,detail);
  document.body.append(popup);

  let active = null;
  let pinned = false;
  let closeTimer;

  function addMarkers(scope, items) {
    for (const [selector, heading, copy, arrangement = "next"] of items) {
      const target = scope.querySelector(selector);
      if (!target || target.dataset.helpMarked) continue;
      target.dataset.helpMarked = "true";
      const marker = document.createElement("button");
      marker.type = "button";
      marker.className = "control-hint";
      marker.setAttribute("aria-label",heading + "のヘルプ");
      marker.setAttribute("aria-controls",popup.id);
      marker.setAttribute("aria-expanded","false");
      marker.innerHTML = icon("help");
      docs.set(marker,{ heading, copy });
      const [placement, ...modifiers] = arrangement.split(" ");
      if (placement === "pair") {
        const pair = document.createElement("div");
        pair.classList.add("control-help-pair", ...modifiers.map(value => "control-help-" + value));
        target.before(pair);
        pair.append(target,marker);
      } else if (placement === "inside") {
        target.append(marker);
      } else target.after(marker);
    }
  }

  function hide() {
    clearTimeout(closeTimer);
    if (!active) return;
    active.setAttribute("aria-expanded","false");
    active.removeAttribute("aria-describedby");
    if (typeof popup.hidePopover === "function") popup.hidePopover();
    popup.hidden = true;
    active = null;
    pinned = false;
  }

  function reposition() {
    if (!active) return;
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const right = left + (viewport?.width ?? document.documentElement.clientWidth);
    const bottom = top + (viewport?.height ?? document.documentElement.clientHeight);
    const anchor = active.getBoundingClientRect();
    if (!anchor.width || anchor.bottom < top || anchor.top > bottom) {
      hide();
      return;
    }
    popup.style.maxWidth = Math.min(246,right-left-20) + "px";
    const {width,height} = popup.getBoundingClientRect();
    const below = anchor.bottom + 6;
    const above = anchor.top - height - 6;
    const y = below + height > bottom-10 && above >= top+10 ? above : below;
    popup.style.left = Math.max(left+10, Math.min(anchor.left+anchor.width/2-width/2,right-width-10)) + "px";
    popup.style.top = Math.max(top+10,Math.min(y,bottom-height-10)) + "px";
  }

  function show(marker, keep = false) {
    clearTimeout(closeTimer);
    if (active === marker) {
      pinned ||= keep;
      return;
    }
    if (active) hide();
    const item = docs.get(marker);
    active = marker;
    pinned = keep;
    title.textContent = item.heading;
    detail.textContent = item.copy;
    (marker.closest("dialog[open]") || document.body).append(popup);
    popup.hidden = false;
    if (typeof popup.showPopover === "function") popup.showPopover();
    marker.setAttribute("aria-describedby",popup.id);
    marker.setAttribute("aria-expanded","true");
    reposition();
  }

  function findMarker(node) { return node?.closest?.(".control-hint"); }

  function scheduleHide() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (!pinned && active !== document.activeElement) hide();
    },110);
  }

  document.addEventListener("pointerover", event => {
    if (event.pointerType === "touch") return;
    const marker = findMarker(event.target);
    if (marker && docs.has(marker) && findMarker(event.relatedTarget) !== marker) show(marker);
    else if (popup.contains(event.target)) clearTimeout(closeTimer);
  });
  document.addEventListener("pointerout", event => {
    if (!active || event.pointerType === "touch") return;
    if (findMarker(event.target) === active && findMarker(event.relatedTarget) !== active ||
        popup.contains(event.target) && !popup.contains(event.relatedTarget)) scheduleHide();
  });
  document.addEventListener("focusin", event => {
    const marker = findMarker(event.target);
    if (marker && docs.has(marker)) show(marker);
    else hide();
  });
  document.addEventListener("pointerdown", event => {
    if (active && findMarker(event.target) !== active && !popup.contains(event.target)) hide();
  });
  document.addEventListener("click", event => {
    const marker = findMarker(event.target);
    if (!marker || !docs.has(marker)) return;
    if (active === marker && pinned) hide();
    else show(marker,true);
  });
  document.addEventListener("keydown", event => {
    if (!active || event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    hide();
  },true);
  document.addEventListener("scroll",reposition,true);
  window.addEventListener("resize",reposition);
  window.visualViewport?.addEventListener("resize",reposition);
  window.visualViewport?.addEventListener("scroll",reposition);
  document.querySelector("#dialog")?.addEventListener("close",() => {
    hide();
    document.body.append(popup);
  });

  addMarkers(document,pageHelp);
  return {
    refreshDialog() {
      hide();
      const dialog = document.querySelector("#dialog[open]");
      if (dialog) addMarkers(dialog,exportHelp);
    },
  };
}
