"use strict";
function Screen(ctx) {
    const value = ctx.useState("snapshotText", "")[0];
    return ctx.UI.AlertDialog({
        title: "本轮状态 · 只读",
        text: ctx.UI.LazyColumn({
            spacing: 8, modifier:ctx.Modifier.heightIn({max:420}).toJSON()
        }, [ctx.UI.Text({text:String(value || "未读到本轮状态"),style:"bodyMedium"})]),
        confirmText:"关闭", closeOnConfirm:true, closeOnDismiss:true
    });
}
exports.default = Screen;
