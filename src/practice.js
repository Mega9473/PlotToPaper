import { placeGuide } from "./guide-tour.js";

// The example goes through the same file reader and column mapping as a local CSV.
const sample = [
  "Time (s),Position (mm),Force (N)",
  "0,0,0","0.1,1.2,0.4","0.2,2.3,1.2","0.3,3.1,2.4","0.4,4.2,3.9",
  "0.5,5,5.6","0.6,4.7,4.9","0.7,3.4,3.1","0.8,2.1,1.6","0.9,1,0.7","1,0,0"
].join("\n");

function examplePlot(kind) {
  const points=sample.split("\n").slice(1).map(row=>{
    const [time,,force]=row.split(",").map(Number);
    return [6+time*50,38-force*5.5];
  });
  const curve=kind==="csv"
    ? `<polyline points="${points.join(" ")}"/>${points.map(([x,y])=>`<circle cx="${x}" cy="${y}" r="1.15" fill="currentColor"/>`).join("")}`
    : '<path d="M6 6 Q31 70 56 6"/>';
  return `<svg class="practice-example" viewBox="0 0 62 44" fill="none" stroke="currentColor" aria-hidden="true">
    <path d="M6 3V38H60" stroke-width="1.25" opacity=".55"/>
    <g stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${curve}</g>
  </svg>`;
}

export function mountPractice(app) {
  const $ = id => document.getElementById(id);
  const {dialog,openDialog} = app;
  const layer = document.createElement("aside");
  layer.id = "practice";
  layer.hidden = true;
  layer.setAttribute("aria-label","チュートリアル");
  layer.innerHTML = `<svg class="practice-shade" aria-hidden="true" focusable="false">
      <defs>
        <mask id="practice-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
          <rect width="100%" height="100%" fill="white"/>
          <g fill="black"></g>
        </mask>
      </defs>
      <rect width="100%" height="100%" mask="url(#practice-mask)"/>
    </svg>
    <div class="guide-tour-ring"></div>
    <div class="guide-tour-card">
      <div aria-live="polite" aria-atomic="true">
        <div class="guide-tour-step"></div>
        <h2 class="guide-tour-title" id="practice-action"></h2>
        <p class="guide-tour-copy" id="practice-copy"></p>
        <div class="practice-comparison" role="img" hidden>
          <span>変更前</span><i></i><span aria-hidden="true">→</span><span>プレビュー</span><i></i>
        </div>
      </div>
      <div class="practice-dimensions" hidden></div>
      <div class="guide-tour-actions">
        <button type="button" data-tour-skip>スキップ</button>
        <button type="button" data-tour-prev>戻る</button>
        <button type="button" data-tour-next></button>
      </div>
    </div>
    <span class="guide-tour-pointer" hidden></span>`;
  document.body.append(layer);
  const ring = layer.querySelector(".guide-tour-ring");
  const openings = layer.querySelector("#practice-mask g");
  const card = layer.querySelector(".guide-tour-card");
  const pointer = layer.querySelector(".guide-tour-pointer");
  const skip = layer.querySelector("[data-tour-skip]");
  const back = layer.querySelector("[data-tour-prev]");
  const next = layer.querySelector("[data-tour-next]");
  const comparison = layer.querySelector(".practice-comparison");
  const dimensions = layer.querySelector(".practice-dimensions");
  const stacked = matchMedia("(max-width:760px)");
  const touch = matchMedia("(pointer:coarse)");
  const sizeObserver = new MutationObserver(updateDimensions);
  const preset = () => document.querySelector("[data-size-template]");
  const disabled = new Set();
  const observer = new ResizeObserver(schedule);
  let course,phase,target,origin,returnTo,scroll,input,exampleFile,isExample,frame,events,describedBy;
  let reviewing=false,usedSlide=false,freeFormula=false,fromSquareButton=false;
  const originalPlaceholder=$("expression").placeholder;
  const formulaControls="#formula-pane,#plot-submit,#series-error";
  const appearanceControls=".series-name-field,#swatches,#line-style,.series-width-field,#plot-submit,#series-error";
  const steps=["open","plot","draw","pick","color","apply","figure","size","export"];
  const isPlot=()=>phase==="plot"||phase==="square"||phase==="drawing"||phase==="draw";
  const isColor=()=>phase==="color"||phase==="apply";

  let firstVisit=false;
  function choose(from,backTo,options={}) {
    origin=from;
    returnTo=backTo;
    firstVisit=!!options.firstVisit;
    const intro=firstVisit?"データがなくても作図から保存まで試せます":
      "図を描いたら線の色を変え、用途に合わせてサイズを調整して保存します<br>作業中の図はそのまま残ります";
    const actions=firstVisit
      ? '<button type="button" class="text-button practice-start" id="guide-start">チュートリアルをスキップして作図する</button>'
      : `<div class="dialog-actions practice-actions">
          <button type="button" class="text-button" id="guide-overview">画面の見方</button>
          <button type="button" class="text-button" id="course-back">戻る</button>
        </div>`;
    openDialog("チュートリアル",`
      <p class="dialog-copy" ${firstVisit?'tabindex="-1" autofocus':""}>${intro}</p>
      <div class="practice-choices${firstVisit?" practice-first":""}">
        <button type="button" data-course="csv" ${firstVisit?"":"autofocus"}>
          ${firstVisit?examplePlot("csv"):'<i data-i="folder"></i>'}
          <span><strong>${firstVisit?"CSVを使って練習する":"CSVを読み込む"}</strong><small>${firstVisit?"見本のデータで時間と力の関係を描く":"見本や手元のCSVから横軸と縦軸の列を選ぶ"}</small></span><i data-i="chevron"></i>
        </button>
        <button type="button" data-course="formula">
          ${firstVisit?examplePlot("formula"):'<i data-i="function"></i>'}
          <span><strong>${firstVisit?"数式を使って練習する":"数式を入力する"}</strong><small>${firstVisit?"「x」と「x²」で直線を放物線に変える":"ボタンで放物線を描くか自分の式で試す"}</small></span><i data-i="chevron"></i>
        </button>
      </div>
      ${actions}`);
    if(firstVisit){
      const skipIntro=$("guide-start");
      skipIntro.onclick=backTo;
      dialog.addEventListener("close",()=>{
        if(!dialog.open&&!course&&skipIntro.isConnected)backTo();
      },{once:true});
    }else{
      $("course-back").onclick=returnTo;
      $("guide-overview").onclick=()=>{dialog.close();app.guideTour.start(origin);};
    }
    for(const button of dialog.querySelectorAll("[data-course]"))button.onclick=()=>start(button.dataset.course);
  }

  function start(kind) {
    dialog.close();
    course=kind;
    scroll=[window.scrollX,window.scrollY];
    app.begin(course);
    document.body.dataset.practice=course;
    events=new AbortController();
    const {signal}=events;
    stacked.addEventListener("change",()=>refreshPick(),{signal});
    touch.addEventListener("change",()=>refreshPick(),{signal});
    window.addEventListener("resize",schedule,{signal});
    window.addEventListener("scroll",schedule,{capture:true,signal});
    window.visualViewport?.addEventListener("resize",schedule,{signal});
    window.visualViewport?.addEventListener("scroll",schedule,{signal});
    document.addEventListener("focusin",schedule,{signal});
    document.addEventListener("focusout",schedule,{signal});
    document.addEventListener("keydown",keys,{capture:true,signal});
    $("series-form").addEventListener("input",e=>{
      reviewing=false;
      if(e.target===$("expression"))fromSquareButton=false;
    },{signal});
    if(course==="formula"){
      $("expression").placeholder="";
      $("expression").addEventListener("pointerdown",()=>{
        if(phase==="plot"&&!freeFormula)enterOwnFormula(true);
      },{signal});
      // Follow the actual keypad edits, without replacing the user's input.
      $("keypad").addEventListener("click",e=>{
        if(freeFormula||!isPlot())return;
        const token=e.target.closest("[data-insert]")?.dataset.insert;
        if(token==="x"&&$("expression").value==="x")show("square");
        else if(token==="^2"&&phase==="square"&&$("expression").value==="x^2"){
          fromSquareButton=true;
          $("plot-submit").focus({preventScroll:true});
        }
      },{signal});
    }
    document.addEventListener("change",changed,{signal});
    dialog.addEventListener("close",onClose,{signal});
    show(course==="csv"?"open":"plot");
  }

  // The highlighted controls stay native, including the keyboard, touch and
  // assistive technology paths. Leave the modal file and export dialogs alone.
  function release() {
    for(const el of disabled)el.inert=false;
    disabled.clear();
    observer.disconnect();
    sizeObserver.disconnect();
    if(target){
      if(describedBy)target.setAttribute("aria-describedby",describedBy);
      else target.removeAttribute("aria-describedby");
    }
    target=null;
  }
  function restrict(selectors) {
    const allowed=[...document.querySelectorAll(selectors)];
    function visit(node) {
      if(allowed.includes(node)||node.inert)return;
      if(allowed.some(el=>node.contains(el))){
        for(const child of node.children)visit(child);
      }else if(node instanceof HTMLElement){
        node.inert=true;
        disabled.add(node);
      }
    }
    for(const el of document.querySelectorAll("body > header,body > main,body > .skip"))visit(el);
  }
  function schedule() {
    if(frame||!course)return;
    frame=requestAnimationFrame(()=>{frame=0;position();});
  }
  // Keep the current action and its result visible together. Use a separate
  // mask so selecting a curve or resizing a slide can hide just the yellow ring.
  function updateShade() {
    const root=layer.getBoundingClientRect();
    let count=0;
    function reveal(el,pad=4) {
      if(!el)return;
      const r=el.getBoundingClientRect();
      if(!r.width||!r.height)return;
      const clip=el.closest(".controls,#artboard")?.getBoundingClientRect()??root;
      const left=Math.max(r.left-pad,clip.left),top=Math.max(r.top-pad,clip.top);
      const right=Math.min(r.right+pad,clip.right),bottom=Math.min(r.bottom+pad,clip.bottom);
      if(right<=left||bottom<=top)return;
      let hole=openings.children[count++];
      if(!hole){
        hole=document.createElementNS("http://www.w3.org/2000/svg","rect");
        openings.append(hole);
      }
      hole.setAttribute("x",left-root.left);
      hole.setAttribute("y",top-root.top);
      hole.setAttribute("width",right-left);
      hole.setAttribute("height",bottom-top);
      hole.setAttribute("rx",el===ring?11:6);
    }
    reveal(ring,0);
    if(course==="formula"&&isPlot())reveal(document.querySelector(".expr-line"));
    if(isColor()||(isPlot()&&$("sheet").querySelector(".plot-series")))reveal($("sheet"),0);
    if(phase==="apply")reveal($("swatches"));
    const field=document.activeElement;
    if(field!==target&&field?.matches(".controls :is(input,select,textarea,button:focus-visible):not(:disabled)"))reveal(field);
    if(isPlot()||isColor()){
      reveal($("series-error"));
      reveal($("data-inspect-error"));
    }
    while(openings.childElementCount>count)openings.lastElementChild.remove();
  }
  function position() {
    if(!target||layer.hidden||dialog.open)return;
    const keepClear=phase==="draw"?$(course==="formula"?"formula-pane":"data-mapping"):
      (phase==="square"||phase==="plot"&&course==="formula"&&!freeFormula)?$("formula-pane"):
      isColor()?$("series-appearance"):phase==="drawing"?$("data-drawing"):phase==="plot"?$("plot-submit"):
      phase==="slide"?document.querySelector(stacked.matches?".preview-foot":".fi-dimensions"):null;
    placeGuide(layer,ring,card,pointer,target,keepClear);
    updateShade();
  }
  function updateDimensions(){
    const size=phase==="slide"?$("slide-grip").getAttribute("aria-valuetext"):$("sheet-size").textContent;
    dimensions.textContent="出力サイズ　"+size;
  }
  function appearanceChanges(item,original){
    const changes=[];
    if(item.color!==original.color)changes.push("色");
    if(item.widthPt!==original.widthPt)changes.push("線幅");
    if(item.style!==original.style)changes.push("線種");
    if(item.name!==original.name||item.autoLegend!==original.autoLegend)changes.push("凡例名");
    return changes;
  }
  function previewAppearance(item,original,changes){
    const message=changes.length===1?"プレビューの"+changes[0]+"が確定します":"プレビュー中の変更が確定します";
    if($("practice-copy").textContent!==message)$("practice-copy").textContent=message;
    const wasHidden=comparison.hidden;
    comparison.hidden=item.color===original.color;
    // Adding or removing the comparison row changes the space above the inspector.
    if(comparison.hidden!==wasHidden)position();
    if(comparison.hidden)return;
    const color=item.color;
    const name=value=>Array.from($("swatches").querySelectorAll("[data-color]"))
      .find(button=>button.dataset.color.toUpperCase()===value.toUpperCase())?.title||value;
    comparison.style.setProperty("--before",original.color);
    comparison.style.setProperty("--after",color);
    comparison.dataset.kind=original.kind;
    comparison.setAttribute("aria-label","変更前は"+name(original.color)+"、プレビューは"+name(color));
  }
  function pickText(miss){
    const points=app.series().kind==="scatter";
    const mark=points?"点":"線";
    const verb=touch.matches?"タップ":"クリック";
    const place=stacked.matches?"図の下":"右側";
    const action="図の"+mark+"を"+verb+"してください";
    const options=points?"点の色や凡例名":"線の色や太さ、凡例名";
    const result=place+"に「凡例と見た目」が開きます\n選んだ"+options+"を変えられます";
    const missed={axis:"軸",title:"タイトル",figure:"余白"}[miss];
    if(missed){
      return [action,"今"+verb+"したのは"+missed+"です\n黄色く光る"+mark+"を選ぶと"+place+"に設定が開きます"];
    }
    return [action,result];
  }
  function refreshPick(miss){
    if(phase!=="pick")return;
    const [action,result]=pickText(miss);
    $("practice-action").textContent=action;
    $("practice-copy").textContent=result;
    schedule();
  }
  function guide(title,copy,selector,allowed,focus,action,run) {
    const offset=course==="csv"?0:1;
    const label=course==="csv"?"CSV":"数式";
    const sequence=steps.slice();
    if(course==="csv")sequence.splice(sequence.indexOf("draw"),0,"drawing");
    if(course==="formula"&&!freeFormula)sequence.splice(sequence.indexOf("draw"),0,"square");
    if(usedSlide)sequence.splice(sequence.indexOf("export"),0,"slide");
    layer.querySelector(".guide-tour-step").textContent=label+"　"+(sequence.indexOf(phase)+1-offset)+" / "+(sequence.length-offset);
    $("practice-action").textContent=title;
    $("practice-copy").textContent=copy;
    comparison.hidden=true;
    dimensions.hidden=phase!=="slide"&&phase!=="export";
    if(!dimensions.hidden)updateDimensions();
    if(phase==="slide")sizeObserver.observe($("slide-grip"),{attributes:true,attributeFilter:["aria-valuetext"]});
    card.scrollTop=0;
    next.hidden=!action;
    next.textContent=action||"";
    next.onclick=run||null;
    layer.hidden=false;
    target=document.querySelector(selector);
    restrict(allowed||selector);
    describedBy=target.getAttribute("aria-describedby");
    target.setAttribute("aria-describedby",[describedBy,"practice-action","practice-copy"].filter(Boolean).join(" "));
    observer.observe(target);
    observer.observe(card);
    if(isPlot()||isColor())observer.observe($("sheet"));
    // Moving the cue after a valid preview must not interrupt typing or move the caret.
    if(focus!==false){
      const field=focus?document.querySelector(focus):target;
      field?.focus({preventScroll:true});
    }
    // Keep the name, style and width fields in view when their drafts update.
    if(isColor()){
      if(stacked.matches){
        const top=$("series-appearance").getBoundingClientRect().top;
        const bottom=$("plot-submit").getBoundingClientRect().bottom;
        const room=(window.visualViewport?.height??innerHeight)-(bottom-top);
        const start=Math.max(card.offsetHeight+24,Math.min(room-10,innerHeight*.4));
        if(!typingAppearance())window.scrollBy({top:top-start,behavior:"instant"});
      }else if(phase==="color"&&focus!==false){
        $("edit-target").closest(".controls").scrollTop=0;
        target.scrollIntoView({block:"nearest",inline:"nearest",behavior:"instant"});
      }else if(!typingAppearance())target.scrollIntoView({block:"nearest",behavior:"instant"});
    }else target.scrollIntoView({block:focus===false?"nearest":"center",inline:"nearest",behavior:"instant"});
    position();
    schedule();
  }
  function typingAppearance(){
    return document.activeElement?.matches("#series-name,#series-width");
  }
  function enterOwnFormula(keepFocus=false) {
    freeFormula=true;
    $("expression").placeholder="sin(x)";
    show("plot",keepFocus);
  }
  function show(name,keepFocus=false) {
    release();
    phase=name;
    layer.dataset.step=phase;
    switch(phase){
      case "open":
        return guide("「CSVを開く」を押してください","読み込むファイルを選ぶ画面が開きます\n手元にデータがなくても見本で試せます","#open-csv");
      case "plot": {
        if(course==="formula"){
          if(!freeFormula)return guide("「x」を押してください","数式欄に x が入り、プレビューに直線 y = x が現れます",
            '#basic-keys [data-insert="x"]',formulaControls,keepFocus?false:null,"自分の式を入力",()=>enterOwnFormula());
          return guide("数式を入力してください","例えば sin(x) と入力すると波形が現れます\n式を書き換えるたびに図も変わります",
            "#expression",formulaControls,keepFocus?false:null);
        }
        const sampled=$("data-mode").value==="sampled";
        const mapping=isExample?"#data-mapping .data-columns":"#data-mode-label,#data-mapping .data-columns";
        const fixX=isExample&&$("x-column").value!=="0";
        const action=fixX?"横軸を Time (s) に戻してください":isExample
          ?"縦軸に Force (N) を選んでください"
          :sampled?"サンプリングレートを入力してください":"横軸と縦軸の列を選んでください";
        const result=fixX?"横軸に測定時刻が並び、時間に沿って値の変化を追えます":isExample
          ?"横軸の時間はそのままで、縦軸が位置から力に変わります"
          :sampled?"1秒あたりの測定回数を Hz で入力すると、横軸が秒単位になります"
          :"選んだ2列の関係が図に現れます\n下の表でも使う列を確認できます";
        return guide(action,result,
          isExample?(fixX?"#x-column":"#y-column"):"#data-mapping .data-columns",
          mapping+",#data-preview,#series-error,#plot-submit,#data-inspect-error",
          keepFocus?false:isExample?null:sampled?"#sample-rate":"#x-column");
      }
      case "square":
        return guide("「x²」を押してください","先ほどの x が二乗され、直線が放物線に変わります",
          '#basic-keys [data-insert="^2"]',formulaControls,keepFocus?false:null);
      case "drawing":
        return isExample
          ?guide("「線と点」を押してください","時間の順に測定点が線でつながり、力の変化を追えます",
            '[data-drawing="line-scatter"]',"#data-drawing")
          :guide("描画方法を選んでください","「点」は測定値だけを示します\n「線」と「線と点」は表の行順に値を結びます",
            "#data-drawing .mapping-options","#data-drawing",'[data-drawing][aria-pressed="true"]');
      case "draw":
        return guide(course==="formula"?"「図に追加」を押してください":"「この設定で描く」を押してください",
          (course==="formula"?"入力した式":"選んだ列と描画方法")+"が確定し、図の"+($("line-kind").value==="scatter"?"点":"線")+"を選んで編集できるようになります","#plot-submit",
          (course==="formula"?"#formula-pane":isExample?"#data-mapping .data-columns,#data-drawing":"#data-mapping")+
          ",#data-preview,#series-error,#plot-submit,#data-inspect-error",false);
      case "pick":
        app.selectFigure();
        return guide(...pickText(),"#sheet","#artboard,.series-row .row-name",
          "#practice [data-tour-next]",app.series().kind==="scatter"?"点を選ぶ":"線を選ぶ",()=>select());
      case "color":
        if(!keepFocus)app.selectSeries();
        $("series-appearance").open=true;
        return guide("別の色を選んでください","「凡例と見た目」が開きました\n選んだ色を図の"+(app.series().kind==="scatter"?"点":"線")+"でプレビューできます",
          "#swatches",appearanceControls,keepFocus?false:"#swatches button[aria-pressed=true]");
      case "apply":
        return guide("「変更を反映」を押してください","プレビュー中の変更が確定します",
          "#plot-submit",appearanceControls,false);
      case "figure":
        return guide("「図全体」を選んでください","「編集対象」を切り替えると、図の幅や高さ、文字サイズを調整できます","#edit-target");
      case "size":
        return guide("テンプレートを選んでください","Word なら原稿の段幅に図を合わせられます\nPowerPoint ならスライド上で調整できます",
          "[data-size-template]",null,null,/^(word|powerpoint)-/.test(preset().value)?"次へ":null,chooseSize);
      case "slide":
        app.showSlide(true);
        return guide("右下の四角をドラッグしてください","縦横比を保ったまま図の大きさが変わります\n見出しや本文と比べてみてください",
          "#preview-page","#artboard,#slide-tools,.fi-dimensions","#slide-grip","次へ",()=>show("export"));
      case "export":
        return guide("「図を出力」を押してください",usedSlide
          ?"保存形式を選ぶ画面が開きます\nスライドの見本は含めず図だけを保存できます"
          :"保存形式を選ぶ画面が開きます\nファイルを保存せずに練習を終えることもできます","#export");
    }
  }
  function chooseSize() {
    if(!/^(word|powerpoint)-/.test(preset().value))return;
    usedSlide=preset().value.startsWith("powerpoint-");
    if(!usedSlide)app.showSlide(false);
    show(usedSlide?"slide":"export");
  }
  function changed(e) {
    if(phase==="drawing"&&e.target===$("line-kind"))show("draw");
    else if(isPlot()&&course==="csv"&&e.target===$("data-mode"))show("plot");
    else if(isPlot()&&isExample&&e.target===$("x-column"))show("plot",true);
    else if(phase==="figure"&&e.target===$("edit-target")&&e.target.value==="figure")show("size");
    else if(phase==="size"&&e.target===preset())chooseSize();
  }
  function select(part) {
    if(phase!=="pick")return;
    if(part?.type&&part.type!=="series")return refreshPick(part.type);
    show("color");
  }
  function matchesSample(item) {
    return !isExample||(item.mapping?.mode==="columns"&&item.mapping.xColumn===0&&item.mapping.yColumn===2);
  }
  function confirmInput() {
    $("practice-action").textContent=course==="formula"?"式を確認してください":"使う列を確認してください";
    $("practice-copy").textContent=course==="formula"
      ?"式を書き換えるとプレビューも変わります\nこのままでよければ「この式で進む」を押してください"
      :"列を変えるとプレビューも変わります\nこのままでよければ「この列で進む」を押してください";
    next.hidden=false;
    next.textContent=course==="formula"?"この式で進む":"この列で進む";
    next.onclick=()=>{reviewing=false;show(course==="csv"?"drawing":"draw");};
  }
  function preview(item) {
    // The keypad advances immediately, but the curve is drawn after typing settles.
    schedule();
    if(isColor()){
      const original=app.series();
      const changes=item?appearanceChanges(item,original):[];
      const step=changes.length?"apply":"color";
      if(step!==phase)show(step,true);
      if(step==="apply")previewAppearance(item,original,changes);
    }else if(isPlot()){
      if(course==="formula"&&!freeFormula){
        const text=$("expression").value.trim();
        if(phase==="square"&&text==="x")return;
        if(text&&!fromSquareButton){
          freeFormula=true;
          if(!item&&phase==="plot")show("plot",true);
        }
      }
      const valid=Boolean(item&&matchesSample(item));
      const step=valid&&!reviewing?(course==="csv"&&phase!=="draw"?"drawing":"draw"):"plot";
      if(step!==phase)show(step,true);
      // The user's own CSV can already have the right columns upon loading.
      if(valid&&reviewing)confirmInput();
      else if(phase==="plot"&&(freeFormula||course==="csv"))next.hidden=true;
    }
  }
  function validate(item,old) {
    if(isPlot()&&course==="formula"&&!fromSquareButton)freeFormula=true;
    if(isPlot()&&!matchesSample(item)){
      throw Error("横軸に Time (s)、縦軸に Force (N) を選んでください");
    }
    if(isColor()&&!appearanceChanges(item,old).length)throw Error("今と違う色を選んでください");
  }
  function plotted(editor) {
    if(editor){input=editor;show("pick");}
    else if(isColor())show("figure");
  }
  function csvDialog(load) {
    const button=document.createElement("button");
    button.type="button";
    button.id="practice-sample";
    button.className="text-button practice-cue";
    button.textContent="見本CSVを読み込む";
    button.onclick=()=>{
      $("csv-start-row").value="";
      exampleFile=new File([sample],"force.csv",{type:"text/csv"});
      load([exampleFile]);
    };
    $("csv-browse").after(button);
    $("csv-drop-title").textContent="「見本CSVを読み込む」を押してください";
    $("csv-drop").querySelector(".field-hint").textContent="時間・位置・力の3列が読み込まれます";
    $("csv-browse").textContent="手元のCSVを選ぶ（50 MBまで）";
    if(course)button.focus();
  }
  function loaded(file) {
    isExample=file===exampleFile;
    reviewing=!isExample;
    exampleFile=null;
    show("plot");
  }
  function exportDialog() {
    const hint=document.createElement("p");
    hint.className="practice-export-hint";
    hint.setAttribute("role","status");
    hint.textContent="保存形式を選んでください　拡大して使うなら SVG、画像として貼るなら PNG が便利です";
    dialog.querySelector(".dialog-copy").after(hint);
    const formats=dialog.querySelector(".format-grid");
    const save=$("export-go");
    formats.classList.add("practice-cue");
    formats.addEventListener("click",event=>{
      const choice=event.target.closest("[data-format]");
      if(!choice)return;
      formats.classList.remove("practice-cue");
      save.classList.add("practice-cue");
      const format=choice.dataset.format;
      hint.textContent=format==="pdf"
        ?"「印刷画面へ」を押すと印刷設定が開きます　送信先で「PDF に保存」を選んでください"
        :"「保存する」を押すと "+format.toUpperCase()+" 形式の図をダウンロードします";
      save.scrollIntoView({block:"nearest",behavior:"instant"});
    });
    const finish=document.createElement("button");
    finish.type="button";
    finish.className="text-button";
    finish.id="practice-no-save";
    finish.textContent="保存せずに完了";
    finish.onclick=()=>completed("none");
    const actions=$("export-go").closest(".dialog-actions");
    actions.classList.add("practice-actions");
    actions.prepend(finish);
  }
  function completed(result) {
    phase="done";
    release();
    layer.hidden=true;
    const canKeep=app.canKeep();
    const message=result==="print"?"印刷画面からPDFに保存できます":
      result==="download"?"図の保存を開始しました":"ファイルは保存していません";
    openDialog("チュートリアル完了",`
      <p class="dialog-copy">${message}<br>${firstVisit?"練習した図をそのまま編集することもできます":canKeep?"練習した図を新しいタブに残して編集できます":"元の画面に戻ると練習用の図は消えます"}</p>
      <div class="guide-entrypoints">
        <button type="button" class="text-button small" id="practice-other">${course==="csv"?"数式入力":"CSVの読み込み"}も試す</button>
        <button type="button" class="text-button small" id="practice-reexport">もう一度出力</button>
      </div>
      <div class="dialog-actions practice-finish-actions">
        <button type="button" class="${canKeep?"text-button":"action-primary"}" id="practice-finish" autofocus>${firstVisit?"新しい図を作る":"元の画面に戻る"}</button>
        ${canKeep?'<button type="button" class="action-primary" id="practice-keep">図を残して編集</button>':""}
      </div>`);
    $("practice-finish").onclick=leavePractice;
    if(canKeep)$("practice-keep").onclick=()=>end(true);
    $("practice-other").onclick=()=>{
      const other=course==="csv"?"formula":"csv";
      end();
      start(other);
    };
    $("practice-reexport").onclick=()=>{dialog.close();show("export");};
  }
  function previous() {
    switch(phase){
      case "open":
      case "plot":
        if(phase==="plot"&&course==="csv"){
          release();app.reset(course);show("open");
        }else{
          end();choose(origin,returnTo,{firstVisit});
        }
        break;
      case "square":
        $("expression").value="";
        $("expression").dispatchEvent(new Event("input",{bubbles:true}));
        show("plot");
        break;
      case "drawing":
        reviewing=true;show("plot");confirmInput();
        break;
      case "draw":
        if(course==="csv"){show("drawing");break;}
        if(course==="formula"&&!freeFormula&&$("expression").value==="x^2"){
          $("expression").value="x";
          $("expression").dispatchEvent(new Event("input",{bubbles:true}));
          show("square");
        }else{
          reviewing=true;show("plot");confirmInput();
        }
        break;
      case "pick":
        release();reviewing=!fromSquareButton;app.reset(course,input);
        show(fromSquareButton?"draw":"plot");break;
      case "color": app.discard();show("pick");break;
      case "apply": app.discard();show("color");break;
      case "figure": show("color");break;
      case "size": app.selectSeries();show("figure");break;
      case "slide": show("size");break;
      case "export": show(usedSlide?"slide":"size");break;
    }
  }
  function keys(e) {
    if(dialog.open||$("slide-frame").classList.contains("adjusting"))return;
    if(e.key==="Escape"){
      e.preventDefault();
      e.stopPropagation();
      leavePractice();
    }else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s")e.preventDefault();
  }
  function onClose() {
    if(dialog.open)return;
    if(phase==="done")leavePractice();
    else schedule();
  }
  function leavePractice(){
    end();
    if(firstVisit)returnTo();
  }
  function end(keep=false) {
    if(!course)return;
    events.abort();
    release();
    cancelAnimationFrame(frame);frame=0;
    layer.hidden=true;
    if(dialog.open)dialog.close();
    delete document.body.dataset.practice;
    course=phase=input=exampleFile=null;
    $("expression").placeholder=originalPlaceholder;
    isExample=reviewing=usedSlide=freeFormula=fromSquareButton=false;
    app.restore(keep);
    if(!keep)window.scrollTo({left:scroll[0],top:scroll[1],behavior:"instant"});
    (keep?$("edit-target"):origin)?.focus({preventScroll:true});
  }
  skip.onclick=leavePractice;
  back.onclick=previous;
  return {choose,csvDialog,loaded,preview,validate,plotted,select,exportDialog,completed};
}
