"use strict";
// This renderer only changes the presentation of this one custom tag.
function renderState() {
    return {handled: true, text: "◇"};
}
function inspectState(event) {
    // Keep callbacks self-contained for hosts that serialize the function alone.
    const p = (event && event.eventPayload) || {};
    const raw = String((p.message && p.message.content) || "").replace(/\r\n?/g,"\n");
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
function registerToolPkg() {
    ToolPkg.registerXmlRenderPlugin({id:"sloth_snapshot",tag:"slothstate",function:renderState});
    ToolPkg.registerChatMessageMenuItem({
        id:"sloth_inspect",title:{zh:"查看本轮状态",en:"RP snapshot"},order:44,
        senders:["ai"],function:inspectState,
        dialog:{screen:"ui/snapshot.ui.js",title:{zh:"本轮状态",en:"RP snapshot"}}
    });
    return true;
}
exports.registerToolPkg = registerToolPkg;
exports.inspectState = inspectState;
exports.renderState = renderState;
