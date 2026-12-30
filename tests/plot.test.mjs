import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_PLOT_POINTS,parseXYData,plotWindow } from "../src/input.js";
import { legendPowers,projectModel } from "../src/project.js";

const xy={mode:"columns",header:"yes",xColumn:0,yColumn:1};
const trace=Array.from({length:100000},(_,i)=>[i/2000,Math.sin(2*Math.PI*100*i/2000).toFixed(6)]);
const csv=rows=>"Time (s),Force (N)\n"+rows.join("\n");
const series=rows=>({id:1,name:"Force",source:"data",data:csv(rows),mapping:xy,expression:"",
  kind:"line",style:"solid",color:"#236C60",visible:true});

test("the first 50 milliseconds of a long recording match a standalone CSV",()=>{
  const project=projectModel.newChart("xy");
  const item=series(trace);
  project.series=[item];
  Object.assign(project.settings,{xMin:0,xMax:.05});
  const draw=p=>projectModel.compute(p).svg.match(/class="plot-series"[^>]*><path fill="none" d="([^"]+)"/)[1];
  const path=draw(project);
  assert.equal(path,draw({...project,series:[series(trace.slice(0,101))]}));
  assert.equal(path.match(/[ML]/g).length,101);
  assert.equal(draw(projectModel.decode(projectModel.encode(project))),path);
  assert.equal(projectModel.pointsFor(item,project.settings).length,101);
  const full=projectModel.tableFor(item);
  for(const xmax of [.05,25,50]){
    const view=plotWindow(full,{xMin:0,xMax:xmax},"line");
    assert.ok(view.points.length<=MAX_PLOT_POINTS);
    if(xmax===50)assert.equal(view,full);
  }
  assert.equal(draw(project),path);
});

test("sample rate and reversed recordings preserve detail away from t=0",()=>{
  const bounds={xMin:20,xMax:20.05};
  const sampled=parseXYData("Force\n"+trace.map(row=>row[1]).join("\n"),
    {mode:"sampled",sampleRate:2000,header:"yes",yColumn:0});
  const reverse=parseXYData(csv(trace.slice().reverse()),xy);
  for(const table of [sampled,reverse]){
    const view=plotWindow(table,bounds,"line");
    assert.equal(view.drawn,101);
    assert.deepEqual(view.points.map(p=>p.y),(table===sampled?trace.slice(40000,40101):
      trace.slice(40000,40101).reverse()).map(row=>Number(row[1])));
    assert.equal(plotWindow(table,bounds,"line"),view);
  }
});

test("line clipping retains crossings, including excursions at an exact boundary",()=>{
  const tail=Array(MAX_PLOT_POINTS).fill([-4,1]);
  const bounds={xMin:0,xMax:1};
  const table=parseXYData(csv([[-2,0],[2,4],[3,5],[1,6],[2,7],[1,8],[-2,9],...tail]),xy);
  const line=plotWindow(table,bounds,"line");
  assert.deepEqual(line.points.map(p=>p.y),[0,4,5,6,7,8,9]);
  assert.deepEqual(plotWindow(table,bounds,"scatter").points,[{x:1,y:6},{x:1,y:8}]);
  assert.equal(plotWindow(table,{xMin:8,xMax:10},"line").points.length,0);
});

test("only automatic formula legends get superscripts when reopening older work",()=>{
  const project=projectModel.newChart("xy");
  const expression="x^2";
  project.series=[true,false].map((autoLegend,i)=>({id:i+1,name:expression,expression,autoLegend,
    source:"formula",kind:"line",style:"solid",color:"#236C60",visible:true}));
  const reopened=projectModel.decode(projectModel.encode(project));
  assert.deepEqual(reopened.series.map(s=>[s.expression,s.name]),[[expression,"x²"],[expression,expression]]);
  assert.equal(legendPowers("x^10 + x^(-3) + x^-2"),"x¹⁰ + x⁻³ + x⁻²");
  assert.equal(legendPowers("x^2.5 + x^1e3 + x^n"),"x^2.5 + x^1e3 + x^n");
});
