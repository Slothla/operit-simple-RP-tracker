// RP state belongs to a verified prefix, not to an answer number. Operit can
// renumber variants and exposes only the selected text through getMessages.
const Trail07=(()=>{
  const clean=x=>String(x||"").replace(/\r\n?/g,"\n").trim();
  const stamp=m=>Number(m?.timestamp)||0;
  const replyBody=s=>clean(s).replace(/<status\b[^>]*(?:\/>|>[\s\S]*?<\/status>)/gi,"").trim();
  function sig(s){
    let x=2166136261,y=1779033703;
    for(let i=0;i<s.length;i++){
      const n=s.charCodeAt(i);
      x=Math.imul(x^n,16777619);
      y=Math.imul(y^n,2246822507)^(y>>>13);
    }
    return [s.length,x>>>0,y>>>0].join(".");
  }
  const brief=m=>({t:stamp(m),h:sig(clean(m?.content))});
  const same=(a,b)=>a?.t===b?.t&&a?.h===b?.h;
  // Operit's Waifu mode stores one reply as several AI messages in a row.
  // A turn is one user message and one reply, so such a run cannot be paired.
  const SPLIT="连着出现了多条角色消息，无法确定哪一条是完整回复。Waifu 模式会把一条回复拆成多个气泡。请关闭 Waifu 模式，或关闭自动结算改为手动记录。";
  const split=list=>list.some((m,i)=>i>0&&m.sender==="ai"&&list[i-1].sender==="ai");
  const MAX=32, SIZE=512*1024;
  const make=(base,anchor)=>({base,anchor,head:0,serial:0,nodes:[],trimmed:false});
  const get=(t,k)=>t?.nodes.find(n=>n.key===k);
  const values=(t,k)=>k?get(t,k)?.values:t?.base;
  const count=t=>t?.nodes.length||0;
  function branch(t,parent,user){
    return t?.nodes.filter(n=>n.parent===parent&&same(n.last.user,user))||[];
  }
  function record(t,parent,last,value){
    const old=branch(t,parent,last.user).find(n=>same(n.last.reply,last.reply));
    if(old)return {...t,head:old.key};
    const node={key:t.serial+1,parent,last,values:value};
    t={...t,head:node.key,serial:node.key,nodes:[...t.nodes,node]};
    while(t.nodes.length>MAX||JSON.stringify(t).length>SIZE){
      if(t.nodes.length<2)throw Error("状态过大，无法保存本轮回滚记录。");
      // Drop the oldest inactive leaf first. Only slide the baseline after
      // exhausting side branches. Do not infer a state beyond the window.
      const parents=new Set(t.nodes.map(n=>n.parent));
      const leaf=t.nodes.find(n=>n.key!==t.head&&!parents.has(n.key));
      if(leaf)t.nodes=t.nodes.filter(n=>n!==leaf);
      else{
        const first=t.nodes[0];
        t.anchor=first.last.reply;t.base=first.values;
        if(first.last.pacing)t.baseAge=first.last.pacing.age;
        t.nodes=t.nodes.slice(1).map(n=>n.parent===first.key?{...n,parent:0}:n);
      }
      t.trimmed=true;
    }
    return t;
  }
  function from(saved){
    const row=saved.current;
    if(row?.trail)return row.trail;
    if(!row?.auto||!row.last)return null;
    // 0.3 stored at most one undo value. A previous sibling is NOT a parent.
    const prev=saved.backup;
    const valid=prev?.auto?.since===row.auto.since&&prev.doc.text===row.doc.text&&
      (!prev.last||same(prev.last.reply,row.last.prev));
    const t=make(valid?prev.values:null,row.last.prev);
    t.legacy=true;
    return record(t,0,row.last,row.values);
  }
  function amended(t,value){
    // Editing a checkpoint invalidates only its descendants.
    if(!t||!t.head)return null;
    const affected=new Set([t.head]);
    const nodes=[];
    for(const n of t.nodes){
      if(affected.has(n.parent)){affected.add(n.key);continue}
      if(n.key!==t.head){nodes.push(n);continue}
      let last=n.last;
      if(last.pacing){
        const age={...last.pacing.age};
        for(const k of Object.keys(age))if(value[k]!==n.values[k])age[k]=0;
        last={...last,pacing:{...last.pacing,age}};
      }
      nodes.push({...n,last,values:value});
    }
    return {...t,nodes};
  }
  function position(row,t,k,held=false){
    const n=get(t,k),value=values(t,k);
    if(!value)throw Error("旧版缺少本轮之前的存档。请先核对状态。");
    return {...row,values:value,last:n?.last||null,trail:{...t,head:k},held};
  }
  // chronological is the selected history through the requested message.
  function scan(t,chronological){
    if(!t)return {head:0,rest:[],path:[]};
    let start=0;
    if(t.anchor.t){
      const index=chronological.findIndex(m=>stamp(m)===t.anchor.t);
      if(index<0||chronological[index].sender!=="ai"||!same(brief(chronological[index]),t.anchor)){
        return {invalid:true,reason:"找不到开始记录时的上一条回复。已暂停发送 07。"};
      }
      start=index+1;
    }
    const path=[];
    let head=0;
    while(start<chronological.length){
      const u=chronological[start],r=chronological[start+1];
      if(u?.sender!=="user"||r?.sender!=="ai"||!clean(r.content))break;
      const n=branch(t,head,brief(u)).find(n=>same(n.last.reply,brief(r)));
      if(!n)break;
      path.push(n);head=n.key;start+=2;
    }
    return {head,rest:chronological.slice(start),path};
  }
  function view(t,history){
    const result=scan(t,history);
    if(result.invalid)return result;
    const pending=result.rest.slice();
    if(pending.at(-1)?.sender==="user")pending.pop();
    const held=pending.length>0;
    const replay=held&&pending.length%2===0&&pending.every((m,i)=>
      m.sender===(i%2?"ai":"user")&&!!clean(m.content)&&!/<(?:tool|tool_result)\b/i.test(m.content));
    return {...result,held,replay:replay?pending.length/2:0,
      reason:!held?"":replay?"后面的对话还在，但前情已经改变。已停在最后能核对的进度。":
      split(pending)?SPLIT:"有单独留下的消息，无法组成完整回合。已暂停发送 07，请核对聊天记录。"};
  }
  function selected(path,message){
    if(message?.sender!=="ai")return null;
    const ref=brief({...message,content:replyBody(message.content)});
    return path?.find(n=>same(n.last.reply,ref))||null;
  }
  const fingerprint=list=>sig(JSON.stringify(list.map(m=>[m.sender,brief(m)])));
  return {clean,stamp,sig,brief,same,replyBody,make,record,from,amended,position,scan,view,
    values,branch,get,count,selected,fingerprint,MAX,SPLIT,split};
})();
