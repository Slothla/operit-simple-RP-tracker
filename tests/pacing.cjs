// End to end through the registered send/receipt hooks. Only host and model are stubs.
const a=require("node:assert/strict");
module.exports=async({api,payload,m,od,pace,round,flow,trail,state})=>{
  const id=await m.identity("one"), chat=Tools.Chat;
  const fields=[
    {key:"phase",type:"enum",options:["first","second","third"],initial:"first",visible:true},
    {key:"points",type:"counter",label:"Backstage",initial:0,visible:true},
    {key:"ok",type:"boolean",initial:false,visible:true},
    {key:"note",type:"text",initial:""},
    {key:"band",type:"text",derived:{kind:"threshold",from:"points",bands:[{upTo:1,value:"low"}],above:"high"}}
  ];
  const source=JSON.stringify({ourdreamTracker:1,userEditable:true,fields});
  const doc=m.read({text:source}),d=m.def(doc),base=m.plan(doc).values;
  const read=p=>pace.parse(JSON.stringify(p),d,base);
  const local=read({rules:[
    {key:"phase",gap:1,needs:[{key:"points",min:2,at:"third"},{key:"ok",is:true,at:"third"}]},
    {key:"points",maxGain:1},{key:"ok",side:"manual"}
  ],omit:["points","band"]});
  for(const r of [{key:"missing"},{key:"phase",gap:-1},{key:"points"},{key:"points",maxGain:1.5},
      {key:"ok",side:"x"},{key:"note"},{key:"phase",maxGain:3},{key:"band"},{key:"phase",maxgain:3},
      {key:"phase",needs:[{key:"ok",is:1}]},{key:"phase",needs:[{key:"points",min:1,at:"unknown"}]}])
    a.throws(()=>read({rules:[r]}));
  for(const obj of [{},{omit:["unknown"]},{rules:[{key:"phase"},{key:"phase"}]},null,{rules:null}])
    a.throws(()=>read(obj));
  const run=async(def,values,patch,t,side="user")=>round.run(def,values,side,{user:"u",reply:"a"},
    {mode:"CHAT"},async()=>({finishReason:"stop",text:JSON.stringify(patch)}),t);
  const direct=pace.begin(read({rules:[{key:"phase"},{key:"points",maxGain:1}]}),base);
  const jump={phase:"third",points:5,note:"keep"};
  a.equal((await run(d,base,jump)).values.phase,"third"); // no implicit opt-in
  const stop=await run(d,base,jump,direct);
  a.deepEqual(stop.values,{...base,note:"keep"});a.equal(stop.stopped.length,2);
  const first=(await run(d,base,{phase:"second",points:1},direct)).values;
  const next=await run(d,first,{phase:"third",points:2},direct,"character");
  a.deepEqual(next.values,first);a.equal(next.stopped.length,2);
  const need=pace.begin(read({rules:[{key:"phase",needs:[{key:"points",min:1}]}]}),base);
  a.equal((await run(d,{...base,points:1},{phase:"second"},need,"character")).values.phase,"first");
  const side=pace.begin(read({rules:[{key:"phase",side:"user"}]}),base);
  a.equal((await run(d,base,{phase:"second"},side,"character")).values.phase,"first");
  a.equal((await run(d,base,{phase:"second"},side)).values.phase,"second");
  const back=await run(d,first,{phase:"first",points:0},pace.begin(local,first));
  a.deepEqual(back.values,first);
  await a.rejects(run(d,base,{phase:"invalid"},direct));
  const meter={ourdreamTracker:1,fields:[{type:"meter",key:"f"}]};
  const meterBase={f:0.3}, cap=pace.begin(pace.parse('{"rules":[{"key":"f","maxGain":0.1}]}',meter,meterBase),meterBase);
  a.equal((await run(meter,meterBase,{f:0.4},cap)).values.f,0.4);
  a.equal((await run(meter,meterBase,{f:0.41},cap)).values.f,0.3);
  const txt={fields:[{type:"text",key:"day"},{type:"text",key:"arc"}],ourdreamTracker:1};
  const day="2028-02-29",start={arc:"S0 · 0/2 · last NONE",day:day+" 05:00"};
  const rules=[{key:"arc",daily:[2,1],date:"day",side:"user"}];
  const p=pace.parse(JSON.stringify({rules}),txt,start);
  const daily=async (v,arc,side="user")=>(await run(txt,v,{arc},pace.begin(p,v),side)).values;
  const one="S0 · 1/2 · last "+day;
  for(const bad of ["S1 · 0/1 · last "+day,one+" x","S0 · 1/2 · last 2028-03-01"])
    a.deepEqual(await daily(start,bad),start);
  a.deepEqual(await daily(start,one,"character"),start);
  const accepted=await daily(start,one);a.equal(accepted.arc,one);
  a.deepEqual(await daily(accepted,"S1 · 0/1 · last "+day),accepted);
  const up=await daily({...accepted,day:"2028-03-01"},"S1 · 0/1 · last 2028-03-01");
  a.match(up.arc,/^S1/);
  const max=await daily({...up,day:"2028-03-02"},"S2 · MAX · last 2028-03-02");
  a.match(max.arc,/MAX/);a.deepEqual(await daily(max,one),max);
  a.throws(()=>pace.parse(JSON.stringify({rules}),txt,{...start,day:"2027-02-29"}));
  for(const ext of [{volatile:true},{rollover:{}},{derived:{kind:"accumulate",from:["b"]}},{}]){
    const num={fields:[{key:"a",type:"counter",...ext},{key:"b",type:"counter",rollover:{carryTo:"a"}}]};
    if(Object.keys(ext).length)num.fields.pop();
    a.throws(()=>pace.parse('{"rules":[{"key":"a","maxGain":1}]}',num,{a:0}));
  }
  let list=[],n=Date.now(),calls=0,propose=[],fail=false;
  const tick=()=>n=Math.max(n+1,Date.now());
  const msg=(sender,content)=>({chatId:"one",sender,content,timestamp:tick(),completedAt:tick()});
  chat.getMessages=async(chatId,{limit})=>({chatId,messages:list.slice(-limit).reverse()});
  chat.call=async q=>{
    const b=JSON.parse(q.turns[1].content);calls++;
    a.ok("points" in b.currentState);a.ok(!("rules" in b));a.ok(!("omit" in b));
    if(fail&&b.side==="character")throw Error("interrupted");
    return {finishReason:"stop",text:JSON.stringify(propose[b.side==="user"?0:1]||{})};
  };
  const load=()=>m.load(id), row=()=>load().current;
  const bind=async policy=>{
    list=[];
    await m.save(id,load().revision,{doc,values:base,inject:true,auto:{mode:"SUMMARY"},pace:policy});
  };
  const send=u=>api.prompt.function({eventPayload:{...payload,rawInput:u.content,preparedHistory:[{kind:"USER",content:u.content}]}});
  const post=async r=>{
    await api.persisted.function({eventPayload:r});
    await api.runtime.function({eventPayload:{chatId:"one",slot:"main",state:"completed",timestamp:tick()}});
  };
  async function turn(user,character){
    propose=[user,character];const u=msg("user","input"+n);list.push(u);
    const prompt=await send(u);
    const r=msg("ai","reply"+n);list.push(r);await post(r);
    return prompt;
  }
  await bind(local);
  const estimate=api.estimate.function({eventPayload:payload});
  a.doesNotMatch(JSON.stringify(estimate),/Backstage|band:|third/);
  a.equal(calls,0);
  const u1={phase:"second",points:1,ok:true};
  const s=JSON.stringify(await turn(u1,{phase:"third",points:2,note:"fine"}));
  a.match(s,/phase: first/);a.doesNotMatch(s,/Backstage|band:|second|third/);
  a.deepEqual(row().values,{...base,points:1,note:"fine"});
  a.equal(row().last.pacing.age.phase,1);a.equal(calls,2);
  a.equal(row().last.pacing.pre.length,2);a.equal(row().last.pacing.post.length,2);
  await turn({points:2},{phase:"second"});
  a.equal(row().values.phase,"second");a.equal(row().last.pacing.age.phase,0);
  a.equal(row().values.band,"high");
  const original=list.at(-1),v={...original,content:"other version",completedAt:tick()};
  propose=[{points:99},{}];
  await send(list.at(-2));list[list.length-1]=v;await post(v);
  a.equal(calls,5);a.equal(row().values.phase,"first");a.equal(row().last.pacing.age.phase,1);
  list[list.length-1]=original;await flow.inspect(id,original);
  a.equal(row().last.pacing.age.phase,0);a.equal(row().values.phase,"second");
  fail=true;await turn({phase:"third"},{phase:"third"});fail=false;
  a.equal(row().last.pacing.age.phase,0);
  await flow.retry(id,load().revision,list.at(-1),m.receipt(id).token);
  a.equal(row().values.phase,"second");a.equal(row().last.pacing.age.phase,1);
  a.equal(row().last.pacing.pre.length,1);a.equal(row().last.pacing.post.length,1);
  await turn({phase:"third"},{});
  a.equal(row().values.phase,"second");a.match(row().last.pacing.pre[0],/条件/);
  await m.save(id,load().revision,m.edit(row(),"ok",true));
  await turn({phase:"third"},{});
  a.equal(row().values.phase,"third");
  list.splice(-2);await flow.inspect(id,list.at(-1));a.equal(row().values.phase,"second");
  a.equal(row().last.pacing.age.phase,1);
  a.equal(row().doc.text,source);a.ok(!m.checkpoint(row()).text.includes("maxGain"));
  a.deepEqual(od.initial(m.def(m.checkpoint(row()))),row().values);
  list[3]=v;
  const view=(await flow.inspect(id,v)).info;
  a.equal(view.replay,2);
  propose=[{phase:"third"},{}];
  await flow.replay(id,load().revision,view.signature,view.replay);
  a.equal(row().values.phase,"first");
  await bind(read({omit:fields.map(f=>f.key)}));
  a.equal(api.estimate.function({eventPayload:payload}),null);
  a.equal(await turn({points:7},{}),null);a.equal(row().values.points,7);
  await bind(read({rules:[{key:"phase",gap:34}]}));
  for(let i=0;i<34;i++)await turn({phase:"second"},{});
  a.equal(row().values.phase,"first");a.ok(row().trail.trimmed);
  a.equal(row().trail.baseAge.phase,2);
  await turn({phase:"second"},{});a.equal(row().values.phase,"second");
  await m.save(id,load().revision,null);a.equal(state.size,0);
  delete chat.call;delete chat.getMessages;
  console.log("PASS: optional pacing, prior conditions, whole-round caps, calendar, projection, correction, retry, replay, variants, deletion, trimmed history and clean 07.");
};
