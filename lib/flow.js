// Join a real send with a final persisted AI message AND terminal success.
// Index versions by the saved conversation prefix. Only real sends and
// explicitly confirmed retries/replays may call a model.
const Flow07=(()=>{
  const api=RP07,T=Trail07;
  const {clean,stamp,same,brief,replyBody}=T;
  const guard=(ok,msg)=>{if(!ok)throw Error(msg)};
  const active=row=>row?.auto&&row.inject&&row.doc.enabled;
  const previous=m=>m?.sender==="ai"?m:null;
  function change(job,patch){
    return api.replaceJob(job.id,job.revision,job.token,{...job,...patch});
  }
  function failed(job,e){
    try{change(job,{stage:"failed",reason:String(e?.message||"结算中断。").slice(0,200)})}catch{}
  }
  function still(job){
    guard(api.receipt(job.id)?.token===job.token,"进度已改变，已忽略旧请求。");
  }
  async function live(id){
    const who=await api.identity(id.chatId);
    guard(who.cardId===id.cardId,"角色已切换。");
    return who;
  }
  // Descending API, chronological model. Include the baseline, every retained
  // link, a possible placeholder and space for recovery of an interrupted tail.
  async function history(id,t){
    const limit=t?Math.min(96,T.count(t)*2+18):5;
    let out;
    try{out=await Tools.Chat.getMessages(id.chatId,{order:"desc",limit})}
    catch{throw Error("无法读取最近消息。请检查 Operit 的聊天工具权限。")}
    guard(out?.chatId===id.chatId&&Array.isArray(out.messages),"无法确认聊天记录。");
    const list=out.messages.slice().sort((a,b)=>stamp(a)-stamp(b));
    guard(list.every((m,i)=>stamp(m)>0&&(!i||stamp(m)>stamp(list[i-1]))),"本局缺少唯一消息时间。");
    if(!list.length)guard(id.messageCount===0,"宿主没有返回历史，保留原进度。");
    if(t&&!t.anchor.t&&list.length>=limit)throw Error("对话超出核对范围，已保留原进度。");
    if(previous(list.at(-1))&&!clean(list.at(-1).content))list.pop();
    return list;
  }
  function locate(t,list,index){
    const found=T.scan(t,list.slice(0,index));
    guard(!found.invalid&&!found.rest.length,found.reason||"前面的对话已改变。请先打开本局 07 核对进度。");
    const user=brief(list[index]),prev=brief(previous(list[index-1]));
    return {user,prev,parent:found.head,prior:T.branch(t,found.head,user)[0]};
  }
  function target(list,p,since){
    const input=clean(p.rawInput);
    const candidates=[];
    for(let i=0;i<list.length;i++){
      const m=list[i];
      if(m.sender==="user"&&stamp(m)>=since&&clean(m.content)===input)candidates.push(i);
    }
    const last=candidates.at(-1);
    guard(last!==undefined,"未找到本轮玩家原文。完成后可长按最新回复补结算。");
    if(last===list.length-1||candidates.length===1)return last;
    const background=p.preparedHistory?.filter(m=>m.kind==="ASSISTANT").at(-1);
    const possible=candidates.filter(i=>background&&previous(list[i-1])&&
      clean(list[i-1].content)===replyBody(background.content));
    guard(possible.length===1,"多轮玩家输入相同，无法定位重生成目标。请在回复后核对。");
    return possible[0];
  }
  function pair(list,job,t){
    const i=list.findIndex(m=>stamp(m)===job.user.t);
    const u=list[i],r=list[i+1],p=list[i-1];
    guard(!(i>=0&&previous(r)&&previous(list[i+2])),T.SPLIT);
    guard(i>=0&&previous(r)&&clean(r.content)&&u?.sender==="user"&&
      same(brief(u),job.user)&&same(brief(previous(p)),job.prev)&&same(brief(r),job.reply)&&
      (job.suffix?job.suffix===T.fingerprint(list.slice(i+2)):i+2===list.length),
      "消息或回复版本已改变，请先核对进度。");
    const place=locate(t,list,i);
    guard(place.parent===(job.parent||0),"本轮所依据的前情已经改变。");
    return {user:clean(u.content),previous:clean(previous(p)?.content),reply:clean(r.content)};
  }
  function matchingPending(job,list,t){
    if(!job)return false;
    if(!job.user)return true;
    const i=list.findIndex(m=>m.sender==="user"&&same(brief(m),job.user));
    if(i<0||!same(brief(previous(list[i-1])),job.prev))return false;
    if(job.reply&&!same(brief(list[i+1]),job.reply))return false;
    // A cancelled reroll may leave the original answer in place. Do not let
    // that missing completion block the next real turn on a verified branch.
    if(job.reroll&&!job.reply&&job.oldReply&&same(brief(list[i+1]),job.oldReply)&&
      T.branch(t,job.parent,job.user).some(n=>same(n.last.reply,job.oldReply))&&
      list.at(-1)?.sender==="user"&&stamp(list.at(-1))>job.oldReply.t&&
      T.fingerprint(list.slice(i+2))!==job.suffix)return false;
    try{return locate(t,list,i).parent===(job.parent||0)}catch{return false}
  }
  async function aligned(id,saved,list){
    const row=saved.current,t=T.from(saved),job=api.receipt(id);
    const view=T.view(t,list);
    if(view.invalid){
      // The entire conversation including the opening was cleared. A failed
      // read is not an empty chat. Require the host count to agree as well.
      if(t?.base&&!t.trimmed&&!t.legacy&&id.messageCount===list.length&&
        (!list.length||(list.length===1&&list[0].sender==="user"&&
        t.nodes.every(n=>stamp(list[0])>n.last.reply.t)))){
        const fresh={...row,trail:null,last:null,values:t.base,held:false};
        const changed=await api.save(id,saved.revision,fresh,false,job?.token||"",true);
        return {saved:changed,view:{moved:true,reset:true,cancelled:!!job}};
      }
      return {saved,view};
    }
    if(matchingPending(job,list,t)){
      if(job.replay&&job.stage==="failed")return {saved,view};
      return {saved,view:{...view,reason:"",held:false,replay:0,busy:true}};
    }
    const moving=t&&(t.head!==view.head||!!row.held!==view.held);
    if(!moving&&!job)return {saved,view};
    const next=t?T.position(row,t,view.head,view.held):row;
    const changed=await api.save(id,saved.revision,next,false,job?.token||"",true);
    return {saved:changed,view:{...view,moved:!!moving,cancelled:!!job}};
  }
  async function inspect(id,selected){
    const saved=api.load(id),row=saved.current;
    if(!active(row))return {saved,info:null};
    try{
      const t=T.from(saved),list=await history(id,t);
      const alignedResult=await aligned(id,saved,list);
      const {view}=alignedResult;
      const n=T.selected(view.path,selected);
      // Without a trail there is no verified prefix, so look at the recent messages themselves.
      const reason=view.reason||(!t&&T.split(list)?T.SPLIT:"");
      return {saved:alignedResult.saved,info:{
        reason,blocked:!!(view.invalid||view.held||reason),moved:view.moved,cancelled:view.cancelled,
        retained:view.reset?0:T.count(t),trimmed:t?.trimmed||false,rounds:view.path?.length||0,
        selectedValues:n?.values||null,replay:Math.min(6,view.replay||0),signature:signature(t,list)
      }};
    }catch(e){
      return {saved:api.load(id),info:{blocked:true,reason:e?.message||"无法核对历史，已保留原值。"}};
    }
  }
  function signature(t,list){
    const start=t?.anchor.t?list.findIndex(m=>stamp(m)===t.anchor.t):0;
    return T.fingerprint(start>=0?list.slice(start):list);
  }
  function withLimit(fn,ms){
    guard(ms>0,"回复前等待时间不足，请在回复后补结算。");
    let timer;
    return Promise.race([Promise.resolve().then(fn),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error("状态模型超时，请在回复完成后补结算。")),ms);
    })]).finally(()=>clearTimeout(timer));
  }
  async function ask(input,timeout){
    return withLimit(async()=>{
      try{return await Tools.Chat.call(input)}
      catch{throw Error("调用状态模型失败。请检查该功能模型和工具权限。")}
    },timeout);
  }
  function asPrompt(row,job,name){
    const block=api.stateBlock({...row,values:job.pre},name);
    guard(block.text.length<32000,"状态段太长。");
    return block;
  }
  // A false result means the history is uncertain: do NOT project a future
  // snapshot. Null is reserved for an ordinary manual / confirmed fallback.
  async function prepare(id,p){
    const start=Date.now();
    let saved=api.load(id),row=saved.current,job;
    if(!active(row))return null;
    if(!clean(p.rawInput))return false;
    try{
      const who=await live(id),list=await history(who,T.from(saved));
      const synced=await aligned(who,saved,list);
      if(synced.view.invalid)return false;
      saved=synced.saved;row=saved.current;
      const t=T.from(saved),i=target(list,p,row.auto.since);
      const {user,prev,parent,prior}=locate(t,list,i);
      // The last reply was split, so this one will be too. No job and no model request.
      if(previous(list[i-1])&&previous(list[i-2]))return false;
      const existing=api.receipt(id);
      if(existing){
        if(existing.stage!=="waiting"||!same(existing.user,user)||!same(existing.prev,prev))return false;
        still(existing);return asPrompt(row,existing,who.name);
      }
      const reroll=!!list[i+1];
      guard(!reroll||previous(list[i+1]),"找不到需要重新生成的角色消息。");
      const base=t?T.values(t,parent):row.values;
      guard(prior||base,"缺少该轮的初始状态。");
      job=api.replaceJob(id,saved.revision,"",{stage:"before",user,prev,parent,start,
        reroll,oldReply:reroll?brief(list[i+1]):null,
        suffix:reroll?T.fingerprint(list.slice(i+2)):null,
        done:false,reply:null,pre:null,calls:0});
      let pre;
      if(prior)pre={values:prior.last.pre,used:false,stopped:prior.last.pacing?.pre};
      else pre=await Round07.run(api.def(row.doc),base,"user",
        {name:who.name,user:clean(p.rawInput),previous:clean(previous(list[i-1])?.content)},row.auto,
        query=>ask(query,Math.min(5000,6500-(Date.now()-start))),Pace07.begin(row.pace,base,t,parent));
      await live(id);still(job);
      guard(Date.now()-start<7200,"预判较慢。请在回复后核对并补结算。");
      const block=asPrompt(row,{pre:pre.values},who.name);
      job=change(job,{stage:"waiting",pre:pre.values,stopped:pre.stopped,calls:Number(pre.used)});
      return block;
    }catch(error){
      if(job)failed(job,error);
      else if(!T.from(saved)&&!api.receipt(id)){
        try{api.replaceJob(id,saved.revision,"",{stage:"failed",start,reason:"发送前无法核对消息、分支或聊天权限，请检查本局 07。"})}catch{}
      }
      return row.held||(!job&&T.from(saved))||job?.reroll?false:null;
    }
  }
  async function settle(job,manual=false){
    try{
      guard(job.stage==="settling"&&job.reply&&job.done,"缺少完整回复。");
      const who=await live(job.id),saved=api.load(who),row=saved.current;
      still(job);
      guard(active(row),"自动结算已关闭。");
      const d=api.def(row.doc),priorTrail=T.from(saved);
      const t=priorTrail||T.make(row.values,job.prev),parent=job.parent||0;
      const ctx={...pair(await history(who,priorTrail),job,t),name:who.name};
      still(job);
      const cached=T.branch(t,parent,job.user).find(n=>same(n.last.reply,job.reply));
      const turn=Pace07.begin(row.pace,T.values(t,parent),t,parent);
      if(!job.pre&&!cached){
        guard(manual&&T.values(t,parent),"玩家侧没有成功，请先补结算。");
        const pre=await Round07.run(d,T.values(t,parent),"user",ctx,row.auto,q=>ask(q,30000),turn);
        job=change(job,{pre:pre.values,stopped:pre.stopped,calls:Number(pre.used)});
        await live(who);pair(await history(who,priorTrail),job,t);still(job);
      }
      const post=cached?{values:cached.values,used:false}:
        await Round07.run(d,job.pre,"character",ctx,row.auto,q=>ask(q,manual?30000:18000),turn);
      const list=await history(who,priorTrail);
      pair(list,job,t);still(job);
      const last={user:job.user,reply:job.reply,prev:job.prev,variant:job.variant,pre:job.pre,
        manual,ended:Date.now(),calls:job.calls+Number(post.used)};
      if(turn&&!cached)last.pacing=Pace07.finish(turn,post.values,job.stopped,post.stopped);
      const next=T.record(t,parent,last,post.values);
      const view=T.view(next,list);
      guard(!view.invalid,"无法核对保存位置。");
      const moved=T.position(row,next,view.head,view.held);
      return await api.save(who,job.revision,moved,false,job.token);
    }catch(e){
      failed(job,e);
      if(manual)throw e;
    }
  }
  async function signal(type,p){
    if(!p?.chatId)return;
    const job=api.pending(p.chatId);
    if(!job||!["waiting","before","settling"].includes(job.stage))return;
    if(type==="runtime"){
      if(p.slot!=="main"||!["completed","error"].includes(p.state)||p.timestamp<job.start)return;
      if(p.state==="error"||p.currentTurnToolInvocationCount>0){
        failed(job,Error("本轮出现错误或工具调用，请核对后处理。"));return;
      }
    }
    if(job.stage!=="waiting")return;
    let patch;
    if(type==="runtime"){
      if(job.done)return;
      patch={done:true};
    }else{
      if(p.sender!=="ai"||!(p.completedAt>0)||p.completedAt<job.start||
        !(stamp(p)>job.user.t)||!clean(p.content))return;
      if(p.selectedVariantIndex>0&&!job.reroll)return;
      const body=replyBody(p.content);
      if(!body||/<(?:tool|tool_result)\b/i.test(body))return;
      const reply=brief({...p,content:body});
      if(job.reply&&same(job.reply,reply))return;
      if(job.reroll&&job.oldReply&&reply.t!==job.oldReply.t)return;
      patch={reply,variant:p.selectedVariantIndex||0};
    }
    const ready=(job.done||patch.done)&&(job.reply||patch.reply);
    const next=change(job,{...patch,stage:ready?"settling":"waiting"});
    if(ready)await settle(next);
  }
  async function retry(id,revision,selected,observed){
    const who=await live(id),saved=api.load(id),row=saved.current;
    guard(active(row)&&saved.revision===revision,"进度已更改，请重新打开。");
    const old=api.receipt(id);
    guard((old?.token||"")===observed,"结算状态已改变，请刷新。");
    guard(!old||!["settling","before"].includes(old.stage)||Date.now()-old.updated>45000,
      "上次结算还在运行，请稍后刷新。");
    const t=T.from(saved),list=await history(who,t);
    const r=list.at(-1),u=list.at(-2);
    guard(previous(r)&&selected?.sender==="ai"&&stamp(selected)===stamp(r)&&selected.completedAt>0&&
      clean(r.content)&&clean(u?.content)&&u.sender==="user"&&stamp(u)>=row.auto.since,
      "请长按开启自动结算后最新的一条完整 AI 回复。");
    guard(replyBody(selected.content)===clean(r.content)&&!/<(?:tool|tool_result)\b/i.test(selected.content),
      "这条回复与当前记录不一致或含有工具调用。请核对后手动处理。");
    const {user,prev,parent,prior}=locate(t,list,list.length-2),reply=brief(r);
    guard(!old?.user||same(old.user,user)&&same(prev,old.prev)&&parent===(old.parent||0),"上一轮仍未结算。请核对后放弃旧记录。");
    if(old?.reply)guard(same(old.reply,reply),"回复已切换，请先核对本局状态。");
    guard(!T.branch(t,parent,user).some(n=>same(n.last.reply,reply)),"这条回复已经结算。");
    const next=api.replaceJob(who,revision,observed,{stage:"settling",done:true,user,prev,parent,
      reply,start:Date.now(),variant:selected.selectedVariantIndex||0,calls:old?.calls||0,
      stopped:prior?.last.pacing?.pre||old?.stopped,pre:prior?.last.pre||old?.pre||null});
    return settle(next,true);
  }
  // Recover a changed prefix only after explicit confirmation. No chat writes.
  // Verify the whole reviewed suffix between model calls. Each verified turn
  // commits separately, so a failed run resumes at the first missing pair.
  async function replay(id,revision,expectedSignature,rounds){
    guard(Number.isInteger(rounds)&&rounds>0&&rounds<=6,"每次最多回放六轮。");
    let saved=api.load(id);
    guard(saved.revision===revision&&active(saved.current),"当前进度已变化，请刷新。");
    for(let i=0;i<rounds;i++){
      const who=await live(id),t=T.from(saved),list=await history(who,t);
      guard(signature(t,list)===expectedSignature,"记录已改变，请重新核对。");
      const view=T.view(t,list);
      if(!view.held&&!view.invalid)break;
      guard(view.replay,"后续消息不成对，无法回放。");
      const [u,r]=view.rest;
      guard(stamp(u)>=saved.current.auto.since,"无法回放开启自动结算之前的消息。");
      const at=list.indexOf(u),reply=brief(r);
      const {user,prev,parent,prior}=locate(t,list,at);
      const old=api.receipt(id);
      guard(!old||old.stage==="failed"&&same(old.user,user)&&same(old.reply,reply)&&old.parent===parent,
        "另一个回合仍在处理，请刷新。");
      const job=api.replaceJob(id,saved.revision,old?.token||"",{stage:"settling",done:true,user,prev,parent,
        reply,start:Date.now(),variant:null,calls:old?.calls||0,stopped:old?.stopped||prior?.last.pacing?.pre,pre:old?.pre||prior?.last.pre||null,
        replay:true,suffix:T.fingerprint(list.slice(at+2))});
      saved=await settle(job,true);
    }
    return saved;
  }
  return {prepare,signal,retry,inspect,replay};
})();
