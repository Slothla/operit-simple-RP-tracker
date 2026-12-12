# Simple RP Tracker for Operit

在 [Operit](https://github.com/AAswordman/Operit) 里玩 RP，平时看故事，想查进度时长按那一轮回复。

**0.1.2 · 只读测试版**　[下载插件 .toolpkg](https://raw.githubusercontent.com/Slothla/operit-simple-RP-tracker/main/dist/simple-RP-tracker-0.1.2.toolpkg) · [下载《末班船》示例卡 .json](https://raw.githubusercontent.com/Slothla/operit-simple-RP-tracker/main/examples/ferry.json)

世界书里可以写“码头有个寄存柜，林禾值夜班”。Tracker 记的是“你刚把蓝伞寄在这里，后来又取走了”。这类会随剧情变化的小事，几个字段就够了。

## 在手机上试试看

1. 在 Operit 的插件管理里导入并启用上面的 `.toolpkg`。之前装过 Sloth RP Probe 的用户请按同一插件升级。仓库 ZIP 不能直接作为插件安装。
2. 将示例卡 JSON 按酒馆卡导入角色库，开始一段新的标准文字聊天。玩这张卡无需加载制卡 Skill。如果浏览器打开了文字预览，长按上方链接下载，或在[样卡页面](examples/ferry.json)选择 Download raw file。
3. 先说“我把蓝伞寄存在这里”，再问“最晚几点能取？”，最后说“我来取回蓝伞”。每次只发一句。
4. 预期正文后只留一个 ◇。长按第三轮 AI 回复，选「查看本轮状态」，寄存清单应该是空的。回看第一轮，应当还能看到蓝伞。

## 给自己的 RP 卡加记录

在文字聊天补充里约定哪些事情会改变状态、何时保持原值。让模型先写正文，空一行，在回复末尾只写一个完整的状态块。下面是寄存一件物品后的例子，实际回复不要带代码围栏。

```xml
<slothstate>
{"轮次":1,"寄存":["蓝伞"]}
</slothstate>
```

也可以用 [Operit Character Builder](https://github.com/Slothla/operit-character-builder) 制卡时明确要求适配 Simple RP Tracker。陪伴卡无需添加这个记录。

## 当前能做什么

- 角色模型负责写状态，插件负责把标签显示为小标记，长按时读取选中消息里的记录。菜单可能出现在其他 AI 消息上，未携带状态时会给出提示。
- 不在后台读写聊天，不发网络请求。没有独立存档、自动纠错或外部 07 结算。模型可能漏写或记错，历史裁剪后也可能失去上下文。
- 隐藏只影响兼容的聊天显示。停用插件、编辑、复制、导出或朗读时可能露出原文。请勿写入私密资料。
- 以 Operit 一代标准文字聊天为测试目标。已做离线回调测试，Android 真机显示、流式输出和不同聊天样式仍待验证。

## 设计来源

剧情状态追踪的设计思路借鉴了 OurDream 的 Tracker。这个社区项目为 Operit 实现了标签显示和逐条查看功能，与 OurDream 官方无隶属关系。

## 本地测试和打包

在项目目录运行 `node check.cjs` 测试查看器，再运行 `python3 build.py` 生成安装包。需要 Node.js 18 或以上和 Python 3，均只用标准库。源码在 [viewer](viewer/)。
