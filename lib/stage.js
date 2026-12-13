// Optional 07 extension. Read the accepted snapshot only. The library never
// participates in model settlement, history values, or tracker field mutation.
const Stage07=(()=>{
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function check(ok,reason){if(!ok)throw Error("阶段文案 · "+reason)}
  function schema(o,allowed,name){
    check(o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).every(k=>allowed.includes(k)),name+" 格式或属性无效。");
  }
  function validate(d){
    if(!own(d,"slothStage"))return;
    const book=d.slothStage;
    schema(book,["version","entries"],"slothStage");
    check(book.version===1&&Array.isArray(book.entries)&&book.entries.length,"需要 version 1 和非空 entries。");
    const keys=new Map(d.fields.map(f=>[f.key,f])),seen=new Set();
    for(const [i,e] of book.entries.entries()){
      const at="第 "+(i+1)+" 段";
      schema(e,["id","text","when"],at);
      check(typeof e.id==="string"&&e.id.trim()&&!seen.has(e.id),at+" 需要不重复的 id。");
      seen.add(e.id);
      check(typeof e.text==="string"&&e.text.trim(),at+" 缺少正文。");
      check(Array.isArray(e.when)&&e.when.length,at+" 需要至少一个条件。");
      for(const rule of e.when){
        schema(rule,["key","eq","min","max","stage","has"],at+" 条件");
        const f=keys.get(rule.key);
        check(f,at+" 引用了不存在的字段。");
        const is=k=>own(rule,k);
        const range=is("min")||is("max");
        check([is("eq"),range,is("stage"),is("has")].filter(Boolean).length===1,at+" 每个条件只能使用一种比较。");
        if(is("eq")){
          const v=ODTracker.validateValue(f,rule.eq);
          check(f.type!=="multi_enum"&&v.valid&&!v.normalized,at+" 的 eq 必须是字段的合法单值。");
        }else if(range){
          check(["meter","counter"].includes(f.type)&&(!is("min")||Number.isFinite(rule.min))&&
            (!is("max")||Number.isFinite(rule.max))&&(!is("min")||!is("max")||rule.min<=rule.max),at+" 需要有效的数值区间。");
        }else if(is("has")){
          check(f.type==="multi_enum"&&typeof rule.has==="string"&&f.options.includes(rule.has),at+" 的 has 必须是多选项。");
        }else{
          check(f.type==="text"&&Number.isSafeInteger(rule.stage)&&rule.stage>=0,at+" 的 stage 需要 Arc 文本字段和非负整数。");
        }
      }
    }
  }
  function matches(rule,values){
    if(!own(values,rule.key))return false;
    const v=values[rule.key];
    if(own(rule,"eq"))return v===rule.eq;
    if(own(rule,"has"))return Array.isArray(v)&&v.includes(rule.has);
    if(own(rule,"stage"))return Pace07.arcIndex(v)===rule.stage;
    return Number.isFinite(v)&&(rule.min===undefined||v>=rule.min)&&(rule.max===undefined||v<=rule.max);
  }
  // 0.5's shared send guard is < 32000 JS string units for the entire 07.
  // Never send part of an entry or use a different stage to fill a gap.
  function project(d,values,base){
    const entries=d.slothStage?.entries||[],selected=[],skipped=[];
    let text=base;
    for(const e of entries){
      if(!e.when.every(c=>matches(c,values)))continue;
      const prefix=selected.length?"\n\n":(base?"\n\n":"")+"[当前场景 · 用于扮演，不复述规则]\n";
      if(skipped.length||text.length+prefix.length+e.text.length>=32000){
        skipped.push(e.id);continue;
      }
      text+=prefix+e.text;
      selected.push(e);
    }
    return {text,selected,skipped,total:entries.length};
  }
  return {validate,project};
})();
