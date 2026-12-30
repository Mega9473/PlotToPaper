import { icon,icons } from "./icons.js";
import { bindExpressionInput,inspectDataTable,plotWindow,readDataFile,readPastedCells } from "./input.js";
import { mountDataEditor } from "./data-editor.js";
import { mountInspector } from "./inspector.js";
import { projectModel,legendPowers } from "./project.js";
import { mountParameters } from "./parameters.js";
import { renderFigure,saveFigure,rasterDimensions } from "./figure.js";
import { mountPreviewPan } from "./preview-pan.js";
import { mountSlidePreview } from "./slide-preview.js";
import { mountMobileSeries } from "./mobile-series.js";
import { mountFigurePlacement } from "./figure-placement.js";
import { mountPreviewEdit } from "./preview-edit.js";
import { mountControlHelp } from "./control-help.js";
import { mountGuideTour } from "./guide-tour.js";
import { mountPractice } from "./practice.js";
import { mountGraphTabs } from "./graph-tabs.js";
import { mountSeriesOrder } from "./series-order.js";
import { openBulkStyle } from "./bulk-style.js";
import { repairFunctionCalls } from "./math.js";

function start(){
 const $=id=>document.getElementById(id);
 const esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 // The optional sample is isolated. Normal URLs must continue to open existing work.
 const demo=new URLSearchParams(location.search).get("demo")==="slide";
 const space=demo?"plotpress.demo.slide.":"plotpress.";
 if(demo){
   const exit=document.createElement("a");
   exit.href=location.pathname;
   exit.id="leave-example";
   exit.textContent="見本を閉じる";
   exit.title="通常の作図画面に戻ります　見本は別に保存されます";
   $("save-status").before(exit);
 }
 const strokeStyle=$("series-form").elements.namedItem("stroke-pattern");
 const KEY=space+"project.v1",STYLE_KEY=space+"style.v1",GUIDE_KEY=space+"guide.v1";
 const TABLE_KEY=space+"manual.v1";
 let hasTableDrafts=false;
 const {palette,chartLabels,newChart,example,compute,encodeWorkspace,decodeWorkspace,usesCategories,mergeProjects,maxTabs,styleOnly,fontLayoutFor,legendPositionFor,axisDirectionsFor,textOverridesFor,axisWidthsFor,isCategorical,filterComparisons,lineWidthFor,styleSeries,maxComparisons}=projectModel;
 let opened={projects:[example("blank")],active:0}, initialMessage="", tabSerial=0;
 const siteTitle=document.title, blankProjectName=opened.projects[0].name;
 function updateFigureName(name){
   $("pname").textContent=name;
   document.title=name===blankProjectName?siteTitle:`${name} | Plotpress`;
 }
 let hasSavedProject=false;
 try{const raw=localStorage.getItem(KEY);if(raw){opened=decodeWorkspace(JSON.parse(raw));hasSavedProject=true;}}catch{initialMessage="保存した図を読み込めませんでした";}
 if(demo&&!hasSavedProject){
   const sample=example("decay");
   Object.assign(sample.settings,{widthMm:240,heightMm:135,fontSizePt:20,axisWidthPt:1.25,lineWidthPt:2.25,xLabel:"Time (s)",yLabel:"Amplitude (a.u.)"});
   sample.name="減衰振動の見本";
   opened={projects:[sample],active:0};
   hasSavedProject=true;
 }
 const editLabels={figure:"図全体",x:"横軸",y:"左の縦軸",y2:"右の縦軸",legend:"凡例",title:"図タイトル"};
 function tabFor(project){
   return {id:String(++tabSerial),project,selection:project.series[0]?.id??null,
     editTarget:{type:project.series.length?"figure":"series"},seriesDrafts:new Map(),past:[],future:[],zoom:1,
     slide:{enabled:false,automatic:false,size:"wide",reference:"talk",x:0,y:0}};
 }
 let tabs=opened.projects.map(tabFor),activeTab=tabs[opened.active],project=activeTab.project,graphTabs;
 if(demo)activeTab.slide.enabled=true;
 let selection=project.series[0]?.id??null,source="formula",color=palette[0],lastView=compute(project),inspector,zoom=1,format="svg",toastTimer;
 let past=[],future=[],lastGroup="",lastEdit=0,lastRows=null,lastLineWidth=null,lastDomain="";
 let exportDpi=600;
 let parameterEditor,dataEditor,dataFileName="",kindChosen=false,mayRefit=false;
 let controlHelp,manualDraft=null,figurePlacement,previewEdit;
 let seriesPreview=null, pendingSeries=false, previewTimer=0, editorBaseline;
 const decision=$("series-decision");
 let listedSeries,listedSecondAxis,legendSeries,shownLegendId,shownLegendTab;
 const dialog=$("dialog");
 const guideTour=mountGuideTour();
 let practiceWorkspace=null;
 const practice=mountPractice({
   dialog,openDialog,guideTour,begin:beginPractice,restore:restoreWorkspace,
   reset:resetPractice,selectFigure:()=>targetEditor({type:"figure"},false),
   series:()=>project.series[0],
   selectSeries:()=>targetEditor({type:"series",id:project.series[0].id},false),
   discard:discardSeries,canKeep:()=>practiceWorkspace.canKeep,
   showSlide:enabled=>slidePreview.toggle(enabled)
 });
 const minZoom=.5,maxZoom=2;
 const previewPan=mountPreviewPan($("artboard"),{onWheelZoom:factor=>setZoom(zoom*factor)});
 let slideDraft=null;
 const canResizeSlide=()=>!manualDraft&&!pendingSeries;
 const slidePreview=mountSlidePreview({
   getTab:()=>activeTab,canResize:canResizeSlide,
   onViewChange:openSize=>{
     if(openSize&&canResizeSlide())targetEditor({type:"figure"},false);
     zoom=1;refreshFigure();previewPan.center();
   },
   resize:(widthMm,heightMm)=>{
     if(!canResizeSlide())return;
     const settings={...project.settings,widthMm,heightMm};
     const next={...project,settings};
     try{
       slideDraft={project:next,view:compute(next)};
     }catch(error){notify(error.message);return;}
     inspector.setSettings(settings);
     refreshFigure();
   },
   finish:save=>{
     if(!slideDraft)return;
     const {project:next,view}=slideDraft;
     slideDraft=null;
     if(save&&canResizeSlide()&&(next.settings.widthMm!==project.settings.widthMm||next.settings.heightMm!==project.settings.heightMm)){
       commit(next,"",view);
     }else{
       inspector.setSettings(project.settings);
       refreshFigure();
     }
   }
 });
 const rowMap=new Map();
 const number=n=>Number(n.toFixed(2)).toString();
 function notify(text){
   if(practiceWorkspace)return;
   $("toast").querySelector("span").textContent=text;$("toast").classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>$("toast").classList.remove("show"),2600);
 }
 function showSaveStatus(message,description=message){
   const status=$("save-status"),label=status.querySelector("span");
   if(label.textContent!==message)label.textContent=message;
   status.title=description;
   status.classList.toggle("needs-file",description!==message);
 }
 function persist(){
   activeTab.project=project;
   if(practiceWorkspace){showSaveStatus("練習中 · 自動保存なし");return;}
   saveTableDrafts();
   try{localStorage.setItem(KEY,JSON.stringify(encodeWorkspace(tabs,activeTab.id)));hasSavedProject=true;showSaveStatus("この端末に保存済み");}
   catch{showSaveStatus("ファイルに保存してください","ブラウザーに保存できませんでした。「ファイル」からプロジェクトを保存できます");}
 }
 function openDialog(title,html,wide=false){
   const content=$("dialog-content");
   content.onclick=null;
   dialog.classList.remove("guide-dialog");
   $("dialog-title").textContent=title;content.innerHTML=html;icons(content);dialog.classList.toggle("large-dialog",wide);
   if(!dialog.open)dialog.showModal();
   else content.querySelector("[autofocus]")?.focus();
   controlHelp?.refreshDialog();
 }
 function openHelp(origin=document.activeElement){
   const details=`<details class="quick-guide-help">
     <summary>よく使う操作</summary>
     <dl>
       <dt>CSVの列を指定</dt><dd>横軸と縦軸の列と描画方法を選び、プレビューを確認してから「この設定で描く」</dd>
       <dt>線を重ねる</dt><dd>図の下の「系列を追加」から追加できます　別の縦軸を使うときは「描画方法と縦軸」で右軸を選んでください</dd>
       <dt>原稿に合わせる</dt><dd>「編集対象 → 図全体」のテンプレートで Word や PowerPoint のサイズを選ぶ</dd>
       <dt>あとで編集する</dt><dd>「ファイル → プロジェクトを保存」で数式・データ・設定を保存</dd>
     </dl>
   </details>`;
   openDialog("使い方",`
     <ol class="quick-guide">
       <li><strong>図を作る</strong><span>「新しい図」でグラフの種類と入力方法を選べます</span></li>
       <li><strong>図を整える</strong><span>図の線や軸を選ぶと、その部分の設定が開きます</span></li>
       <li><strong>図を保存</strong><span>「図を出力」で保存形式とファイル名を指定できます</span></li>
     </ol>
     ${details}
     <div class="guide-entrypoints">
       <button id="guide-tour-start" class="text-button small" type="button">チュートリアル</button>
       <button id="guide-detail" class="text-button small" type="button">詳しい使い方</button>
     </div>
     <div class="dialog-actions"><button class="text-button" type="button" data-close autofocus>閉じる</button></div>`);
   $("guide-tour-start").onclick=()=>practice.choose(origin,()=>openHelp(origin));
   $("guide-detail").onclick=()=>openGuideManual(origin);
 }
 function openGuideManual(origin){
   openDialog("詳しい使い方",$("guide-manual").innerHTML,true);
   dialog.classList.add("guide-dialog");
   const scroll=$("guide-manual-scroll");
   $("guide-back").onclick=()=>{
     openHelp(origin);
     $("guide-detail").focus({preventScroll:true});
   };
   $("guide-to-index").onclick=()=>{
     scroll.scrollTop=0;
     $("guide-index").focus({preventScroll:true});
   };
   $("dialog-content").onclick=event=>{
     const id=event.target.closest("[data-guide-to]")?.dataset.guideTo;
     if(!id)return;
     const heading=$(id);
     scroll.scrollTop+=heading.getBoundingClientRect().top-scroll.getBoundingClientRect().top-8;
     heading.focus({preventScroll:true});
   };
 }
 function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement("a");a.download=name;a.href=url;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);}
 const stem=name=>name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,"_")||"figure";
 function setZoom(value){
   const next=Math.max(minZoom,Math.min(maxZoom,value));
   if(next===zoom)return false;
   zoom=next;rescale();return true;
 }
 function rescale(){
   const stage=$("artboard");
   stage.classList.toggle("preview-zoomed",zoom>1);
   const p=getComputedStyle(stage),usableW=stage.clientWidth-parseFloat(p.paddingLeft)-parseFloat(p.paddingRight),usableH=stage.clientHeight-parseFloat(p.paddingTop)-parseFloat(p.paddingBottom);
   const shown=slideDraft??manualDraft??seriesPreview;
   slidePreview.layout((shown?.project??project).settings,usableW,usableH,zoom);
   previewPan.layout(zoom);
   $("zoom-fit").textContent=zoom===1?"全体表示":"表示 "+Math.round(zoom*100)+"%";
   $("zoom-fit").title="表示倍率だけを全体表示に戻す　出力サイズは変わりません";
   $("zoom-out").disabled=zoom<=minZoom;$("zoom-in").disabled=zoom>=maxZoom;
 }
 function ruler(axis,mm){
   const marks=[];const step=mm>160?50:mm<65?10:20;
   for(let n=0;n<=mm;n+=step)marks.push(`<em style="${axis==="x"?"left":"top"}:${100*n/mm}%">${n||"0"}</em>`);
   return `<div class="sheet-ruler ${axis}" aria-hidden="true">${marks.join("")}</div>`;
 }
 function fontCollision(svg,settings){
   if(settings.fontLayoutMode==="text"){
     return svg.dataset.textLayout==="overflow"?"選んだ文字サイズでは一部の文字が収まりきりません":"";
   }
   const layoutSize=settings.layoutFontSizePt;
   if(layoutSize==null||Math.max(settings.fontSizePt,...Object.values(settings.textSizes??{}))<=layoutSize)return "";
   const frame=svg.getBoundingClientRect();
   if(!frame.width||!frame.height)return "";
   const tolerance=.35*frame.width/svg.viewBox.baseVal.width;
   const boxes=Array.from(svg.querySelectorAll("text"),node=>node.getBoundingClientRect()).filter(box=>box.width&&box.height);
   if(boxes.some(box=>box.left<frame.left-tolerance||box.right>frame.right+tolerance||box.top<frame.top-tolerance||box.bottom>frame.bottom+tolerance)){
     return "固定した配置では文字が図の外にはみ出しています";
   }
   boxes.sort((a,b)=>a.top-b.top);
   for(const [i,a] of boxes.entries()){
     for(let j=i+1;j<boxes.length&&boxes[j].top<a.bottom-tolerance;j++){
       const b=boxes[j];
       if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>tolerance)return "固定した配置では文字が重なっています";
     }
   }
   return "";
 }
 function changePlacement(patch){
   if(Object.keys(patch).every(key=>project.settings[key]===patch[key]))return true;
   try{
     const settings={...project.settings,...patch};
     commit({...project,settings});inspector.setSettings(settings);
     return true;
   }catch(error){notify(error.message);return false;}
 }
 function previewSeries(id){
   return project.series.find(series=>String(series.id)===String(id)&&series.visible);
 }
 function renameSeries(id,value){
   const series=previewSeries(id);
   if(!series)throw Error("表示中の系列を選んでください");
   const name=value.trim();
   if(!name||name.length>70)throw Error("凡例名は1〜70文字で入力してください");
   if(name===series.name)return true;
   const renamed=styleSeries(series,{name,autoLegend:false});
   commit({...project,series:project.series.map(item=>item===series?renamed:item)});
   if(selection===series.id){
     const field=$("series-name");
     if(field.value===(series.autoLegend?"":series.name))field.value=name;
     field.placeholder="系列名";
     editorBaseline=editorValues();
   }
   const saved=activeTab.seriesDrafts.get(series.id);
   if(saved && saved.values["series-name"]===(series.autoLegend?"":series.name))saved.values["series-name"]=name;
   return true;
 }
 function updateNote(hover){
   const bar=$("preview-meta"),note=$("work-note");
   const available=bar.clientWidth-$("size-shortcut").offsetWidth-24;
   const narrow=available<251;
   const action=matchMedia("(pointer:coarse)").matches?"タップ":"クリック";
   const drawn=lastView.curves.some(c=>c.visible);
   const suggest=!manualDraft&&!project.series.length&&source==="formula"&&!pendingSeries&&!$("expression").value.trim();
   $("try-formula").hidden=!suggest;
   $("size-shortcut").disabled=Boolean(manualDraft);
   const apply=$("preview-apply");
   apply.hidden=!(pendingSeries&&seriesPreview&&!practiceWorkspace&&!manualDraft&&
     !$("plot-submit").disabled&&matchMedia("(max-width:760px)").matches);
   if(!apply.hidden)apply.textContent=$("plot-submit").textContent.trim();
   const item=hover?.type==="series"?previewSeries(hover.id):null;
   const label=item?.name||(hover?.type==="axis"?editLabels[hover.id]:editLabels[hover?.type]);
   let text="";
   if(manualDraft)text="入力表から作図";
   else if(pendingSeries)text=!seriesPreview?(narrow?"入力を確認":"入力欄で設定を確認してください"):
     (narrow?"編集中":selection==null?"プレビュー中　「図に追加」で確定":"編集中　「変更を反映」で確定");
   else if(label)text=narrow?label:label+"　"+action+"で編集";
   else if(drawn&&slidePreview.active())text=available<179?"線を"+action+"で編集":
     available<323?action+"で編集　ドラッグで移動":"線や軸を"+action+"で編集　ドラッグで移動　右下でサイズ変更";
   else if(drawn)text=narrow?"線や点を"+action:"線・点・軸を"+action+"すると設定が開きます";
   else if(!suggest)text=project.series.length?"全系列が非表示です":"入力すると図が表示されます";
   if(source==="data"&&pendingSeries&&seriesPreview&&selection==null&&!narrow)text="プレビュー中　「この設定で描く」で確定";
   if(!apply.hidden)text=available<166?"":"編集中";
   if(note.textContent!==text)note.textContent=text;
   note.classList.toggle("pending",pendingSeries);
   note.classList.toggle("pointing",Boolean(label)&&!pendingSeries);
 }
 function refreshFigure(){
   const draft=slideDraft??manualDraft??seriesPreview;
   const shown=draft?.project??project,s=shown.settings;
   const view=draft?.view??lastView;
   $("sheet").innerHTML=view.svg+ruler("x",s.widthMm)+ruler("y",s.heightMm);
   const root=$("sheet").querySelector("svg");
   $("sheet-size").textContent=`${number(s.widthMm)} × ${number(s.heightMm)} mm`;
   $("size-shortcut").title="出力サイズを変更　"+$("sheet-size").textContent;
   $("font-summary").textContent=`${s.fontFamily}  ·  ${number(s.fontSizePt)} pt`;
   $("series-width").placeholder=`${number(s.lineWidthPt)}（共通）`;
   const hasDrawing=view.curves.some(c=>c.visible);
   $("export").disabled=!hasDrawing;rescale();
   updateNote();
   figurePlacement?.refresh();
   previewEdit?.refresh();
   if(!manualDraft){
     const frame=root.querySelector(".plot-frame"),bounds=root.viewBox.baseVal;
     if(frame&&bounds.width&&bounds.height){
       inspector?.setPlotSize(Number(frame.getAttribute("width"))*s.widthMm/bounds.width,
         Number(frame.getAttribute("height"))*s.heightMm/bounds.height);
     }else inspector?.setPlotSize(NaN,NaN);
     inspector?.setCategorical(view.categorical);
     inspector?.setSecondaryAxis(root.dataset.y2Min!==undefined);
     if(root.dataset.y2Min!==undefined)inspector?.setSecondAutoRange(Number(root.dataset.y2Min),Number(root.dataset.y2Max));
     inspector?.setLayoutWarning(fontCollision(root,s));
   }
   const comparisonButton=$("manage-comparisons");
   const count=shown.comparisons?.length??0;
   comparisonButton.hidden=!count&&view.curves.reduce((total,c)=>total+(c.visible?(c.groups?.length??0):0),0)<2;
   comparisonButton.querySelector("span").textContent=count?`有意差 (${count})`:"有意差";
   if(!manualDraft&&s.yMin==null){
     const lower=root.dataset.yMin,upper=root.dataset.yMax;
     if(lower!=null&&upper!=null)inspector?.setAutoRange(Number(lower),Number(upper));
   }
 }
 function rowHtml(){
   return `<button type="button" class="series-order-grip" aria-haspopup="dialog"></button>
     <button type="button" class="row-style" data-op="appearance"><i class="swatch-line"></i></button>
     <button class="row-name" data-op="edit"></button><span class="row-expression"></span>
     <div class="row-tools"><button class="icon-button eye" data-op="eye">${icon("eye")}</button><button class="icon-button" data-op="edit">${icon("edit")}</button><button class="icon-button" data-op="delete">${icon("trash")}</button></div>`;
 }
 function symbolText(name){return name==="lambda"?"λ":name;}
 function assignments(parameters={}){
   return Object.entries(parameters).map(([key,value])=>symbolText(key)+"="+value).join(", ");
 }
 function formulaCaption(expression,parameters){
   const values=assignments(parameters);
   expression=legendPowers(expression);
   return (values?`${expression} (${values})`:expression).slice(0,70);
 }
 function commonSymbol(records){
   const names=new Set(records.filter(c=>c.source==="formula").map(c=>symbolText(c.independent||"x")));
   return names.size===1?[...names][0]:null;
 }
 function dataRange(points){
   let min=Infinity,max=-Infinity;
   for(const p of points){min=Math.min(min,p.x);max=Math.max(max,p.x);}
   if(min===max){const pad=Math.max(1,Math.abs(min)*.05);min-=pad;max+=pad;}
   return {xMin:min,xMax:max};
 }
 function paintSwatch(stroke,c){
   stroke.style.color=c.color;
   stroke.style.borderTopStyle=c.kind==="scatter"?"none":c.style;
   stroke.style.borderTopWidth=Math.max(1,Math.min(8,(c.widthPt??project.settings.lineWidthPt)*1.8))+"px";
   stroke.classList.toggle("with-point",c.kind==="scatter"||c.kind==="line-scatter");
 }
 function refreshRows(){
   const shown=seriesPreview?.project??project;
   const adding=shown.series.length>project.series.length;
   $("count").textContent=shown.series.length;
   const csvButton=$("open-csv"),hasSeries=Boolean(project.series.length);
   csvButton.querySelector("[data-csv-label]").textContent=hasSeries?"CSVを追加":"CSVを開く";
   csvButton.setAttribute("aria-label",hasSeries?"今の図にCSVを追加":"CSVを開く");
   csvButton.title=hasSeries?"現在の図に系列として追加":"CSVファイルを読み込む";
   document.querySelector("[data-file='csv'] [data-csv-label]").textContent=hasSeries?"今の図にCSVを追加":"CSVファイルを開く";
   for(const [id,row] of rowMap){if(!project.series.some(c=>c.id===id)){row.remove();rowMap.delete(id);}}
   $("series-list").querySelector(".empty,.draft-row")?.remove();
   project.series.forEach((record,i)=>{
     const c=seriesPreview?.project.series[i]??record;
     let row=rowMap.get(c.id);
     if(!row){row=document.createElement("div");row.className="series-row";row.dataset.id=c.id;row.innerHTML=rowHtml();rowMap.set(c.id,row);}
     if($("series-list").children[i]!==row)$("series-list").insertBefore(row,$("series-list").children[i]??null);
     const selected=activeTab.editTarget.type==="series"&&c.id===selection;
     const grip=row.querySelector(".series-order-grip");
     grip.disabled=project.series.length<2;
     grip.setAttribute("aria-label",c.name+"を並べ替え");
     grip.title="ドラッグで並べ替え（↑・↓キーでも移動）";
     row.classList.toggle("active",selected);row.classList.toggle("off",!c.visible);
     paintSwatch(row.querySelector(".swatch-line"),c);
     const name=row.querySelector(".row-name");name.textContent=c.name;name.setAttribute("aria-pressed",String(selected));
     const desc=row.querySelector(".row-expression");
     if(c.source==="data"){
       const table=projectModel.tableFor(c),{sourceCount,groups}=table;
       if(groups)desc.textContent=c.kind==="box"?`箱ひげ図 · ${groups.length} 群 · ${sourceCount.toLocaleString("ja-JP")} 点`:`${c.kind==="bar"?"棒グラフ":"EMM"} · ${groups.length} 群`;
       else{
         const windowed=plotWindow(table,(seriesPreview?.project??project).settings,c.kind);
         const drawn=windowed.drawn??windowed.points.length,available=windowed.inRange??sourceCount;
         desc.textContent=available>drawn?`${available.toLocaleString()} → ${drawn.toLocaleString()} 点（間引き）`:
           (available<sourceCount?"範囲内 ":"")+drawn.toLocaleString()+" 点";
         if(c.id===selection&&source==="data")dataEditor.showPlotted(windowed);
       }
     }else desc.textContent=[c.expression,assignments(c.parameters)].filter(Boolean).join(" · ");
     if(c.yAxis==="right")desc.textContent="右軸 · "+desc.textContent;
     if(pendingSeries&&c!==record&&c.id===selection){
       const label=document.createElement("strong");
       label.className="editing-label";label.textContent="編集中";
       desc.prepend(label);
     }
     desc.title=desc.textContent;
     for(const el of row.querySelectorAll("[data-op]")){
       const op=el.dataset.op;
       const labels={appearance:"の見た目を編集",eye:"の表示",edit:"を編集",delete:"を削除"};
       el.setAttribute("aria-label",c.name+labels[op]);
       el.title=c.name+(op==="eye"?(c.visible?"を非表示":"を表示"):labels[op]);
       if(op==="eye")el.setAttribute("aria-pressed",c.visible);
     }
   });
   if(adding){
     const c=shown.series.at(-1);
     const row=document.createElement("div");
     row.className="series-row draft-row";
     row.innerHTML='<i class="swatch-line"></i><span class="row-name"></span><span class="row-expression"></span><strong class="editing-label">編集中</strong>';
     paintSwatch(row.firstElementChild,c);
     row.querySelector(".row-name").textContent=c.name;
     const desc=row.querySelector(".row-expression");
     if(c.source==="formula")desc.textContent=[c.expression,assignments(c.parameters)].filter(Boolean).join(" · ");
     else{
       const table=plotWindow(projectModel.tableFor(c),shown.settings,c.kind);
       dataEditor.showPlotted(table);
       desc.textContent=(c.yAxis==="right"?"右軸 · ":"")+(table.groups?table.groups.length+" 群":(table.drawn??table.points.length).toLocaleString()+" 点");
     }
     $("series-list").append(row);
   }else if(!hasSeries)$("series-list").insertAdjacentHTML("beforeend",'<p class="empty">数式や表データを入力して系列を追加します</p>');
   $("bulk").disabled=!project.series.length;
   $("bulk-style").hidden=project.series.length<2;
   const any=project.series.some(c=>c.visible);
   $("bulk").textContent=any?"すべて非表示":"すべて表示";
 }
 function refresh(){
   const name=(manualDraft?.project??project).name;
   updateFigureName(name);refreshFigure();
   activeTab.project=project;
   renderGraphTabs();
   const domain=project.settings.xMin+"/"+project.settings.xMax;
   if(lastRows!==project.series||lastLineWidth!==project.settings.lineWidthPt||lastDomain!==domain){
     lastDomain=domain;
     refreshRows();lastRows=project.series;lastLineWidth=project.settings.lineWidthPt;
   }
   const editing=Boolean(manualDraft);
   $("undo").disabled=editing||!past.length;$("redo").disabled=editing||!future.length;
   $("expand").disabled=$("font-shortcut").disabled=$("open-csv").disabled=editing;
   $("jump-to-format").hidden=editing;
   $("series-list").closest(".series-panel").hidden=editing;
   refreshEditor();
 }
 function editTargetValue(){
   const {type,id}=activeTab.editTarget;
   if(type==="series")return "series:"+(selection??"new");
   return type==="axis"?id:type;
 }
 function refreshEditor(){
   const picker=$("edit-target"), hasRight=$("sheet").firstElementChild?.hasAttribute("data-y2-min")??false;
   if(listedSeries!==project.series||listedSecondAxis!==hasRight){
     listedSeries=project.series;listedSecondAxis=hasRight;
     const plot=new Option(editLabels.figure,"figure");
     const axes=new Option(editLabels.x,"x");
     const items=[plot,axes,new Option(hasRight?editLabels.y:"縦軸","y")];
     if(hasRight)items.push(new Option(editLabels.y2,"y2"));
     items.push(new Option(editLabels.legend,"legend"),new Option(editLabels.title,"title"));
     const group=document.createElement("optgroup");group.label="系列";
     for(const item of project.series)group.append(new Option(item.name+(item.visible?"":"（非表示）"),"series:"+item.id));
     group.append(new Option("系列を追加","series:new"));
     picker.replaceChildren(...items,group);
   }
   if(!Array.from(picker.options).some(option=>option.value===editTargetValue()))activeTab.editTarget={type:"figure"};
   const target=activeTab.editTarget,isSeries=target.type==="series";
   $("target-bar").hidden=Boolean(manualDraft);
   $("manual-editor").hidden=!manualDraft;
   $("series-editor").hidden=Boolean(manualDraft)||!isSeries;
   $("figure-section").hidden=Boolean(manualDraft)||isSeries;
   picker.value=editTargetValue();
   if(!isSeries)inspector?.setTarget(target.type==="axis"?target.id:target.type);
   updateLegendEditor(!manualDraft&&target.type==="legend");
   if(manualDraft||target.type==="legend"||target.type==="figure"||isSeries&&selection==null)previewEdit?.clearSelection();
   else previewEdit?.select(isSeries?{type:"series",id:String(selection)}:target);
   figurePlacement?.setSelected(!manualDraft&&target.type==="legend");
   for(const row of rowMap.values()){
     const isSelected=isSeries&&!manualDraft&&row.dataset.id===String(selection);
     row.classList.toggle("active",isSelected);
     row.querySelector(".row-name").setAttribute("aria-pressed",String(isSelected));
   }
 }
 function targetEditor(target,reveal=true){
   if(manualDraft)return;
   if(target.type==="series"){
     const id=target.id==null?null:Number(target.id);
     if(id!==selection){
       activeTab.seriesDrafts.set(selection,captureSeriesEditor());
       loadEditor(id);
       const draft=activeTab.seriesDrafts.get(id);
       if(draft)restoreSeriesEditor(draft);
     }
     if(reveal&&id!=null&&!practiceWorkspace&&!pendingSeries){
       $("series-input").open=false;
       $("series-appearance").open=true;
     }
   }
   activeTab.editTarget=target;
   refreshEditor();
   const panel=$("edit-target").closest(".controls");
   panel.scrollTop=0;
   if(reveal&&matchMedia("(max-width:760px)").matches){
     if(!practiceWorkspace&&target.type==="series"&&target.id!=null&&innerHeight>=650){
       const area=$("artboard").getBoundingClientRect(),colors=$("swatches").getBoundingClientRect();
       const top=Math.min(panel.getBoundingClientRect().top-8,Math.max(area.top-8,colors.bottom+32-innerHeight));
       window.scrollBy({top,behavior:"instant"});
     }else panel.scrollIntoView({block:"start"});
   }
 }
 function updateLegendEditor(visible){
   const form=$("legend-entry-form"), picker=$("legend-entry-select");
   form.hidden=!visible||!project.series.some(item=>item.visible);
   if(form.hidden)return;
   if(legendSeries!==project.series){
     legendSeries=project.series;
     picker.replaceChildren(...project.series.filter(item=>item.visible).map(item=>new Option(item.name,item.id)));
   }
   const item=previewSeries(activeTab.legendId)??previewSeries(picker.options[0]?.value);
   const input=$("legend-entry-name");
   if(shownLegendTab!==activeTab||shownLegendId!==item.id||input.defaultValue!==item.name){
     shownLegendTab=activeTab;
     shownLegendId=item.id;
     input.defaultValue=input.value=item.name;
     $("legend-entry-error").hidden=true;
   }
   activeTab.legendId=item.id;
   picker.value=item.id;
 }
 function commit(next,group="",rendered=compute(next)){
   if(manualDraft){
     manualDraft=null;$("manual-entry-pane").replaceChildren();
   }
   const now=Date.now();
   if(!group||group!==lastGroup||now-lastEdit>650){past.push(project);if(past.length>40)past.shift();}
   lastEdit=now;lastGroup=group;future=[];project=next;lastView=rendered;refresh();persist();
 }
 function activateTab(tab){
   if(!tab||tab===activeTab)return;
   slidePreview.cancel();
   const view=tab.view??compute(tab.project);
   const pane=$("manual-entry-pane");
   Object.assign(activeTab,{project,view:lastView,selection,past,future,zoom,
     editor:captureSeriesEditor(),manualDraft,manualForm:manualDraft?pane.firstElementChild:null});
   activeTab=tab;project=tab.project;lastView=view;
   selection=tab.selection;past=tab.past;future=tab.future;zoom=tab.zoom;lastGroup="";
   manualDraft=tab.manualDraft??null;
   pane.replaceChildren(...(tab.manualForm?[tab.manualForm]:[]));
   inspector.setSettings(project.settings);loadEditor(selection);
   if(tab.editor)restoreSeriesEditor(tab.editor);
   refresh();$("edit-target").closest(".controls").scrollTop=0;previewPan.center();persist();
   if(manualDraft){
     if(!tab.manualForm)mountManualForm();
     else showManualStatus();
   }
 }
 // Practice uses the normal editors and renderers, in a temporary tab list.
 // Keep the original objects (including drafts, manual form nodes and history).
 function beginPractice(course){
   const status=$("save-status");
   practiceWorkspace={
     tabs,activeTab,format,exportDpi,pendingSeries,editorBaseline,
     status:status.querySelector("span").textContent,description:status.title,
     legendName:$("legend-entry-name").value,scroll:$("edit-target").closest(".controls").scrollTop,
     canKeep:!manualDraft&&!pendingSeries&&tabs.length<maxTabs
   };
   clearTimeout(toastTimer);$("toast").classList.remove("show");
   format="svg";
   resetPractice(course);
 }
 function resetPractice(course,editor){
   const blank=newChart("xy");
   blank.name=course==="csv"?"CSVの練習":"数式の練習";
   const tab=tabFor(blank);
   if(editor)tab.editor=editor;
   tabs=[tab];
   activateTab(tab);
   if(editor)queuePreview();
 }
 function restoreWorkspace(keep){
   const saved=practiceWorkspace,exercise=project,slide=activeTab.slide;
   tabs=saved.tabs;format=saved.format;exportDpi=saved.exportDpi;
   activateTab(saved.activeTab);
   editorBaseline=saved.editorBaseline;
   $("legend-entry-name").value=saved.legendName;
   $("edit-target").closest(".controls").scrollTop=saved.scroll;
   showSaveStatus(saved.status,saved.description);
   practiceWorkspace=null;
   syncSubmit();
   if(saved.pendingSeries)queuePreview();
   if(keep&&saved.canKeep){
     appendPlots([exercise],{replaceBlank:true});
     if(slide.enabled){activeTab.slide=slide;refreshFigure();}
   }
 }
 function renderGraphTabs(){
   graphTabs?.render(tabs.map(tab=>({id:tab.id,name:displayedProject(tab).name})),activeTab.id);
 }
 function displayedProject(tab){
   return draftForTab(tab)?.project??tab.project;
 }
 function renameTab(id){
   const tab=tabs.find(item=>item.id===id);
   if(!tab)return;
   const original=displayedProject(tab);
   openDialog("図の名前を変更",`<form id="name-form"><label class="chart-name-field" for="name-field">図の名前<input id="name-field" maxlength="100" required autofocus autocomplete="off" value="${esc(original.name)}"></label><div class="dialog-actions"><button type="button" class="text-button" data-close>キャンセル</button><button type="submit" class="action-primary">変更する</button></div></form>`);
   const field=$("name-field");
   field.select();
   field.oninput=()=>field.setCustomValidity("");
   $("name-form").onsubmit=event=>{
     event.preventDefault();
     const name=field.value.trim();
     if(!name){field.setCustomValidity("図の名前を入力してください");field.reportValidity();return;}
     if(name!==original.name){
       if(draftForTab(tab)){
         original.name=name;
         if(tab===activeTab)updateFigureName(name);
         saveTableDrafts();
         renderGraphTabs();
       }else if(tab===activeTab){
         commit({...project,name});
       }else{
         tab.past.push(tab.project);
         if(tab.past.length>40)tab.past.shift();
         tab.future=[];
         tab.project={...tab.project,name};
         renderGraphTabs();persist();
         if(manualDraft)showManualStatus();
       }
     }
     dialog.close();
   };
 }
 function reorderTab(id,beforeId){
   const tab=tabs.find(entry=>entry.id===id);
   if(!tab||id===beforeId)return;
   const reordered=tabs.filter(entry=>entry!==tab);
   const index=beforeId==null?reordered.length:reordered.findIndex(entry=>entry.id===beforeId);
   if(index<0||tabs.indexOf(tab)===index)return;
   reordered.splice(index,0,tab);
   tabs=reordered;
   renderGraphTabs();
   persist();
   if(manualDraft)showManualStatus();
 }
 function appendPlots(projects,{index=0,replaceBlank=false,finishManual=false,after=activeTab}={}){
   const emptyEditor=!$("expression").value.trim()&&!dataEditor.sourceText().trim();
   const canReuse=replaceBlank&&tabs.length===1&&!hasSavedProject&&!project.series.length&&(finishManual||!manualDraft&&emptyEditor);
   if(tabs.length+projects.length-(canReuse?1:0)>maxTabs)throw Error(`図のタブは${maxTabs}個まで開けます。`);
   const added=projects.map(tabFor);
   added[index].view=compute(added[index].project);
   if(finishManual){manualDraft=null;$("manual-entry-pane").replaceChildren();}
   const slot=tabs.indexOf(canReuse?activeTab:after);
   tabs.splice(slot+(canReuse?0:1),canReuse?1:0,...added);
   activateTab(added[index]);
 }
 function updateProject(next,finishManual=false){
   appendPlots([next],{replaceBlank:true,finishManual});
 }
 function closeTab(id){
   const tab=tabs.find(entry=>entry.id===id);
   if(!tab)return;
   const remove=()=>{
     const index=tabs.indexOf(tab);
     tabs.splice(index,1);
     if(!tabs.length)tabs.push(tabFor(example("blank")));
     if(tab===activeTab)activateTab(tabs[Math.min(index,tabs.length-1)]);
     else{refresh();persist();if(manualDraft)showManualStatus();}
   };
   const pending=tab===activeTab?captureSeriesEditor():tab.editor;
   if(!tab.project.series.length&&!(tab===activeTab?manualDraft:tab.manualDraft)&&!pending?.values.expression&&!pending?.data.text){remove();return;}
   openDialog("図のタブを閉じる",`<p class="dialog-copy">「${esc(displayedProject(tab).name)}」を閉じます</p>
     <div class="dialog-actions"><button type="button" class="text-button" data-close autofocus>キャンセル</button>
     <button type="button" class="action-primary" id="close-graph-tab">閉じる</button></div>`);
   $("close-graph-tab").onclick=()=>{dialog.close();remove();};
 }
 function duplicateTab(id=activeTab.id){
   const tab=tabs.find(entry=>entry.id===id);
   if(!tab)return;
   if(draftForTab(tab)){notify("入力中の表を作図してから複製してください");return;}
   const original=tab.project;
   try{appendPlots([{...structuredClone(original),name:original.name.slice(0,94)+"（コピー）"}],{after:tab});}
   catch(error){notify(error.message);}
 }
 function openGraphOverview(){
   const cards=tabs.map(tab=>{
     const view=draftForTab(tab)?.view??(tab===activeTab?lastView:tab.view??=compute(tab.project));
     const picture=view.svg.replace(/figure-clip-\d+/g,id=>`overview-${tab.id}-${id}`);
     return `<button type="button" class="graph-overview-card" data-overview-plot="${tab.id}" ${tab===activeTab?'aria-current="true" autofocus':""}>
       <span class="graph-overview-picture" aria-hidden="true">${picture}</span><strong>${esc(displayedProject(tab).name)}</strong></button>`;
   }).join("");
   openDialog("図の一覧",`<div class="graph-overview">${cards}</div>`,true);
   $("dialog-content").onclick=event=>{
     const id=event.target.closest("[data-overview-plot]")?.dataset.overviewPlot;
     if(id){dialog.close();activateTab(tabs.find(tab=>tab.id===id));}
   };
 }
 function draftForTab(tab){
   return tab===activeTab?manualDraft:tab.manualDraft;
 }
 function mergeDroppedTab(sourceId,targetId){
   const source=tabs.find(tab=>tab.id===sourceId),target=tabs.find(tab=>tab.id===targetId);
   if(!source||!target||source===target)return;
   openGraphMerge(target,source);
 }
 function openGraphMerge(baseTab=activeTab,droppedTab=null){
   if(draftForTab(baseTab)||droppedTab&&draftForTab(droppedTab)){notify("入力中の表を作図してから統合してください");return;}
   const base=baseTab.project;
   const categorical=usesCategories(base);
   const choices=droppedTab?[droppedTab]:tabs;
   const candidates=choices.filter(tab=>tab!==baseTab&&!draftForTab(tab)&&tab.project.series.length&&usesCategories(tab.project)===categorical);
   if(!base.series.length||!candidates.length){
     let message="系列がある同じ種類の横軸の図を2つ以上開いてください";
     if(droppedTab)message=!base.series.length||!droppedTab.project.series.length
       ?"両方の図に系列を追加してから統合してください":"横軸の種類が異なります。数値軸どうし、またはカテゴリ軸どうしの図を選んでください";
     openDialog("別の図と重ねる",`<p class="dialog-copy">${message}</p>
       <div class="dialog-actions"><button type="button" class="text-button" data-close autofocus>閉じる</button></div>`);
     return;
   }
   const description=droppedTab
     ?`「${esc(droppedTab.project.name)}」を「${esc(base.name)}」に重ね、新しいタブを作ります`
     :`「${esc(base.name)}」に重ねる図を選ぶと、統合した図が新しいタブに開きます`;
   const fields=candidates.map((tab,i)=>`<label><input type="checkbox" name="merge-plot" value="${i}" ${candidates.length===1?"checked":""}>
     <span>${esc(tab.project.name)}<small>${tab.project.series.length} 系列</small></span></label>`).join("");
   openDialog("別の図と重ねる",`<form id="graph-merge-form">
     <p class="dialog-copy">${description}</p>
     ${droppedTab?"":`<div class="graph-merge-choices" role="group" aria-label="重ねる図">${fields}</div>`}
     <p class="field-hint">${categorical?"同じ群名を同じ横位置に描きます":droppedTab?"共通の横軸に描きます":"横軸の単位が合う図を選んでください"}</p>
     <label class="data-fit" id="graph-merge-axis" hidden><input type="checkbox" id="graph-merge-right"> 追加する図の系列を右軸に描く</label>
     <p class="form-error" id="graph-merge-error" role="alert" hidden></p>
     <div class="dialog-actions"><button type="button" class="text-button" data-close ${droppedTab?"autofocus":""}>キャンセル</button>
     <button type="submit" class="action-primary" id="graph-merge-go">統合する</button></div>
     </form>`);
   const form=$("graph-merge-form"),getSources=()=>droppedTab?[droppedTab.project]:
     Array.from(form.querySelectorAll("input[name=merge-plot]:checked"),input=>candidates[Number(input.value)].project);
   function sync(){
     const donors=getSources();
     $("graph-merge-go").disabled=!donors.length;
     $("graph-merge-axis").hidden=categorical||donors.length!==1||donors[0].series.some(c=>c.yAxis==="right");
     if($("graph-merge-axis").hidden)$("graph-merge-right").checked=false;
   }
   form.addEventListener("change",sync);
   form.onsubmit=event=>{
     event.preventDefault();
     try{
       appendPlots([mergeProjects(base,getSources(),$("graph-merge-right").checked)],{after:baseTab});
       dialog.close();notify("統合した図を新しいタブに作りました");
     }catch(error){$("graph-merge-error").hidden=false;$("graph-merge-error").textContent=error.message;}
   };
   sync();
 }
 function historyMove(redo){
   if(manualDraft)return;
   const from=redo?future:past,to=redo?past:future;if(!from.length)return;
   const next=from[from.length-1];const rendered=compute(next);to.push(project);from.pop();project=next;lastView=rendered;lastGroup="";
   if(selection!==null&&!project.series.some(c=>c.id===selection))selection=project.series[0]?.id??null;
   activeTab.seriesDrafts.clear();
   inspector.setSettings(project.settings);loadEditor(selection);refresh();persist();
 }
 function selectSource(val,resetKind=false){
   source=val;$("formula-pane").hidden=val!=="formula";$("data-pane").hidden=val!=="data";
   document.querySelectorAll("[data-source]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.source===val)));
   if(resetKind){kindChosen=false;$("line-kind").value=val==="data"?($("data-mode").value==="sampled"?"line":"scatter"):"line";}
   $("series-input-label").textContent=selection==null?"入力データ":val==="formula"?"数式を編集":"表データを編集";
   const editing=selection!==null;
   $("series-form").classList.toggle("adding-series",!editing);
   $("plot-submit").innerHTML=icon(editing?"check":"plus")+`<span>${editing?"変更を反映":val==="data"?"この設定で描く":"図に追加"}</span>`;
   syncChartControls();showError();
   updateNote();
 }
 function columnUnit(label){
   const match=label.normalize("NFKC").match(/(?:\(([^()]+)\)|\[([^\[\]]+)\])\s*$/);
   return (match?.[1]??match?.[2]??"").replace(/\s/g,"");
 }
 function otherOnAxis(side){
   return project.series.find(c=>c.id!==selection&&!isCategorical(c)&&(c.yAxis??"left")===side);
 }
 function syncAxisChoices(checkUnits){
   const axis=$("series-y-axis");
   const column=($("y-column").selectedOptions[0]?.textContent??"").replace(/^\d+ · /,"");
   const unit=columnUnit(column),left=otherOnAxis("left"),right=otherOnAxis("right");
   const labels={left:project.settings.yLabel,right:project.settings.y2Label};
   const other={left,right};
   if(checkUnits){
     const side=axis.value||"left",existing=other[side];
     const currentUnit=existing&&(columnUnit(labels[side])||
       (existing.source==="data"&&columnUnit(projectModel.tableFor(existing).yLabel)));
     axis.value=unit&&currentUnit&&unit!==currentUnit?"":side;
   }
   const note=$("data-axis-note");
   note.classList.toggle("needs-axis",!axis.value);
   note.textContent=axis.value?"縦軸の割り当て":"単位が異なります　使う縦軸を選んでください";
   for(const button of $("data-axis-choice").querySelectorAll("button")){
     const side=button.dataset.axisChoice;
     const present=other[side];
     const label=present?labels[side]||present.name:column;
     button.firstElementChild.textContent=(side==="left"?"左軸":"右軸")+(present?"に重ねる":"を使う");
     if(!present&&!project.series.some(c=>(c.yAxis??"left")===side))button.firstElementChild.textContent=(side==="left"?"左軸":"右軸")+"を作る";
     button.lastElementChild.textContent=button.title=label;
     button.setAttribute("aria-pressed",String(side===axis.value));
   }
 }
 function syncChartControls(checkUnits=false){
   const categorical=source==="data"&&$("data-chart-kind").value!=="xy";
   const xy=source==="data"&&!categorical&&!$("data-mapping").hidden;
   const axes=xy&&Boolean(otherOnAxis("left")||otherOnAxis("right"));
   const scatter=!categorical&&$("line-kind").value==="scatter";
   $("line-style").hidden=scatter;
   $("series-width-label").textContent=scatter?"点の太さの基準 (pt)":"線幅 (pt)";
   $("data-drawing").hidden=!xy;
   for(const b of $("data-drawing").querySelectorAll("button"))b.setAttribute("aria-pressed",String(b.dataset.drawing===$("line-kind").value));
   $("line-kind-label").hidden=categorical;
   $("series-plot-options").hidden=categorical;
   $("data-axis-choice").hidden=!axes;
   $("series-axis-field").hidden=categorical;
   if(axes)syncAxisChoices(checkUnits);
   else if(!$("series-y-axis").value)$("series-y-axis").value="left";
   $("series-plot-summary").textContent=[$("line-kind"),$("series-y-axis")]
     .map(field=>field.selectedOptions[0]?.textContent).filter(Boolean).join(" · ");
   syncSubmit();
 }
 function syncSubmit(){
   const idle=selection!==null&&!pendingSeries&&!practiceWorkspace;
   const submit=$("plot-submit");
   submit.disabled=idle||!$("series-y-axis").value;
   submit.classList.toggle("applied",idle);
   if(selection!==null)submit.querySelector("span").textContent=idle?"反映済み":"変更を反映";
 }
 function formulaOutputSymbol(value){
   return /^[\p{Script=Latin}\p{Script=Greek}](?:\([\p{Script=Latin}\p{Script=Greek}]+\))?$/u.test(value);
 }
 function formulaLeftSide(expression){
   const split=expression.search(/[=＝]/u);
   return split<0?"":expression.slice(0,split).normalize("NFKC").replace(/\s+/gu,"");
 }
 function syncFormulaResult(){
   $("formula-result").hidden=Boolean(formulaLeftSide($("expression").value));
 }
 function resetDependent(){
   const label=project.settings[$("series-y-axis").value==="right"?"y2Label":"yLabel"];
   const field=$("dependent");
   field.value=formulaOutputSymbol(label??"")?label:"y";
   field.dataset.original=field.value;
   syncFormulaResult();
 }
 function showError(error){$("series-error").textContent=error?.message||"";$("series-error").hidden=!error;}
 function selectColor(val){
   color=val.toUpperCase();$("hex").textContent=color;$("custom-color").value=color;
   document.querySelectorAll("[data-color]").forEach(b=>{const on=b.dataset.color.toUpperCase()===color;b.setAttribute("aria-pressed",String(on));b.innerHTML=on?icon("check"):"";});
 }
 function preferredChart(){
   const first=project.series[0];
   return first?(isCategorical(first)?first.kind:"xy"):(project.chartKind??"xy");
 }
 function loadEditor(id){
   clearPreview();
   const c=project.series.find(s=>s.id===id);
   const kind=preferredChart();
   dataFileName=c?.dataFileName??"";kindChosen=!!c;mayRefit=false;
   selection=c?.id??null;selectSource(c?.source??(kind==="xy"?"formula":"data"));selectColor(c?.color??palette[project.series.length%palette.length]);
   $("series-input-summary").textContent=c?.source==="data"?(dataFileName||"表データ"):(c?.expression??"");
   $("series-input").open=!c;
   $("series-appearance").open=Boolean(c);
   $("expression").value=c?.expression||"";
   parameterEditor.load(c?.independent,c?.parameters);
   $("series-y-axis").value=c?.yAxis??"left";
   resetDependent();
   $("series-name").value=c?.autoLegend?"":c?.name||"";
   const table=c?.source==="data"?projectModel.tableFor(c):null;
   dataEditor.load(table?c.data:"",c?.mapping??(kind==="xy"?undefined:{mode:kind}),true,{fileName:dataFileName,plot:table});
   $("series-name").placeholder=c?.autoLegend?c.name:"系列名";
   $("series-width").value=c?.widthPt??"";
   strokeStyle.value=c?.style||"solid";$("line-kind").value=c&&!isCategorical(c)?c.kind:"line";$("data-fit").checked=!c;
   $("series-plot-options").open=false;
   syncChartControls();
   if(table?.points){
     const range=dataRange(table.points);
     mayRefit=range.xMin===project.settings.xMin && range.xMax===project.settings.xMax;
   }
   editorBaseline=editorValues();
   refreshRows();
 }
 const draftFields=["expression","dependent","series-y-axis","series-name","line-kind","series-width"];
 function captureSeriesEditor(){
   return {source,color,dataFileName,kindChosen,mayRefit,style:strokeStyle.value,plotOpen:$("series-plot-options").open,
     values:Object.fromEntries(draftFields.map(id=>[id,$(id).value])),
     fit:$("data-fit").checked,inputOpen:$("series-input").open,optionsOpen:$("series-appearance").open,functionsOpen:$("fn-details").open,
     outputOriginal:$("dependent").dataset.original,parameters:parameterEditor.captureState(),data:dataEditor.captureState()};
 }
 function restoreSeriesEditor(state){
   selectSource(state.source);selectColor(state.color);
   ({dataFileName,kindChosen,mayRefit}=state);
   for(const id of draftFields)$(id).value=state.values[id];
   strokeStyle.value=state.style;
   $("series-plot-options").open=state.plotOpen;
   $("dependent").dataset.original=state.outputOriginal;
   $("data-fit").checked=state.fit;
   $("series-input").open=state.inputOpen;
   $("series-appearance").open=state.optionsOpen;$("fn-details").open=state.functionsOpen;
   parameterEditor.restoreState(state.parameters);
   const series=project.series.find(c=>c.id===selection&&c.source==="data");
   dataEditor.restoreState(state.data,series?projectModel.tableFor(series):null);
   syncFormulaResult();syncChartControls();
 }
 function dataFocus(){
   if($("data-mapping").hidden)return $("xy-data");
   if($("data-chart-kind").value!=="xy")return $("group-column");
   return $("data-mode").value==="sampled"?$("data-mode"):$("x-column");
 }
 function startSeries(){
   targetEditor({type:"series"});
   $("series-input").open=true;
   (source==="formula"?$("expression"):dataFocus()).focus();
 }
 function showPlottedOnPhone(){
   if(!matchMedia("(max-width:760px)").matches)return;
   const title=$("preview-title");
   title.tabIndex=-1;
   title.closest(".preview").scrollIntoView({block:"start"});
   title.focus({preventScroll:true});
 }
 function mappingValues(){
   const fields=["data-chart-kind","data-mode","header-mode","data-start-row","sample-rate",
     "group-column","x-column","y-column","lower-column","upper-column"];
   return JSON.stringify([...fields.map(id=>$(id).value),$("bar-intervals").checked]);
 }
 function editorValues(){
   // Keep the potentially large CSV string out of the serialized form state.
   const formula=source==="formula";
   const common=[source,color,$("series-name").value.trim(),$("series-width").value,
     $("series-width").validity.badInput,strokeStyle.value,$("line-kind").value,$("series-y-axis").value];
   if(formula){
     common.push($("expression").value.trim(),$("independent").value,$("dependent").value);
     for(const field of $("parameter-fields").querySelectorAll("input")){
       common.push(field.dataset.parameter,field.value.trim());
     }
   }else common.push($("data-fit").checked);
   return {fields:JSON.stringify(common),mapping:formula?"":mappingValues(),text:formula?"":dataEditor.sourceText()};
 }
 function warnBeforeLeaving(event){
   event.preventDefault();
   event.returnValue=true;
 }
 function setPending(changed){
   if(!practiceWorkspace&&changed!==pendingSeries){
     if(changed)window.addEventListener("beforeunload",warnBeforeLeaving);
     else window.removeEventListener("beforeunload",warnBeforeLeaving);
   }
   pendingSeries=changed;
   syncSubmit();
   updateNote();
   $("series-preview-note").hidden=!changed;
   $("reset-series").hidden=!changed;
   $("save-status").style.visibility=changed?"hidden":"";
 }
 function clearPreview(){
   clearTimeout(previewTimer);
   seriesPreview=null;
   setPending(false);
 }
 function showDraft(next){
   seriesPreview=next?{project:next,view:compute(next)}:null;
   const selected=(next??project).series.find(c=>c.id===selection);
   if(selected&&activeTab.editTarget.type==="series"){
     $("series-input-summary").textContent=selected.source==="formula"?selected.expression:selected.dataFileName||"表データ";
     $("series-name").placeholder=selected.autoLegend?selected.name:"系列名";
   }
   refreshRows();
   refreshFigure();
 }
 function updatePreview(){
   if(!pendingSeries)return;
   if($("plot-submit").disabled){
     if(seriesPreview)showDraft(null);
     return;
   }
   let candidate=null;
   try{
     const {next,item,incompatible}=readSeriesChange(true);
     if(incompatible)throw Error("横軸の種類が異なるため、新しい図に描きます");
     showDraft(next);
     showError();
     candidate=item;
   }catch(error){
     // An incomplete expression must never replace the committed graph.
     if(seriesPreview)showDraft(null);
     showError(error);
   }
   if(practiceWorkspace)practice.preview(candidate);
 }
 function queuePreview(event){
   if(manualDraft||activeTab.editTarget.type!=="series")return;
   clearTimeout(previewTimer);
   showError();
   const state=editorValues();
   const changed=state.fields!==editorBaseline.fields||state.text!==editorBaseline.text||state.mapping!==editorBaseline.mapping;
   const hasInput=selection!==null||Boolean(source==="formula"?$("expression").value.trim():state.text);
   setPending(changed&&hasInput);
   if(!pendingSeries){
     if(seriesPreview)showDraft(null);
     if(practiceWorkspace)practice.preview(null);
     return;
   }
   if(event?.isComposing)return;
   const typing=event?.target.matches("textarea,input[type=text],input:not([type]),input[type=number]");
   previewTimer=setTimeout(updatePreview,typing?110:0);
 }
 function discardSeries(){
   const inputOpen=$("series-input").open,optionsOpen=$("series-appearance").open;
   const plotOpen=$("series-plot-options").open;
   activeTab.seriesDrafts.delete(selection);
   loadEditor(selection);
   $("series-input").open=inputOpen;
   $("series-appearance").open=optionsOpen;
   $("series-plot-options").open=plotOpen;
   refreshFigure();
 }
 function afterSeriesDecision(action,exporting=false){
   if(!pendingSeries)return action();
   if(decision.open)return;
   const item=project.series.find(c=>c.id===selection);
   const canUseOriginal=lastView.curves.some(c=>c.visible);
   $("decision-title").textContent=exporting?(canUseOriginal?"どちらの図を出力しますか？":"系列を追加して出力しますか？"):item?"変更を反映しますか？":"系列を追加しますか？";
   $("decision-description").textContent=exporting&&canUseOriginal?"変更前の図を出力しても、編集中の内容は残ります":
     item?"「"+item.name+"」を編集中です":"入力した系列はまだ図に追加されていません";
   $("decision-apply").textContent=(item?"反映":"追加")+(exporting?"して出力":"");
   $("decision-discard").hidden=exporting&&!canUseOriginal;
   $("decision-discard").textContent=exporting?"変更前の図を出力":"破棄";
   decision.classList.toggle("exporting",exporting);
   $("decision-stay").onclick=()=>decision.close();
   $("decision-discard").onclick=()=>{
     decision.close();
     if(!exporting)discardSeries();
     action();
   };
   $("decision-apply").onclick=()=>{
     decision.close();
     if(submitSeries())action();
   };
   decision.showModal();
 }
 function guardSeries(action){
   return (...args)=>afterSeriesDecision(()=>action(...args));
 }
 function reorderSeries(id,beforeId){
   const moving=project.series.find(c=>String(c.id)===id);
   if(!moving||id===beforeId)return;
   const reordered=project.series.filter(c=>c!==moving);
   const index=beforeId==null?reordered.length:reordered.findIndex(c=>String(c.id)===beforeId);
   if(index<0||index===project.series.indexOf(moving))return;
   reordered.splice(index,0,moving);
   mutateSeries(reordered);
 }
 function editSeriesTogether(){
   function updatedProject(updates){
     const series=project.series.map(c=>updates.has(c.id)?styleSeries(c,updates.get(c.id)):c);
     return {...project,series};
   }
   openBulkStyle(project.series,project.settings.lineWidthPt,{
     openDialog,
     preview:updates=>showDraft(updates.size?updatedProject(updates):null),
     cancel:()=>showDraft(null),
     apply:updates=>{
       const next=updatedProject(updates);
       const view=compute(next);
       seriesPreview=null;
       commit(next,"",view);
       for(const id of updates.keys())activeTab.seriesDrafts.delete(id);
       if(updates.has(selection)){
         const selected=project.series.find(c=>c.id===selection);
         selectColor(selected.color);
         strokeStyle.value=selected.style;
         $("series-width").value=selected.widthPt??"";
         editorBaseline=editorValues();
       }
       notify(updates.size+"系列の線を変更しました");
     }
   });
 }
 function readSeriesChange(preview=false){
     if(selection===null&&project.series.length>=80)throw Error("1 つの図には最大 80 系列まで追加できます。");
     let expression=repairFunctionCalls($("expression").value.trim());
     const old=project.series.find(c=>c.id===selection);
     const widthInput=$("series-width");
     const lineWidth=widthInput.value===""&&!widthInput.validity.badInput?null:lineWidthFor(widthInput.valueAsNumber);
     let settings=project.settings,name=$("series-name").value.trim();
     let details={},parsed,data="",kind=$("line-kind").value;
     const right=$("series-y-axis").value==="right";
     if(!$("series-y-axis").value)throw Error("縦軸の列の下で左軸か右軸を選んでください");
     const axisLabel=right?"y2Label":"yLabel";
     if(source==="formula"){
       if(!expression)throw Error("数式を入力してください。");
       details={...parameterEditor.read({focusErrors:!preview}),autoLegend:!name};
       const assigned=formulaLeftSide(expression);
       const output=assigned||$("dependent").value.trim().normalize("NFKC");
       if(!formulaOutputSymbol(output))throw Error("縦軸の変数には A などの1文字、または f(x) の形を入力してください。");
       if(assigned||output!==$("dependent").dataset.original||(right&&!settings.y2Label)){
         settings={...settings,[axisLabel]:output};
       }
       const separator=expression.search(/[=＝]/u);
       if(separator>=0)expression=expression.slice(separator+1).trim();
       name=name||formulaCaption(expression,details.parameters);
     }else{
       data=dataEditor.sourceText();
       const reuseTable=old?.source==="data"&&old.data===data&&editorBaseline.mapping===mappingValues();
       parsed=reuseTable?projectModel.tableFor(old):dataEditor.read();
       details={mapping:parsed.mapping,autoLegend:!name};
       if(dataFileName)details.dataFileName=dataFileName;
       const columnName="列 "+(parsed.mapping.yColumn+1);
       const previousName=old?.source==="data" && old.data===data && old.mapping?.yColumn===parsed.mapping.yColumn?old.name:"";
       name=(name||parsed.yLabel||previousName||dataFileName.replace(/\.csv$/i,"")||columnName).slice(0,70);
       if(parsed.groups)kind=parsed.mapping.mode;
       const prior=old?.source==="data"&&!isCategorical(old)?projectModel.tableFor(old):null;
       if(parsed.points&&$("data-fit").checked){
         settings={...settings,...dataRange(parsed.points),xStep:null};
         if(!prior){
           if(right){settings.y2Min=null;settings.y2Max=null;settings.y2Step=null;}
           else{settings.yMin=null;settings.yMax=null;settings.yStep=null;}
         }
         if(["x",prior?.xLabel].includes(settings.xLabel))settings.xLabel=(parsed.xLabel||settings.xLabel).slice(0,200);
       }
       if(parsed.points&&!otherOnAxis(right?"right":"left")){
         const sameAxis=prior&&(old.yAxis??"left")===$("series-y-axis").value;
         const automatic=["","y","f(x)"];
         if(sameAxis)automatic.push(prior.yLabel,"列 "+(prior.mapping.yColumn+1));
         if(automatic.includes(settings[axisLabel]))settings={...settings,[axisLabel]:(parsed.yLabel||columnName).slice(0,200)};
       }
     }
     const item={id:old?.id??Math.max(0,...project.series.map(c=>c.id))+1,name,kind,style:strokeStyle.value,color,source,expression:source==="formula"?expression:"",data:source==="data"?data:"",visible:old?.visible??true,...details};
     if(parsed?.points?.length===1 && !kindChosen)item.kind="scatter";
     if(parsed)projectModel.tableFor(item,parsed);
     const records=old?project.series.map(c=>c.id===old.id?item:c):[...project.series,item];
     const categorical=isCategorical(item);
     if(lineWidth!=null)item.widthPt=lineWidth;
     if(!categorical&&right)item.yAxis="right";
     const incompatible=records.some(c=>isCategorical(c)!==categorical);
     const switching=project.series.length>0&&lastView.categorical!==categorical;
     if(categorical&&(!project.series.length||switching)){
       settings={...settings};
       if(switching||settings.xLabel==="x")settings.xLabel=(parsed.groupLabel||"群").slice(0,200);
       if(switching||["y","f(x)"].includes(settings.yLabel))settings.yLabel=(parsed.yLabel||({box:"測定値",emm:"推定周辺平均",bar:"値"})[kind]).slice(0,200);
       if(switching)Object.assign(settings,{xStep:null,yStep:null,yMin:null,yMax:null});
     }else if(switching){
       const defaults=example("blank").settings;
       settings={...settings,xLabel:(parsed?.xLabel||defaults.xLabel).slice(0,200),yLabel:(parsed?.yLabel||defaults.yLabel).slice(0,200),xStep:null,yStep:null,yMin:null,yMax:null};
       if(parsed?.points)Object.assign(settings,dataRange(parsed.points));
     }
     const symbol=commonSymbol(incompatible?[item]:records),previous=switching?"x":commonSymbol(project.series)??"x";
     if(symbol&&symbol!==previous){
       settings={...settings};
       if(settings.xLabel===previous)settings.xLabel=symbol;
       if(settings.yLabel==="f("+previous+")")settings.yLabel="f("+symbol+")";
       if(settings.y2Label==="f("+previous+")")settings.y2Label="f("+symbol+")";
     }
     if(item.source==="formula")projectModel.pointsFor(item,settings);
     const comparisons=filterComparisons(project.comparisons,records);
     const next={...project,chartKind:categorical?records[0].kind:"xy",settings,series:records,comparisons};
     return {next,item,old,incompatible,categorical};
 }
 function submitSeries(e){
   e?.preventDefault();
   try{
     const {next,item,old,incompatible,categorical}=readSeriesChange();
     if(practiceWorkspace)practice.validate(item,old);
     const finish=updated=>{
       const inputOpen=$("series-input").open,optionsOpen=$("series-appearance").open;
       const plotOpen=$("series-plot-options").open;
       if(incompatible&&tabs.length>=maxTabs)throw Error(`図のタブは${maxTabs}個まで開けます。`);
       const view=compute(updated);
       const practiceInput=practiceWorkspace&&!old?captureSeriesEditor():null;
       activeTab.seriesDrafts.delete(selection);
       clearPreview();
       if(incompatible){
         loadEditor(selection);
         updateProject(updated);
       }else commit(updated,"",view);
       inspector.setSettings(updated.settings);
       loadEditor(item.id);
       $("series-input").open=Boolean(old)&&inputOpen;
       $("series-appearance").open=Boolean(old)&&optionsOpen||!old;
       $("series-plot-options").open=Boolean(old)&&plotOpen;
       activeTab.editTarget={type:"series",id:item.id};
       refreshEditor();
       notify(incompatible?"新しい図に描きました":old?"変更を反映しました":"系列を追加しました");
       if(!old&&!dialog.open)showPlottedOnPhone();
       if(practiceWorkspace)practice.plotted(practiceInput);
     };
     if(incompatible){
       const targetKind=categorical?item.kind:"xy";
       const plotName=chartLabels[targetKind];
       openDialog("新しい図に描く",`<p class="dialog-copy">横軸の種類が変わるため、${plotName}を新しい図に描きます</p>
         <p class="field-hint">前の図は元のタブに残ります</p>
         <p class="form-error" id="switch-plot-error" role="alert" hidden></p>
         <div class="dialog-actions"><button type="button" class="text-button" data-close>キャンセル</button><button type="button" class="action-primary" id="switch-plot">新しい図に描く</button></div>`);
       $("switch-plot").onclick=()=>{
         try{
           finish({name:plotName,chartKind:targetKind,settings:{...next.settings,title:""},series:[{...item,visible:true}],comparisons:[]});
           dialog.close();
           showPlottedOnPhone();
         }catch(err){
           $("switch-plot-error").textContent=err.message;
           $("switch-plot-error").hidden=false;
         }
       };
       return;
     }
     finish(next);
     return true;
   }catch(error){showError(error);return false;}
 }
 function mutateSeries(records){
   try{
     commit({...project,series:records,comparisons:filterComparisons(project.comparisons,records)});
     return true;
   }catch(e){notify(e.message);return false;}
 }
 function withVisibility(series,visible){
   if(series.visible===visible)return series;
   return styleSeries(series,{visible});
 }
 function nextDataChannel(){
   const current=project.series.find(c=>c.id===selection && c.source==="data");
   if(!current)return;
   try{
     const {mapping}=current;
     const used=new Set(project.series.filter(c=>c.source==="data" && c.data===current.data &&
       c.mapping?.mode===mapping.mode && c.mapping?.header===mapping.header &&
       c.mapping?.startRow===mapping.startRow &&
       c.mapping?.xColumn===mapping.xColumn && c.mapping?.sampleRate===mapping.sampleRate).map(c=>c.mapping.yColumn));
     const indices=Array.from($("y-column").options,o=>Number(o.value)).filter(i=>i!==mapping.yColumn && i!==mapping.xColumn);
     const ordered=[...indices.filter(i=>i>mapping.yColumn),...indices.filter(i=>i<mapping.yColumn)];
     const next=ordered.find(i=>!used.has(i))??ordered[0];
     if(next===undefined)return;
     targetEditor({type:"series"},false);
     loadEditor(null);
     $("series-input").open=true;
     selectSource("data",true);
     dataFileName=current.dataFileName??"";
     dataEditor.load(current.data,{...mapping,yColumn:next},false,{fileName:dataFileName});
     $("line-kind").value=current.kind;
     kindChosen=true;
     $("data-fit").checked=false;
     syncChartControls(true);
     queuePreview();
     $("y-column").focus({preventScroll:true});
     $("data-mapping").scrollIntoView({block:"center",behavior:"instant"});
   }catch(err){showError(err);}
 }
 function updateDataDefaults(event){
   if(!kindChosen)$("line-kind").value=$("data-mode").value==="sampled"?"line":"scatter";
   if(mayRefit)$("data-fit").checked=true;
   syncChartControls(!event||["y-column","xy-data","header-mode","data-start-row","data-chart-kind"].includes(event.target.id));
 }
 function setupEditor(){
   $("edit-target").onchange=event=>{
     const value=event.target.value;
     event.target.value=editTargetValue();
     afterSeriesDecision(()=>{
       if(value.startsWith("series:")){
         targetEditor({type:"series",id:value==="series:new"?null:Number(value.slice(7))},false);
       }else if(["x","y","y2"].includes(value)){
         targetEditor({type:"axis",id:value,role:"line"},false);
       }else targetEditor({type:value},false);
     });
   };
   $("legend-entry-select").onchange=event=>{
     activeTab.legendId=Number(event.target.value);
     updateLegendEditor(true);
   };
   $("legend-entry-form").onsubmit=event=>{
     event.preventDefault();
     const notice=$("legend-entry-error");
     notice.hidden=true;
     try{renameSeries(activeTab.legendId,$("legend-entry-name").value);}
     catch(error){notice.textContent=error.message;notice.hidden=false;}
   };
   const keys=(list)=>list.map(([token,label,hint])=>`<button type="button" data-insert="${token}" title="${hint??label}" aria-label="${hint??label}">${label}</button>`).join("");
   $("basic-keys").innerHTML=keys([["x","x","変数 x"],["()","( )","かっこ"],["^2","x²","二乗"],["^","xⁿ","累乗"],["sqrt","√","平方根"]]);
   $("function-keys").innerHTML=keys([["+","＋","加算"],["-","−","減算"],["*","×","乗算"],["/","÷","除算"],["pi","π","円周率"],
     ...["sin","cos","tan","exp","abs","ln","log10","min","max","e"].map(k=>[k,k,k==="ln"?"自然対数":k])]);
   bindExpressionInput($("expression"),$("keypad"),()=>submitSeries());
   parameterEditor=mountParameters($("expression"),$("basic-keys").querySelector('[data-insert="x"]'));
   dataEditor=mountDataEditor($("xy-data"));
   $("new-data-channel").onclick=guardSeries(nextDataChannel);
   $("line-kind").addEventListener("change",()=>{kindChosen=true;syncChartControls();});
   for(const [group,field,key] of [["data-drawing","line-kind","drawing"],["data-axis-choice","series-y-axis","axisChoice"]]){
     $(group).addEventListener("click",event=>{
       const button=event.target.closest("button");
       if(!button)return;
       $(field).value=button.dataset[key];
       $(field).dispatchEvent(new Event("change",{bubbles:true}));
     });
   }
   $("expression").addEventListener("input",syncFormulaResult);
   $("series-y-axis").addEventListener("change",()=>{resetDependent();syncChartControls();});
   $("data-fit").addEventListener("change",()=>{mayRefit=false;});
   for(const field of ["data-chart-kind","data-mode","x-column","y-column","header-mode"])$(field).addEventListener("change",updateDataDefaults);
   $("sample-rate").addEventListener("input",updateDataDefaults);
   $("data-start-row").addEventListener("input",updateDataDefaults);
   $("xy-data").addEventListener("input",()=>{dataFileName="";updateDataDefaults();});
   const colorNames=["深緑","朱","藍","紫","黄土","墨"];
   $("swatches").innerHTML=palette.map((c,i)=>`<button type="button" class="swatch" data-color="${c}" style="--swatch:${c}" aria-label="${colorNames[i]}" title="${colorNames[i]}"></button>`).join("")+`<label class="custom-color" title="色を指定">${icon("plus")}<input type="color" id="custom-color" aria-label="任意の色"></label>`;
   $("custom-color").oninput=e=>selectColor(e.target.value);
   $("series-form").onsubmit=submitSeries;
   $("series-form").addEventListener("input",queuePreview);
   $("series-form").addEventListener("change",queuePreview);
   $("series-form").addEventListener("compositionend",queuePreview);
   $("reset-series").onclick=discardSeries;
   $("new-series").onclick=guardSeries(startSeries);
   $("bulk-style").onclick=guardSeries(editSeriesTogether);
   $("bulk").onclick=guardSeries(()=>{
     const visible=!project.series.some(c=>c.visible);
     mutateSeries(project.series.map(c=>withVisibility(c,visible)));
   });
   mountSeriesOrder($("series-list"),{onMove:guardSeries(reorderSeries)});
   $("series-list").onclick=e=>{
     const b=e.target.closest("[data-op]");
     if(!b)return;
     const id=Number(b.closest(".series-row").dataset.id);
     const op=b.dataset.op;
     if(practiceWorkspace){if(op==="edit")practice.select();return;}
     if((op==="edit"||op==="appearance")&&id===selection&&activeTab.editTarget.type==="series"){
       if(op==="appearance")$("series-appearance").open=true;
       targetEditor({type:"series",id});
       return;
     }
     afterSeriesDecision(()=>{
       if(op==="eye")mutateSeries(project.series.map(c=>c.id===id?withVisibility(c,!c.visible):c));
       if(op==="edit"||op==="appearance"){
         targetEditor({type:"series",id});
         if(op==="appearance")$("series-appearance").open=true;
       }
       if(op==="delete"){
         const c=project.series.find(s=>s.id===id);if(!mutateSeries(project.series.filter(s=>s.id!==id)))return;
         activeTab.seriesDrafts.delete(id);
         if(selection===id){loadEditor(null);refreshEditor();}
         notify(`「${c.name}」を削除しました · 元に戻せます`);
       }
     });
   };
 }
 function activeCsvDrop(){
   return dialog.open?$("csv-drop"):null;
 }
 function draggingFiles(event){
   return event.dataTransfer?.types.includes("Files");
 }
 async function importCsv(files,drop,{kind,fresh,keep,name}){
   const error=$("csv-upload-error"),browse=$("csv-browse"),status=$("csv-upload-status");
   const start=$("csv-start-row"),retry=$("csv-retry");
   if(browse.disabled)return;
   function fail(message){error.textContent=message;error.hidden=false;}
   error.hidden=true;
   retry.hidden=true;
   if(files.length!==1){fail("CSVファイルを1つ選んでください");return;}
   const file=files[0];
   if(!/\.csv$/i.test(file.name)){fail("拡張子が .csv のファイルを選んでください");return;}
   if(!fresh&&project.series.length>=80){fail("1つの図には最大80系列まで追加できます");return;}
   const startRow=(start.value||start.validity.badInput)?start.valueAsNumber:undefined;
   if(startRow!==undefined && (!Number.isSafeInteger(startRow)||startRow<1)){
     fail("データ開始行には1以上の整数を入力してください");
     retry.hidden=false;
     start.focus();
     return;
   }
   browse.disabled=true;
   start.disabled=true;
   status.hidden=false;
   try{
     const data=await readDataFile(file);
     if(activeCsvDrop()!==drop)return;
     // Validate the incoming table before replacing the current editor draft.
     try{inspectDataTable(data,"auto",startRow);}
     catch(cause){retry.hidden=false;throw cause;}
     if(fresh)updateProject(chartDraft(kind,keep,name));
     targetEditor({type:"series"},false);
     loadEditor(null);
     selectSource("data",true);
     dataEditor.setSourceText(data,file.name,startRow,kind);
     dataFileName=file.name.slice(0,255);
     updateDataDefaults();
     queuePreview();
     dialog.close();
     $("series-input").open=true;
     if(practiceWorkspace)practice.loaded(file);
     else{
       dataFocus().focus({preventScroll:true});
       $("data-mapping").scrollIntoView({block:"center",behavior:"instant"});
     }
   }catch(cause){
     if(activeCsvDrop()===drop)fail(cause.message);
   }finally{
     browse.disabled=false;
     start.disabled=false;
     status.hidden=true;
   }
 }
 function openCsvUpload({kind=preferredChart(),fresh=false,keep=false,startup=false,name=""}={}){
   closeMenu();
   openDialog(!fresh&&project.series.length?"今の図にCSVを追加":"CSVを開く",`
     <div class="csv-drop" id="csv-drop" aria-labelledby="csv-drop-title" role="group">
       <span class="csv-drop-icon" aria-hidden="true"><i data-i="folder"></i></span>
       <p class="csv-drop-title" id="csv-drop-title">CSVファイルをここにドロップ</p>
       <p class="field-hint">.csv · 1ファイル・50 MBまで</p>
       <button type="button" class="action-primary" id="csv-browse" autofocus>ファイルを選ぶ</button>
       <input type="file" accept=".csv" id="data-file" hidden>
     </div>
     <label class="csv-source-options" for="csv-start-row">
       <span>データ開始行</span>
       <input type="number" id="csv-start-row" min="1" step="1" inputmode="numeric" placeholder="自動" aria-describedby="csv-start-note">
     </label>
     <p class="field-hint" id="csv-start-note">先頭に測定条件がある場合は、最初のデータの行番号を入力</p>
     <p class="field-hint" id="csv-upload-status" role="status" hidden>読み込み中…</p>
     <p class="form-error" id="csv-upload-error" role="alert" hidden></p>
     <div class="dialog-actions">${fresh?'<button type="button" class="text-button" id="csv-back">戻る</button>':""}<button type="button" class="text-button" data-close>キャンセル</button><button type="button" class="action-primary" id="csv-retry" hidden>読み込み直す</button></div>`);
   const drop=$("csv-drop"),picker=$("data-file");
   if(fresh)$("csv-back").onclick=()=>showChartSources(kind,keep,startup,name);
   let dragDepth=0;
   let chosenFiles=[];
   function selectFiles(files){
     if($("csv-browse").disabled||!files.length)return;
     chosenFiles=files;
     void importCsv(chosenFiles,drop,{kind,fresh,keep,name});
   }
   $("csv-browse").onclick=()=>picker.click();
   if(practiceWorkspace)practice.csvDialog(selectFiles);
   $("csv-retry").onclick=()=>void importCsv(chosenFiles,drop,{kind,fresh,keep,name});
   picker.onchange=()=>{
     const files=[...picker.files];
     picker.value="";
     selectFiles(files);
   };
   drop.addEventListener("dragenter",event=>{
     if(!draggingFiles(event))return;
     event.preventDefault();
     dragDepth++;
     drop.classList.add("is-dragover");
   });
   drop.addEventListener("dragleave",()=>{
     dragDepth=Math.max(0,dragDepth-1);
     if(!dragDepth)drop.classList.remove("is-dragover");
   });
   drop.addEventListener("drop",event=>{
     if(!draggingFiles(event))return;
     event.preventDefault();
     dragDepth=0;
     drop.classList.remove("is-dragover");
     selectFiles([...event.dataTransfer.files]);
   });
 }
 function chartDraft(kind,keep,name,base=project){
   const next=newChart(kind);
   if(name)next.name=name;
   if(keep)Object.assign(next.settings,styleOnly(base.settings));
   return next;
 }
 const chartCards={
   xy:{description:"X・Yを線や点で描く",paths:'<path d="M9 30 21 24 31 16 45 10 53 4"/><circle cx="21" cy="21" r="1.6"/><circle cx="31" cy="19" r="1.6"/><circle cx="45" cy="8" r="1.6"/>'},
   box:{description:"群ごとのばらつきを比べる",paths:'<path d="M20 17V12m0 15v5m-3-20h6m-6 20h6m13-18V7m0 17v4m-3-21h6m-6 21h6M15 22h10m6-3h10"/><rect x="15" y="17" width="10" height="10"/><rect x="31" y="14" width="10" height="10"/>'},
   emm:{description:"推定値と信頼区間",paths:'<path d="M16 18v12m-3-12h6m-6 12h6m10-17v12m-3-12h6m-6 12h6m10-19v12m-3-12h6m-6 12h6"/><circle cx="16" cy="24" r="1.8" fill="currentColor"/><circle cx="29" cy="19" r="1.8" fill="currentColor"/><circle cx="42" cy="12" r="1.8" fill="currentColor"/>'},
   bar:{description:"群ごとの値を棒で比べる",paths:'<path d="M13 34V21h8v13m5 0V15h8v19m5 0V9h8v25"/>'}
 };
 function showNew(keep=false,startup=false,name=""){
   closeMenu();
   const hasProject=hasSavedProject||project.series.length>0;
   const canResume=hasProject||manualDraft;
   const cards=Object.entries(chartCards).map(([kind,{description,paths}])=>`<button type="button" data-chart-kind-choice="${kind}" ${kind==="xy"?"autofocus":""}>
     <svg viewBox="0 0 58 40" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
     <path d="M6 5v29h49" opacity=".45"/>${paths}</svg><strong>${chartLabels[kind]}</strong><small>${description}</small></button>`).join("");
   openDialog("グラフの種類を選ぶ",`<label class="chart-name-field" for="new-graph-name">図の名前<input id="new-graph-name" maxlength="100" value="${esc(name)}" placeholder="空欄なら自動で設定" autocomplete="off"></label>
     <div class="chart-choices">${cards}</div>
     ${hasProject?`<label class="data-fit"><input type="checkbox" id="keep-format" ${keep?"checked":""}> 前の図の体裁を引き継ぐ</label>`:""}
     <div class="dialog-actions">
       ${startup?'<button class="text-button" type="button" id="guide-tour-start">チュートリアル</button>':'<button class="text-button" type="button" data-example="blank">白紙から作成</button>'}
       ${canResume?`<button class="text-button" type="button" id="resume-plot">${icon("preview")}${manualDraft?"入力に戻る":startup?"前の図を開く":"今の図に戻る"}</button>`:""}
     </div>`);
   $("dialog-content").onclick=e=>{
     const button=e.target.closest("button");
     if(!button)return;
     if(button.id==="resume-plot"){dialog.close();return;}
     const keepFormat=$("keep-format")?.checked??false;
     const chosenName=$("new-graph-name").value.trim();
     if(button.id==="guide-tour-start"){
       practice.choose($("new-chart"),()=>showNew(keepFormat,startup,chosenName));
       return;
     }
     if(button.dataset.chartKindChoice)showChartSources(button.dataset.chartKindChoice,keepFormat,startup,chosenName);
     if(button.dataset.example==="blank"){
       const next=example("blank");
       if(chosenName)next.name=chosenName;
       if(keepFormat)Object.assign(next.settings,styleOnly(project.settings));
       try{updateProject(next);dialog.close();}catch(err){notify(err.message);}
     }
   };
 }
 function showChartSources(kind,keep,startup=false,name=""){
   const hasFormula=kind==="xy";
   openDialog(chartLabels[kind]+"のデータを入れる",`
     <div class="chart-source-actions">
       <button type="button" data-chart-source="csv" autofocus>${icon("folder")}<strong>CSVを読み込む</strong><small>ファイルを選ぶかドロップ</small></button>
       <button type="button" data-chart-source="manual">${icon("edit")}<strong>手入力する</strong><small>表のセルにデータを入力</small></button>
       <button type="button" data-chart-source="paste">${icon("document")}<strong>表を貼り付ける</strong><small>Excelなどの表を貼る</small></button>
       ${hasFormula?`<button type="button" data-chart-source="formula">${icon("function")}<strong>数式を入力</strong><small>関数や係数を指定</small></button>`:""}
     </div>
     <div class="dialog-actions">
       <button type="button" class="text-button" id="chart-back">戻る</button>
       <button type="button" class="text-button" data-example="${kind}">${icon("preview")}見本を開く</button>
     </div>
     ${hasFormula?`<details class="chart-examples"><summary>ほかの数式の見本</summary><div class="sample-list">
       <button type="button" data-example="gaussian">ガウス関数の比較</button><button type="button" data-example="decay">減衰振動</button>
     </div></details>`:""}`);
   $("dialog-content").onclick=e=>{
     const button=e.target.closest("button");if(!button)return;
     if(button.id==="chart-back"){showNew(keep,startup,name);return;}
     const action=button.dataset.chartSource;
     if(action==="csv"){openCsvUpload({kind,fresh:true,keep,startup,name});return;}
     try{
       if(action==="manual"){openManualEntry(kind,keep,name);return;}
       if(button.dataset.example){
         const next=example(button.dataset.example);
         if(name)next.name=name;
         if(keep)Object.assign(next.settings,styleOnly(project.settings));
         updateProject(next);dialog.close();return;
       }
       if(action==="paste"||action==="formula"){
         updateProject(chartDraft(kind,keep,name));
         selectSource(action==="paste"?"data":"formula",true);
         dialog.close();
         $(action==="paste"?"xy-data":"expression").focus();
       }
     }catch(err){notify(err.message);}
   };
 }
 const manualFields={xy:["横軸 X","縦軸 Y"],box:["群名","測定値"],emm:["群名","推定周辺平均","下限","上限"],bar:["群名","値","下限","上限"]};
 function createManualDraft(kind,keep,name,base,snapshot=null){
   const draft=chartDraft(kind,keep,name,base);
   const [xLabel,yLabel]=manualFields[kind];
   Object.assign(draft.settings,{xLabel,yLabel});
   return {kind,keep,project:draft,view:compute(draft),focus:null,snapshot};
 }
 // Table drafts belong to the local workspace only. Avoid copying large CSVs
 // from the saved project on each keystroke or exporting unfinished tables.
 function warnTableLoss(event){warnBeforeLeaving(event);}
 function saveTableDrafts(){
   if(practiceWorkspace)return;
   const drafts=tabs.map(draftForTab);
   const records=drafts.map(d=>d?.snapshot?{...d.snapshot,kind:d.kind,keep:d.keep,name:d.project.name}:null);
   const any=records.some(Boolean);
   let failed=false;
   try{
     if(any)localStorage.setItem(TABLE_KEY,JSON.stringify(records));
     else if(hasTableDrafts)localStorage.removeItem(TABLE_KEY);
     hasTableDrafts=any;
   }catch{failed=true;}
   for(const d of drafts)if(d)d.unsaved=Boolean(d.invalid||failed&&d.snapshot);
   if(drafts.some(d=>d?.unsaved))window.addEventListener("beforeunload",warnTableLoss);
   else window.removeEventListener("beforeunload",warnTableLoss);
   if(manualDraft&&$("manual-status"))showManualStatus();
 }
 function restoreTableDrafts(){
   try{
     const raw=localStorage.getItem(TABLE_KEY);
     if(!raw)return;
     hasTableDrafts=true;
     const records=JSON.parse(raw);
     if(!Array.isArray(records)||records.length!==tabs.length)throw Error();
     const drafts=records.map((record,i)=>{
       if(!record)return null;
       const {kind,keep,name,rows,cell,intervals}=record;
       if(!Object.hasOwn(manualFields,kind)||typeof name!=="string"||name.length>100||
         !Array.isArray(rows)||rows.length<4||!rows.every(r=>Array.isArray(r)&&r.length===manualFields[kind].length&&r.every(v=>typeof v==="string"))||
         !Array.isArray(cell)||!cell.every(Number.isInteger))throw Error();
       return createManualDraft(kind,keep===true,name,tabs[i].project,{rows,cell,intervals:intervals===true});
     });
     tabs.forEach((tab,i)=>{tab.manualDraft=drafts[i];});
     manualDraft=activeTab.manualDraft;
   }catch{initialMessage="入力中の表を復元できませんでした";}
 }
 function openManualEntry(kind,keep,name){
   const pane=$("manual-entry-pane");
   if(manualDraft?.kind===kind&&manualDraft.keep===keep){
     manualDraft.project.name=name||chartLabels[kind];
     saveTableDrafts();
     refresh();showManualStatus();
     dialog.close();
     (manualDraft.focus??pane.querySelector("input")).focus();
     return;
   }
   if(manualDraft){notify("入力中の表を作図するか、入力をやめてから新しい表を開いてください");return;}
   manualDraft=createManualDraft(kind,keep,name,project);
   mountManualForm();
 }
 function mountManualForm(){
   const {kind,keep,project:draft,snapshot}=manualDraft;
   const pane=$("manual-entry-pane"),fields=manualFields[kind];
   const isOptional=i=>kind==="bar"&&i>1;
   function row(position){
     return `<tr><th scope="row">${position}</th>${fields.map((field,i)=>`<td ${isOptional(i)?"data-manual-interval hidden":""}>
       <input ${i===0&&kind!=="xy"?'type="text" maxlength="100"':'type="number" step="any" inputmode="decimal"'} aria-label="${field} ${position}行目"></td>`).join("")}</tr>`;
   }
   const formatTip={xy:"1行に1組の X と Y",box:"1行に1測定値　同じ群は同じ群名を入力",emm:"1群につき1行　推定値と信頼区間を入力",bar:"棒1本につき1行"};
   pane.innerHTML=`<form id="manual-form" novalidate>
     <p class="field-hint">${formatTip[kind]}</p>
     <p id="manual-status" role="status"></p>
     ${kind==="bar"?'<label class="data-fit"><input type="checkbox" id="manual-intervals"> エラーバーの上下限を入力</label>':""}
     <div class="manual-entry-scroll" role="region" aria-label="作図データの入力表" tabindex="0">
       <table class="manual-entry-table"><thead><tr><th scope="col">行</th>${fields.map((field,i)=>`<th scope="col" ${isOptional(i)?"data-manual-interval hidden":""}>${field}</th>`).join("")}</tr></thead>
       <tbody id="manual-rows">${Array.from({length:snapshot?.rows.length??4},(_,i)=>row(i+1)).join("")}</tbody></table>
     </div>
     <button type="button" class="text-button small" id="manual-add-row">${icon("plus")}行を追加</button>
     <p class="form-error" id="manual-error" role="alert" hidden></p>
     <div class="inline-manual-actions"><button type="button" class="text-button" id="manual-back">入力方法を変える</button><button type="button" class="text-button" id="manual-cancel">入力をやめる</button><button type="submit" class="action-primary">図を作る</button></div>
   </form>`;
   const form=$("manual-form"),body=$("manual-rows"),intervals=$("manual-intervals"),error=$("manual-error");
   const syncInterval=()=>pane.querySelectorAll("[data-manual-interval]").forEach(cell=>{cell.hidden=!intervals.checked;});
   function captureTable(){
     const rows=Array.from(body.rows,tr=>Array.from(tr.querySelectorAll("input"),input=>input.value));
     const td=manualDraft.focus?.closest("td");
     manualDraft.invalid=!!body.querySelector("input:invalid");
     manualDraft.snapshot=rows.some(r=>r.some(Boolean))||manualDraft.invalid||intervals?.checked||rows.length>4
       ?{rows,intervals:!!intervals?.checked,cell:td&&!td.hidden?[td.parentElement.sectionRowIndex,td.cellIndex-1]:[0,0]}:null;
     saveTableDrafts();
   }
   const addRow=()=>{
     body.insertAdjacentHTML("beforeend",row(body.rows.length+1));
     if(intervals?.checked)body.lastElementChild.querySelectorAll("[data-manual-interval]").forEach(cell=>{cell.hidden=false;});
     return body.lastElementChild;
   };
   if(intervals)intervals.onchange=()=>{syncInterval();captureTable();};
   $("manual-add-row").onclick=()=>addRow().querySelector("input").focus();
   $("manual-back").onclick=()=>showChartSources(kind,keep,false,draft.name);
   $("manual-cancel").onclick=()=>{
     manualDraft=null;pane.replaceChildren();saveTableDrafts();
     refresh();loadEditor(selection);
     if(hasSavedProject||project.series.length)persist();
     else showSaveStatus("作図前");
     $("new-chart").focus();
   };
   form.addEventListener("focusin",e=>{
     if(!e.target.closest("#manual-rows input"))return;
     manualDraft.focus=e.target;
     if(manualDraft.snapshot||body.rows.length>4)captureTable();
   });
   form.addEventListener("keydown",e=>{
     const cell=e.target.closest("#manual-rows td");
     if(!cell||e.isComposing||e.ctrlKey||e.altKey||e.metaKey||!["Enter","ArrowUp","ArrowDown"].includes(e.key))return;
     const tr=cell.parentElement,up=e.key==="ArrowUp"||e.key==="Enter"&&e.shiftKey;
     const next=up?tr.previousElementSibling:tr.nextElementSibling??(e.key==="Enter"&&e.target.value?addRow():null);
     e.preventDefault();
     next?.cells[cell.cellIndex]?.querySelector("input").focus();
   });
   form.addEventListener("paste",e=>{
     const cell=e.target.closest("#manual-rows td"),text=e.clipboardData?.getData("text/plain")??"";
     if(!cell||!/[\t\r\n]/.test(text.replace(/[\r\n]+$/,"")))return;
     e.preventDefault();
     try{
       const column=cell.cellIndex-1, start=cell.parentElement.sectionRowIndex;
       const width=kind==="emm"||intervals?.checked?fields.length:2;
       const rows=readPastedCells(text,kind==="xy"?0:Math.max(0,1-column),width-column);
       const missing=start+rows.length-body.rows.length;
       if(missing>0){
         const position=body.rows.length+1;
         body.insertAdjacentHTML("beforeend",Array.from({length:missing},(_,i)=>row(position+i)).join(""));
         if(intervals)syncInterval();
       }
       rows.forEach((values,r)=>values.forEach((value,c)=>{
         body.rows[start+r].cells[column+c+1].querySelector("input").value=value;
       }));
       captureTable();
       error.hidden=true;
     }catch(err){error.textContent=err.message;error.hidden=false;}
   });
   form.addEventListener("input",()=>{error.hidden=true;captureTable();});
   form.onsubmit=e=>{
     e.preventDefault();
     try{
       const ci=kind==="emm"||intervals?.checked;
       const columns=ci?fields:fields.slice(0,2);
       const values=[];
       for(const [i,tr] of Array.from(body.rows).entries()){
         const inputs=Array.from(tr.querySelectorAll("input")).slice(0,columns.length);
         const invalid=inputs.find(input=>input.validity.badInput);
         if(invalid){invalid.focus();throw Error(`${i+1}行目に数値を入力してください`);}
         const rowValues=inputs.map(input=>input.value.trim());
         if(!rowValues.some(Boolean))continue;
         const empty=rowValues.indexOf("");
         if(empty>=0){inputs[empty].focus();throw Error(`${i+1}行目の「${columns[empty]}」を入力してください`);}
         values.push(rowValues);
       }
       if(!values.length){body.querySelector("input").focus();throw Error("データを1行以上入力してください");}
       const csv=[columns,...values].map(record=>record.map(cell=>'"'+cell.replaceAll('"','""')+'"').join(",")).join("\n");
       const mapping={header:"yes",yColumn:1,...(kind==="xy"?{mode:"columns",xColumn:0}:{mode:kind,groupColumn:0}),...(ci?{lowerColumn:2,upperColumn:3}:{})};
       const item={id:1,name:columns[1],kind:kind==="xy"?"scatter":kind,style:"solid",color:palette[0],source:"data",expression:"",data:csv,visible:true,autoLegend:true,mapping};
       const parsed=projectModel.tableFor(item);
       const settings={...draft.settings,xLabel:columns[0],yLabel:columns[1],...(parsed.points?dataRange(parsed.points):{})};
       updateProject({...draft,series:[item],settings},true);showPlottedOnPhone();notify("入力したデータを描きました");
     }catch(err){error.textContent=err.message;error.hidden=false;}
   };
   if(snapshot){
     if(intervals){intervals.checked=snapshot.intervals;syncInterval();}
     snapshot.rows.forEach((values,r)=>values.forEach((value,c)=>{
       body.rows[r].cells[c+1].querySelector("input").value=value;
     }));
   }
   refresh();showManualStatus();
   if(dialog.open)dialog.close();
   const [r,c]=snapshot?.cell??[0,0];
   const target=body.rows[r]?.cells[c+1];
   (target?.querySelector("input")&&!target.hidden?target:body).querySelector("input").focus();
 }
 function showManualStatus(){
   $("manual-title").textContent=chartLabels[manualDraft.kind]+"のデータを入力";
   const status=$("manual-status"),{unsaved,invalid,snapshot}=manualDraft;
   status.classList.toggle("unsaved",!!unsaved);
   const text=invalid?"未保存 · 数値を最後まで入力してください":unsaved?"未保存 · この画面を閉じる前に図を作ってファイルに保存してください":
     snapshot?"下書きをこの端末に保存済み":"入力すると下書きを自動保存";
   if(status.textContent!==text)status.textContent=text;
   showSaveStatus(unsaved?"下書き未保存":snapshot?"下書き保存済み":"データを入力中");
 }
 function closeMenu(){ $("file-menu").hidden=true;$("file-open").setAttribute("aria-expanded","false");}
 function fileAction(action){
   closeMenu();
   try{
     if(action==="new"){showNew();return;}
     if(action==="load"){$("project-file").click();return;}
     if(action==="help"){$("file-open").focus();openHelp($("file-open"));return;}
     if(manualDraft)return;
     if(action==="csv"){openCsvUpload();return;}
     if(action==="save"){download(new Blob([JSON.stringify(encodeWorkspace(tabs,activeTab.id),null,2)],{type:"application/json"}),stem(project.name)+".plotpress.json");notify("プロジェクトを保存します");return;}
     if(action==="save-format"){localStorage.setItem(STYLE_KEY,JSON.stringify(styleOnly(project.settings)));notify("この端末に体裁を記憶しました");return;}
     if(action==="apply-format"){
       const saved=localStorage.getItem(STYLE_KEY);if(!saved)throw Error("先に「この図の体裁を記憶」を選んでください。");
       const donor=JSON.parse(saved),style=styleOnly(project.settings);
       for(const k of Object.keys(style))if(Object.hasOwn(donor,k))style[k]=donor[k];
       Object.assign(style,fontLayoutFor(donor),axisDirectionsFor(style),{
         textSizes:textOverridesFor(donor.textSizes),axisWidths:axisWidthsFor(donor.axisWidths)
       });
       style.legendPosition=legendPositionFor(style.legendPosition);
       commit({...project,settings:{...project.settings,...style}});inspector.setSettings(project.settings);notify("記憶した体裁を適用しました");
     }
   }catch(error){notify(error.message);}
 }
 function setupFiles(){
   $("open-csv").onclick=guardSeries(()=>openCsvUpload());
   $("new-chart").onclick=guardSeries(()=>showNew());
   document.addEventListener("dragover",event=>{
     const drop=activeCsvDrop();
     if(!drop||!draggingFiles(event))return;
     event.preventDefault();
     event.dataTransfer.dropEffect=drop.contains(event.target)?"copy":"none";
   });
   document.addEventListener("drop",event=>{
     if(activeCsvDrop()&&draggingFiles(event))event.preventDefault();
   });
   $("file-open").onclick=()=>{
     const opened=$("file-menu").hidden;
     $("file-menu").hidden=!opened;$("file-open").setAttribute("aria-expanded",String(opened));
     if(!opened)return;
     let available=false;try{available=!!localStorage.getItem(STYLE_KEY);}catch{}
     for(const action of ["csv","save","save-format","apply-format"]){
       document.querySelector(`[data-file="${action}"]`).disabled=Boolean(manualDraft)||action==="apply-format"&&!available;
     }
   };
   $("project-file").onchange=async e=>{const f=e.target.files[0];if(!f)return;try{const files=decodeWorkspace(JSON.parse(await f.text()));appendPlots(files.projects,{index:files.active,replaceBlank:true});notify("プロジェクトを開きました");}catch(err){notify(err instanceof SyntaxError?"JSON ファイルを読み込めません。":err.message);}finally{e.target.value="";}};
   $("undo").onclick=guardSeries(()=>historyMove(false));
   $("redo").onclick=guardSeries(()=>historyMove(true));
 }
 function openComparisons(){
   const comparisons=project.comparisons??[];
   const series=lastView.curves.filter(isCategorical);
   const endpoints=series.filter(c=>c.visible).flatMap(c=>c.groups.map(g=>({seriesId:c.id,group:g.label})));
   const describe=({seriesId,group})=>series.length>1?`${series.find(c=>c.id===seriesId)?.name} · ${group}`:group;
   const options=endpoints.map((endpoint,i)=>`<option value="${i}">${esc(describe(endpoint))}</option>`).join("");
   const limit=endpoints.length<2?"比較する群を2つ以上表示してください":comparisons.length>=maxComparisons?`注記は ${maxComparisons} 件まで追加できます`:"";
   const list=comparisons.length?`<ol id="comparison-list">${comparisons.map(({from,to,label},i)=>`
     <li><span>${esc(describe(from))} ↔ ${esc(describe(to))} <strong>${esc(label)}</strong></span><button type="button" class="text-button" data-remove-comparison="${i}" aria-label="注記 ${i+1} を削除">削除</button></li>`).join("")}</ol>`:"";
   openDialog("有意差の注記",`
     <form id="comparison-form">
       ${limit?`<p class="dialog-copy">${limit}</p>`:`
       <div class="comparison-fields">
         <label>比較する群<select id="comparison-from">${options}</select></label>
         <label>比較先の群<select id="comparison-to">${options}</select></label>
       </div>
       <label class="dialog-section">括弧のラベル<input id="comparison-mark" list="comparison-marks" maxlength="40" required value="*" placeholder="* または p = 0.021"></label>
       <datalist id="comparison-marks"><option value="*"><option value="**"><option value="***"><option value="****"><option value="ns"></datalist>
       <p class="field-hint">解析結果に合わせて、星印や p 値を入力</p>`}
       ${list}
       <p class="form-error" id="comparison-error" role="alert" hidden></p>
       <div class="dialog-actions"><button type="button" class="text-button" data-close>閉じる</button>
         ${limit?"":'<button type="submit" class="action-primary">追加する</button>'}</div>
     </form>`);
   const form=$("comparison-form");
   const showComparisonError=err=>{
     $("comparison-error").textContent=err.message;
     $("comparison-error").hidden=false;
   };
   if(!limit){
     $("comparison-to").selectedIndex=1;
     form.onsubmit=e=>{
       e.preventDefault();
       try{
         const from=endpoints[$("comparison-from").selectedIndex],to=endpoints[$("comparison-to").selectedIndex];
         const label=$("comparison-mark").value.trim();
         if(from===to)throw Error("異なる群を選んでください");
         if(!label)throw Error("括弧のラベルを入力してください");
         commit({...project,comparisons:[...comparisons,{from,to,label}]});
         dialog.close();notify("有意差の注記を追加しました");
       }catch(err){showComparisonError(err);}
     };
   }
   form.onclick=e=>{
     const remove=e.target.closest("[data-remove-comparison]");
     if(!remove)return;
     try{
       commit({...project,comparisons:comparisons.filter((_,i)=>i!==Number(remove.dataset.removeComparison))});
       openComparisons();
       $("comparison-from")?.focus();
     }catch(err){showComparisonError(err);}
   };
 }
 function printFigure(name){
   const frame=document.createElement("iframe");frame.title="印刷用の図";frame.style.cssText="position:fixed;right:0;bottom:0;width:1px;height:1px;opacity:0;border:0;pointer-events:none";document.body.append(frame);
   const doc=frame.contentDocument,{widthMm:w,heightMm:h}=project.settings;
   doc.open();doc.write(`<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${esc(name)}</title><style>@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0;padding:0;width:${w}mm;height:${h}mm}svg{display:block}</style></head><body>${lastView.svg}</body></html>`);doc.close();
   const win=frame.contentWindow;win.addEventListener("afterprint",()=>setTimeout(()=>frame.remove(),500),{once:true});
   setTimeout(()=>{win.focus();win.print();},150);
 }
 function openExport(){
   const choices = {
     svg:  { label:"SVG",  use:"ベクター編集用" },
     emf:  { label:"EMF",  use:"Word 用" },
     pdf:  { label:"PDF",  use:"印刷から保存" },
     png:  { label:"PNG",  use:"可逆圧縮" },
     tiff: { label:"TIFF", use:"投稿用の画像" },
     jpeg: { label:"JPEG", use:"非可逆圧縮" },
   };
   const {widthMm,heightMm}=project.settings;
   const buttons=Object.entries(choices).map(([key,item])=>
     `<button type="button" data-format="${key}"><span>${item.label}</span><small>${item.use}</small></button>`
   ).join("");
   openDialog("図を出力",`
     <p class="dialog-copy">${esc(project.name)}　<span class="numeric">${number(widthMm)} × ${number(heightMm)} mm</span></p>
     <div class="format-grid" role="group" aria-label="ファイル形式">${buttons}</div>
     <label class="dialog-section">ファイル名<input id="export-name" maxlength="120" value="${esc(project.name)}"></label>
     <div id="dpi-field" class="export-resolution">
       <label>解像度<select id="export-dpi">${[300,600,1000,1200].map(n=>`<option value="${n}">${n} dpi</option>`).join("")}</select></label>
       <output id="export-pixels" for="export-dpi" class="numeric"></output>
     </div>
     <p id="pdf-hint" class="field-hint" hidden>印刷画面で「PDF に保存」を選び、倍率を 100% にしてください。</p>
     <p id="emf-hint" class="field-hint" hidden>Windows 版 Word に挿入したら、「図の形式」で幅が ${number(widthMm)} mm になっているか確認してください。</p>
     <p id="export-error" class="form-error" role="alert" hidden></p>
     <div class="dialog-actions"><button type="button" class="text-button" data-close>キャンセル</button><button type="button" class="action-primary" id="export-go"></button></div>`);
   const dpi=$("export-dpi"),error=$("export-error"),go=$("export-go");
   const pixels=$("export-pixels"),dpiField=$("dpi-field"),pdfHint=$("pdf-hint"),emfHint=$("emf-hint");
   const formatButtons=dialog.querySelectorAll("[data-format]");
   if(practiceWorkspace)practice.exportDialog();
   dpi.value=String(exportDpi);
   function sync(){
     for(const b of formatButtons)b.setAttribute("aria-pressed",String(b.dataset.format===format));
     const raster=["png","jpeg","tiff"].includes(format);
     dpiField.hidden=!raster;
     pdfHint.hidden=format!=="pdf";
     emfHint.hidden=format!=="emf";
     error.hidden=true;
     go.disabled=false;
     go.innerHTML=icon("download")+(format==="pdf"?"印刷画面へ":"保存する");
     if(raster){
       try{
         const {width,height}=rasterDimensions(widthMm,heightMm,exportDpi);
         pixels.textContent=`${width.toLocaleString()} × ${height.toLocaleString()} px`;
       }catch(err){
         pixels.textContent="";
         error.textContent=err.message;
         error.hidden=false;
         go.disabled=true;
       }
     }
   }
   for(const b of formatButtons)b.onclick=()=>{format=b.dataset.format;sync();};
   dpi.onchange=()=>{exportDpi=Number(dpi.value);sync();};
   sync();
   go.onclick=async()=>{
     const filename=stem($("export-name").value||project.name);
     if(format==="pdf"){dialog.close();printFigure(filename);if(practiceWorkspace)practice.completed("print");return;}
     const chosen=format;
     go.disabled=true;
     go.textContent="書き出し中…";
     for(const b of formatButtons)b.disabled=true;
     dpi.disabled=true;
     try{
       await saveFigure(lastView.curves,{...project.settings,dpi:exportDpi},chosen,filename,project.comparisons);
       if(go!==$("export-go")||!dialog.open)return;
       dialog.close();
       if(practiceWorkspace){practice.completed("download");return;}
       notify(`${choices[chosen].label} の保存を開始しました`);
     }catch(err){
       sync();
       error.hidden=false;
       error.textContent=err.message;
     }finally{
       for(const b of formatButtons)b.disabled=false;
       dpi.disabled=false;
     }
   };
 }
 function setupView(){
   $("size-shortcut").onclick=guardSeries(()=>{
     targetEditor({type:"figure"},false);
     const input=Array.from($("figure-editor").querySelectorAll('[data-key="widthMm"]')).find(el=>el.type==="number"&&el.getClientRects().length);
     const control=input??$("figure-editor").querySelector("[data-size-template]");
     if(!control)return;
     if(!matchMedia("(pointer:coarse)").matches){control.focus({preventScroll:true});input?.select();}
     else $("figure-editor").querySelector("[data-size-template]")?.focus({preventScroll:true});
     control.scrollIntoView({block:"nearest",behavior:"instant"});
   });
   $("try-formula").onclick=e=>{
     const key=e.target.closest("[data-formula]");
     if(!key||pendingSeries||project.series.length||$("expression").value.trim())return;
     targetEditor({type:"series",id:null},false);
     $("series-input").open=true;
     $("expression").value=key.dataset.formula;
     $("expression").dispatchEvent(new Event("input",{bubbles:true}));
     $("plot-submit").focus({preventScroll:true});
   };
   $("preview-apply").onclick=()=>{if(!practiceWorkspace&&pendingSeries&&seriesPreview)$("plot-submit").click();};
   const meta=$("preview-meta"),preview=meta.closest(".preview");
   // A single toolbar on wide screens leaves the slide at full scale.
   const wideToolbar=matchMedia("(min-width:1100px)");
   const placeToolbar=()=>{
     if(wideToolbar.matches)preview.querySelector(".head-tools").before(meta);
     else preview.querySelector(".preview-foot").before(meta);
   };
   wideToolbar.addEventListener("change",placeToolbar);
   placeToolbar();
   new ResizeObserver(()=>updateNote()).observe(meta);
   $("export").onclick=()=>afterSeriesDecision(()=>{if(!$("export").disabled)openExport();},true);
   $("manage-comparisons").onclick=guardSeries(openComparisons);
   $("help").onclick=()=>openHelp($("help"));
   graphTabs=mountGraphTabs($("graph-tabs"),{
     panel:$("graph-document"),
     activate:id=>{if(id!==activeTab.id)afterSeriesDecision(()=>activateTab(tabs.find(tab=>tab.id===id)));},
     add:guardSeries(()=>showNew()),rename:guardSeries(renameTab),duplicate:guardSeries(duplicateTab),
     close:guardSeries(closeTab),overview:guardSeries(openGraphOverview),
     merge:guardSeries(id=>{
       const tab=tabs.find(tab=>tab.id===id);
       if(tab)openGraphMerge(tab);
     }),
     reorder:reorderTab,mergeDrop:guardSeries(mergeDroppedTab),previewTarget:$("artboard")
   });
   $("expand").onclick=()=>{
     const svg=(seriesPreview?.view??lastView).svg;
     if(slidePreview.active())openDialog("スライドのプレビュー",slidePreview.expanded(svg),true);
     else openDialog("図のプレビュー",`<div class="expanded">${svg}</div>`,true);
   };
   $("figure-editor").addEventListener("change",e=>{
     if(practiceWorkspace||!e.target.matches("[data-size-template]"))return;
     if(e.target.value.startsWith("powerpoint-")){
       // Inspector applies the selected preset in its own change handler.
       const center=e.target.value==="powerpoint-wide";
       queueMicrotask(()=>{
         if(center){activeTab.slide.x=activeTab.slide.y=0;}
         if(slidePreview.active())rescale();
         else slidePreview.toggle(true,true);
       });
     }else if(e.target.value.startsWith("word-")&&activeTab.slide.automatic){
       queueMicrotask(()=>slidePreview.toggle(false));
     }
   });
   figurePlacement=mountFigurePlacement({
     stage:$("artboard"),sheet:$("sheet"),
     getSettings:()=>project.settings,change:guardSeries(changePlacement),
     onSelect:guardSeries(id=>{
       if(id!=null)activeTab.legendId=Number(id);
       targetEditor({type:"legend"});
     }),
     isEnabled:()=>!slidePreview.active()&&!practiceWorkspace&&!manualDraft&&lastView.curves.some(c=>c.visible),
     previewPosition:legendPosition=>{
       try{return renderFigure((seriesPreview?.view??lastView).curves,{...project.settings,legendPosition},project.comparisons);}
       catch{return null;}
     }
   });
   previewEdit=mountPreviewEdit({
     stage:$("artboard"),sheet:$("sheet"),
     getSeries:previewSeries,onHover:updateNote,onSelect:target=>{
       if(practiceWorkspace){practice.select(target);return;}
       if(target.type==="series"&&Number(target.id)===selection&&activeTab.editTarget.type==="series"){
         $("series-appearance").open=true;
         targetEditor(target);return;
       }
       afterSeriesDecision(()=>targetEditor(target,target.type!=="figure"));
     },
     isEnabled:()=>!(practiceWorkspace&&slidePreview.active())&&!manualDraft&&lastView.curves.some(c=>c.visible)
   });
   $("font-shortcut").onclick=guardSeries(()=>{targetEditor({type:"figure"});inspector.openFont();});
   $("zoom-out").onclick=()=>setZoom(zoom-.25);
   $("zoom-in").onclick=()=>setZoom(zoom+.25);
   $("zoom-fit").onclick=()=>{setZoom(1);previewPan.center();};
   new ResizeObserver(rescale).observe($("artboard"));
   dialog.addEventListener("close",()=>{if(!dialog.open)$("dialog-content").onclick=null;});
   dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
   document.addEventListener("click",e=>{
     const b=e.target.closest("button");
     if(!e.target.closest("#file-menu,#file-open"))closeMenu();
     if(!b)return;
     if(b.hasAttribute("data-close"))dialog.close();
     if(b.dataset.file){
       if(b.dataset.file==="help")fileAction("help");
       else afterSeriesDecision(()=>fileAction(b.dataset.file));
     }
     if(b.dataset.source&&source!==b.dataset.source){selectSource(b.dataset.source,true);queuePreview();}
     if(b.dataset.color){selectColor(b.dataset.color);queuePreview();}
   });
   document.addEventListener("keydown",e=>{
     if(e.key==="Escape"){
       if(!$("file-menu").hidden){closeMenu();$("file-open").focus();}
       return;
     }
     if(dialog.open||decision.open||practiceWorkspace||!(e.ctrlKey||e.metaKey)||e.altKey)return;
     if(e.key.toLowerCase()==="s"){e.preventDefault();afterSeriesDecision(()=>fileAction("save"));return;}
     if(e.target.closest('input,textarea,select,[contenteditable="true"]'))return;
     if(e.key.toLowerCase()==="z"||e.key.toLowerCase()==="y"){e.preventDefault();afterSeriesDecision(()=>historyMove(e.shiftKey||e.key.toLowerCase()==="y"));}
   });
   document.addEventListener("pointerdown",e=>{
     const b=e.target.closest(".key-grid button,.action-primary,.export-btn,.input-switch button");if(!b||b.disabled||matchMedia("(prefers-reduced-motion:reduce)").matches)return;
     const el=document.createElement("span"),r=b.getBoundingClientRect();el.className="ripple";el.style.left=e.clientX-r.left+"px";el.style.top=e.clientY-r.top+"px";b.append(el);setTimeout(()=>el.remove(),390);
   });
 }
 icons();setupEditor();setupFiles();setupView();mountMobileSeries($("series-list").closest(".series-panel"));
 inspector=mountInspector($("figure-editor"),project.settings,(next,change)=>{
   const labelChanged=next.yLabel!==project.settings.yLabel||next.y2Label!==project.settings.y2Label;
   commit({...project,settings:next},change?"":"figure");
   if(labelChanged&&$("dependent").value===$("dependent").dataset.original)resetDependent();
 });
 controlHelp=mountControlHelp();
 restoreTableDrafts();
 loadEditor(selection);refresh();
 if(manualDraft)mountManualForm();
 else if(hasSavedProject)persist();
 else showSaveStatus("作図前");
 if(initialMessage)notify(initialMessage);
 if(!hasSavedProject&&!manualDraft){
   let seenGuide=false;
   try{seenGuide=localStorage.getItem(GUIDE_KEY)==="1";}catch{}
   if(seenGuide)showNew(false,true);
   else{
     practice.choose($("new-chart"),()=>showNew(false,true),{firstVisit:true});
     try{localStorage.setItem(GUIDE_KEY,"1");}catch{}
   }
 }
}
start();
