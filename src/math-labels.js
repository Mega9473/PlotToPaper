import { formulaFunctionNames } from './math.js';

const namedFunctions=new Set([...formulaFunctionNames,'pi']);
const unitName=/^(?:[YZEPTGMkhdcmunpfaµμ]?(?:m|s|A|K|mol|cd|g|rad|sr|Hz|N|Pa|J|W|C|V|F|Ω|S|Wb|T|H|lm|lx|Bq|Gy|Sv|kat|L|l)|eV|min|h|dB|deg|kgf|rpm)$/u;
const formulaChars=/^[\p{Script=Latin}\p{Script=Greek}\p{N}\s_()+×÷−·/*^=.,<>≤≥≈|!%\-]+$/u;
const words=/(?:\d+(?:\.\d*)?|\.\d+)[eE][+\-−]?\d+|log10|log2|atan2|[\p{Script=Latin}\p{Script=Greek}]+/gu;

function unitGroup(value){
  if(/^(?:a\.u\.|a\.u|%|°[CF]?)$/iu.test(value.trim()))return true;
  const units=value.match(/[\p{Script=Latin}\p{Script=Greek}]+/gu)??[];
  return units.length>0&&units.every(unit=>unitName.test(unit));
}

export function mathLabelRuns(value){
  const label=String(value);
  const parenthetical=/^\s*\(([^()]+)\)\s*$/u.exec(label);
  if(parenthetical&&unitGroup(parenthetical[1]))return [{value:label,italic:false}];
  // Unit annotations are normally separated from the quantity label by a space or brackets.
  const unit=/(?:\s+\(([^()]+)\)|\s*\[([^\[\]]+)\])\s*$/u.exec(label);
  const core=unit&&(unit[2]||unitGroup(unit[1]))?label.slice(0,unit.index):label;
  if(!formulaChars.test(core))return [{value:label,italic:false}];
  const tokens=Array.from(core.matchAll(words)).filter(([token])=>!/^\d|^\./.test(token));
  const mathematical=/[+×÷−·/*^=<>≤≥≈]/u.test(core);
  const isVariable=token=>Array.from(token).length===1||(mathematical&&/^[a-z]{2,3}$/.test(token)&&!unitName.test(token));
  if(!tokens.length||tokens.some(([token])=>!isVariable(token)&&!namedFunctions.has(token)))return [{value:label,italic:false}];
  const runs=[];
  function append(value,italic){
    if(!value)return;
    if(runs.at(-1)?.italic===italic)runs.at(-1).value+=value;
    else runs.push({value,italic});
  }
  let cursor=0;
  for(const {0:token,index} of tokens){
    append(core.slice(cursor,index),false);
    append(token,!namedFunctions.has(token));
    cursor=index+token.length;
  }
  append(label.slice(cursor),false);
  return runs;
}
