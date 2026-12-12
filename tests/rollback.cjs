// Public regression test. Variant numbers can shift after deletion, so the
// history stub exposes exactly the fields the 1.x getMessages API returns.
const a=require("node:assert/strict");
module.exports=async({api,payload,m,trail:T,flow,state})=>{
  const id=await m.identity("one"), chat=Tools.Chat;
  const original=chat.findChat;
  const doc=m.read({text:JSON.stringify({ourdreamTracker:1,userEditable:true,fields:[
    {type:"counter",key:"count",initial:0,evidence:"user",visible:true},
    {type:"text",key:"route",initial:"start",evidence:"character",visible:true}
  ]})});
  let list=[],requests=[],fail=false,delay,clock=0;
  // Keep mock events ordered and at least as recent as each real hook start, even on slow hosts.
  const now=()=>(clock=Math.max(Date.now(),clock+1));
  const make=(sender,content)=>({chatId:id.chatId,sender,content,timestamp:now(),completedAt:now(),selectedVariantIndex:0});
  chat.findChat=async q=>({chat:{...(await original(q)).chat,messageCount:list.length}});
  chat.getMessages=async(chatId,{limit,order})=>{
    a.equal(order,"desc");
    const messages=list.slice(-limit).reverse().map(({sender,content,timestamp})=>({sender,content,timestamp}));
    return {chatId,messages};
  };
  chat.call=async q=>{
    const b=JSON.parse(q.turns[1].content);requests.push(b.side);
    if(delay){const fn=delay;delay=null;await fn()}
    if(fail&&b.side==="character")return {text:"broken",finishReason:"stop"};
    return {text:JSON.stringify(b.side==="user"?{count:b.currentState.count+1}:
      {route:b.currentState.route+"-"+b.evidence.content}),finishReason:"stop"};
  };
  const load=()=>m.load(id), row=()=>load().current;
  const assertState=(count,route)=>a.deepEqual(row().values,{count,route});
  async function bind(){
    list=[];requests=[];
    await m.save(id,load().revision,{doc,values:m.plan(doc).values,inject:true,auto:{mode:"SUMMARY"}});
  }
  const browse=async(selected=list.at(-1))=>flow.inspect(await m.identity(id.chatId),selected);
  const post=async r=>{
    await api.persisted.function({eventPayload:r});
    await api.runtime.function({eventPayload:{chatId:id.chatId,slot:"main",state:"completed",timestamp:now()}});
  };
  const send=(msg,context=[])=>api.prompt.function({eventPayload:{...payload,rawInput:msg.content,
    preparedHistory:[...context,{kind:"USER",content:msg.content}]}});
  async function turn(input,output){
    const u=make("user",input);list.push(u);const result=await send(u);a.ok(result);
    const r=make("ai",output);list.push(r);await post(r);return result;
  }
  const regen=async(i,text)=>{
    const original=list[i], before=requests.length;
    const projected=await send(list[i-1]);a.ok(projected);
    a.equal(requests.length,before);
    const r={...original,content:text,selectedVariantIndex:original.selectedVariantIndex+1,completedAt:now()};
    list[i]=r;await post(r);return r;
  };
  await bind();
  list.push(make("ai","opening"));
  await turn("one","A");const old=list[2];
  await turn("two","B");const tail=list[4];
  assertState(2,"start-A-B");
  const oldView=await browse(old);a.equal(oldView.info.selectedValues.route,"start-A");
  assertState(2,"start-A-B");
  const v=await regen(4,"C");assertState(2,"start-A-C");a.equal(requests.length,5);
  list[4]=tail;await browse();assertState(2,"start-A-B");
  list[4]={...v,selectedVariantIndex:0};await browse();assertState(2,"start-A-C");
  list[4]=tail;await regen(4,"C");a.equal(requests.length,5); // cached, no second post
  list[4]=tail;
  const first=await regen(2,"X");assertState(1,"start-X");
  const replay=async info=>flow.replay(id,load().revision,info.signature,info.replay);
  let page=await browse();
  a.equal(page.info.replay,1);a.equal(row().held,true);
  a.equal(api.estimate.function({eventPayload:payload}),null);
  const extra=make("user","three");list.push(extra);a.equal(await send(extra),null);list.pop();
  a.equal(requests.length,6);
  list[2]=old;await a.rejects(replay(page.info),/改变/);
  await browse();assertState(2,"start-A-B");
  list[2]=first;page=await browse();fail=true;
  await a.rejects(replay(page.info),/JSON/);assertState(1,"start-X");
  a.equal(m.receipt(id).stage,"failed");fail=false;
  page=await browse();await replay(page.info);assertState(2,"start-X-B");
  a.deepEqual(requests.slice(-3),["user","character","character"]);
  list[2]=old;await browse();assertState(2,"start-A-B");
  list[2]=first;await browse();assertState(2,"start-X-B");
  list[2]=old; // switch and send without opening the viewer
  const projected=await turn("three","D");
  a.match(projected.preparedHistory[0].content,/start-A-B/);assertState(3,"start-A-B-D");
  const saved=list.slice(), before=requests.length;
  list.pop();await browse();assertState(2,"start-A-B");
  list.pop();await browse();assertState(2,"start-A-B");a.equal(requests.length,before);
  list.splice(1,2);page=await browse();assertState(0,"start");a.equal(page.info.replay,1);
  await replay(page.info);assertState(1,"start-B");
  list=saved.slice();await browse();assertState(3,"start-A-B-D");
  list.splice(3,1);page=await browse();a.equal(page.info.blocked,true);a.equal(page.info.replay,0);
  assertState(1,"start-A");
  list=saved.slice(0,1);await browse();assertState(0,"start");
  list=saved.slice();await browse();assertState(3,"start-A-B-D");
  list.splice(3);const newPrompt=await turn("branch","Y");
  a.match(newPrompt.preparedHistory[0].content,/count: 2/);assertState(2,"start-A-Y");
  // A stale post result must not write through deletion or an unrelated edit.
  const u=make("user","four");list.push(u);await send(u);
  const r=make("ai","late");list.push(r);
  let release,begin;const waiting=new Promise(go=>begin=go);
  delay=()=>new Promise(done=>{release=done;begin()});
  const running=post(r);await waiting;
  list.splice(-2);await browse();release();await running;
  assertState(2,"start-A-Y");a.equal(m.receipt(id),null);
  const originalRead=chat.getMessages;
  chat.getMessages=async()=>({chatId:"one",messages:[]});
  a.equal((await browse()).info.blocked,true);assertState(2,"start-A-Y");
  chat.getMessages=originalRead;
  // Manual changes to an earlier node invalidate its original descendants.
  const latest=list.slice();list.splice(-2);await browse();
  await m.save(id,load().revision,m.edit(row(),"route","manual"));
  list=latest;page=await browse();a.equal(page.info.replay,1);
  await replay(page.info);assertState(2,"manual-Y");
  // No opening message. Deletion of the entire turn restores a real zero.
  await bind();await turn("a","A");list=[];await browse();assertState(0,"start");
  // 0.3 migration must not promote a sibling to the pre-turn baseline.
  const record=load(),node=record.current.trail.nodes[0];
  const legacy={...row(),last:node.last,values:node.values,trail:null};
  a.equal(T.from({current:legacy,backup:{...legacy,values:{count:33}}}).base,null);
  const oldSeed={...legacy,last:null,values:{count:0,route:"old baseline"}};
  a.deepEqual(T.from({current:legacy,backup:oldSeed}).base,oldSeed.values);
  // Clearing an opening plus all turns needs an independently verified empty read.
  await bind();list.push(make("ai","intro"));await turn("1","A");
  list=[];await browse();assertState(0,"start");a.equal(row().trail,null);
  await turn("2","B");assertState(1,"start-B");
  // A cancelled reroll that left its old answer is not a new settled round.
  await send(list[0]);await api.runtime.function({eventPayload:{slot:"main",state:"idle",chatId:"one",timestamp:now()}});
  await turn("3","C");assertState(2,"start-B-C");
  // Identical user text in two turns must not be resolved arbitrarily.
  await turn("2","D");a.equal(await send(list[0]),null);a.equal(m.receipt(id),null);
  await send(list.at(-2),[{kind:"ASSISTANT",content:"C"}]);
  a.equal(m.receipt(id).user.t,list.at(-2).timestamp);
  // Replay refreshes the history window. Additional *older* messages becoming
  // visible must not be mistaken for changes to the confirmed suffix.
  await bind();
  for(let i=0;i<30;i++)list.push(make(i%2?"ai":"user","before"+i));
  await turn("new1","A");await turn("new2","B");await turn("new3","C");
  list[31]={...list[31],content:"Z"};
  page=await browse();a.equal(page.info.replay,3);await replay(page.info);
  assertState(3,"start-Z-B-C");
  // Long runs preserve a bounded active lineage. Never fabricate data beyond it.
  await bind();for(let i=0;i<38;i++)await turn("t"+i,"x");
  a.equal(row().trail.nodes.length,T.MAX);a.equal(row().values.count,38);
  a.ok(row().trail.trimmed);
  list.splice(-4);await browse();a.equal(row().values.count,36);
  list.splice(2);a.ok((await browse()).info.blocked);a.equal(row().values.count,36);
  await m.save(id,load().revision,null);a.equal(state.size,0);
  chat.findChat=original;delete chat.call;delete chat.getMessages;
  console.log("PASS: variant identity, historical reads, branch replay/retry, deletions, late results, no-view sync, manual changes, migration and bounded history.");
};
