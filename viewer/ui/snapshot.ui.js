// Bundled after engine, files and manager by build.py.
function Screen(ctx) {
  const ui=ctx.UI, api=RP07;
  const [snapshot]=ctx.useState("snapshotText",""), [chat]=ctx.useState("chatId","");
  const [page,setPage]=ctx.useState("rpPage","snapshot");
  const [id,setId]=ctx.useState("rpId",null), [record,setRecord]=ctx.useState("rpRecord",null);
  const [input,setInput]=ctx.useState("rpInput",""), [incoming,setIncoming]=ctx.useState("rpDoc",null);
  const [append,setAppend]=ctx.useState("rpAppend",false), [hidden,setHidden]=ctx.useState("rpHidden",false);
  const [field,setField]=ctx.useState("rpKey",""), [value,setValue]=ctx.useState("rpValue","");
  const [message,setMessage]=ctx.useState("rpMessage",""), [error,setError]=ctx.useState("rpError","");
  const [busy,setBusy]=ctx.useState("rpBusy",false), lock=ctx.useRef("rpLock",false);
  const row=record?.current, body=[];
  const text=(s,style="bodyMedium",color)=>body.push(ui.Text({text:String(s),style,...(color?{color}:{})}));
  const header=s=>text(s,"labelLarge","primary");
  function button(label,fn){
    body.push(ui.Button({text:label,enabled:!busy,onClick:async ()=>{
      if(lock.current)return;
      lock.current=true;
      setBusy(true);setError("");setMessage("");
      try{await fn()}catch(e){setError(String(e?.message||e).slice(0,480))}
      finally{lock.current=false;setBusy(false)}
    }}));
  }
  function go(p){setHidden(false);setPage(p)}
  function back(p="home"){button("返回",()=>go(p))}
  async function open(){
    const identity=await api.identity(chat), saved=api.load(identity);
    setId(identity);setRecord(saved);go("home");
  }
  async function commit(next,note,undo=false){
    const saved=await api.save(id,record.revision,next,undo);
    setRecord(saved);setIncoming(null);setInput("");go("home");setMessage(note);
  }
  function preview(doc){
    if(!doc)return;
    api.plan(doc,row);
    setIncoming(doc);setAppend(false);go("preview");
  }
  function list(current,editing){
    const fields=api.fields(current), count=fields.filter(f=>f.visible!==true).length;
    header(fields.length+" 个字段"+(count?" · "+count+" 个默认隐藏":""));
    if(count)button(hidden?"收起隐藏字段":"查看隐藏字段",()=>setHidden(!hidden));
    for(const f of fields){
      if(f.visible!==true&&!hidden)continue;
      const name=f.label||f.key;
      header(name+(f.visible!==true?" · 隐藏":"")+(f.derived?" · 派生":""));
      text(ODTracker.formatValue(f.value)||"（空）");
      if(editing&&f.editable)button("修改 "+name,()=>{
        setField(f.key);setValue(f.value);go("edit");
      });
    }
  }
  function editor(){
    const f=api.fields(row).find(x=>x.key===field);
    header(f.label||f.key);
    if(f.guidance)text(f.guidance);
    if(f.type==="boolean"){
      for(const b of [true,false])button((value===b?"✓ ":"")+(b?"是":"否"),()=>setValue(b));
    }else if(f.type==="enum"||f.type==="multi_enum"){
      const multi=f.type==="multi_enum";
      for(const opt of f.options){
        const selected=multi?value.includes(opt):value===opt;
        button((selected?"✓ ":"")+(opt||"（空）"),()=>setValue(!multi?opt:
          selected?value.filter(x=>x!==opt):value.concat([opt])));
      }
    }else{
      const label=f.type==="text"?"最多 "+(f.maxLength??100)+" 字":f.type==="time"?"时间 HH:MM":
        (f.type==="counter"?"整数":"数值")+"（"+(f.min??"不限")+" 至 "+(f.max??"不限")+"）";
      body.push(ui.TextField({label,value:String(value),singleLine:f.type!=="text",maxLines:f.type==="text"?6:1,onValueChange:setValue}));
    }
    button("保存修改",()=>{
      let v=value;
      if(f.type==="meter"||f.type==="counter"){
        if(!String(v).trim())throw Error("请输入数字。");
        v=Number(v);
      }
      return commit(api.edit(row,field,v),"已修改。这一步没有推进回合。");
    });
    back();
  }
  let title="本轮状态 · 只读";
  if(busy)header("处理中…");
  if(error)text(error,"bodyMedium","error");
  if(message)text(message);
  if(page!=="snapshot"&&id)header(id.name+" · "+id.title);
  if(page==="snapshot"){
    text(snapshot||"这条消息未携带状态。");
    button("本局 07",open);
    text("07 显示整局最新进度。长按旧消息也不会回滚。");
  }else if(page==="home"){
    title="本局 07 · 手动";
    if(row){
      text(row.doc.name+" · "+(!row.doc.enabled?"已暂停":row.inject?"随聊天发送":"仅本地"));
      text("剧情变化后请手动更新。");
      if(api.def(row.doc).userEditable!==true)text("作者没有开放手动修改。");
      button("管理 07",()=>go("manage"));
      if(record.backup)button("撤销上次操作并关闭发送",()=>commit({...record.backup,inject:false},"已恢复上一步。",true));
      list(row,true);
    }else{
      text("这局还没有 07。只需为想记录进度的 RP 聊天导入一次。");
      button("导入 07",()=>go("import"));
    }
    button("查看所选消息",()=>go("snapshot"));
  }else if(page==="import"){
    title="导入 07";
    text("可选择 07 原文、只有一份 07 的 ZIP 或含 SlothTale Tracker 的酒馆 JSON。");
    button("选择文件",async()=>preview(await api.pick(ctx)));
    body.push(ui.TextField({label:"也可以粘贴完整的 07",value:input,minLines:3,maxLines:7,onValueChange:setInput}));
    button("预览粘贴内容",()=>preview(api.read({text:input})));
    back();
  }else if(page==="preview"){
    title=append?"预览追加结果":row?"预览替换结果":"预览 07";
    const planned=api.plan(incoming,row,append);
    text(incoming.name+" · "+incoming.origin);
    for(const warning of new Set([...incoming.warnings,...planned.doc.warnings]))text(warning);
    if(row){
      text(append?"保留本局已有值和原卡规则，只加入新字段。":"替换后，所有字段都会恢复到新卡的初始值。");
      button(append?"改为替换":"改为只追加新字段",()=>{api.plan(incoming,row,!append);setAppend(!append);setHidden(false)});
      if(planned.skipped.length)text("跳过同名字段 "+planned.skipped.join("、"));
    }
    text("确认后仅保存在当前聊天和角色下，默认不发送给模型。");
    button(append?"确认追加":row?"确认替换并重置":"绑定到本局 RP",()=>commit({
      doc:planned.doc,values:planned.values,inject:false
    },"已保存到本局。"));
    back("import");
    list(planned,false);
  }else if(page==="edit"){
    title="修改字段";
    editor();
  }else if(page==="manage"){
    title="管理本局 07";
    if(row.doc.enabled){
      if(row.inject)button("停止随聊天发送",()=>commit({...row,inject:false},"已停止发送。"));
      else button("设置随聊天发送",()=>go("send"));
    }
    button(row.doc.enabled?"暂停 07":"恢复 07",()=>commit({...row,doc:{...row.doc,enabled:!row.doc.enabled},inject:false},"已保存。发送已关闭。"));
    button("查看定义和规则",()=>go("definition"));
    button("导出 07 定义",async()=>setMessage("已保存定义，不含本局进度。\n"+await api.exportFile(row.doc)));
    button("把当前值另存为新开局",()=>go("checkpoint"));
    button("替换或追加",()=>go("import"));
    button("解除绑定",()=>go("unbind"));
    back();
  }else if(page==="checkpoint"){
    title="另存一份 07";
    text("新文件会把当前值（含隐藏字段）设为初始值，供 SlothTale 或另一局导入。会改变今后的重置起点。不会转移聊天记录、内部快照或上一步备份。");
    button("确认另存",async()=>{
      const path=await api.exportFile(api.checkpoint(row),true);
      go("manage");setMessage("已另存为新开局。\n"+path);
    });
    back("manage");
  }else if(page==="send"){
    title="随聊天发送 07";
    text("启用后，这局普通文字聊天会把全部当前字段值（包括隐藏字段）交给聊天模型。请先核对内容，只使用可信的角色卡。");
    text("不会自动改数值。过期的状态也会影响剧情，请及时更新。");
    button("确认发送全部字段",()=>commit({...row,inject:true},"已开启，下一次普通聊天生效。"));
    back("manage");
  }else if(page==="definition"){
    title="07 定义 · 含隐藏项";
    back("manage");
    for(let i=0;i<row.doc.text.length;i+=2400)text(row.doc.text.slice(i,i+2400));
  }else if(page==="unbind"){
    title="解除本局绑定？";
    text("将删除这局的 07、当前值和上一步备份，无法撤销。聊天消息和源文件会保留。");
    button("确认删除本局 07",()=>commit(null,"已解除绑定。"));
    back("manage");
  }
  return ui.AlertDialog({
    title,text:ui.LazyColumn({spacing:8,modifier:ctx.Modifier.heightIn({max:420}).toJSON()},body),
    confirmText:"关闭",closeOnConfirm:true,closeOnDismiss:true
  });
}
exports.default=Screen;
