// Test the registered entry points. Simulate only the Android and model boundary.
const a=require("node:assert/strict");
module.exports=async({api,payload,m,od,round,flow,state,setCard})=>{
  const id=await m.identity("one"), chat=Tools.Chat;
  const envelope=(def)=>m.read({text:JSON.stringify({ourdreamTracker:1,userEditable:true,fields:def})});
  const doc=envelope([
    {key:"ticks",type:"counter",label:"Ticks",initial:0,evidence:"user",visible:true},
    {key:"score",type:"counter",initial:0,evidence:"character"},
    {key:"both",type:"text",initial:"",volatile:true},
    {key:"caption",type:"text",derived:{kind:"template",pattern:"t={Ticks}"}}
  ]);
  let history=[],calls=[],seq=0,model;
  // Keep mock events ordered and at least as recent as each real hook start, even on slow hosts.
  const tick=()=>(seq=Math.max(Date.now(),seq+1));
  const message=(sender,content)=>({chatId:"one",sender,timestamp:tick(),content,
    completedAt:sender==="ai"?tick():0,selectedVariantIndex:0});
  const user=()=>history.unshift(message("user","private user input"));
  const reply=(s="private AI answer")=>{const r=message("ai",s);history.unshift(r);return r};
  chat.getMessages=async(chatId,opts)=>{
    a.equal(chatId,"one");a.equal(opts.order,"desc");a.ok(opts.limit>=5&&opts.limit<=96);
    return {chatId,messageCount:history.length,messages:history.slice(0,opts.limit)};
  };
  const output=updates=>({text:JSON.stringify(updates),finishReason:"stop"});
  const normal=body=>output(body.side==="user"?{ticks:body.currentState.ticks+1,both:"ok"}:{score:body.currentState.score+1});
  chat.call=async q=>{
    a.ok(["CHAT","SUMMARY"].includes(q.functionType)&&q.recordTokenUsage&&!q.enableThinking);
    const b=JSON.parse(q.turns[1].content);a.equal(b.protocol,"mizuki-od-tracker-v08");
    calls.push(b);return model(b);
  };
  const send=(extra={})=>api.prompt.function({eventPayload:{...payload,rawInput:"private user input",
    preparedHistory:[{kind:"USER",content:"private user input"}],...extra}});
  const persisted=p=>api.persisted.function({eventPayload:p});
  const signal=(state="completed",extra={})=>api.runtime.function({eventPayload:{state,slot:"main",chatId:"one",timestamp:tick(),...extra}});
  const record=()=>m.load(id), row=()=>record().current, pending=()=>m.receipt(id);
  const retry=async r=>flow.retry(id,record().revision,r,pending()?.token||"");
  async function bind(document=doc,mode="SUMMARY"){
    history=[];calls=[];model=normal;
    const init=m.plan(document);
    await m.save(id,record().revision,{doc:init.doc,values:init.values,inject:true,auto:{mode,bothOnce:true}});
  }
  await bind();
  reply("opening");user();
  a.ok(api.estimate.function({eventPayload:payload}));a.equal(calls.length,0);a.equal(pending(),null);
  for(const extra of [{stage:"before_finalize_prompt"},{chatId:"another"},{functionType:"SUMMARY"},
    {metadata:{...payload.metadata,isSubTask:true}},{promptFunctionType:"VOICE"}])a.equal(await send(extra),null);
  a.equal(calls.length,0);
  const provisional=await send();
  a.match(provisional.preparedHistory[0].content,/Ticks: 1/);
  a.deepEqual(await send(),provisional);a.equal(calls.length,1);a.equal(row().values.ticks,0);
  a.equal(calls[0].context.previousCharacterReply,"opening");
  a.deepEqual(calls[0].fields.map(f=>f.key),["ticks","both"]);
  const r1=reply();
  await persisted({...r1,completedAt:0});await signal("idle");await signal("completed",{slot:"floating"});
  a.equal(pending().reply,null);a.equal(row().values.score,0);
  await persisted(r1);await persisted(r1);a.equal(calls.length,1);
  await Promise.all([signal(),signal(),persisted(r1)]);
  a.equal(calls.length,2);a.equal(pending(),null);
  a.deepEqual(calls[1].fields.map(f=>f.key),["score"]);a.equal(calls[1].currentState.ticks,1);
  a.deepEqual(row().values,{ticks:1,score:1,both:"ok",caption:"t=1"});
  await persisted(r1);await signal();await a.rejects(retry(r1),/已经结算/);
  a.equal(calls.length,2);a.doesNotMatch(JSON.stringify([...state]),/private user|private AI/);
  // Reroll the same user timestamp. Replay the cached proposal, never add twice.
  await send();a.equal(calls.length,2);
  history[0]={...r1,content:"second version",selectedVariantIndex:1,completedAt:tick()};
  await signal();await persisted(history[0]);
  a.equal(calls.length,3);a.equal(row().values.score,1);a.equal(row().last.variant,1);
  user();await send();a.equal(calls[3].currentState.both,"");
  const r2=reply();model=()=>output({ticks:999});
  await signal();await persisted(r2);a.equal(row().values.ticks,1);a.equal(pending().stage,"failed");
  model=normal;await retry(r2);a.equal(calls.length,6);
  a.equal(row().values.ticks,2);a.equal(row().values.score,2);
  // Invalid, wrong-side or truncated proposals must never partially commit.
  for(const bad of [{text:"unfinished",finishReason:"length"},{text:"{}",finishReason:"tool_call"},
    {text:"{bad}",finishReason:"stop"},output({ticks:"bad"}),output({ticks:2,bad:true}),
    output({ticks:1,caption:"no"}),output({score:7})]){
    await bind();user();model=()=>bad;
    a.match((await send()).preparedHistory[0].content,/Ticks: 0/);
    const r=reply();await persisted(r);await signal();a.equal(calls.length,1);
    a.equal(row().values.ticks,0);a.equal(pending().stage,"failed");
  }
  model=normal;await retry(history[0]);a.equal(row().values.ticks,1);a.equal(calls.length,3);
  await bind();user();await send();const stopped=reply("partial");await persisted(stopped);
  await signal("error");await signal();a.equal(calls.length,1);a.equal(row().values.ticks,0);
  const readChat=chat.getMessages;
  await bind();user();chat.getMessages=async()=>{throw Error("permission denied")};
  a.match((await send()).preparedHistory[0].content,/Ticks: 0/);
  a.equal(calls.length,0);a.equal(pending().stage,"failed");chat.getMessages=readChat;
  const unverified=reply();await a.rejects(retry({...unverified,content:"wrong variant"}),/不一致/);
  a.equal(calls.length,0);
  await bind();user();model=()=>new Promise(()=>{});
  const realTimer=global.setTimeout;
  try{
    global.setTimeout=fn=>realTimer(fn,2);
    a.match((await send()).preparedHistory[0].content,/Ticks: 0/);
    a.match(pending().reason,/超时/);a.equal(row().values.ticks,0);
  }finally{global.setTimeout=realTimer}
  await bind();user();await send();const changed=reply("a");await persisted(changed);
  history[0]={...changed,content:"b"};await signal();a.equal(calls.length,1);a.equal(row().values.ticks,0);
  await bind();user();await send();const other=reply();setCard("other");await persisted(other);await signal();
  setCard("alpha");a.equal(row().values.ticks,0);a.equal(calls.length,1);
  await bind();user();await send();const late=reply();await persisted(late);
  let resolve,begin;const waiting=new Promise(r=>begin=r);
  model=()=>new Promise(r=>{resolve=r;begin()});
  const running=signal();await waiting;
  await m.save(id,record().revision,{...row(),inject:false});
  resolve(output({score:41}));await running;
  a.equal(row().values.score,0);a.equal(pending(),null);a.equal(row().auto,null);
  const caps=envelope([
    {key:"dice_a",type:"counter",initial:0,evidence:"user",max:2,rollover:{}},
    {key:"dice_b",type:"counter",initial:0,evidence:"character"},
    ...[1,5].map(i=>({key:"capsules_"+i+"_"+(i+3),type:"text",maxLength:400,evidence:"character",
      initial:[0,1,2,3].map(n=>(i+n)+": empty").join("; ")}))
  ]);
  a.equal(round.capsuleMode(m.def(doc)),false);
  await bind(caps,"capsules");
  async function local(s){
    user();await send();await signal();const r=reply(s);await persisted(r);await signal();await persisted(r);
    a.equal(calls.length,0);
  }
  const act=s=>"<!-- CAPSULE | "+s+" -->";
  await local([act("seal 1 · 03-12 · outside"),"<slothstate>",act("seal 2 · 03-12 · ferry"),
    act("seal 6 · 03-12 · sunset"),"</slothstate>"].join("\n"));
  a.match(row().values.capsules_1_4,/1: empty; 2: 03-12 · ferry/);
  a.match(row().values.capsules_5_8,/6: 03-12 · sunset/);
  await local([act("seal 2 · 03-13 · overwrite"),act("open 6"),act("seal 6 · 03-14 · again")].join("\n"));
  a.match(row().values.capsules_1_4,/ferry/);a.match(row().values.capsules_5_8,/6: empty/);
  await local("~~~\n"+act("open 2")+"\n~~~");
  a.equal(row().values.dice_a,0);a.equal(row().values.dice_b,3);
  a.match(row().values.capsules_1_4,/ferry/);
  await local(act("seal 1 · 02-31 · wrong"));a.equal(row().values.dice_b,3);a.equal(pending().stage,"failed");
  await m.save(id,record().revision,null);a.equal(state.size,0);
  delete chat.getMessages;delete chat.call;
  console.log("PASS: real-send gates, receipts in both orders, duplicate events, partial streams, interruption, reroll, retry, late result, capsules and rollover.");
};
