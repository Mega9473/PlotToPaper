import { defaultFigureSettings,renderFigure } from "./figure.js";
import { sampleFunction,validateFormula } from "./math.js";
import { parseXYData,parseStatData,plotWindow,MAX_TABLE_CHARS } from "./input.js";
import { wordColumnSize } from "./inspector.js";
const chartLabels={xy:"XYプロット",box:"箱ひげ図",emm:"推定周辺平均（EMM）",bar:"棒グラフ"};
const isCategorical=c=>c.kind==="box"||c.kind==="emm"||c.kind==="bar";
const maxComparisons=20;
const maxTabs=40;
const textOverrideKeys=["xLabel","yLabel","y2Label","xTicks","yTicks","y2Ticks","title","legend"];
const axisWidthKeys=["x","y","y2"];

// Keep the editable expression untouched. Only integer exponents have an
// unambiguous Unicode superscript representation in all export formats.
export function legendPowers(text){
 const digits="0123456789+-−",superscript="⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁻";
 return text.replace(/\^\s*(?:\(\s*([+−-]?\d+)\s*\)|([+−-]?\d+)(?![\d.]|[Ee][+-]?\d))(?!\s*\^)/g,
   (_,grouped,plain)=>Array.from(grouped??plain,c=>superscript[digits.indexOf(c)]).join(""));
}

function numericOverrides(value,keys,min,max){
 const result={};
 if(!value||typeof value!=="object"||Array.isArray(value))return result;
 for(const key of keys){
   if(!Object.hasOwn(value,key))continue;
   const size=value[key];
   if(Number.isFinite(size)&&size>=min&&size<=max)result[key]=size;
 }
 return result;
}
const textOverridesFor=value=>numericOverrides(value,textOverrideKeys,6,24);
const axisWidthsFor=value=>numericOverrides(value,axisWidthKeys,0.05,30);

function model(){
 const settings={...defaultFigureSettings,xMin:-4,xMax:4,xLabel:"x",yLabel:"f(x)",widthMm:120,heightMm:78,legendPosition:"top",legendAlign:"center",grid:false};
 const chartSettings=()=>({...settings,textSizes:{},axisWidths:{}});
 const palette=["#236C60","#BC5939","#4F6489","#936183","#B58927","#343C37"];
 function series(id,name,expression,color,style="solid"){
   return {id,name,source:"formula",expression,data:"",color,style,kind:"line",visible:true};
 }
 function newChart(kind){
   return {name:chartLabels[kind],chartKind:kind,settings:chartSettings(),series:[]};
 }
 function tabular(id,name,kind,data,columns={},color=palette[0]){
   const categorical=isCategorical({kind});
   const mapping={mode:categorical?kind:"columns",header:"yes",yColumn:1,
     ...(categorical?{groupColumn:0}:{xColumn:0}),...columns};
   return {id,name,source:"data",expression:"",data,mapping,kind,color,style:"solid",visible:true};
 }
 function sampleComparison(label){
   return {from:{seriesId:1,group:"Control"},to:{seriesId:1,group:"High"},label};
 }
 function example(key){
   if(Object.hasOwn(chartLabels,key)){
     const sample=newChart(key);
     sample.name=chartLabels[key]+"の見本";
     Object.assign(sample.settings,wordColumnSize,{xLabel:"Condition",yLabel:"Response (a.u.)"});
     if(key==="xy"){
       Object.assign(sample.settings,{xMin:0,xMax:10,xLabel:"Displacement (mm)",yLabel:"Force (N)"});
       sample.series=[
         series(1,"Model","0.16*x+0.018*x^2",palette[0]),
         tabular(2,"Measured","scatter","Displacement (mm),Force (N)\n0.5,0.13\n1.5,0.31\n2.5,0.46\n3.5,0.80\n4.5,1.01\n5.5,1.48\n6.5,1.77\n7.5,2.24\n8.5,2.73\n9.5,3.07",{},palette[1])
       ];
     }else if(key==="box"){
       sample.settings.legendPosition="none";
       const groups=[["Control",2.5,3.4,3.5,4,4.1,4.5,5.4,5.6,10.5],["Low",4.1,4.6,5,5.5,5.8,6.2,6.5,7.1,8.0],["High",5.3,6.4,6.7,7.1,7.3,8.4,8.9,9.0,9.6]];
       const rows=groups.flatMap(([group,...values])=>values.map(value=>group+","+value));
       sample.series=[tabular(1,"Measurements","box",["Condition,Response (a.u.)",...rows].join("\n"))];
       sample.comparisons=[sampleComparison("**")];
     }else if(key==="emm"){
       sample.series=[tabular(1,"EMM (95% CI)","emm","Condition,emmean,lower.CL,upper.CL\nControl,4.6,3.7,5.5\nLow,5.8,4.9,6.7\nHigh,7.4,6.2,8.6",{lowerColumn:2,upperColumn:3},palette[2])];
       sample.comparisons=[sampleComparison("p = 0.018")];
     }else{
       Object.assign(sample.settings,{xLabel:"Method",yLabel:"Completion time (s)",legendPosition:"none"});
       sample.series=[tabular(1,"Mean time","bar","Method,Completion time (s),Lower,Upper\nA,8.2,7.4,9.0\nB,6.4,5.7,7.1\nC,5.1,4.5,5.7",{lowerColumn:2,upperColumn:3},palette[2])];
     }
     return sample;
   }
   if(key==="blank")return {name:"無題の図",settings:chartSettings(),series:[]};
   if(key==="decay")return {name:"減衰振動",settings:{...chartSettings(),xMin:0,xMax:12},series:[series(1,"応答","exp(-0.2*x)*cos(3*x)",palette[0]),series(2,"包絡線","exp(-0.2*x)",palette[1],"dashed")]};
   return {name:"ガウス関数の比較",settings:chartSettings(),series:[
     series(1,"μ = 0","exp(-x^2)",palette[0]),
     series(2,"μ = −1.3","exp(-(x+1.3)^2)",palette[1],"dashed"),
     series(3,"μ = 1.3","exp(-(x-1.3)^2)",palette[2],"dotted")
   ]};
 }
 const memo=new WeakMap();
 function lineWidthFor(value){
   if(value==null)return null;
   if(!Number.isFinite(value)||value<0.05||value>30)throw Error("系列の線幅は0.05〜30 ptで指定してください");
   return value;
 }
 function styleSeries(series,patch){
   const next={...series,...patch};
   const width=lineWidthFor(next.widthPt);
   if(width==null)delete next.widthPt;
   if(memo.has(series))memo.set(next,memo.get(series));
   return next;
 }
 function tableFor(c,parsed){
   const table=parsed??memo.get(c)??(isCategorical(c)
     ?parseStatData(c.data,{...c.mapping,mode:c.kind})
     :parseXYData(c.data,c.mapping));
   memo.set(c,table);
   return table;
 }
 function pointsFor(c,s){
   if(c.source==="data")return plotWindow(tableFor(c),s,c.kind).points;
   const domain=`${s.xMin}/${s.xMax}`;
   const last=memo.get(c);
   if(last?.domain===domain)return last.points;
   const points=sampleFunction(c,{xMin:s.xMin,xMax:s.xMax,segments:800}).points;
   memo.set(c,{domain,points});return points;
 }
 function compute(project){
   const categorical=project.series.some(isCategorical);
   if(categorical&&!project.series.every(isCategorical))throw Error("カテゴリ軸の系列と数値軸の系列は別の図に描いてください");
   const curves=categorical
     ?project.series.map(c=>({...c,groups:tableFor(c).groups}))
     :project.series.filter(c=>c.visible).map(c=>({...c,points:pointsFor(c,project.settings)}));
   return {curves,categorical,svg:renderFigure(curves,project.settings,project.comparisons)};
 }
 function filterComparisons(comparisons=[],records){
   if(!comparisons.length)return comparisons;
   const groups=new Map(records.filter(isCategorical).map(c=>[c.id,new Set(tableFor(c).groups.map(g=>g.label))]));
   return comparisons.filter(({from,to})=>groups.get(from.seriesId)?.has(from.group)&&groups.get(to.seriesId)?.has(to.group));
 }
 function fontLayoutFor(saved){
   // A saved numeric baseline with the old adjustment flag off meant fixed placement.
   const fontLayoutMode=saved.fontLayoutMode??(saved.layoutFontSizePt!=null&&saved.adjustTextLayout!==true?"fixed":"text");
   if(!["text","auto","fixed"].includes(fontLayoutMode))throw Error("文字の配置設定を確認してください");
   return {fontLayoutMode,layoutFontSizePt:fontLayoutMode==="auto"?null:saved.layoutFontSizePt??null};
 }
 function legendPositionFor(value){
   return /^inside-(?:top|bottom)-(left|right)$/.exec(value)?.[1]??value;
 }
 function axisDirectionsFor(settings){
   return {
     yLabelDirection:settings.yLabelDirection==="down"?"down":"up",
     y2LabelDirection:settings.y2LabelDirection==="down"?"down":"up"
   };
 }
 function decode(raw){
   if(raw?.format!=="plotpress"||raw?.version!==1||!raw.project)throw Error("Plotpress のプロジェクトファイルを選んでください。");
   const p=raw.project;
   if(typeof p.name!=="string"||!p.name.trim()||p.name.length>100||!p.settings||!Array.isArray(p.series)||p.series.length>80)throw Error("プロジェクトの名前・図設定・系列を読み込めません。");
   const s={...defaultFigureSettings};
   for(const k of Object.keys(s)){
     if(k==="textSizes"||k==="axisWidths")continue;
     if(!Object.hasOwn(p.settings,k))continue;
     const v=p.settings[k],base=s[k];
     if(base===null?(v!==null&&!Number.isFinite(v)):typeof v!==typeof base || (typeof v==="number"&&!Number.isFinite(v))||(typeof v==="string"&&v.length>200))throw Error("図の設定値を確認してください。");
     s[k]=v;
   }
   Object.assign(s,fontLayoutFor(p.settings),axisDirectionsFor(s),{
     textSizes:textOverridesFor(p.settings.textSizes),
     axisWidths:axisWidthsFor(p.settings.axisWidths)
   });
   const previousLegend=/^inside-(top|bottom)-(?:left|right)$/.exec(s.legendPosition);
   s.legendPosition=legendPositionFor(s.legendPosition);
   const records=p.series.map((c,i)=>{
     if(!c||!["formula","data"].includes(c.source)||typeof c.name!=="string"||c.name.length>70||!c.name.trim()||!/^#[0-9a-f]{6}$/i.test(c.color)||!["solid","dotted","dashed"].includes(c.style)||!(["line","scatter","line-scatter"].includes(c.kind)||(c.source==="data"&&isCategorical(c)))||typeof c.visible!=="boolean")throw Error(`${i+1} 番目の系列を読み込めません。`);
     if(c.source==="formula"&&(typeof c.expression!=="string"||c.expression.length>500))throw Error("数式を読み込めません。");
     let data="";
     if(c.source==="data"){
       data=c.data;
       if(Object.hasOwn(c,"dataRef")){
         const ref=c.dataRef;
         if(!Number.isInteger(ref)||ref<0||ref>=i||p.series[ref]?.source!=="data"||data!==undefined)throw Error("表データの参照先を読み込めません。");
         data=p.series[ref].data;
       }
       if(typeof data!=="string"||data.length>MAX_TABLE_CHARS)throw Error("表データを読み込めません。");
     }
     const record={id:i+1,name:c.name,source:c.source,expression:c.source==="formula"?c.expression:"",data,kind:c.kind,color:c.color.toUpperCase(),style:c.style,visible:c.visible};
     const width=lineWidthFor(c.widthPt);
     if(width!=null)record.widthPt=width;
     if(c.yAxis!==undefined&&!["left","right"].includes(c.yAxis))throw Error("系列の縦軸を確認してください。");
     if(c.yAxis==="right"&&!isCategorical(c))record.yAxis="right";
     if(c.source==="formula"){
       const binding=validateFormula(c.expression,c.independent,c.parameters);
       record.independent=binding.independent;
       record.parameters=binding.parameters;
       record.autoLegend=c.autoLegend===true;
       if(record.autoLegend)record.name=legendPowers(record.name);
     }else{
       const parsed=tableFor({...record,mapping:c.mapping});
       record.mapping=parsed.mapping;
       record.autoLegend=c.autoLegend===true;
       if(typeof c.dataFileName==="string" && c.dataFileName.length<=255)record.dataFileName=c.dataFileName;
       tableFor(record,parsed);
     }
     return record;
   });
   const project={name:p.name,settings:s,series:records};
   if(Object.hasOwn(chartLabels,p.chartKind))project.chartKind=p.chartKind;
   if(Object.hasOwn(p,"comparisons")){
     if(!Array.isArray(p.comparisons)||p.comparisons.length>maxComparisons)throw Error("有意差の注記を読み込めません");
     const ids=new Map(p.series.map((c,i)=>[c.id,i+1]));
     const endpoint=e=>{
       if(!Number.isSafeInteger(e?.seriesId)||!ids.has(e.seriesId)||typeof e.group!=="string"||!e.group||Array.from(e.group).length>100)throw Error("有意差の比較先を読み込めません");
       return {seriesId:ids.get(e.seriesId),group:e.group};
     };
     const comparisons=p.comparisons.map(c=>{
       const from=endpoint(c?.from),to=endpoint(c?.to);
       const label=typeof c.label==="string"?c.label.trim():"";
       if(!label||label.length>40||(from.seriesId===to.seriesId&&from.group===to.group))throw Error("有意差の注記を読み込めません");
       return {from,to,label};
     });
     project.comparisons=filterComparisons(comparisons,records);
   }
   try{compute(project);}
   catch(error){
     if(!previousLegend)throw error;
     s.legendPosition=previousLegend[1];compute(project);
   }
   return project;
 }
 function encode(project){
   // Channels from one acquisition share the original table in the saved file.
   const tables=new Map();
   const series=project.series.map((c,index)=>{
     if(c.source!=="data")return c;
     if(!tables.has(c.data)){tables.set(c.data,index);return c;}
     const {data,...channel}=c;
     return {...channel,dataRef:tables.get(data)};
   });
   return {format:"plotpress",version:1,project:{...project,series}};
 }
 function encodeWorkspace(tabs,activeId){
   const active=tabs.findIndex(tab=>tab.id===activeId);
   const packed=encode(tabs[active].project);
   if(tabs.length>1){
     packed.workspace={active,otherPlots:tabs.filter((_,i)=>i!==active).map(tab=>encode(tab.project).project)};
   }
   return packed;
 }
 function decodeWorkspace(raw){
   const activeProject=decode(raw);
   if(raw.workspace===undefined)return {projects:[activeProject],active:0};
   const {active,otherPlots}=raw.workspace??{};
   if(!Array.isArray(otherPlots)||otherPlots.length>=maxTabs||!Number.isInteger(active)||active<0||active>otherPlots.length){
     throw Error("保存した図のタブを読み込めません。");
   }
   const projects=otherPlots.map(project=>decode({format:"plotpress",version:1,project}));
   projects.splice(active,0,activeProject);
   return {projects,active};
 }
 function usesCategories(project){
   return project.series.some(isCategorical)||["box","emm","bar"].includes(project.chartKind);
 }
 function mergeProjects(base,sources,putOnRight=false){
   const categorical=usesCategories(base);
   if(!base.series.length||!sources.length||sources.some(plot=>!plot.series.length||usesCategories(plot)!==categorical)){
     throw Error("同じ種類の横軸を使う、系列のある図を選んでください。");
   }
   const plots=[base,...sources];
   if(plots.reduce((n,plot)=>n+plot.series.length,0)>80)throw Error("統合先の系列は80件までです。");
   if(putOnRight&&(categorical||sources.length!==1||sources[0].series.some(c=>c.yAxis==="right"))){
     throw Error("右軸への一括追加には、左軸だけを使う図を1つ選んでください。");
   }
   const series=[],comparisons=[];
   for(const [index,plot] of plots.entries()){
     const ids=new Map();
     for(const record of plot.series){
       const next={...record,id:series.length+1};
       if(index&&putOnRight)next.yAxis="right";
       if(next.source==="data")tableFor(next,tableFor(record));
       ids.set(record.id,next.id);
       series.push(next);
     }
     for(const {from,to,label} of plot.comparisons??[]){
       comparisons.push({from:{...from,seriesId:ids.get(from.seriesId)},to:{...to,seriesId:ids.get(to.seriesId)},label});
     }
   }
   if(comparisons.length>maxComparisons)throw Error(`統合先の有意差注記は${maxComparisons}件までです。`);
   const settings={...base.settings,title:"",yMin:null,yMax:null,y2Min:null,y2Max:null};
   if(!categorical){
     settings.xMin=Math.min(...plots.map(plot=>plot.settings.xMin));
     settings.xMax=Math.max(...plots.map(plot=>plot.settings.xMax));
     if(settings.xMin!==base.settings.xMin||settings.xMax!==base.settings.xMax)settings.xStep=null;
     const donor=sources.find(plot=>putOnRight||plot.series.some(c=>c.yAxis==="right"));
     if(donor&&!base.series.some(c=>c.yAxis==="right")){
       settings.y2Label=(putOnRight?donor.settings.yLabel:donor.settings.y2Label)||"";
       settings.y2Step=putOnRight?donor.settings.yStep:donor.settings.y2Step;
     }
   }
   return {...base,name:base.name.slice(0,95)+"（統合）",settings,series,comparisons:filterComparisons(comparisons,series)};
 }
 function styleOnly(settings){
   const kept={...settings,textSizes:textOverridesFor(settings.textSizes),axisWidths:axisWidthsFor(settings.axisWidths)};
   for(const k of ["title","xMin","xMax","yMin","yMax","y2Min","y2Max","xStep","yStep","y2Step","xLabel","yLabel","y2Label"])delete kept[k];
   return kept;
 }
 return {palette,chartLabels,newChart,example,pointsFor,tableFor,compute,decode,encode,encodeWorkspace,decodeWorkspace,usesCategories,mergeProjects,styleOnly,fontLayoutFor,legendPositionFor,axisDirectionsFor,textOverridesFor,axisWidthsFor,isCategorical,filterComparisons,lineWidthFor,styleSeries,maxComparisons,maxTabs};
}
export const projectModel = model();
