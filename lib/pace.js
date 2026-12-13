// Local, per-binding policy. Never merge with the portable definition or model request.
// A proposal must pass both SlothTale validation and these opt-in transition checks.
const Pace07=(()=>{
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function check(ok,msg){if(!ok)throw Error(msg)}
  const numeric=f=>["meter","counter"].includes(f.type);
  function keys(obj,names){
    check(obj&&typeof obj==="object"&&!Array.isArray(obj)&&Object.keys(obj).every(k=>names.includes(k)),
      "节奏设置中有未知选项，请检查拼写。");
  }
  function supported(d,f){
    return !f.volatile&&!f.derived&&!f.rollover&&!d.fields.some(x=>x.rollover?.carryTo===f.key);
  }
  function dateOf(s){
    const value=typeof s==="string"&&s.match(/^(\d{4}-\d\d-\d\d)(?:\s|$)/)?.[1];
    if(!value)return "";
    const day=new Date(value+"T00:00:00Z");
    return Number.isFinite(day.getTime())&&day.toISOString().slice(0,10)===value?value:"";
  }
  // Strict text adapter. Never guess a stage from free-form story text.
  function parts(value){
    const m=typeof value==="string"&&value.match(/^S(0|[1-9]\d*) · (MAX|(0|[1-9]\d*)\/([1-9]\d*)) · last (NONE|\d{4}-\d\d-\d\d)$/);
    if(!m||m[5]!=="NONE"&&!dateOf(m[5]))return null;
    return m;
  }
  function arcIndex(value){
    const m=parts(value);
    if(!m||!Number.isSafeInteger(Number(m[1])))return null;
    if(m[2]!=="MAX"&&(!Number.isSafeInteger(Number(m[4]))||Number(m[3])>=Number(m[4])))return null;
    return Number(m[1]);
  }
  function stage(value,thresholds){
    const m=parts(value);
    if(!m)return null;
    const i=Number(m[1]),n=Number(m[3]);
    if(m[2]==="MAX"?i!==thresholds.length:i>=thresholds.length||Number(m[4])!==thresholds[i]||n>=thresholds[i])return null;
    return {i,n,last:m[5]};
  }
  function nextDaily(v,r,base){
    const old=stage(v,r.daily),day=dateOf(base[r.date]);
    if(!old||!day||old.i===r.daily.length||old.last!=="NONE"&&day<=old.last)return null;
    const up=old.n+1===r.daily[old.i],i=old.i+Number(up);
    const count=i===r.daily.length?"MAX":(up?0:old.n+1)+"/"+r.daily[i];
    return "S"+i+" · "+count+" · last "+day;
  }
  function parse(text,d,values){
    check(typeof text==="string"&&text.length<=16384,"节奏设置最多 16384 个字符。");
    let p;
    try{p=JSON.parse(text)}catch{throw Error("请检查节奏 JSON 的双引号、逗号和括号。")}
    keys(p,["rules","omit"]);
    const byKey=new Map(d.fields.map(f=>[f.key,f]));
    const exist=k=>{check(byKey.has(k),"07 中没有这个字段："+String(k).slice(0,64));return byKey.get(k)};
    const {rules=[],omit=[]}=p;
    check(Array.isArray(rules)&&Array.isArray(omit)&&rules.length+omit.length>0,"请选字段或直接关闭节奏限制。");
    omit.forEach(exist);
    check(new Set(omit).size===omit.length,"请移除重复的省略字段。");
    const seen=new Set();
    for(const r of rules){
      keys(r,["key","gap","maxGain","side","needs","daily","date"]);
      const f=exist(r.key),name=f.label||f.key;
      check(!seen.has(f.key)&&supported(d,f),name+" 重复或涉及临时值、计算或进位，请改选普通字段。");
      seen.add(f.key);
      check(r.gap===undefined||Number.isInteger(r.gap)&&r.gap>=0&&r.gap<=9999,"间隔应为 0 到 9999 个完整回合。");
      check(r.side===undefined||["user","character","manual"].includes(r.side),"请检查判定侧。");
      if(r.side==="manual"){
        check(d.userEditable===true&&f.visible===true&&Object.keys(r).length===2,name+" 需可手改，手动项只填 key 和 side。");
        continue;
      }
      check(!r.side||!f.evidence||f.evidence==="both"||f.evidence===r.side,name+" 的原判定侧不允许这项更新。");
      if(f.type==="enum"){
        check(f.options.length>=2&&new Set(f.options).size===f.options.length,name+" 需要有序且不重复的选项。");
      }else if(numeric(f)){
        check(Number.isFinite(r.maxGain)&&r.maxGain>0&&(f.type!=="counter"||Number.isSafeInteger(r.maxGain)),name+" 需要正的每轮增量上限。");
      }else{
        check(f.type==="text"&&Array.isArray(r.daily)&&r.daily.length>0&&r.daily.length<=64&&
          r.daily.every(x=>Number.isSafeInteger(x)&&x>0)&&stage(values[r.key],r.daily),
          name+" 需要匹配 S0 · 0/N · last NONE 格式和每阶段次数。");
        const date=exist(r.date);
        check(date.type==="text"&&!date.volatile&&dateOf(values[r.date]),"日期来源应为以 YYYY-MM-DD 开头的持久文本字段。");
        const lengths=r.daily.map((limit,i)=>("S"+i+" · "+(limit-1)+"/"+limit+" · last 2000-01-01").length);
        lengths.push(("S"+r.daily.length+" · MAX · last 2000-01-01").length);
        check(Math.max(...lengths)<=(f.maxLength??100),"阶段字段长度不足。");
      }
      check((numeric(f)||!own(r,"maxGain"))&&(f.type==="text"||!own(r,"daily")&&!own(r,"date")),"这个设置不适用于 "+name);
      check(r.needs===undefined||Array.isArray(r.needs)&&r.needs.length>0,"needs 应为非空条件数组。");
      for(const q of r.needs||[]){
        keys(q,["key","min","is","at"]);
        const source=exist(q.key);
        check(!source.volatile&&source.key!==r.key,"请用其他持久字段作前置条件。");
        if(own(q,"at"))check(f.type==="enum"&&f.options.indexOf(q.at)>0,"at 应是要进入的选项原文。");
        const v=ODTracker.validateValue(source,q.is);
        check(own(q,"min")!==own(q,"is")&&(own(q,"min")?numeric(source)&&Number.isFinite(q.min):
          own(q,"is")&&v.valid&&!v.normalized),"请填有效的 is 或数值下限 min。");
      }
    }
    return {rules,omit};
  }
  function begin(p,base,t,parent){
    if(!p?.rules.length)return null;
    const age=parent?Trail07.get(t,parent)?.last.pacing?.age:t?.baseAge;
    return {rules:p.rules,base,age:age||{}};
  }
  function reason(f,r,from,now,to,side,turn){
    if(r.side==="manual")return "只允许手动修改";
    if(r.side&&r.side!==side)return "判定侧不符";
    if((turn.age[r.key]||0)<(r.gap||0))return "间隔不足";
    if(r.daily){
      if(to!==nextDaily(from,r,turn.base))return "日期或阶段次数不符";
    }else if(numeric(f)){
      if(to<now||to>from+r.maxGain)return "回退或超过整轮增量";
    }else if(f.options.indexOf(to)!==f.options.indexOf(from)+1||now!==from)return "只能前进一项";
    for(const q of r.needs||[]){
      if(own(q,"at")&&q.at!==to)continue;
      const val=turn.base[q.key];
      if(own(q,"min")?!(val>=q.min):JSON.stringify(val)!==JSON.stringify(q.is))return "上一轮的条件未满足";
    }
    return "";
  }
  function apply(d,turn,before,values,side){
    const stopped=[];
    if(turn)for(const r of turn.rules){
      const k=r.key,f=d.fields.find(x=>x.key===k);
      if(JSON.stringify(values[k])===JSON.stringify(before[k]))continue;
      const why=reason(f,r,turn.base[k],before[k],values[k],side,turn);
      if(why){values[k]=before[k];stopped.push((f.label||k).slice(0,50)+" · "+why)}
    }
    return stopped;
  }
  function finish(turn,values,pre,post){
    const age={};
    for(const r of turn.rules)if(r.gap)
      age[r.key]=values[r.key]===turn.base[r.key]?Math.min(r.gap,(turn.age[r.key]||0)+1):0;
    return {age,pre:pre||[],post:post||[]};
  }
  function summary(p){
    return p.rules.map(r=>r.key+" · "+(r.side==="manual"?"手动确认":
      (r.daily?"按日期逐次累计":r.maxGain?"每轮最多 +"+r.maxGain:"每轮最多前进一项")+
      (r.gap?" · 先隔 "+r.gap+" 轮":"")+(r.side==="user"?" · 仅玩家":r.side==="character"?" · 仅角色":"")+
      (r.needs?" · 前置条件 "+r.needs.length+" 项":"")))
      .concat(p.omit.length?["主聊省略 "+p.omit.join("、")]:[]).join("\n");
  }
  function parseDraft(text,quiet=false){
    try{
      const p=JSON.parse(text);
      if(p&&typeof p==="object"&&!Array.isArray(p)){
        if(!own(p,"rules"))p.rules=[];
        if(!own(p,"omit"))p.omit=[];
        if(Array.isArray(p.rules)&&Array.isArray(p.omit)&&p.rules.every(r=>typeof r?.key==="string"))return p;
      }
    }catch{}
    if(!quiet)throw Error("请先检查节奏 JSON。");
    return null;
  }
  return {arcIndex,parse,parseDraft,supported,begin,apply,finish,summary};
})();
