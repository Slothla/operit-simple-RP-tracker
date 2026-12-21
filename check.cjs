const fs=require('node:fs'), a=require('node:assert/strict');
const path=require('node:path');
process.chdir(__dirname);
const read=f=>fs.readFileSync(f,'utf8');
const built=process.env.TRACKER_BUILT;
const api={registerXmlRenderPlugin(v){this.xml=v},registerChatMessageMenuItem(v){this.menu=v},
 registerChatMessageHook(v){this.persisted=v},registerChatRuntimeHook(v){this.runtime=v},
 registerPromptFinalizeHook(v){this.prompt=v},registerPromptEstimateFinalizeHook(v){this.estimate=v}};
const libs=['engine','files','stage','manager','pace','round','trail','flow'].map(f=>read('lib/'+f+'.js')).join('\n');
const probe=Function('ToolPkg','exports',(built?'':libs+'\n')+read(path.join(built||'viewer','main.js'))+'\nreturn exports')(api,{});
probe.registerToolPkg();
const {m,io,od,flow,round,trail,pace}=Function(libs+'\nreturn {m:RP07,io:Files07,od:ODTracker,flow:Flow07,round:Round07,trail:Trail07,pace:Pace07}')();
const script=built?read(path.join(built,'ui/snapshot.ui.js')):libs+'\n'+read('viewer/ui/snapshot.ui.js');
const ui=Function('exports',script+'\nreturn exports.default')({});
const independent=fn=>Function('return ('+String(fn)+')')();
const click=independent(api.menu.function), render=independent(api.xml.function);
const peek=content=>click({eventPayload:{message:{content}}}).dialog.state.snapshotText;
const opening=file=>{
 const d=require('./'+file+'.json').data;
 a.equal(d.first_mes,d.extensions.operit.character_card.openingStatement);
 return d.first_mes;
};
a.equal(api.xml.tag,'slothstate');
a.deepEqual(api.menu.senders,['ai','user']);
for(const k of ['examples/ferry']){
 const msg=opening(k), xmlContent=msg.slice(msg.indexOf('<slothstate>'));
 a.deepEqual(render({eventPayload:{xmlContent,tagName:'slothstate'}}),{handled:true,text:'◇'});
 const txt=peek(msg);
 a.ok(txt.includes('轮次'));
 a.ok(!txt.includes(msg.slice(0,10)));
 a.equal(peek(msg.replaceAll('\n','\r\n')),txt);
 const view=ui({useRef:()=>({}),useState:(k,v)=>[k==="snapshotText"?txt:v],UI:{AlertDialog:x=>x,Text:x=>x,Button:x=>x,LazyColumn:(_,b)=>b},Modifier:{heightIn:()=>({toJSON:()=>({})})}});
 a.equal(view.text[0].text,txt);
}
const wrap=s=>'<slothstate>\n'+s+'\n</slothstate>';
const first=wrap('{"轮次":1,"寄存":["蓝伞"]}'), later=wrap('{"轮次":2,"寄存":[]}');
a.match(peek(first),/蓝伞/);
a.doesNotMatch(peek(later),/蓝伞/);
a.match(peek(first),/蓝伞/);
for (const bad of [first.slice(0,-2), first+'\n'+first,'text'+first,first+'\n其他内容',first.slice(13),wrap('~~~\nfoo\n~~~')]) a.match(peek(bad),/状态块位置/);
for (const f of ['~~~',String.fromCharCode(96).repeat(3)]) {
 a.match(peek(f+'xml\n'+opening('examples/ferry')+'\n'+f),/未携带/);
 a.equal(peek(f+'\n'+first+'\n'+f+'\n'+later),peek(later));
}
a.match(peek('你好'),/未携带/);
a.match(peek(wrap('')),/为空/);
a.match(peek(wrap('a'.repeat(6500))),/过长/);
a.match(peek('<!--SOLA_STATE|ET:0|T:12:31-->'),/T:12:31/);
console.log('PASS: ferry demo, isolated callbacks, XML render, menu UI, selected history, malformed and fenced tags, size, legacy.');

const state=new Map(), files=new Map();
global.Java={getApplicationContext:()=>({getSharedPreferences:(key,flag)=>{
 a.equal(key,"slothla_rp_tracker_02");a.equal(flag,0);
 return {getString:(k,d)=>state.get(k)??d,edit(){
   const changes=new Map();
   return {putString:(k,v)=>changes.set(k,v),remove:k=>changes.set(k,null),
    commit(){for(const [k,v] of changes)v===null?state.delete(k):state.set(k,v);return true}};
 }};
}})};
let card='alpha', group=null;
global.getPluginConfigDir=()=>'/test';
global.Tools={Chat:{findChat:async({query})=>({chat:{id:query,title:"Night",characterCardId:card,characterGroupId:group}})},
 Files:{readBinary:async key=>({contentBase64:files.get(key)}),writeBinary:async(k,v)=>{files.set(k,v);return {successful:true}}}};
const zlib=require('node:zlib');
// Build ordinary ZIPs without a filesystem or a third-party test dependency.
function zip(entries){
 const parts=[],index=[];let offset=0;
 for(const [path,s,compress] of entries){
   const key=Buffer.from(path), raw=Buffer.from(s), data=compress?zlib.deflateRawSync(raw):raw;
   let crc=0xffffffff;
   for(const b of raw){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
   const h=Buffer.alloc(30),c=Buffer.alloc(46);
   h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(compress?8:0,8);
   h.writeUInt32LE((~crc)>>>0,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(key.length,26);
   c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);h.copy(c,6,4);c.writeUInt32LE(offset,42);
   parts.push(h,key,data);index.push(c,key);offset+=h.length+key.length+data.length;
 }
 const cd=Buffer.concat(index),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
 end.writeUInt32LE(cd.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...parts,cd,end]);
}
const source=read('examples/07_State_Tracker.json'), def=JSON.parse(source);
const doc=m.read({text:source}), row={...m.plan(doc),inject:false};
const wrapCard=(d,e,enabled)=>JSON.stringify({data:{extensions:{mizuki_smallpack_v06:{tracker:{enabled,definition:d}},mizuki_od_v08:{tracker:e}}}});
const prompt=independent(probe.project07), estimate=independent(api.estimate.function);
const payload={stage:"before_send_to_model",chatId:"one",functionType:"CHAT",promptFunctionType:"CHAT",
 metadata:{activePrompt:{type:'character_card',id:'alpha'},isSubTask:false},rawInput:'hi',
 preparedHistory:[{kind:'SYSTEM',content:'{去向} {{去向}} {{user}} {unknown}'},{kind:'USER',content:'hi'}]};
const project=(over={})=>prompt({eventPayload:{...payload,...over}});
async function tests(){
 a.match(click({eventPayload:{message:{sender:'user',content:first}}}).dialog.state.snapshotText,/未携带/);
 a.equal(new Set(def.fields.map(f=>f.type)).size,7);
 for(const [key,val] of Object.entries({departure:"23:21",tag:90,rain:3.1,ticket:'搭船',items:['蓝伞'],gate:true,memo:'x'}))
  a.deepEqual(m.edit(row,key,val).values[key],val);
 for(const [key,val] of Object.entries({departure:'25:00',tag:1.2,rain:11,ticket:'-',items:['蓝伞','蓝伞'],gate:0,memo:'x'.repeat(61),shift:'two',summary:'bad'}))
  a.throws(()=>m.edit(row,key,val));
 a.throws(()=>m.edit({...row,doc:{...doc,enabled:false}},'gate',true));
 const next=m.edit(row,'ticket','搭船');
 a.equal(next.values.summary,'22:30 · 搭船');
 a.deepEqual(m.plan(m.checkpoint(next)).values,next.values);
 a.equal(row.values.ticket,'未决定');
 a.equal(m.read({text:wrapCard(def,def,false)}).enabled,false);
 a.deepEqual(m.def(m.read({text:wrapCard(null,def)})),def);
 a.throws(()=>m.read({text:wrapCard(def,{...def,extra:1})}));
 for(const text of ['{}',source.replace('"memo"','"shift"'),source.replace('"memo"','"__proto__"'),source.replace(': 1,',': 2,')])
  a.throws(()=>m.read({text}));
 const added=m.read({text:JSON.stringify({...def,fields:[def.fields[0],{key:'bonus',type:'text',initial:'ok'}]})});
 const merged=m.plan(added,next,true);
 a.deepEqual(merged.skipped,['departure']);a.equal(merged.values.bonus,'ok');a.equal(merged.values.ticket,'搭船');
 a.throws(()=>m.plan(doc,next,true));
 for(const charset of ['utf8','le','be']){
   const raw=io.encode('\ufeff'+source+'🌧',charset);
   a.deepEqual(io.decode64(io.encode64(raw)),raw);
   a.equal(io.encode64(raw),Buffer.from(raw).toString('base64'));
   const parsed=io.unpack(raw,'07.txt');
   a.deepEqual(io.encode(parsed.text,parsed.charset),raw);
 }
 for(const settings of [{level:0},{strategy:zlib.constants.Z_FIXED},{level:9}]){
   const b=Buffer.from(source.repeat(12)), packed=zlib.deflateRawSync(b,settings);
   a.deepEqual(Buffer.from(io.inflate(packed,b.length)),b);
   a.throws(()=>io.inflate(packed,b.length-1));
 }
 a.throws(()=>io.unpack(new Uint8Array(io.limit+1),'f'));
 a.throws(()=>io.unpack(new Uint8Array(24),'demo.zip'));
 for(const mode of [true,false]){
   const archive=zip([['故事/01_APD.txt','{}'],['故事/07_State_Tracker.txt',source,mode]]);
   a.equal(io.unpack(archive,'demo.zip').text,source);
   if(!mode){
     archive[archive.indexOf(Buffer.from(source))+12]^=1;
     a.throws(()=>io.unpack(archive,'demo.zip'),/校验/);
   }
 }
 a.throws(()=>io.unpack(zip([['a/07.txt',source],['b/(Tracker).json',source]]),'a.zip'),/多份/);
 a.throws(()=>io.unpack(zip([['worldbook.json',source]]),'a.zip'),/没有 07/);
 a.equal(await m.pick({openFilePicker:async()=>({cancelled:true})}),null);
 const name=await m.exportFile(doc);
 a.equal(files.get(name),Buffer.from(source).toString('base64'));
 a.equal((await m.pick({openFilePicker:async()=>({files:[{path:name}]})})).text,source);
 const id=await m.identity('one'),other=await m.identity('two');
 const before=await m.save(id,"",next);
 a.equal(m.load(other).current,null);a.equal(project(),null);
 await a.rejects(m.save(id,"",null),/别处/);
 card='beta';
 a.equal(m.load(await m.identity('one')).current,null);
 await a.rejects(m.save(id,before.revision,null),/切换/);
 group='g';await a.rejects(m.identity('one'),/单人/);group=null;card='alpha';
 const sent=await m.save(id,before.revision,{...next,inject:true});
 const result=project(), turns=result.preparedHistory;
 a.deepEqual(result,estimate({eventPayload:payload}));
 a.equal(turns.length,3);a.equal(turns[2].content,'hi');
 a.match(turns[1].content,/搭船/);a.match(turns[1].content,/晚班/);
 a.match(turns[0].content,/见本轮“当前状态”.*\{\{去向\}\} \{\{user\}\} \{unknown\}/);
 a.equal(payload.preparedHistory.length,2);
 for(const over of [{chatId:'two'},{preparedHistory:turns},{stage:'before_prepare_history'},
    {functionType:'SUMMARY'},{promptFunctionType:'VOICE'},{metadata:{...payload.metadata,isSubTask:true}},
    {metadata:{...payload.metadata,activePrompt:{type:'character_card',id:'beta'}}},
    {metadata:{...payload.metadata,activePrompt:{type:'character_group',id:'alpha'}}},
    {preparedHistory:[{kind:'TOOL_RESULT',content:'x'}]}])a.equal(project(over),null);
 const undo=await m.save(id,sent.revision,sent.backup,true);
 a.equal(project(),null);a.equal(undo.backup,null);
 await m.save(id,undo.revision,null);a.equal(state.size,0);
 console.log('PASS: 07 types, import, edit, checkpoint, ZIP codec, preferences, isolation, undo, transient context.');
 const harness={ui,click,files,state,m,io,od,project,payload,api,flow,round,trail,pace,setCard:value=>{card=value}};
 await require('./tests/turns.cjs')(harness);
 await require('./tests/rollback.cjs')(harness);
 await require('./tests/pacing.cjs')(harness);
 await require('./tests/stage.cjs')(harness);
 await require('./tests/split.cjs')(harness);
 if(process.env.TRACKER_PLAYTEST)await require(process.env.TRACKER_PLAYTEST)(harness);
}
tests().catch(e=>{console.error(e);process.exitCode=1});
