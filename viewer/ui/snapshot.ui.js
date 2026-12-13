// Bundled after engine, files and manager by build.py.
function Screen(ctx) {
  const ui=ctx.UI, api=RP07;
  const [snapshot]=ctx.useState("snapshotText",""), [chat]=ctx.useState("chatId","");
  const [selected]=ctx.useState("message",null), [job,setJob]=ctx.useState("rpJob",null);
  const [info,setInfo]=ctx.useState("rpTrailInfo",null);
  const [mode,setMode]=ctx.useState("rpMode","SUMMARY"), [route,setRoute]=ctx.useState("rpRoute","");
  const [once,setOnce]=ctx.useState("rpOnce",false);
  const [draft,setDraft]=ctx.useState("rpPacing","");
  const [stageDraft,setStageDraft]=ctx.useState("rpStageDraft","");
  const [showStage,setShowStage]=ctx.useState("rpShowStage",false);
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
  function go(p){setHidden(false);setShowStage(false);setPage(p)}
  function back(p="home"){button("返回",()=>go(p))}
  function display(saved){
    // Keep the full branch archive out of Compose state and edit callbacks.
    setRecord({...saved,current:saved.current?{...saved.current,trail:null}:null});
  }
  async function open(){
    const identity=await api.identity(chat), result=await Flow07.inspect(identity,selected);
    setId(identity);display(result.saved);setInfo(result.info);setJob(api.receipt(identity));go("home");
  }
  async function commit(next,note,undo=false){
    const saved=await api.save(id,record.revision,next,undo);
    display(saved);setInfo(null);setJob(null);setIncoming(null);setInput("");go("home");setMessage(note);
  }
  function preview(doc){
    if(!doc)return;
    api.plan(doc,row);
    setIncoming(doc);setAppend(false);go("preview");
  }
  function stagePreview(current,expand=false){
    const view=api.projection(current,id.name);
    if(!view.total)return;
    const size=view.selected.reduce((n,e)=>n+Array.from(e.text).length,0);
    header("阶段文案 · 当前 "+view.selected.length+" / "+view.total+" 段 · "+size+" 字");
    if(view.skipped.length)text("状态段空间不足，从 "+view.skipped[0]+" 起省略 "+view.skipped.length+" 个命中段落。","bodyMedium","error");
    if(!view.selected.length&&!view.skipped.length)text("当前没有匹配的段落。");
    if(!expand&&view.selected.length)button(showStage?"收起当前文案":"查看当前文案",()=>setShowStage(!showStage));
    if(expand||showStage)for(const e of view.selected){
      header(e.id);
      text(e.text);
    }
  }
  function stageNotice(){
    if(!api.def(row.doc).slothStage)return;
    text("主聊还会收到符合条件的阶段文案。省略字段仍参与判断。自动预判后可能切换段落，请先查看完整定义。");
    stagePreview(row);
  }
  function list(current,editing){
    stagePreview(current);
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
    if(row.auto&&info?.retained)text("修改会更新当前存档。依赖原值的后续存档将失效。");
    const override=row.pace?.rules.some(r=>r.key===field);
    if(override)text("手动修正可以越过本项的自动限制。实际改值会重算这项的间隔。");
    button(override?"确认手动修正":"保存修改",()=>{
      let v=value;
      if(f.type==="meter"||f.type==="counter"){
        if(!String(v).trim())throw Error("请输入数字。");
        v=Number(v);
      }
      return commit(api.edit(row,field,v),"已修改。这一步没有推进回合。");
    });
    back();
  }
  function changeRule(rule){
    const p=Pace07.parseDraft(draft);
    p.rules=p.rules.filter(r=>r.key!==rule.key);
    if(!rule.remove)p.rules.push(rule);
    setDraft(JSON.stringify(p,null,2));
  }
  function pacing(){
    const d=api.def(row.doc);
    text("只在需要分阶段的剧情里选字段。限制在自动结算时生效。超出规则的改动整项不采用，其他字段照常结算。");
    text("有顺序的单选可逐项前进，普通数值可逐轮增加。两侧共用上限，都不自动倒退。别给可逆选项或日常开销加限制。");
    const p=Pace07.parseDraft(draft,true);
    if(p)for(const f of d.fields){
      const k=f.key,label=(f.label||k)+(f.label?" ("+k+")":"");
      header(label);
      const rule=p.rules.find(r=>r.key===k),hidden=p.omit.includes(k);
      if(rule){
        text(Pace07.summary({rules:[rule],omit:[]}));
        if(rule.side!=="manual")button("间隔 "+(rule.gap||0)+" 轮 · 点按切换",()=>{
          const choices=[0,1,2,3,5,10];
          changeRule({...rule,gap:choices[(choices.indexOf(rule.gap||0)+1)%choices.length]});
        });
        button("移除此项限制",()=>changeRule({key:k,remove:true}));
      }else if(Pace07.supported(d,f)){
        if(f.type==="enum"){
          text(f.options.join(" → "));
          button("按此顺序逐项前进",()=>changeRule({key:k}));
        }else if(f.type==="counter"||f.type==="meter")
          button("每轮最多加 1",()=>changeRule({key:k,maxGain:1}));
        if(f.visible===true&&d.userEditable===true)
          button("只允许手动修改",()=>changeRule({key:k,side:"manual"}));
      }
      button(hidden?"主聊已省略 · 恢复发送":"从主聊中省略",()=>{
        p.omit=hidden?p.omit.filter(x=>x!==k):p.omit.concat(k);
        setDraft(JSON.stringify(p,null,2));
      });
    }
    if(!p)text("请在编辑节奏 JSON 里检查格式。也可以重新打开本局节奏，放弃这次草稿。");
    text("间隔指第一次和每次推进前必须先完成的整轮数。省略仅影响主聊的 07 状态段，结算模型仍能看到全量值。请检查派生文字和卡内有无重复信息。");
    button("编辑节奏 JSON",()=>go("paceJson"));
    button("预览设置",review);
    if(row.pace)button("清除本局节奏设置并停止发送",()=>commit({...row,pace:null,inject:false},"已清除限制和省略设置。"));
    back("manage");
  }
  function review(){
    const p=Pace07.parse(draft,api.def(row.doc),row.values);
    setDraft(JSON.stringify(p,null,2));go("pacePreview");
  }
  function autoPanel(){
    const names={capsules:"本地胶囊",SUMMARY:"摘要模型",CHAT:"聊天模型"};
    header("自动结算 · "+names[row.auto.mode]);
    if(row.last?.pacing){
      const {pre,post}=row.last.pacing;
      if(pre.length||post.length){
        header("上轮被拦下的更新");
        for(const s of pre)text("玩家侧 · "+s);
        for(const s of post)text("角色侧 · "+s);
      }
    }
    if(info?.moved)header("已按当前聊天恢复 07。");
    if(info?.cancelled)text("已取消不再匹配的待结算记录。");
    if(info?.reason)text(info.reason,"bodyMedium","error");
    if(info?.retained)text("本机保留 "+info.retained+" 份回复存档"+(info.trimmed?"，早期记录已精简。":"。"));
    if(info?.selectedValues)button("查看所选回复的 07",()=>go("historic"));
    if(info?.replay)button("核对后续 "+info.replay+" 轮",()=>go("replay"));
    if(job){
      const progress={before:"正在判断玩家输入",waiting:job.reply?"已收到回复，等待完成信号":"等待完整回复",
        settling:"正在结算回复",failed:"尚未结算"};
      text(progress[job.stage]||"待核对");
      if(job.reason)text(job.reason,"bodyMedium","error");
      text("下方是已确认的进度。结算完成前请先别发下一条。");
    }else if(info?.blocked){
      text("恢复匹配的回复版本后，点「刷新进度」。也可以关闭自动结算，按当前剧情手动修正。");
    }else if(row.last){
      text((row.last.manual?"最近一次补结算":"最近一次结算")+"已保存。");
    }else text("从下一轮普通文字对话开始。");
    button("刷新进度",open);
    if(!info?.blocked&&!info?.selectedValues&&selected?.sender==="ai"&&selected.completedAt>0)
      button("补结算最新回复",()=>go("retry"));
    if(info?.retained)text("关闭自动结算只保留当前值，版本存档会清除。");
    button(job?"放弃待结算并关闭自动发送":"关闭自动结算和发送",
      ()=>commit({...row,inject:false},"已保留确认过的值。"));
  }
  let title="本轮状态 · 只读";
  if(busy)header("处理中…");
  if(error)text(error,"bodyMedium","error");
  if(message)text(message);
  if(page!=="snapshot"&&id)header(id.name+" · "+id.title);
  if(page==="snapshot"){
    text(snapshot||"这条消息未携带状态。");
    button("本局 07",open);
    text("按当前聊天核对本局进度。查看旧消息本身不会改变版本。");
  }else if(page==="home"){
    title=row?.auto?"本局 07 · 自动":"本局 07 · 手动";
    if(row){
      text(row.doc.name+" · "+(!row.doc.enabled?"已暂停":info?.blocked?"待核对":row.inject?"随聊天发送":"仅本地"));
      if(row.pace)text("本局节奏已设置"+(row.auto?"":" · 自动限制未运行"));
      if(row.auto)autoPanel();
      else text("剧情变化后请手动更新。");
      if(api.def(row.doc).userEditable!==true)text("作者没有开放手动修改。");
      button("管理 07",()=>go("manage"));
      if(record.backup)button("撤销上次操作并关闭发送",()=>commit({...record.backup,inject:false},"已恢复上一步。",true));
      list(row,!job&&!info?.blocked);
    }else{
      text("这局还没有 07。只需为想记录进度的 RP 聊天导入一次。");
      button("导入 07",()=>go("import"));
    }
    button("查看所选消息",()=>go("snapshot"));
  }else if(page==="historic"){
    title="所选回复的 07 · 只读";
    text("这是这条回复结算后的值。查看不会替换当前进度。");
    back();
    list({...row,values:info.selectedValues},false);
  }else if(page==="replay"){
    title="按当前版本回放";
    text("只重算后续 "+info.replay+" 轮的 07，不改聊天正文。请先核对这些回复完整且属于你要保留的剧情。");
    if(row.auto.mode==="capsules")text("仅本地计算，不额外调用模型。");
    else text("会向所选功能模型发送这些回合的对话、内部记录、状态和判定规则。最多额外调用 "+(2*info.replay)+" 次，可能产生费用。");
    text("每轮核对后分别保存。若中途失败，已完成的回合仍然保留。");
    button("确认回放这几轮",async()=>{
      try{
        await Flow07.replay(id,record.revision,info.signature,info.replay);
        await open();setMessage("已按当前版本更新。");
      }catch(e){await open();throw e}
    });
    back();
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
      if(api.def(incoming).slothStage)text("新卡含阶段文案，仅支持完整替换。想保留现有值可在管理 07 中单独修改文案。");
      else button(append?"改为替换":"改为只追加新字段",()=>{api.plan(incoming,row,!append);setAppend(!append);setHidden(false)});
      if(planned.skipped.length)text("跳过同名字段 "+planned.skipped.join("、"));
    }
    if(row?.pace)text("替换或追加后清除原有节奏和省略设置，请在开启发送前重新核对。");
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
    if(!row.auto)button("编辑阶段文案",()=>{
      const book=api.def(row.doc).slothStage;
      setStageDraft(book?JSON.stringify(book,null,2):"");go("stage");
    });
    else text("自动运行时可查看当前文案。编辑文案前先关闭自动结算，关闭会清除版本存档。");
    if(row.pace)text(Pace07.summary(row.pace));
    if(row.auto)text("修改本局节奏前请先核对进度，再关闭自动结算。关闭会清除版本存档。");
    else button("本局节奏 · 防爆冲",()=>{
      setDraft(JSON.stringify(row.pace||{rules:[],omit:[]},null,2));go("pace");
    });
    if(row.doc.enabled){
      if(!row.auto)button("开启自动结算",()=>{
        setMode(Round07.capsuleMode(api.def(row.doc))?"capsules":"SUMMARY");setOnce(false);setRoute("");go("auto");
      });
      if(row.inject)button("停止随聊天发送",()=>commit({...row,inject:false},"已停止发送。"));
      else button("设置随聊天发送",()=>go("send"));
    }
    button(row.doc.enabled?"暂停 07":"恢复 07",()=>commit({...row,doc:{...row.doc,enabled:!row.doc.enabled},inject:false},"已保存。发送已关闭。"));
    button("查看定义和规则",()=>go("definition"));
    if(row.pace)text("导出不含本局节奏和省略设置。");
    button("导出 07 定义",async()=>setMessage("已保存定义，不含本局进度。\n"+await api.exportFile(row.doc)));
    button("把当前值另存为新开局",()=>go("checkpoint"));
    button("替换或追加",()=>go("import"));
    button("解除绑定",()=>go("unbind"));
    back();
  }else if(page==="stage"){
    title="编辑阶段文案";
    text("只粘贴 slothStage 里的 JSON 对象。保存时保留字段值和本局节奏，关闭发送并重新排版 07。留空可移除文案。");
    text('例如把 phase 换成卡内的数值字段名');
    text('{"version":1,"entries":[{"id":"初见","when":[{"key":"phase","eq":0}],"text":"他把关心藏在顺手做的小事里。"}]}');
    body.push(ui.TextField({label:"阶段文案 JSON",value:stageDraft,minLines:4,maxLines:10,onValueChange:setStageDraft}));
    button("预览文案",()=>{api.withStage(row,stageDraft);go("stageReview")});
    back("manage");
  }else if(page==="stageReview"){
    title="核对阶段文案";
    const next=api.withStage(row,stageDraft);
    if(stageDraft.trim())stagePreview(next,true);
    else text("将移除全部阶段文案。");
    button(stageDraft.trim()?"保存文案并停止发送":"移除全部文案并停止发送",()=>commit(next,"已保存，开启发送前请核对文案。"));
    back("stage");
  }else if(page==="pace"){
    title="本局节奏 · 防爆冲";
    pacing();
  }else if(page==="paceJson"){
    title="高级设置 · 仅本局";
    text("可粘贴单独的节奏规则，或修改 maxGain 增量、gap 间隔等。这里不用粘贴原始 07。");
    body.push(ui.TextField({label:"节奏 JSON",value:draft,minLines:4,maxLines:10,onValueChange:setDraft}));
    button("预览设置",review);
    back("pace");
  }else if(page==="pacePreview"){
    title="核对本局节奏";
    const p=Pace07.parse(draft,api.def(row.doc),row.values);
    text(Pace07.summary(p));
    if(p.rules.some(r=>r.needs||r.daily))text(JSON.stringify(p.rules.filter(r=>r.needs||r.daily),null,2));
    text("不会改写 07。保存后先停止发送，按需重新开启。自动限制不拦手动修正，不改正文。");
    stagePreview({...row,pace:p});
    header("主聊的 07 预览");
    text(api.stateBlock({...row,pace:p},id.name).text||"不发送 07 状态段");
    button("保存本局节奏",()=>commit({...row,pace:p,inject:false},"设置已保存。可在管理 07 中开启自动结算。"));
    back("pace");
  }else if(page==="auto"){
    title="自动结算 · 本局 RP";
    stageNotice();
    if(!row.auto)button("编辑阶段文案",()=>{
      const book=api.def(row.doc).slothStage;
      setStageDraft(book?JSON.stringify(book,null,2):"");go("stage");
    });
    else text("自动运行时可查看当前文案。编辑文案前先关闭自动结算，关闭会清除版本存档。");
    if(row.pace)text(Pace07.summary(row.pace));
    text("从下一轮开始。插件核对最近消息。除明确省略的字段外，全部当前值（含隐藏项）随普通文字聊天发送。请只用可信的卡。");
    text("为方便回滚，本机最多保留 32 份回复的 07 进度。删除聊天里的消息后，相应存档仍可能保留。解除本局绑定可清除插件记录。");
    const options=[["SUMMARY","使用摘要模型"],["CHAT","使用聊天模型"]];
    if(Round07.capsuleMode(api.def(row.doc)))options.unshift(["capsules","本地处理计数和胶囊"]);
    for(const [key,label] of options)button((key===mode?"✓ ":"")+label,()=>setMode(key));
    if(mode==="capsules"){
      text("不额外调用模型。每轮玩家和角色各让对应计数器加一。只按角色回复中的 CAPSULE 指令封存或开启，已占用的槽不会被覆盖。确认你的卡使用这套规则再开启。");
    }else{
      text("每轮最多额外调用两次所选功能模型，可能产生费用。它会收到 07 规则与全部值、有关的上一条角色回复、本轮输入和回复（含内部记录）。超时会保留已确认进度。");
      button(once?"双方字段只判玩家侧 ✓":"双方字段在两侧分别判定 ✓",()=>setOnce(!once));
      text("如果剧情有 [Active External: …] 标记，只粘贴本局生效的标记行。没有就留空。");
      body.push(ui.TextField({label:"可选的剧情标记",value:route,maxLines:3,onValueChange:setRoute}));
    }
    button(mode==="capsules"?"确认本地结算并发送状态":"同意发送并开启模型结算",()=>{
      const markers=mode==="capsules"?"":route.trim();
      if(markers.length>512||markers&&!markers.split(/\r?\n/).every(s=>/^\[Active External: [^\]\n]+\] .+$/.test(s)))
        throw Error("只能填写剧情中的标记行。");
      if(mode!=="capsules"&&once&&row.pace?.rules.some(r=>r.side==="character"&&
          (api.def(row.doc).fields.find(f=>f.key===r.key)?.evidence||"both")==="both"))
        throw Error("节奏设置指定了角色侧。请将双方字段改为两侧分别判定。");
      return commit({...row,auto:{mode,bothOnce:mode!=="capsules"&&once,route:markers},inject:true},"本局自动结算已开启。");
    });
    back("manage");
  }else if(page==="retry"){
    title="只补状态";
    text("请确认选中的是本局最新一条完整的 AI 回复。不会重发正文。中断、工具消息或切换分支后请先核对，必要时改为手动。");
    if(row.auto.mode!=="capsules")text(job?.pre?"复用成功的玩家侧结果，最多再请求一次。":"最多再请求两次模型，可能产生费用。");
    button("确认回复完整，补结算",async()=>{
      await Flow07.retry(id,record.revision,selected,job?.token||"");
      await open();setMessage("已补结算。");
    });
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
    stageNotice();
    if(row.pace?.omit.length)text("主聊将省略 "+row.pace.omit.join("、")+"。其他当前值包括隐藏项都会发送。");
    else text("启用后，这局普通文字聊天会把全部当前字段值（包括隐藏字段）交给聊天模型。请先核对内容，只使用可信的角色卡。");
    text("不会自动改数值。过期的状态也会影响剧情，请及时更新。");
    button(row.pace?.omit.length?"确认按设置发送":"确认发送全部字段",()=>commit({...row,inject:true},"已开启，下一次普通聊天生效。"));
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
