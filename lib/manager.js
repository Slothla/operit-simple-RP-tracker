// Local 07 definitions and manual RP state. Never evaluate card text or model output.
const RP07 = (()=>{
  const od=ODTracker,io=Files07;
  const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function check(test,msg){ if(!test) throw Error(msg); }
  function canon(o){
    if(Array.isArray(o))return "["+o.map(canon).join(",")+"]";
    if(o&&typeof o==="object")return "{"+Object.keys(o).sort().map(k=>JSON.stringify(k)+":"+canon(o[k])).join(",")+"}";
    return JSON.stringify(o);
  }
  function read({text,name="粘贴的 07",charset="utf8"}) {
    const start=text.indexOf("{"),end=text.lastIndexOf("}");
    check(start>=0&&end>start,"请粘贴完整的 07 定义或选择原始文件。");
    let obj;
    try{obj=JSON.parse(text.slice(start,end+1))}catch{throw Error("JSON 不完整或格式有误。请检查引号和括号。")}
    let enabled=true,origin="07";
    if(!own(obj,"ourdreamTracker")){
      const ext=obj.data?.extensions,pack=ext?.mizuki_smallpack_v06?.tracker;
      const a=pack?.definition,b=ext?.mizuki_od_v08?.tracker;
      check(a||b,"未找到 SlothTale 的 07。请选择原始 07 或含 Tracker 的原始酒馆 JSON。");
      check(!a||!b||canon(a)===canon(b),"卡内两份 07 不一致，请单独导入要使用的 07。");
      text=JSON.stringify(a||b,null,2);charset="utf8";
      origin=a?"SlothTale Smallpack":"SlothTale OD";
      enabled=pack?.enabled!==false;
    }
    check(io.encode(text,charset).length<=io.fieldLimit,"07 超过 256 KiB，无法保存。");
    const {definition:d,warnings,ignoredText}=od.parse(text);
    check(d.fields.length>0&&d.fields.length<=128,"请导入包含 1 到 128 个字段的 07。");
    Stage07.validate(d);
    if(ignoredText)warnings.push("存在 JSON 以外的文字。原文件导出会保留这些文字。");
    if(!enabled)warnings.push("原卡已停用 07，绑定后将保持暂停。");
    return {text,charset,name:name.split(/[\\/]/).pop().slice(0,128),enabled,origin,warnings};
  }
  function def(doc){return od.parse(doc.text).definition}
  function plan(incoming,old,append=false){
    if(!append||!old)return {doc:incoming,values:od.initial(def(incoming)),skipped:[]};
    check(!def(incoming).slothStage,"追加只保留原卡文案。请改用替换，或在管理 07 中单独编辑阶段文案。");
    const m=od.merge(def(old.doc),def(incoming),"append");
    check(m.skipped.length!==def(incoming).fields.length,"所有字段都已经存在，没有新增字段。");
    const doc=read({text:JSON.stringify(m.definition,null,2),name:"合并后的 07"});
    doc.enabled=old.doc.enabled;
    const values=od.recalculate(m.definition,{...od.initial(m.definition),...old.values});
    return {doc,values,skipped:m.skipped};
  }
  function fields(row){
    const d=def(row.doc);
    return d.fields.map(f=>({...f,value:row.values[f.key],
      editable:row.doc.enabled&&d.userEditable===true&&f.visible===true&&!f.derived}));
  }
  function edit(row,key,value){
    const d=def(row.doc),f=fields(row).find(t=>t.key===key);
    check(f?.editable,"这个字段只读。");
    const valid=od.validateValue(f,value);
    check(valid.valid,valid.reason||"数值不符合定义。");
    check(!valid.normalized,"数值超出范围或存在重复选项，请修改后重试。");
    const patch=od.applyUpdates(d,row.values,{[key]:value},"manual");
    check(!patch.rejected.length,"无法应用修改。");
    return {...row,values:od.recalculate(d,patch.values)};
  }
  function withStage(row,source){
    check(!row.auto,"编辑文案前请先关闭自动结算。");
    const d=def(row.doc);
    if(source.trim()){
      try{d.slothStage=JSON.parse(source)}catch{throw Error("请检查阶段文案 JSON 的格式。")}
    }else delete d.slothStage;
    const doc=read({text:JSON.stringify(d),name:row.doc.name,charset:row.doc.charset});
    doc.enabled=row.doc.enabled;
    return {...row,doc,inject:false};
  }
  function projection(row,name){
    const d=def(row.doc);
    Stage07.validate(d);
    const fields=row.pace?.omit?.length?d.fields.filter(f=>!row.pace.omit.includes(f.key)):d.fields;
    const base=fields.length?od.stateBlock({...d,fields},row.values,name):"";
    return {...Stage07.project(d,row.values,base),labels:fields.map(f=>f.label||f.key)};
  }
  function stateBlock(row,name){
    const {text,labels}=projection(row,name);
    return {text,labels};
  }
  // Produce a separate, valid 07 for a new game. Never alter the original.
  function checkpoint(row){
    const d=def(row.doc);
    for(const f of d.fields)if(!f.derived)f.initial=row.values[f.key];
    const doc=read({text:JSON.stringify(d,null,2),name:"07_Progress.txt"});
    check(canon(od.initial(def(doc)))===canon(row.values),
      "有派生值无法通过初始值还原。请改用导出 07 定义。");
    return doc;
  }
  function prefs(){
    const ctx=Java.getApplicationContext();
    check(ctx,"无法访问应用存储。");
    return ctx.getSharedPreferences("slothla_rp_tracker_02",0);
  }
  function keyOf(identity){
    check(identity.chatId&&identity.cardId,"缺少聊天或角色标识。");
    return JSON.stringify([identity.chatId,identity.cardId]);
  }
  async function identity(chatId) {
    check(typeof chatId==="string"&&chatId.trim(),"无法识别当前聊天。请从一条角色消息重新打开。");
    const info=(await Tools.Chat.findChat({query:chatId,match:"exact"}))?.chat;
    check(info&&info.id===chatId&&!info.characterGroupId,"请在单人角色聊天中打开。");
    check(typeof info.characterCardId==="string"&&info.characterCardId.trim(),"没有找到绑定的角色 ID。请先给这局聊天指定单人角色卡。");
    return {chatId,cardId:info.characterCardId,name:info.characterCardName||"Character",title:info.title||chatId,messageCount:info.messageCount};
  }
  function load(id){
    const text=String(prefs().getString("data:"+keyOf(id),"")||"");
    const record=text?JSON.parse(text):{revision:"",current:null,backup:null};
    check(record&&typeof record.revision==="string","记录格式不正确，已停止读取。");
    return record;
  }
  // A transient receipt per chat. It contains hashes and computed field values,
  // never copies of messages. Compare revision and receipt on every async return.
  function pending(chatId){
    const raw=String(prefs().getString("job:"+chatId,"")||"");
    return raw?JSON.parse(raw):null;
  }
  function receipt(id){
    const j=pending(id.chatId);
    return j?.id.cardId===id.cardId&&j.revision===load(id).revision?j:null;
  }
  const token=()=>String(Date.now())+"-"+Math.random().toString(36).slice(2);
  function replaceJob(id,revision,expected,next){
    const job=receipt(id);
    check(load(id).revision===revision&&(job?.token||"")===expected,"进度已改变，已忽略旧请求。");
    const store=prefs().edit(),key="job:"+id.chatId;
    const result=next?{...next,id:{chatId:id.chatId,cardId:id.cardId},revision,token:token(),updated:Date.now()}:null;
    if(result)store.putString(key,JSON.stringify(result));else store.remove(key);
    check(store.commit()===true,"无法保存结算记录。");
    return result;
  }
  async function save(id,seen,next,undo=false,expectedJob=null,navigate=false) {
    const live=await identity(id.chatId),key=keyOf(live);
    check(key===keyOf(id),"当前角色已切换，请重新打开。");
    const last=load(live);
    check(last.revision===seen,"状态已在别处修改，请重新打开。");
    const job=receipt(live);
    if(expectedJob!==null)check((job?.token||"")===expectedJob,"本轮已失效。");
    const store=prefs().edit();
    if(job)store.remove("job:"+id.chatId);
    if(next){
      if(undo||!next.doc.enabled||!next.inject||!next.auto)
        next={...next,auto:null,last:null,trail:null,held:false};
      else if(expectedJob===null){
        const trail=next.auto.since&&last.current?.auto?.since===next.auto.since&&last.current?.doc.text===next.doc.text
          ?Trail07.amended(Trail07.from(last),next.values):null;
        if(trail)next={...next,trail,last:Trail07.get(trail,trail.head).last,held:false};
        else next={...next,auto:{...next.auto,since:Date.now()},last:null,trail:null,held:false};
      }
      const backup=undo||navigate||!last.current?null:{...last.current,trail:null};
      const payload={revision:token(),current:next,backup};
      store.putString("data:"+key,JSON.stringify(payload));
      if(next.doc.enabled&&next.inject){
        const block=stateBlock(next,live.name);
        block.auto=!!next.auto;block.held=!!next.held;
        check(block.text.length<32000,"状态段太长。请关闭注入或缩减字段内容。");
        store.putString("prompt:"+key,JSON.stringify(block));
      }else store.remove("prompt:"+key);
    }else{
      store.remove("data:"+key);
      store.remove("prompt:"+key);
    }
    check(store.commit()===true,"写入未确认，请关闭后重新检查。");
    return load(id);
  }
  async function pick(ctx){
    const pick=await ctx.openFilePicker({picker:"document",mimeTypes:["*/*"],allowMultiple:false,persistPermission:false});
    if(pick.cancelled||!pick.files?.length)return null;
    const file=pick.files[0],path=file.path||file.uri;
    check(path&&(file.size==null||file.size<=io.limit),"无法读取，或文件超过 6 MiB。请单独选择 07。");
    const raw=await Tools.Files.readBinary(path);
    return read(io.unpack(io.decode64(raw?.contentBase64),file.name||path));
  }
  async function exportFile(doc,progress=false){
    const dir=String(getPluginConfigDir("com.slothla.rp_tracker_probe")||"").replace(/\/+$/,"");
    check(dir.startsWith("/"),"找不到插件导出目录。");
    const path=dir+(progress?"/07_Progress_":"/07_State_Tracker_")+Date.now()+"_"+Math.random().toString(36).slice(2,7)+".txt";
    const bytes=io.encode(doc.text,doc.charset);
    const result=await Tools.Files.writeBinary(path,io.encode64(bytes));
    check(result?.successful===true,"保存文件失败，请检查存储权限。");
    return path;
  }
  return {read,def,plan,fields,edit,identity,load,save,pick,exportFile,checkpoint,
    pending,receipt,replaceJob,stateBlock,projection,withStage};
})();
