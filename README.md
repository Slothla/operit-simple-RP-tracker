# Simple RP Tracker for Operit

在 [Operit](https://github.com/AAswordman/Operit) 里玩 RP，平时看故事，想查进度时长按消息。

**0.2.0 测试版 · 面向 Operit 一代标准文字聊天**

[下载插件 .toolpkg](https://raw.githubusercontent.com/Slothla/operit-simple-RP-tracker/main/dist/simple-RP-tracker-0.2.0.toolpkg) · [《末班船》角色卡](https://raw.githubusercontent.com/Slothla/operit-simple-RP-tracker/main/examples/ferry.json) · [配套 07](https://raw.githubusercontent.com/Slothla/operit-simple-RP-tracker/main/examples/07_State_Tracker.json) · [旧版 0.1.2](https://raw.githubusercontent.com/Slothla/operit-simple-RP-tracker/main/dist/simple-RP-tracker-0.1.2.toolpkg)

世界书里可以写“码头有个寄存柜，林禾值夜班”。Tracker 记的是“你刚把蓝伞寄在这里，后来又取走了”。

| 长按消息，选「查看本轮状态 · 07」 | 记录了什么 | 谁负责更新 |
| --- | --- | --- |
| 打开后看到的本轮状态 | 这条 AI 回复结尾的内部快照。回看旧消息能看到当时的记录 | 写故事的模型 |
| 再点「本局 07」 | 当前角色在这局聊天里的最新进度。长按旧消息也不会回滚 | 这一版由玩家手动更新 |

两种记录可以单独使用，互相不会覆盖。**0.2.0 没有自动结算。** 角色说“收到了”时，插件不会自动勾选行李，也不会按回合推进计数、掷骰或改写隐藏字段。

## 在手机上试一局

1. 在插件管理里导入并启用上面的 `.toolpkg`。旧版请按同一插件升级。仓库 ZIP 不能直接安装。
2. 将《末班船》的 `ferry.json` 按酒馆卡导入角色库，给新的单人文字聊天指定这张卡。下载时若浏览器打开了文字预览，请长按链接保存文件。
3. 发一句“我把蓝伞寄在这里”。预期正文后只留一个 ◇。长按 AI 回复，选「查看本轮状态 · 07」。如果模型按开场格式回复，清单里会有蓝伞。
4. 点「本局 07 → 导入 07 → 选择文件」，选 `07_State_Tracker.json`，预览后点「绑定到本局 RP」。也可粘贴完整的 07 文本。
5. 点「修改 行李签」，勾选蓝伞并保存。关闭再打开，蓝伞应该还在。另开一局，不会带过去。
6. 如果希望模型参考你填的值，点「管理 07 → 设置随聊天发送」，看完提示再确认。默认只保存在本机。**开启后会发送隐藏字段的值。** 模型收到的值会一直沿用到你下次修改，请及时更新。

如果只想查看内部快照，做到第 3 步就可以了。无需额外安装制卡 Skill。陪伴聊天无需绑定 07。

## 从 SlothTale 带过来

| 手头的文件 | 在「导入 07」里怎么选 |
| --- | --- |
| 07 TXT 或 JSON | 直接选择原文件，或粘贴包含 `ourdreamTracker: 1` 的完整定义 |
| 角色 ZIP | 直接选 ZIP，支持子目录。插件只解压一份文件名含独立 `07` 或 `Tracker` 的 TXT / JSON。多份时请单独选一份 |
| 酒馆 JSON | 选含 SlothTale 扩展的原始 JSON。识别 `data.extensions.mizuki_smallpack_v06.tracker.definition` 和 `data.extensions.mizuki_od_v08.tracker`，两份有冲突时停止导入 |

这里导入的是追踪器。角色本体仍从 Operit 角色库导入。手里有带 07 的酒馆 JSON 时，可以先用它导入角色，再在插件中选择**同一个原文件**。经过其他应用转存的卡可能丢掉扩展。普通世界书、正则、脚本和 PNG 不会转换为 07。

- 支持文本、单选、多选、数值条、计数、布尔、时间。按定义计算初始值。手动修改后重算模板和阈值，不推进回合。
- 作者开启 `userEditable` 后，才能修改明确标为 `visible: true` 的非派生字段。其余字段只读，默认隐藏的字段可点「查看隐藏字段」。停用的 07 导入后保持暂停。
- 「替换」重置初始值。「追加」只加入新键，保留原来的值、顶层规则和权限。可撤销上一次修改，撤销后发送开关关闭。「解除绑定」会删除本局的记录和备份，无法撤销。
- 支持 UTF-8 和带 BOM 的 UTF-16。文件上限 6 MiB，单份 07 上限 256 KiB，最多 128 个字段。ZIP 最多 512 项，支持普通存储和 Deflate。选不了整个包时可以单独打开 07。

## 带回 SlothTale

在「管理 07」里有两种导出方式。保存后会显示文件路径，通常在下载目录下的 `Operit/plugins/com.slothla.rp_tracker_probe/`。导入 [SlothTale](https://github.com/Slothla/slothtale) 时按 07 文件使用。

- **导出 07 定义** 保留原初值。直接导入单份文件或从 ZIP 读取且未追加时，保留原来的文件内容和编码。从酒馆 JSON 取出的定义、追加后的定义按 JSON 输出。
- **把当前值另存为新开局** 将当前值写入一份新 07 的初始值，包含隐藏项。它会改变后续重置的起点。导出前会重新计算并核对，无法还原时会提示。聊天、历史快照和撤销记录不会跟过去。

## 给自己的 RP 卡加内部快照

在文字聊天补充里约定哪些事情会改变状态、何时保持原值。让模型先写正文，空一行，在末尾写一个完整的状态块。下面是寄存物品后的例子，实际回复不要带代码围栏。

```xml
<slothstate>
{"轮次":1,"寄存":["蓝伞"]}
</slothstate>
```

也可以用 [Operit Character Builder](https://github.com/Slothla/operit-character-builder) 制卡时明确要求适配 Simple RP Tracker。隐藏只影响兼容的聊天显示。停用插件、编辑、复制、导出、朗读或流式输出时可能看到原文。模型可能漏写或记错，历史裁剪后也可能失去上下文。

## 数据和兼容范围

- 在选中消息上查看内部快照。打开「本局 07」后，通过 Operit 查询聊天信息，按聊天 ID 和角色 ID 保存到应用本地存储。只支持已绑定角色的单人聊天。Operit 可能按名称查角色，建议同名副本加不同后缀。
- 插件不会主动调用模型或联网。打开发送后，插件在普通聊天请求及其用量估算中加入当前字段值，不会把状态作为一条聊天消息写回。仅使用可信的卡和定义。不要在字段里保存秘密。
- 07 的绑定范围不会改变 Operit 的跨对话记忆开关。需要独立剧情时，请另行检查宿主的记忆设置。换分支、重生成、删除消息都不会自动回滚 07。删除聊天前，建议先解除绑定。
- 已用 Operit 1.12.2 的注册和界面脚本做离线测试。Android 系统文件选择、权限、存储、实际模型请求和不同聊天样式仍需真机验证。

## 来源与开发

追踪剧情状态的思路借鉴了 OurDream 的 Tracker。项目由社区维护，与 OurDream 官方无隶属关系。07 的校验和计算复用 [SlothTale 的追踪器引擎](https://github.com/Slothla/slothtale/blob/fca84b350d20bbca3adc19e8b28b2ec7787ba707/src/app/02506_tracker_engine.js)，保留 [MIT 许可](lib/SlothTale-LICENSE.txt)。

在仓库目录运行 `node check.cjs` 做离线测试，运行 `python3 build.py` 生成安装包。需要 Node.js 18 或以上和 Python 3，均只用标准库。插件入口和界面在 [viewer](viewer/)，07 解析与本地存储在 [lib](lib/)。
