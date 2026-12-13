// Check conditions, editor round trips and the actual send hooks.
const a=require("node:assert/strict");
const fs=require("node:fs");
module.exports=async({api,payload,m,pace,state,flow,project})=>{
  const source=fs.readFileSync("examples/07_Cinema.json","utf8");
  const doc=m.read({text:source}),row=m.plan(doc);
  const d=m.def(doc),policy=pace.parse('{"rules":[{"key":"phase","maxGain":1,"side":"user"}],"omit":["phase","tea"]}',d,row.values);
  const text=o=>m.stateBlock(o,"test").text;
  a.equal(doc.text,source);
  a.match(text(row),/地垫/);
  a.doesNotMatch(text(row),/入场券|连号|大麦茶|slothStage/);
  const changed=m.edit(m.edit(row,"phase",1),"tea",true);
  a.match(text(changed),/入场券[\s\S]*大麦茶/);
  a.doesNotMatch(text(changed),/连号|地垫/);
  a.deepEqual(m.def(m.checkpoint(changed)).slothStage,d.slothStage);
  a.deepEqual(m.plan(m.checkpoint(changed)).values,changed.values);
  const old=m.read({text:JSON.stringify({ourdreamTracker:1,fields:[{key:"other",type:"counter",initial:0}],unknown:3})});
  a.throws(()=>m.plan(doc,m.plan(old),true),/追加/);
  a.deepEqual(m.def(m.plan(old,row,true).doc).slothStage,d.slothStage);
  const plain=m.withStage({...changed,inject:true},"");
  a.equal(plain.inject,false);a.equal(m.def(plain.doc).slothStage,undefined);
  a.equal(text(m.withStage(plain,JSON.stringify(d.slothStage))),text(changed));
  a.throws(()=>m.withStage({...changed,auto:{}},""));
  a.throws(()=>m.withStage(plain,"bad"));
  const build=(entries,extra={})=>m.plan(m.read({text:JSON.stringify({...d,slothStage:{version:1,entries,...extra}})}));
  const entry=(id,rule,content=id)=>({id,when:[rule],text:content});
  const zero={key:"phase",eq:0},ok=entry("ok",zero);
  for(const rule of [{...zero,key:"missing"},{...zero,eq:"0"},{...zero,eq:42},{...zero,min:0},
    {key:"phase",min:2,max:1},{key:"tea",min:1},{key:"phase",has:"test"},{key:"tea",stage:1},
    {key:"phase"},{...zero,other:1},null])a.throws(()=>build([entry("bad",rule)]),/阶段文案/);
  for(const entries of [[],[ok,ok],[{...ok,when:[]}],[{...ok,text:" "}],[{...ok,when:zero}]])
    a.throws(()=>build(entries),/阶段文案/);
  a.throws(()=>build([ok],{version:2}),/阶段文案/);
  const big="雨".repeat(9000)+"{{user}} $1";
  const large=build([entry("long",zero,big),entry("overflow",zero,"长".repeat(24000)),ok]);
  const pr=m.projection(large,"test");
  a.ok(pr.text.includes(big));a.deepEqual(pr.skipped,["overflow","ok"]);
  a.equal(pr.selected.length,1);a.ok(pr.text.length<32000);
  const arc={ourdreamTracker:1,fields:[
    {key:"arc",type:"text",initial:"S1 · 0/4 · last 2026-12-07"},
    {key:"k",type:"enum",options:["a","b"],initial:"a"},
    {key:"bag",type:"multi_enum",options:["x","y"],initial:["x"]}],
    slothStage:{version:1,entries:[
      entry("命中",{key:"arc",stage:1}),entry("最后",{key:"arc",stage:3}),
      entry("选项",{key:"k",eq:"a"}),entry("背包",{key:"bag",has:"x"})]}};
  const arcRow=m.plan(m.read({text:JSON.stringify(arc)}));
  a.match(text(arcRow),/命中\n\n选项\n\n背包/);
  for(const val of ["S1","S1 · 4/4 · last NONE","S1 · 1/4 · last 2026-02-29","S10 · 0/4 · last NONE"])
    a.doesNotMatch(text({...arcRow,values:{...arcRow.values,arc:val}}),/命中/);
  a.match(text({...arcRow,values:{...arcRow.values,arc:"S3 · MAX · last 2026-12-19"}}),/最后/);
  const id=await m.identity("one"),chat=Tools.Chat;
  let list=[],time=Date.now()+1000,propose={},calls=0;
  const message=(sender,content)=>({chatId:"one",sender,content,timestamp:time++,completedAt:time++});
  chat.getMessages=async(chatId,{limit})=>({chatId,messages:list.slice(-limit).reverse()});
  chat.call=async q=>{
    calls++;
    a.doesNotMatch(JSON.stringify(q),/slothStage|地垫|入场券|连号|大麦茶/);
    return {finishReason:"stop",text:JSON.stringify(propose)};
  };
  const load=()=>m.load(id);
  const bind=async base=>{
    list=[];
    await m.save(id,load().revision,{...base,inject:true,auto:{mode:"SUMMARY"},pace:policy});
  };
  const send=async patch=>{
    propose=patch;
    const user=message("user","test"+time);list.push(user);
    const result=await api.prompt.function({eventPayload:{...payload,rawInput:user.content,preparedHistory:[{kind:"USER",content:user.content}]}});
    const reply=message("ai","done"+time);list.push(reply);
    await api.persisted.function({eventPayload:reply});
    await api.runtime.function({eventPayload:{chatId:"one",slot:"main",state:"completed",timestamp:time++}});
    return result;
  };
  await bind(row);
  a.match(JSON.stringify(project()),/地垫/);
  const blocked=JSON.stringify(await send({phase:2}));
  a.match(blocked,/地垫/);a.doesNotMatch(blocked,/连号|入场券/);
  const result=await send({phase:1,tea:true});
  a.equal(result.preparedHistory[0].kind,"SYSTEM");
  a.match(result.preparedHistory[0].content,/入场券[\s\S]*大麦茶/);
  a.doesNotMatch(result.preparedHistory[0].content,/地垫|连号|场次:|带了热茶:/);
  a.equal(calls,2);a.deepEqual(load().current.values,{phase:1,tea:true});
  a.doesNotMatch(JSON.stringify(load().current.trail),/入场券|大麦茶/);
  list.splice(-2);await flow.inspect(id,list.at(-1));
  a.match(JSON.stringify(project()),/地垫/);a.doesNotMatch(JSON.stringify(project()),/入场券/);
  const conditional=build([entry("now",{key:"phase",eq:1},big)]);
  await bind(conditional);a.equal(project(),null);
  const long=await send({phase:1});a.ok(long.preparedHistory[0].content.includes(big));
  a.equal(await send({phase:2}),null);
  a.equal(load().current.values.phase,2);a.equal(calls,4);
  await m.save(id,load().revision,null);a.equal(state.size,0);
  delete chat.call;delete chat.getMessages;
  console.log("PASS: stage library, native long text, no inactive entries in requests, pre-send limits, empty projections and rollback.");
};
