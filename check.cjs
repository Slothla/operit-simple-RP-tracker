const fs=require('node:fs'), a=require('node:assert/strict');
process.chdir(__dirname);
const api={registerXmlRenderPlugin(v){this.xml=v},registerChatMessageMenuItem(v){this.menu=v}};
const probe=Function('ToolPkg','exports',fs.readFileSync('viewer/main.js','utf8')+'\nreturn exports')(api,{});
probe.registerToolPkg();
const ui=require('./viewer/ui/snapshot.ui.js').default;
const independent=fn=>Function('return ('+String(fn)+')')();
const click=independent(api.menu.function), render=independent(api.xml.function);
const peek=content=>click({eventPayload:{message:{content}}}).dialog.state.snapshotText;
const opening=file=>{
 const d=require('./'+file+'.json').data;
 a.equal(d.first_mes,d.extensions.operit.character_card.openingStatement);
 return d.first_mes;
};
a.equal(api.xml.tag,'slothstate');
a.deepEqual(api.menu.senders,['ai']);
for(const k of ['examples/ferry']){
 const msg=opening(k), xmlContent=msg.slice(msg.indexOf('<slothstate>'));
 a.deepEqual(render({eventPayload:{xmlContent,tagName:'slothstate'}}),{handled:true,text:'◇'});
 const txt=peek(msg);
 a.ok(txt.includes('轮次'));
 a.ok(!txt.includes(msg.slice(0,10)));
 a.equal(peek(msg.replaceAll('\n','\r\n')),txt);
 const view=ui({useState:k=>[txt],UI:{AlertDialog:x=>x,Text:x=>x,LazyColumn:(_,b)=>b},Modifier:{heightIn:()=>({toJSON:()=>({})})}});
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
