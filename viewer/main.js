"use strict";
// This renderer only changes the presentation of this one custom tag.
function renderState() {
    return {handled: true, text: "◇"};
}
function inspectState(event) {
    // Keep callbacks self-contained for hosts that serialize the function alone.
    const p = (event && event.eventPayload) || {};
    const raw = String((p.message && p.message.sender !== "user" && p.message.content) || "").replace(/\r\n?/g,"\n");
    const result = function(text){ return {dialog:{state:{snapshotText:text}}}; };
    const lines = raw.split("\n");
    let fence = "", outside = [], start = -1, end = -1, bad = false;
    for (let i=0; i<lines.length; i++) {
        const line = lines[i], code = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
        if (fence) {
            if (code && code[1][0] === fence[0] && code[1].length >= fence.length && !code[2].trim()) fence="";
            continue;
        }
        if (code) { fence=code[1]; continue; }
        outside.push(line);
        if (line.trimEnd() === "<slothstate>") {
            if (start >= 0) bad=true;
            start=i;
        } else if (line.trimEnd() === "</slothstate>") {
            if (end >= 0) bad=true;
            end=i;
        } else if (/<\/?slothstate\b/i.test(line)) bad=true;
    }
    let body;
    if (bad || start >= 0 || end >= 0) {
        if (bad || start < 0 || end <= start || lines.slice(end+1).join("").trim() ||
            lines.slice(start+1,end).some(function(s){return /^ {0,3}(`{3,}|~{3,})/.test(s);})) {
            return result("状态块位置不对、重复或未写完。请检查这条回复的末尾。");
        }
        body = lines.slice(start+1,end).join("\n").trim();
        if (!body) return result("这一轮的状态块为空。");
    } else {
        const legacy = outside.join("\n").match(/<!--\s*(?:SOLA_STATE|SOLA_CATCH|CAPSULE)\s*\|[^<>]*?-->/g);
        body = legacy ? legacy.join("\n") : "这条消息未携带状态。";
    }
    if (body.length > 6000) return result("记录过长，仅展示前 6000 个字符。\n"+body.slice(0,6000));
    const parts = body.match(/<!--\s*SOLA_STATE\|([^<>]*?)-->/);
    let list = "";
    if (parts) {
        const catchFlag = body.match(/<!--\s*SOLA_CATCH\s*\|\s*([YN])\s*-->/);
        list = (catchFlag ? "CATCH  " + catchFlag[1] + "\n" : "") + parts[1].trim().split("|").join("\n");
    } else if (body[0] === "{") {
        try {
            const obj = JSON.parse(body);
            list = Object.keys(obj).map(function(k){
                const v = obj[k];
                return k + "  " + (typeof v === "object" ? JSON.stringify(v) : String(v));
            }).join("\n");
        } catch (e) { list = "无法解析，下面是原文。"; }
    }
    return result((list ? list + "\n\n原始记录\n" : "") + body);
}
// Self-contained: Operit may dispatch the serialized hook without its module.
// Only project a player-enabled snapshot. Never write, settle a round or send a request.
function project07(event,override,checkOnly=false) {
    try {
        const p=event?.eventPayload, a=p?.metadata?.activePrompt;
        if (!p || (p.stage||event.eventName)!=="before_send_to_model" ||
            p.functionType!=="CHAT" || p.promptFunctionType!=="CHAT" || p.metadata?.isSubTask!==false ||
            !p.chatId || !a?.id || a.type!=="character_card" || !Array.isArray(p.preparedHistory)) return null;
        const prefs=Java.getApplicationContext().getSharedPreferences("slothla_rp_tracker_02",0);
        const raw=prefs.getString("prompt:"+JSON.stringify([p.chatId,a.id]),"");
        if(!raw)return null;
        if(override===false)return null;
        const {text,labels,held}=override||JSON.parse(String(raw));
        if(held&&!checkOnly)return null;
        if(!Array.isArray(labels))return null;
        // A fully omitted projection must still settle during real sends.
        if(!text)return checkOnly&&labels.length===0?{silent:true}:null;
        const marker="[Simple RP Tracker / 07]\n";
        const turns=p.preparedHistory.slice();
        if(turns.some(t=>t.kind==="SYSTEM"&&t.content?.startsWith(marker)))return null;
        const tail=turns[turns.length-1];
        if(tail && (tail.kind==="TOOL_CALL"||tail.kind==="TOOL_RESULT"))return null;
        for(let i=0;i<turns.length;i++){
            const t=turns[i];
            if(t.kind!=="SYSTEM" || typeof t.content!=="string")continue;
            const content=t.content.replace(/\{([^{}\r\n]+)\}/g,(whole,label,at,s)=>
                s[at-1]!=="{" && s[at+whole.length]!=="}" && labels.includes(label)
                ? "["+label+"：见本轮“当前状态”]" : whole);
            if(content!==t.content)turns[i]={...t,content};
        }
        const lastUser=tail?.kind==="USER" && (tail.content===p.rawInput||tail.content===p.processedInput);
        turns.splice(turns.length-(lastUser?1:0),0,{kind:"SYSTEM",content:marker+text});
        return {preparedHistory:turns};
    }catch(e){return null}
}
// Only the real send hook may request a proposal. Cost estimates remain read-only.
async function prepare07(event) {
    const snapshot=project07(event,null,true);
    if(!snapshot)return null;
    try {
        const p=event.eventPayload, id={chatId:p.chatId,cardId:p.metadata.activePrompt.id};
        const block=await Flow07.prepare(id,p);
        return project07(event,block);
    }catch{return null}
}
async function persisted07(event) {
    const p=event?.eventPayload;
    if(p?.sender!=="ai"||!(p.completedAt>0))return null;
    try{await Flow07.signal("message",p)}catch{}
    return null;
}
async function runtime07(event) {
    const p=event?.eventPayload;
    if(p?.slot!=="main"||!["completed","error"].includes(p.state))return null;
    try{await Flow07.signal("runtime",p)}catch{}
    return null;
}
function registerToolPkg() {
    ToolPkg.registerXmlRenderPlugin({id:"sloth_snapshot",tag:"slothstate",function:renderState});
    ToolPkg.registerChatMessageMenuItem({
        id:"sloth_inspect",title:{zh:"查看本轮状态 · 07",en:"RP snapshot · 07"},order:44,
        senders:["ai","user"],function:inspectState,
        dialog:{screen:"ui/snapshot.ui.js",title:{zh:"本轮状态",en:"RP snapshot"}}
    });
    ToolPkg.registerPromptFinalizeHook({id:"sloth_manual_07",function:prepare07});
    ToolPkg.registerPromptEstimateFinalizeHook({id:"sloth_manual_07_estimate",function:project07});
    ToolPkg.registerChatMessageHook({id:"sloth_receipt_07",function:persisted07});
    ToolPkg.registerChatRuntimeHook({id:"sloth_complete_07",function:runtime07});
    return true;
}
exports.registerToolPkg = registerToolPkg;
exports.inspectState = inspectState;
exports.renderState = renderState;
exports.project07 = project07;
exports.prepare07 = prepare07;
exports.persisted07 = persisted07;
exports.runtime07 = runtime07;
