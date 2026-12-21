// Operit's Waifu mode stores one reply as several AI messages. A turn can then
// no longer be paired, so auto settlement must stop spending requests and say why.
const a=require("node:assert/strict");
module.exports=async({api,payload,m,flow})=>{
  const id=await m.identity("one"), chat=Tools.Chat, original=chat.findChat;
  const doc=m.read({text:JSON.stringify({ourdreamTracker:1,userEditable:true,fields:[
    {key:"ticks",type:"counter",initial:0,evidence:"user",visible:true},
    {key:"score",type:"counter",initial:0,evidence:"character"}
  ]})});
  let list=[],calls=0,clock=0;
  const now=()=>(clock=Math.max(Date.now(),clock+1));
  chat.findChat=async q=>({chat:{...(await original(q)).chat,messageCount:list.length}});
  chat.getMessages=async(chatId,{limit})=>({chatId,
    messages:list.slice(-limit).reverse().map(({sender,content,timestamp})=>({sender,content,timestamp}))});
  chat.call=async q=>{
    calls++;const b=JSON.parse(q.turns[1].content);
    return {text:JSON.stringify(b.side==="user"?{ticks:b.currentState.ticks+1}:{score:b.currentState.score+1}),finishReason:"stop"};
  };
  const say=(sender,content)=>{
    const x={chatId:"one",sender,content,timestamp:now(),completedAt:0,selectedVariantIndex:0};
    list.push(x);return x;
  };
  const persisted=p=>api.persisted.function({eventPayload:p});
  const done=()=>api.runtime.function({eventPayload:{chatId:"one",slot:"main",state:"completed",timestamp:now()}});
  const values=()=>m.load(id).current.values;
  const look=async()=>(await flow.inspect(await m.identity("one"),list.at(-1))).info;
  // The host first stores every bubble as it appears, then stamps all of them when the turn ends.
  async function turn(text,bubbles,doneFirst=false){
    say("user",text);
    const sent=await api.prompt.function({eventPayload:{...payload,rawInput:text,preparedHistory:[{kind:"USER",content:text}]}});
    const stored=[];
    for(const s of bubbles){const b=say("ai",s);stored.push(b);await persisted(b)}
    const end=now();
    if(doneFirst)await done();
    for(const b of stored){b.completedAt=end;await persisted(b)}
    if(!doneFirst)await done();
    return sent;
  }
  async function bind(auto){
    list=[];calls=0;
    const init=m.plan(doc);
    await m.save(id,m.load(id).revision,{doc:init.doc,values:init.values,inject:true,auto});
    say("ai","opening").completedAt=now();
  }
  const auto={mode:"SUMMARY",bothOnce:true};

  // From the first turn. Only the request before the first reply can be lost.
  // The outcome must not depend on whether the player opens the dialog in between.
  for(const peek of [false,true]){
    await bind(auto);
    a.ok(await turn("one",["a","b","<slothstate>\n{}\n</slothstate>"]));
    a.deepEqual(values(),{ticks:0,score:0});a.equal(calls,1);
    if(peek){const info=await look();a.match(info.reason,/Waifu/);a.equal(info.blocked,true)}
    a.equal(await turn("two",["a","b"],true),null);
    a.equal(await turn("three",["a","b","c"]),null);
    a.deepEqual(values(),{ticks:0,score:0});a.equal(calls,1);
    if(peek)a.match((await look()).reason,/Waifu/);
    // Whole replies again. The turn right after a split reply still has no clean previous reply.
    a.equal(await turn("four",["whole"]),null);a.equal(calls,1);
    a.ok(await turn("five",["whole"]));
    a.deepEqual(values(),{ticks:1,score:1});a.equal(calls,3);
  }
  let info=await look();a.equal(info.reason,"");a.equal(info.blocked,false);

  // After verified turns. The saved branch stays where it was and is never guessed forward.
  a.ok(await turn("six",["a","b"]));
  a.deepEqual(values(),{ticks:1,score:1});a.equal(calls,4);
  info=await look();a.match(info.reason,/Waifu/);a.equal(info.blocked,true);
  a.equal(await turn("seven",["whole"]),null);
  a.equal(await turn("eight",["whole"]),null);
  a.deepEqual(values(),{ticks:1,score:1});a.equal(calls,4);
  a.equal((await look()).blocked,true);

  // Manual mode only sends the values the player set. It never needed to pair turns.
  await m.save(id,m.load(id).revision,null);
  await bind(null);
  const manual=await turn("one",["a","b","c"]);
  a.match(manual.preparedHistory[0].content,/ticks: 0/);a.equal(calls,0);
  a.equal(await look(),null);
  await m.save(id,m.load(id).revision,null);chat.findChat=original;
  delete chat.call;delete chat.getMessages;
  console.log("PASS: split replies stop before spending, report the cause, resume on whole replies and leave manual mode alone.");
};
