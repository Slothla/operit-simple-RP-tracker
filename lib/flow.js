// Join a real send with a final persisted AI message AND terminal success.
// No settlement on estimates, menu reads, an idle state or a stream chunk.
const Flow07=(()=>{
  const api=RP07;
  const guard=(ok,msg)=>{if(!ok)throw Error(msg)};
  const clean=x=>String(x||"").replace(/\r\n?/g,"\n").trim();
  const active=row=>row?.auto&&row.inject&&row.doc.enabled;
  const stamp=m=>Number(m?.timestamp)||0;
  const replyBody=s=>clean(s).replace(/<status\b[^>]*(?:\/>|>[\s\S]*?<\/status>)/gi,"").trim();
  // Content fingerprint supplements the chat, character, message timestamps and
  // revision. Not authentication. Never persist full user/assistant messages.
  function sig(s){
    let x=2166136261,y=1779033703;
    for(let i=0;i<s.length;i++){
      const n=s.charCodeAt(i);
      x=Math.imul(x^n,16777619);
      y=Math.imul(y^n,2246822507)^(y>>>13);
    }
    return [s.length,x>>>0,y>>>0].join(".");
  }
  function brief(m){return {t:stamp(m),h:sig(clean(m?.content))}}
  const same=(a,b)=>a?.t===b?.t&&a?.h===b?.h;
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
  async function recent(id){
    let out;
    try{out=await Tools.Chat.getMessages(id.chatId,{order:"desc",limit:5})}
    catch{throw Error("无法读取最近消息。请检查 Operit 的聊天工具权限。")}
    guard(out?.chatId===id.chatId&&Array.isArray(out.messages),"无法确认聊天记录。");
    const list=out.messages.slice().sort((a,b)=>stamp(b)-stamp(a));
    guard(list.every(m=>stamp(m)>0),"本局缺少消息时间。");
    return list;
  }
  function previous(m){
    return m?.sender==="ai"?m:null;
  }
  function pair(list,job){
    const [r,u,p]=list;
    guard(previous(r)&&clean(r.content)&&u?.sender==="user"&&stamp(r)>stamp(u)&&
      same(brief(u),job.user)&&same(brief(previous(p)),job.prev)&&same(brief(r),job.reply),
      "消息已变更或不再是最新的一问一答。请先核对进度。");
    return {user:clean(u.content),previous:clean(previous(p)?.content),reply:clean(r.content)};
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
    const block=api.stateBlock({doc:row.doc,values:job.pre},name);
    guard(block.text.length<32000,"状态段太长。");
    return block;
  }
  // Returns an optional replacement snapshot. The caller projects the last
  // confirmed one on failure. Never write current.values before both sides pass.
  async function prepare(id,p){
    const start=Date.now(),record=api.load(id), row=record.current, input=clean(p.rawInput);
    if(!active(row)||!input)return null;
    const existing=api.receipt(id);
    if(existing&&existing.stage!=="waiting")return null;
    let job;
    try{
      const who=await live(id),list=await recent(id);
      // The app may already have inserted a streaming placeholder.
      if(previous(list[0])&&!clean(list[0].content))list.shift();
      if(previous(list[0])&&row.last&&same(brief(list[0]),row.last.reply))list.shift();
      const [u,past]=list,prev=previous(past);
      guard(u?.sender==="user"&&clean(u.content)===input&&stamp(u)>=row.auto.since,
        "未找到本轮玩家原文。完成后可长按最新回复补结算。");
      const user=brief(u);
      if(existing){
        if(!same(existing.user,user)||!same(existing.prev,brief(prev)))return null;
        still(existing);return asPrompt(row,existing,who.name);
      }
      const repeat=row.last&&same(row.last.user,user);
      if(row.last){
        guard(repeat?same(brief(prev),row.last.prev):
          (user.t>row.last.user.t&&same(brief(prev),row.last.reply)),
          "上条回复或分支已改变。请手动核对字段后重新开启。");
      }
      job=api.replaceJob(id,record.revision,"",{stage:"before",user,prev:brief(prev),start,
        reroll:!!repeat,done:false,reply:null,pre:null,calls:0});
      let pre;
      if(repeat)pre={values:row.last.pre,used:false};
      else pre=await Round07.run(api.def(row.doc),row.values,"user",
        {name:who.name,user:input,previous:clean(prev?.content)},row.auto,
        query=>ask(query,Math.min(5000,6500-(Date.now()-start))));
      await live(id);still(job);
      guard(Date.now()-start<7200,"预判较慢。请在回复后核对并补结算。");
      const block=asPrompt(row,{pre:pre.values},who.name);
      job=change(job,{stage:"waiting",pre:pre.values,calls:Number(pre.used)});
      return block;
    }catch(error){
      if(job)failed(job,error);
      else if(!existing){
        try{api.replaceJob(id,record.revision,"",{stage:"failed",start,reason:"发送前无法核对消息、分支或聊天权限，请检查本局 07。"})}catch{}
      }
      return null;
    }
  }
  async function settle(job,manual=false){
    try{
      guard(job.stage==="settling"&&job.reply&&job.done,"缺少完整回复。");
      const who=await live(job.id),record=api.load(who),row=record.current;
      still(job);
      guard(active(row),"自动结算已关闭。");
      const d=api.def(row.doc),ctx={...pair(await recent(who),job),name:who.name};
      still(job);
      if(!job.pre){
        guard(manual,"玩家侧没有成功，请先补结算。");
        const pre=await Round07.run(d,row.values,"user",ctx,row.auto,q=>ask(q,30000));
        job=change(job,{pre:pre.values,calls:Number(pre.used)});
        await live(who);pair(await recent(who),job);still(job);
      }
      const post=await Round07.run(d,job.pre,"character",ctx,row.auto,q=>ask(q,manual?30000:18000));
      pair(await recent(who),job);still(job);
      const last={user:job.user,reply:job.reply,prev:job.prev,variant:job.variant,pre:job.pre,
        manual,ended:Date.now(),calls:job.calls+Number(post.used)};
      return await api.save(who,job.revision,{...row,values:post.values,last},false,job.token);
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
      if(job.reroll){
        const last=api.load(job.id).current?.last;
        if(!last||same(reply,last.reply)&&last.variant===(p.selectedVariantIndex||0))return;
      }
      patch={reply,variant:p.selectedVariantIndex||0};
    }
    const ready=(job.done||patch.done)&&(job.reply||patch.reply);
    const next=change(job,{...patch,stage:ready?"settling":"waiting"});
    if(ready)await settle(next);
  }
  async function retry(id,revision,selected,observed){
    const who=await live(id),record=api.load(id),row=record.current;
    guard(active(row)&&record.revision===revision,"进度已更改，请重新打开。");
    const old=api.receipt(id);
    guard((old?.token||"")===observed,"结算状态已改变，请刷新。");
    guard(!old||!["settling","before"].includes(old.stage)||Date.now()-old.updated>45000,
      "上次结算还在运行，请稍后刷新。");
    const [r,u,p]=await recent(id);
    guard(previous(r)&&selected?.sender==="ai"&&stamp(selected)===stamp(r)&&selected.completedAt>0&&
      clean(r.content)&&clean(u?.content)&&u.sender==="user"&&stamp(u)>=row.auto.since,
      "请长按开启自动结算后最新的一条完整 AI 回复。");
    guard(replyBody(selected.content)===clean(r.content)&&!/<(?:tool|tool_result)\b/i.test(selected.content),
      "这条回复与当前记录不一致或含有工具调用。请核对后手动处理。");
    const user=brief(u),reply=brief(r),prev=brief(previous(p));
    guard(!old?.user||same(old.user,user)&&same(prev,old.prev),"上一轮仍未结算。请核对后放弃旧记录。");
    if(old?.reply)guard(same(old.reply,reply),"回复已切换，请先核对本局状态。");
    const repeat=row.last&&same(row.last.user,user);
    if(repeat){
      guard(!same(row.last.reply,reply),"这条回复已经结算。");
      guard(same(row.last.prev,prev),"分支已变更。");
    }else if(row.last)guard(user.t>row.last.user.t&&same(prev,row.last.reply),"分支已变更。");
    const next=api.replaceJob(who,revision,observed,{stage:"settling",done:true,user,prev,
      reply,start:Date.now(),variant:selected.selectedVariantIndex||0,calls:old?.calls||0,
      pre:repeat?row.last.pre:old?.pre||null});
    return settle(next,true);
  }
  return {prepare,signal,retry};
})();
