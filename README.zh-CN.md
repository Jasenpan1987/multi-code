# Multi-Code

> [English](./README.md)

一个桌面应用,用单一界面管理多个终端型编码 agent 会话。支持两种后端:**Claude Code** 和 **OpenCode**,而且可以混着用。每个 agent 会话在侧边栏里占一行,保留完整的终端能力和通知。

**零残留:** Multi-Code 直接 spawn 真实的 `claude` / `opencode` CLI,从不往它们的配置或 session 目录里写东西。卸载这个 app 不会在 `~/.claude/`、`~/.config/opencode/` 或你的项目里留下任何痕迹,它只在自己的数据目录里存几个小文件(见[数据持久化](#数据持久化))。

## 为什么做这个

当你同时跑多个编码 agent 会话(不同项目),会遇到 context 串扰和漏看回复的问题。Multi-Code 给每个会话独立的终端视图,并提供统一的通知管理,不管这个会话是 Claude Code 还是 OpenCode。人离开屏幕的时候,还有一个**小秘书**把每个会话做了什么、在问什么念给你听,你用大白话回答它就行(见[语音小秘书](#语音小秘书-1))。

## 功能

### 核心
- **多后端** — 每个实例跑 **Claude Code** 或 **OpenCode**。创建实例时选后端,可以任意混用,甚至同一个项目目录里两个都开
- **实例管理** — 按项目目录 spawn / restart / remove agent 会话
- **新建项目或 clone** — **+ New** 对话框有两种模式。**Open folder** 是一个小的文件夹浏览器:它打开在你上次选项目的那个文件夹里(第一次是主目录),打字就能筛选这个文件夹(几个词顺序随便;都对不上时按字母顺序找),大部分文件夹共有的前缀显示成灰色,点一下或按 `Enter` 就直接开 session。`→` 或 `Tab` 进文件夹,`←` 回上一层,输入路径(`~/code/x`)直接跳过去;选到已经有 session 在跑的文件夹,会先问你 **Go to it** 还是 **Start another**。**Browse…** 还是打开 macOS 的选文件夹窗口,要开新项目就用里面的 **New Folder** 按钮建一个(Multi-Code 不往里放任何东西)。**Clone from Git** 填一个 Git 链接(https、`git@…` 的 SSH 链接或 GitHub 网页地址)、一个父文件夹和可选的文件夹名(不填就用 repo 名,和 `git clone` 一样),在对话框里显示 git 的进度和 Cancel 按钮,clone 完就在里面开 session。git 用你登录 shell 的环境跑,所以你的 SSH 密钥和 git 设置都照常生效;它从不等你输入:登录不了就直接失败,显示 git 自己的话。已经存在的文件夹绝不会被写入(**Open it** 会直接在里面开 session),取消、失败或退出 app 时只删这次 clone 自己建的文件夹
- **完整终端能力** — 用 node-pty 接真 PTY,xterm.js 渲染。不做 chat 抽象,不解析消息
- **会话通知** — 知道 agent 什么时候做完、什么时候在等你(Claude 通过 Multi-Code 启动时传给它的 hooks 自己上报;OpenCode 2 通过它自己后台服务的事件流上报),播放声音、让联系人头像抖动,并记到联系人的红色未读数和 macOS Dock 图标上
- **Context 用量一眼可见** — 每一行联系人都显示这个会话的 context 窗口用了百分之多少(不到 10% 时保留一位小数,跟 Claude Code 自己的状态栏一样),用量一半以内是绿色,再往上渐变成黄色、红色。鼠标悬停能看到精确 token 数、模型和统计时间。窗口大小确定不了的时候只显示 token 数,不瞎猜百分比。已停止的会话也显示最后一次的用量
- **跟得上 `/clear`、`/new` 和 `/compact`** — 运行中的 CLI 切到另一个 session 时(`/clear`、`/new`,OpenCode 还包括 `/sessions` 和它的标签页),Multi-Code 会跟过去,context 用量、通知和手机上看到的都是当前那个 session。OpenCode 在 `/new` 之后停在首页时,这一行不显示数字。压缩之后,Claude Code 显示它自己记录的压缩后的数字,OpenCode 等下一次回复再显示,不会继续显示压缩前的数字
- **OpenCode 自己的标签页** — OpenCode 2 的标签栏在 Multi-Code 里照常显示,跟在终端里一样,按你自己的 `cli.json` 设置。用鼠标点标签切换:在 Multi-Code 的终端里 `Ctrl+Tab` 传不到 OpenCode。OpenCode 按项目目录保存标签,所以同一个项目上的两个 OpenCode 联系人会看到彼此的 session;在一个联系人里点开另一个的标签,两个终端就显示同一个 session,两边都会为它提醒
- **持久化** — 实例列表(含每个实例的后端)存盘,重启后恢复。Multi-Code 停下时还开着的 session,下次打开会自己重新启动,Claude Code 和 OpenCode 都一样
- **退出一次就好,只在必要时问** — 只有 session 真的在跑一轮时退出才会问你(鼠标移过、切换窗口都不算),而且问题作为一张 sheet 挂在 Multi-Code 窗口上,窗口在哪个屏幕它就在哪儿。再按一次 Cmd+Q 会把它带到前面。窗口的红叉只关窗口,和 Mac 上其他 app 一样;点 Dock 图标就回来,和走之前一样,每个终端都还在(OpenCode 的滚动也照常)
- **按项目分组** — 侧边栏把 session 按项目文件夹分组。每个项目的标题条有自己的颜色(拖动排序也不变),标题下面的行左边有一条同色的细条;鼠标放到标题上会弹出项目名和它的路径。点项目标题可以折起来;折起后标题上显示里面有几个 session、未读总数,有 session 在干活时还有一个小圆点。只有一个 session 的项目也有自己的标题。很多文件夹开头都一样时(比如 `acme-corp-admin-…`),先缩掉大家共有的开头,所以标题还是分得清。项目里运行中的 session 排在前面,停着的收在它们下面的 **▸ N stopped** 里,像手风琴一样原地展开、收起;一个都没在跑的项目放在最下面的 **Stopped projects** 里。开在 git worktree 里的 session(Claude Code 的 `--worktree`,或者 `git worktree add`)归到它的仓库那个项目下,行尾写着 `⑂ <worktree>`。没改过名的 session 显示它的第一句话。鼠标移到标题上会出现 **+**,不用开对话框就能在这个项目里再开一个 session;右键标题可以折起其他项目,或者用 VS Code 打开。标题和行都能拖动排序:拖着的那一项变成一个虚线空位,跟着鼠标走,其他的会让开,松手前就看得到会落在哪里;按 `Esc` 放回原处。顺序和折叠状态重启后都还在
- **改名、复制、删除** — 右键联系人,可以改它在列表里显示的名字(留空就回到文件夹名),可以复制它,也可以删掉它。**Duplicate…** 会问你要哪一种:**Fork this session** 新建一个联系人,对话从当前这个会话复制过来(Claude Code 用它自己的 `--fork-session`;OpenCode 用它后台服务的 fork);**New session** 开一个全新的会话;**New session with OpenCode**(或 **with Claude Code**)用另一个工具打开同一个项目。原来的会话不受影响。删除会先弹框确认,默认选中 Cancel,按 Enter 不会误删。每个联系人记住并恢复自己的会话
- **给自己留言** — 右键联系人 → **Leave a note…**,或者点页面顶上的 **Note ✎**,写下接下来在这里要做什么("明天继续做退款流程")。留言会一直挂在这个联系人上,直到你点 **Got it**:名字后面有个上标的 `*`,终端上方有一条显示留言和写下的时间,侧边栏顶上的 **N notes** 可以挨个跳过去。每次打开 Multi-Code,顶上会弹一条,列出你留过言的会话。留言只给你自己看,不会发给 agent,也不会发到手机
- **`Cmd+1`…`Cmd+9` 切换** — 按住 `Cmd`,列表里看得见的前九个 session 行会显示数字(折起来的跳过);按 `Cmd` 加数字就切到那个联系人,光标直接进它的终端
- **`Option+Shift+↓` 跳到下一个未读** — `Option+Shift+↓` 切到下一个有未读提醒的联系人,从当前这个往下找,到底再从最上面找;`Option+Shift+↑` 往上找。和 Slack、Discord 用的键一样。跟 `Cmd+1`…`Cmd+9` 一样,光标直接进它的终端,离开的那个会话红点不变。在消息编辑框里,这两个键还是原来的选中文字功能
- **`Cmd+F` 找会话** — 按 `Cmd+F`,或点列表上方的 "Find a session",会打开一个搜索框。还没打字时,先列出等你处理的会话,再列出最近用过的。所以按 `Cmd+F` 再回车,有等你的就去那个,没有就回到你刚才在的那个。输入名字、项目、worktree、留言或第一条消息的一部分,就能找到会话;也可以输入你或 agent 在里面说过的话(只搜提问和回复,不搜工具输出),结果列在 "Said in a session" 下面。回车就跳过去,挡着它的折叠会自动展开。按说过的话找到的,Claude Code 经典模式的终端会滚到那一行,并标亮一会儿;其他情况在终端上方显示一条引用。只搜列表里的会话,为搜索读到的内容不会写到硬盘上
- **停在结论上** — 一轮结束时,终端从结论的第一行开始显示(结论就是 agent 最后一次调用工具之后说的话)。你从那里开始读,想看过程就自己往上滑。结束时没显示的会话,等你下次切过去时再跳;你正往上翻着看的不动;结论已经整个在屏幕上的也不动。Claude Code 需要用经典模式(`~/.claude/settings.json` 里 `"tui": "default"`);全屏模式自己管滚动,Multi-Code 不动它。OpenCode 用它自己的"上一条消息"命令来跳,按的是 Multi-Code 只在自己启动的 OpenCode 终端里绑的两个键(Cmd+Ctrl+Option+Shift+F11/F12,键盘在那里按不出来)。终端保留 5000 行滚动记录
- **长粘贴完整显示** — 往 agent 自己的输入框里粘贴一段它会折叠的文字(语音输入工具贴进来的也算),会改成打字写进去,所以全部显示、还能改,不会折成 `[Pasted text #N]` 或 `[Pasted ~N lines]`。Claude Code 超过 3 行或 800 个字符就折叠,OpenCode 是 3 行以上或超过 150 个字符。起了名字的会话也一样。短的粘贴,以及贴进问题框或菜单的,和以前一样
- **复制时不带屏幕折行** — Claude Code 的经典界面会自己在窗口边上把长行切开,所以直接复制会在每个折行的地方多出一个换行。从 Claude 终端复制时,Multi-Code 会把这些行接回去:从中间切开的路径、网址、单词接成完整的,在词与词之间折开的句子补回空格,真正的换行(空行、列表项、没有折行的代码)保留。Claude Code 的全屏界面和 OpenCode 自己处理复制,Multi-Code 不动它们
- **点字移光标** — 在 Claude Code 的输入框里点一个字,光标就到那里,跨行、点中文都行。OpenCode 自己就支持
- **消息编辑框** — `Cmd+L` 在终端上唤起一个编辑框:多行输入、鼠标编辑、`Enter` 发送 / `Shift+Enter` 换行,还能粘贴图片(带缩略图预览)一起发出去。两种后端都能用。长消息和长粘贴一样打字写进去,agent 收到的是全文,不是 `[Pasted text #N]`
- **从 Finder 拖文件进来** — 从 Finder 把文件拖到窗口任意位置,就会复制进当前选中联系人的项目,不用再打开 VS Code。项目第一次拖文件时,会让你选它的默认文件夹(可以在项目外面);以后每次都会弹框问 "Put 2 files in multi-code?",并显示目标文件夹:**Put here**(`Enter`)放进去,**Somewhere else…** 只这一次放到别处,**Change default path…** 改默认文件夹。文件是复制,不会移动,也不会覆盖(重名就像 Finder 一样叫 `report 2.docx`),复制完有一条短消息列出每个文件放到了哪里。不会往会话里输入任何东西。一次只收文件,最多 10 个、总共 1 GB;超过限制或者里面有文件夹,就一个都不复制,消息会让你改用 Finder。每个项目记住自己的默认文件夹
- **左右对照 diff** — 在 Git section 里打开任意变更文件的 diff 窗口,可以拖动、可以缩放。选中几行点 **Ask agent**,就会把 `@path:start-end` 引用塞进编辑框
- **三栏布局** — 联系人列表 | 终端 | 工具箱,终端和工具箱之间有可拖拽分栏。联系人列表的右边缘也能拖,调宽调窄(180 到 480 px,默认 240),宽度重启后还在

### 工具箱(每实例独立的工具面板)
- **Git section** — 当前 branch、文件计数(new / modified / staged)、远端 ahead/behind,以及文件列表。每一行有 **View**(左右对照 diff)、**Go To**(在 VS Code 里打开),Markdown 文件还有 **MD**(预览)。改名的文件按改名显示。展开时每 5 秒轮询
- **Quick Actions** — 一键操作按钮:
  - **Go to Code Base** — 在 VS Code 里打开项目
  - **Show Cost / Clear / Compact** — 自动往终端敲 `/cost`、`/clear`、`/compact`(OpenCode 没有内联的 cost 命令,Show Cost 对它禁用;用量在它的 `/stats` 页面里)
  - **Resume Elsewhere** — 复制该后端的续接命令到剪贴板,方便交接给独立终端(`claude --resume <id>` 或 `opencode -s <id>`)
  - **Rename Session** — 给当前会话起个名字,走各后端自己的 `/rename`
- **Terminal section** — 嵌入式真实 shell(用你的默认 `$SHELL`),在项目目录下运行。后台保活,折叠或切实例都不杀进程
- **View section** — 在工具箱里直接看文件:粘贴任意文本文件的路径。Markdown 会渲染,支持 GitHub 风格 Markdown、数学公式(KaTeX)、Mermaid 图、本地和远程图片;代码、JSON、SQL 等其他文本按原样显示。点终端输出里的 `.md` 路径,或点 Git section 里某个变更 `.md` 旁边的 MD 标签,也会在这里打开
- **Phone section** — 打开手机互联,看还缺什么(Tailscale、HTTPS、Push)以及怎么补,配对手机,给每台已配对的手机发测试通知或吊销它(见下面的[手机互联](#手机互联))
- **Secretary section** — 小秘书模式开关和语音服务器设置(见下面的[语音小秘书](#语音小秘书-1))

### 手机互联
- **主屏幕上的手机 App** — 电脑端通过 HTTPS 把一个网页 App 发给你的 iPhone,加到主屏幕后打开起来跟 App 一样,有自己的图标。不用去 App Store 装
- **所有会话一眼看完** — 一个列表按状态分组:Needs you、Working、Finished、Idle。每一行写着确认框在问什么、agent 正在用哪个工具、结论的第一句,或者它最后说的一句话。每一行还标着它属于哪个项目,颜色和电脑侧边栏上这个项目的一样(worktree 里的会话显示主项目,后面带 ⑂),以及上下文窗口用了多少,和侧边栏显示的一样
- **像聊天一样看会话** — 你发的消息是气泡,agent 的文字按 Markdown 渲染。做完的一轮,工具调用折成一行("12 tools · 6 read · 3 edited · 2 commands"),点开是每个工具一行。结论一直显示,打开一个刚做完的会话会直接落在结论开头
- **回复、作答、叫停** — 打字回复,只有点 Send 才发送,中文输入法的回车不会误发。每种确认框都能在手机上完整作答:权限确认用 CLI 自己的选项,选 No 时可以附上理由;问题框的每一道题都能答,多选也行;计划可以批准,也可以告诉 Claude 要改什么。正在跑的一轮可以叫停,效果跟在电脑前按 Esc 一样
- **手机上也能发斜杠命令** — `/compact`、`/model` 等命令像普通消息一样发出去,命令和 CLI 的回复显示成一行灰字("/token · Unknown command: /token")。发 `/new` 或 `/clear` 之后,对话会换成新会话,从头开始
- **一边看过,两边都算看过** — 在手机上打开一个会话,电脑上它的小红点就会消失(手机正看着的会话也不会亮红点);在电脑上看过,手机上它就不再是 Finished
- **没网也能打开** — 显示上次拿到的内容和它是多久以前的,并说明是哪一头连不上:手机没网、Mac 连不上,还是 Mac 上的 Multi-Code 没响应。没网时打的回复先存在手机上,Mac 恢复后只发一次
- **通知** — 每个会话每次做完或需要你,都推一条通知,App 关着、手机锁着也能收到。同一个会话的新通知会替换旧的,图标上的角标是需要你的会话数,点通知直接打开那个会话。App 正开着的手机不推,它自己会显示变化
- **终端兜底** — 真实终端,宽度跟电脑上一样,带一排按键(Esc、Tab、Shift+Tab、方向键、空格、回车、Ctrl+C),聊天视图显示不了的东西都能在这里处理
- **只在 tailnet 内,不经过中转** — 只有你 [Tailscale](https://tailscale.com) tailnet 里的设备,通过 `tailscale serve` 才能访问;Multi-Code 的端口只监听本机。通知由你的 Mac 直接发给 Apple 的推送服务,只有那台手机解得开
- **端到端加密** — HTTPS 连接里面,每一帧再用 NaCl box(Curve25519 + XSalsa20-Poly1305)封一层。配对时手机会 pin 住电脑的公钥,同一个地址上的冒充者过不了这一关
- **可吊销** — 每台配对的手机有自己的 token,吊销一台立刻断开,也不再给它推通知

### 语音小秘书
- **是汇报,不是念屏幕** — 会话做完或需要你的时候,小秘书用自己的话把事情讲一遍:你让它干什么、它干了什么、成没成。遇到确认框,先讲这个操作是干什么的、为什么要做,再问你
- **整个 app 只有一个小秘书** — 打开小秘书模式后,窗口最上面有一条,一次显示一条汇报,标题是会话名("Shop · Secretary")。需要你的排在前面,做完的排在后面,同类先来的在前;用 ‹ › 翻。不用来回切项目
- **点了才念** — 不会自己出声。做完的汇报播完,或者点 **Got it**,就算看过了,这一条会让给下一条
- **用话回答** — 确认框的汇报有自己的回复框。打字或语音输入"可以""不行,改成 X""以后都可以",小秘书替你按对的选项。拿不准你的意思就反问你,什么都不按
- **跟你的语言走** — 每条汇报跟着你在那个会话里最近一句话的语言:英文就用英文,中文就用中文,英文技术名词原样保留
- **语音可选** — 声音来自你配置的语音服务器。没配,或者服务器挂了,这一条上照样显示文字,其他功能不受影响
- **手机上也有** — 手机 app 最上面是同样的一条:同样的汇报、同样的回复,还有小秘书模式开关。小秘书开着时,通知会等汇报写好,正文用汇报的第一句
- **两种后端都有** — Claude Code 和 OpenCode 的会话都有小秘书

### 视觉 / 体验
- **紧凑布局** — 侧边栏排得密、头像小、蓝色渐变外框,一屏能放下很多会话
- **头像能看出 agent 在干什么** — 每个联系人的头像是它后端的吉祥物:Claude Code 是 Clawd,OpenCode 是它的 O 图标。停止时是灰色,运行时亮着,正在跑一轮时会动(Clawd 走路,OpenCode 的方块上下跳),有未读提醒时一阵一阵地抖
- **主题** — 亮色、暗色、护眼(sepia)三种,右上角切换
- **一眼区分后端** — Claude Code 实例的头像是 Clawd、蓝色窗口外框;OpenCode 实例的头像是它的 O 图标、绿色外框。标题栏也会写明是哪个后端
- **长名字气泡** — 名字太长显示不下时,鼠标悬停会在那一行旁边弹出气泡,显示完整名字
- **面板可收起** — 面板边上的小箭头可以把会话列表、终端或工具箱收成一条细边,点那条细边就展开回来。收起终端后工具箱会占满窗口,适合整屏读 Markdown
- **版本号** — 窗口右上角(主题切换按钮旁)显示当前构建版本号,随时能看到跑的是哪一版。开发版会多一个 **DEV** 标签,标题栏有琥珀色条纹,Dock 图标上还有一条写着 **DEV** 的橙色斜条,不会跟安装版搞混
- **Mac 习惯的快捷键** — 在 agent 终端里,`Cmd+Backspace` 清空输入行,`Cmd+Left` / `Cmd+Right` 跳到行首 / 行尾。`Cmd+R` 被禁用,不会误刷新窗口
- **链接用浏览器打开** — 在终端里点链接(普通网址或终端超链接),会用你的默认浏览器打开,不再弹出 Multi-Code 自己的窗口。只打开网页和邮件链接。链接遇到中日韩文字或全角标点就结束,所以 `…/a.html。下一句` 打开的是 `…/a.html`
- **Dock 未读数** — macOS Dock 图标显示所有会话的未读总数,跟聊天软件一样。只有安装版显示,开发版不显示

## 技术栈

| 层 | 技术 |
|----|------|
| Desktop | Electron 35 |
| 语言 | TypeScript(strict、ES2024、ESM) |
| 前端 | React 19 |
| 终端 | xterm.js 5.5 + FitAddon |
| PTY | node-pty 1.0 |
| 打包 | rspack 1.3 |
| Lint | oxlint + eslint |
| 测试 | vitest |
| 包管理 | pnpm(workspace monorepo) |

## 项目结构

```
multi-code/
├── workspace/
│   └── app/
│       ├── src/
│       │   ├── main/           # Electron 主进程
│       │   │   ├── index.ts          # 入口、窗口创建、dock 图标、mdimg:// 协议
│       │   │   ├── dev-icon.ts       # 给开发版的 Dock 图标画 DEV 斜条
│       │   │   ├── process-manager.ts # spawn 和管理 agent CLI 进程(后端无关)
│       │   │   ├── backends/          # 后端抽象:claude.ts、opencode.ts、注册表
│       │   │   ├── run-state.ts       # 每个实例的运行状态(starting / idle / busy / blocked)
│       │   │   ├── alert-server/      # agent 上报自己状态的本地 /alert 接口,以及启动时用的文件
│       │   │   ├── remote/            # 手机互联:WebSocket server、加密、已配对设备、Tailscale 检查、Web Push
│       │   │   ├── secretary/         # 语音小秘书:写汇报、语音客户端、理解回复
│       │   │   ├── shell-manager.ts  # spawn 和管理 shell PTY(工具箱 Terminal)
│       │   │   ├── file-drop.ts      # 复制从 Finder 拖进来的文件,重名按 Finder 的规则改名,从不覆盖
│       │   │   ├── new-project.ts    # New 对话框:检查输入的文件夹,跑 git clone,只删自己建的文件夹
│       │   │   ├── git-status.ts     # Git 状态读取(工具箱用)
│       │   │   ├── git-diff.ts       # 把文件 diff 读成新旧对齐的行
│       │   │   ├── ipc-handlers.ts    # IPC 端点注册
│       │   │   ├── preload.ts         # context bridge(electronAPI)
│       │   │   ├── settings-store.ts  # settings.json(主题、手机互联、小秘书、拖放文件夹)和语音密钥
│       │   │   └── store.ts           # contacts.json(在 Electron 的 userData 目录里)
│       │   ├── renderer/       # React UI
│       │   │   ├── App.tsx
│       │   │   ├── components/       # ContactList、TerminalView、Toolbox + sections、DiffWindow 等
│       │   │   ├── hooks/            # useNotifications、useTheme
│       │   │   ├── audio/            # Web Audio 通知音
│       │   │   ├── assets/           # 图标(gaming.png)、声音文件
│       │   │   └── styles/           # 全局 CSS
│       │   ├── renderer-mobile/ # 手机互联的网页客户端(发给手机用)
│       │   └── shared/         # 共享 TypeScript 类型、Git 链接解析(gitUrl.ts)
│       ├── package.json
│       └── rspack.renderer.config.ts
├── docs/                       # 业务文档、规格、knowledge base
├── package.json                # 根 workspace 配置
├── pnpm-workspace.yaml
└── tsconfig.json
```

## 安装 .dmg(给最终用户)

> 仅支持 Apple Silicon Mac(M1 / M2 / M3 / M4)。Intel Mac 暂不支持。

从[最新版本](https://github.com/Jasenpan1987/multi-code/releases/latest)下载最新的 `Multi-Code-X.Y.Z-arm64.dmg`,然后按下面步骤来。

### 前置依赖:后端 CLI

Multi-Code 驱动的是真实的 agent CLI,启动前**至少装一个**后端。只需要装你实际会用的后端,如果只用其中一个,另一个不装也行。唯一的例外是语音小秘书:它总是调用 `claude`,所以就算你的会话全是 OpenCode,也要装 Claude Code CLI。

**Claude Code CLI**(用于 Claude Code 实例):

```bash
curl -fsSL https://claude.ai/install.sh | sh
claude --version   # 验证
```

**OpenCode CLI**(可选,只在要开 OpenCode 实例时需要)。Multi-Code 需要 **OpenCode 2**,不再支持 1.x。已经装了 1.x 的,跑同一条命令就地升级,会话会自动带过去:

```bash
curl -fsSL https://opencode.ai/v2/install | bash
opencode --version   # 验证:应显示 opencode v2.x
```

对应命令能输出版本号就 OK。如果在 app 里选了某个后端但它的 CLI 没装,那个实例创建后会直接显示 OFFLINE。

### 第 1 步 — 安装 app

1. 双击你下载的 `.dmg` 文件
2. 在弹出的磁盘窗口里,把 **Multi-Code** 图标拖到 **Applications** 文件夹
3. 弹出挂载的磁盘(右键 → 推出,或拖到废纸篓)

### 第 2 步 — 清除隔离标记(必做,只做一次)

这个 app 没有用 Apple Developer 证书签名,下载下来的 app 会被 macOS Gatekeeper 拦住。如果你先双击打开了,macOS 会说 Multi-Code "无法打开",并给出**移到废纸篓**的按钮:点**完成**,不要点移到废纸篓。然后在终端里跑这一行命令清掉隔离标记:

```bash
xattr -cr /Applications/Multi-Code.app
```

### 第 3 步 — 启动

从 Launchpad 或 Applications 文件夹双击打开 Multi-Code。**第 2 步只需做一次**,以后双击直接开。

### 常见问题

**双击没反应 / 弹窗"无法打开"并让你移到废纸篓**
没做第 2 步。不要移到废纸篓。去终端跑那行 `xattr` 命令,然后再试。

**创建实例后聊天框一直显示 OFFLINE**
对应后端的 CLI 不在 PATH 里。Claude Code 实例用 `claude --version` 验证,OpenCode 实例用 `opencode --version` 验证,不通就回到顶部重装对应的 CLI。

**升级到新版**
把新的 `Multi-Code.app` 拖到 Applications(覆盖旧的),然后**再跑一次** `xattr -cr /Applications/Multi-Code.app`,然后启动。

---

## 开发(从源码运行)

### 前置依赖

- Node.js >= 20
- pnpm >= 9
- PATH 里至少有一个后端 CLI:Claude Code(`claude`)和/或 OpenCode 2(`opencode`)

### 安装并运行

```bash
pnpm install
pnpm start
```

### 脚本

```bash
pnpm start        # 构建并启动 app
pnpm build        # 构建 renderer + main 进程
pnpm lint         # 跑 oxlint + eslint
pnpm lint:fix     # 自动修复 lint 问题
pnpm type         # 类型检查(不输出)
pnpm test         # 跑 vitest
pnpm run pack     # 只打出 .app(目录形式,测试用,不是发布包)
pnpm dist         # 打安装包(dmg,在 workspace/app/release/ 里)
pnpm harness      # 手机测试工具:用脚本里的会话驱动手机 App
pnpm harness:shot # 按 iPhone 尺寸给手机界面截图(Playwright WebKit)
```

## 使用说明

Multi-Code 的核心定位是**轻量级 agent 调度中心**:你可以并行管理多个 Claude Code / OpenCode 会话,统一观察、批量发指令。需要边看代码边深度调改时,可以一键移交给 IDE 里或独立终端里的 agent。

### 创建新实例

1. 点击左侧 sidebar 底部的 **"+ New"** 按钮
2. 选一个**后端**:**Claude Code** 或 **OpenCode**。选择器默认是你上次用的那个。如果选了 OpenCode 但它的 CLI 不在 PATH 里,或者是 1.x 版本,会出一条内联提示告诉你怎么办(仍然可以创建;1.x 的升级前启动不了)
3. 选择项目文件夹从哪来。对话框会打开你上次用的模式:
   - **Open folder**:在输入框下面的浏览器里找项目:输入名字的一部分来筛选,`→` / `←` 进出文件夹,点一下或按 `Enter` 就开 session(不用再点 Create)。也可以直接输入路径(`~` 表示你的主目录)或者点 **Browse…**;要开新项目,就在 Browse 的窗口里点 **New Folder**。路径不存在会提示,不会启动
   - **Clone from Git**:粘贴 Git 链接,选 **Clone into**(默认是你上次 clone 到的文件夹),可选填 **Folder name**。点 **Clone** 后在对话框里等:会显示 git 的进度,**Cancel clone** 会停下并删掉没拉完的文件夹。目标文件夹已经存在时,**Open it** 会直接在里面开 session
4. 可选:填写一个 alias(联系人列表里这个 session 的名字,不是文件夹名)
5. 点 Create(或等 clone 完成),应用自动 spawn 选中的 CLI 在该目录(`claude` 或 `opencode`),有历史 session 就续上。实例头像**Clawd 是 Claude Code,O 图标是 OpenCode**

> 同一个目录可以同时开一个 Claude Code 实例和一个 OpenCode 实例,互不干扰。同一目录里再创建**相同**后端的实例,还是会像以前那样给你警告。

### 主界面布局(三栏)

```
┌──────────────┬─────────────────────┬─────────────────────┐
│ Contact List │ Terminal (agent)    │ Toolbox             │
│              │                     │  ▾ Git              │
│  + New       │                     │  ▸ Quick Actions    │
│              │                     │  ▸ Terminal         │
│              │                     │  ▸ View             │
│              │                     │  ▸ Phone            │
│              │                     │  ▸ Secretary        │
└──────────────┴─────────────────────┴─────────────────────┘
```

- **左**:实例列表。头像亮着 = running,灰色 = stopped;agent 干活时头像会动,有未读提醒时会抖。每一行显示 context 用量。可以拖动排序。运行中的实例排在前面。右键菜单可 Rename… / Leave a note… / Duplicate… / Restart / Remove…(Duplicate 会问你要哪一种,删除会先确认)。名字后面有上标的 `*` 表示你在这里留了言。按住 `Cmd` 能看到每个联系人对应 `Cmd+1`…`Cmd+9` 的数字。最上面的 "Find a session" 和 `Cmd+F` 一样,打开搜索框。停止的实例在鼠标停在这一行或选中这一行时,右侧会出现 ▶ 按钮,点它启动
- **中**:agent 主聊天框(真终端,Claude Code 或 OpenCode 的 TUI)。底色白底 Aqua 风,适配深背景下的 ANSI diff 块
- **右**:工具箱,手风琴式 —— 同时只能展开一个 section,展开的撑满纵向。Git 默认展开
- **中右之间**:有一条**可拖动分栏**,左右调整聊天框 / 工具箱宽度。两侧最小 280px

### 消息编辑框(Compose Box)

agent 自己的输入框现在能完整显示长粘贴,也能点字移光标(见功能列表)。想要更多时用编辑框:鼠标选中一段、撤销,发送前还能看到图片缩略图:

1. 在终端里按 **`Cmd+L`** 唤起编辑框(任何运行中的实例都行,Claude Code 或 OpenCode;已停止的实例无效)
2. 随便打字,**`Enter` 发送**,**`Shift+Enter` 换行**,**`Esc` 取消**
3. 想附图就直接 **粘贴图片**(比如截图),会出现一个缩略图 chip;发送时图片作为 `@<路径>` 附件一起发给 claude
4. 切换实例会丢弃草稿(每个实例的草稿独立)

### Toolbox 各 section 详解

#### Git
- 显示当前 branch、文件变更计数、远端 ahead/behind
- 列出每一个变更的文件,行尾有几个标签:
  - **View**:打开这个文件的左右对照 diff(见下面的 [Diff 窗口](#diff-窗口))
  - **Go To**:在 VS Code 里打开并定位文件。先打开/聚焦这个项目的窗口,项目没开时会自动把整个 repo 窗口拉起来(而不是把单文件塞进当前最前面的窗口)
  - **MD**:`.md` / `.markdown` 文件才有,点它在下方 View section 内联预览
- 改名的文件显示新名字,diff 也按改名来算,不会当成一个全新文件
- 文件超过 20 个时只显示提示,不渲染列表
- 严格 cwd 检查:只看 cwd 自己的 `.git`,不向父目录搜索,子目录不会显示父仓库状态

#### Quick Actions
| 按钮 | 行为 |
|------|------|
| Go to Code Base | `code <cwd>`,用 VS Code 打开项目;已经开着会激活已有窗口 |
| Show Cost | 在主聊天框敲 `/cost`。**OpenCode 下禁用**(没有内联 cost 命令),带说明 tooltip |
| Clear | 在主聊天框敲 `/clear` |
| Compact | 在主聊天框敲 `/compact` |
| Resume Elsewhere | 复制该后端的续接命令(`claude --resume <session-id>` 或 `opencode -s <session-id>`)到剪贴板 |
| Rename Session | 弹框输入名字,通过该后端自己的 `/rename` 给会话改名 |

#### View
- 在工具箱这一栏直接看文件:Markdown 会渲染,其他文本文件按原样显示(等宽字体,长行左右滚动,没有语法高亮)
- 三种打开方式:在输入框粘贴路径回车(任意文本文件)、**点终端输出里的 `.md` 路径**、点 Git section 里某个变更 `.md` 旁边的 **MD** 标签
- Markdown 支持 GitHub 风格 Markdown、数学公式(`$…$` / `$$…$$`,走 KaTeX)、Mermaid 图、图片(本地图片相对文件解析,远程 `https://` 图片直接加载)
- 文本文件上限 2 MB。二进制文件(含 NUL 字节)或文件夹会显示 "Not a text file"。Markdown 里的原始 HTML 不会被执行

#### Terminal
- 真实 shell PTY(用 `$SHELL`),黑底白字,跟 Terminal.app 一样
- 在当前实例的项目目录下打开
- 第一次展开时才创建,之后**后台保活** —— 你切到别的实例 / 折叠 section,这里跑的进程不会停
- 可以放心跑 `vim`、`pnpm test`、`git commit` 等任何命令

### Diff 窗口

在 Git section 某一行点 **View**,打开这个文件的 diff。

- 左边旧版本,右边新版本,逐行对齐,显示整个文件的上下文。滚一下两边一起动
- 它是个窗口,不是弹框:拖标题栏移动,拖右下角缩放,app 其他地方照常能点。再打开另一个文件会复用同一个窗口、同一个位置。`Esc` 关闭
- **选中几行**:点一行,shift 点扩展,或者拖动选一段。会有一条提示栏显示这段选区对应的引用(`@path:start-end`)
- **Ask agent**:把这个引用追加到编辑框里并打开编辑框,光标停在引用后面,接着打你的问题就行。问两处就会攒下两个引用
- 从 diff 里复制文字只复制代码,不带行号
- diff 显示不了的时候会告诉你原因:二进制文件、太大、找不到、没有改动、或者 git 出错。特别长的文件截到 5000 行,并给出提示

### 通知行为

两种后端的通知行为完全一致,只是来源不同。Claude Code 通过 hooks 上报自己的状态:Multi-Code 启动的每个 `claude` 都带一个来自 Multi-Code 数据目录的 `--settings` 文件,里面的 hooks 把状态发到 app 本地的 `/alert` 接口。不会写你自己的 Claude 配置,所以在普通终端里跑 `claude` 不受影响。OpenCode 2 把所有会话放在一个后台服务里跑,所有窗口(终端、VS Code、Multi-Code)共用这一个服务。Multi-Code 订阅这个服务的事件流,从里面知道哪一轮做完了、哪里弹了框。另有一个只上报的小插件,只加载到 Multi-Code 自己启动的终端里(写在这个进程的 `OPENCODE_CLI_CONFIG_CONTENT` 里,跟你自己 `cli.json` 里的插件放在一起),告诉 Multi-Code 每个终端正在显示哪个会话。不会往 `~/.config/opencode/` 或项目的 `.opencode/` 里写任何东西。停止 OpenCode 联系人或者退出 Multi-Code,只是关掉它的终端:还在跑的那一轮会在后台服务里跑完,跟关掉 VS Code 终端一样;停止的联系人不会为它提醒。

- Agent 做完了,或停下来等你(权限确认、提问、计划审批)→ 响一次"滴滴",每个实例都响,包括你正在看的那个
- 头像一阵一阵地抖,直到你去看,联系人的红色徽标上未读数加一
- macOS Dock 图标显示所有会话的未读总数(只有安装版)
- 在某个会话的页面里打字或点任意位置,停掉它的提示音、清掉它的红点。在列表里点某个联系人,或者用 `Cmd+1`…`Cmd+9`、`Option+Shift+↓`/`↑` 切到它,对那个联系人也一样;离开的那个会话红点不变。不会因为计时或窗口获得焦点就自动清掉
- 你按 Esc 打断的一轮,或你拒绝的弹窗,不会响
- 如果某个会话的 hooks 或插件一直没上报(比如你的 Claude 配置里有 `"disableAllHooks": true`),它的页面上会出一条提示,说 Multi-Code 没法知道它什么时候做完,而不是悄悄不响

### 离线状态

- 已停止的实例显示灰色头像
- 选中已停止的实例:聊天框中央显示大号 **OFFLINE** 字样
- 工具箱所有 section 强制折叠,不可展开
- 想恢复:点联系人右侧 ▶ 按钮重启它的后端 CLI

### Resume 到 IDE 的工作流

当某个 session 进入"需要边看代码边改"的深度模式:

1. 工具箱 → Quick Actions → 点 **Resume Elsewhere**,该后端的续接命令已复制(`claude --resume <id>` 或 `opencode -s <id>`)
2. 在 VS Code 里打开终端(或开 iTerm/Terminal.app),`cd` 到项目根
3. 粘贴回车,agent 在那个环境里继续这个 session
4. Multi-Code 这边可以保持运行,也可以关掉

### 手机互联

人不在电脑前的时候,在 iPhone 上看 agent 干到哪了、干了什么,回答它的问题,别让它干等着。手机通过 [Tailscale](https://tailscale.com) 走 HTTPS 连到你的 Mac,人在哪都能连。

**需要准备:** Mac 和 iPhone 都装 Tailscale,登进同一个 tailnet,MagicDNS 打开(Tailscale 默认就是开的)。通知要求 App 加到主屏幕(iOS 16.4 及以上)。

**Mac 上的设置(只做一次):**

1. 工具箱 → **Phone** → 点 **Phone link: OFF** 打开。下面会出现三项检查:Tailscale、HTTPS、Push,每一项都会说缺什么。Tailscale 没在运行的话,点 **Open Tailscale** 把它打开
2. HTTPS 要先在 tailnet 里开启 HTTPS Certificates:点 **Open admin console** 会打开 Tailscale 管理后台的 DNS 页面,在那里开启(每个 tailnet 只用开一次)。然后点 **Set up HTTPS**,它先把要运行的命令 `tailscale serve --bg --https=443 http://127.0.0.1:6768` 显示出来,点 **Run it** 才真正运行
3. 三项检查都通过后,点 **Pair a phone**,出二维码

**iPhone 上的设置(只做一次):**

1. 用相机扫二维码,会在 Safari 里打开并完成配对
2. 先点 **Copy pairing link**,再点 Safari 的分享按钮 → **添加到主屏幕**,然后从新图标打开 Multi-Code。主屏幕 App 不一定跟 Safari 共用存储,如果打开后显示没配对,点 **Paste pairing link** 就行。(Mac 的 Phone 面板里也有 **Copy pairing link**,通用剪贴板会把它带到 iPhone 上)
3. 在主屏幕 App 里点 **Turn on notifications** 并允许。这一步只能在从主屏幕图标打开的 App 里做,在 Safari 里打开时 App 会提示

App 的第一屏会显示三步里哪步做完了、下一步是什么。

**用法:**

- 列表按状态给会话分组:Needs you、Working、Finished、Idle,每一项都写着处在这个状态多久了
- 点进一个会话,像聊天一样看。点某一轮的折叠行能看到每个工具:改文件加了几行、删了几行,命令成功还是失败。**Earlier turns** 再往前加载十轮
- 在底部打字,点 **Send**。回车是换行。正在跑的时候消息照样发出,由 CLI 排队("Queued until this turn ends")。没网时消息先等着("Waiting to send"),可以取消,Mac 恢复后只发一次
- 斜杠命令跟普通消息一样发。命令和 CLI 的回复显示成一行灰字,回复太长(比如 `/cost`)超过三行会先折起来,点开看全。发 `/new` 或 `/clear` 后对话清空,顶部写着 "New session"。(OpenCode 要等你发下一句话才真正建新会话,所以在那之前旧对话还在)
- 已读是同步的:在手机上打开会话,电脑上的小红点会消失;在电脑上看过,手机上会变成 Idle。电脑上的提示音照常响
- 会话需要你的时候,输入框的位置换成确认框:CLI 自己的选项做成按钮,选 No(OpenCode 是 Reject)可以填理由;问题框的每道题都在,答完点 **Submit answers**(旁边带预览图的题只能选选项,和 CLI 里一样);计划完整显示。"Always allow"、"don't ask again" 和 auto-accept edits 会先问一句 "Are you sure?"。如果这期间你已经在电脑上答过了,手机会告诉你,什么也不按。没网时不能作答
- 正在跑的时候,上方有一条显示当前工具和这一轮跑了多久,旁边是 **Stop**,效果跟电脑前按 Esc 一样,结束这一轮。确认框开着时不提供 Stop,因为 Esc 会回答那个确认框
- 会话页顶部的终端按钮打开它的真实终端,聊天视图显示不了的东西(比如 MCP 表单)在这里处理
- 通知的标题是 "<会话名> · Finished",正文是结论的第一句;或者是 "<会话名> · Needs you",正文是确认框在问什么。小秘书开着时,通知会等汇报写好(最多 30 秒),正文换成汇报的第一句。Mac 的 Phone 面板里每台手机都有 **Send test**,可以发一条试试
- 小秘书模式开着时,每个页面最上面都有小秘书的一条(见[语音小秘书](#语音小秘书-1))。开关在列表标题下面

回答进到 CLI 的方式跟小秘书一样:Claude Code 是按它自己确认框的键,走小秘书那套实测过的按键流程,而且只在同一个确认框还开着的时候按;OpenCode 是按请求 id 调它的 API。手机显示不了的确认框会直说,并给出终端入口。

**安全相关:**

- 手机只能在你的 tailnet 里、通过 `tailscale serve` 连到 Mac。Multi-Code 的端口(6768)只监听 `127.0.0.1`,局域网里的其他东西连不上
- 开启 HTTPS Certificates 会把你的机器名(`<machine>.<tailnet>.ts.net`)写进公开的证书透明度日志,而且撤不回来。能访问它的仍然只有你 tailnet 里的设备
- Multi-Code 只在你点 **Set up HTTPS** 时运行 `tailscale serve`。443 端口已经在服务别的东西的话,面板会说明,什么都不改。它从不删除这个 serve,关掉 Phone link 也不删;要撤销就运行 `tailscale serve --https=443 off`
- HTTPS 连接里每一帧再用 NaCl box 封装,配对时手机会 pin 住电脑的公钥,同一个地址上的其他东西冒充不了你的电脑
- 通知从你的 Mac 直接发到 Apple 的推送服务,按 Web Push 标准加密给那台手机,Apple 只看得到密文。中间没有我们的服务器
- 二维码和配对链接里带着一台手机的密钥,当密码看待:泄露了就吊销对应的那一行。点 **New code** 时,被替换的码如果还没有手机用过,会一起作废
- 手机丢了在同一个面板里吊销:立刻断连,token 随即失效,也不会再收到通知

**从旧版 Multi-Code 升级之后:** 用旧版手机互联配对过的手机(地址是 `http://<ip>:6768`)不会自动迁移。把旧的主屏幕图标删掉,重新配对一次;Phone 面板里也有这个提示。

### 语音小秘书

给你离开屏幕的时候用。会话做完或需要你的时候,小秘书写一条汇报,你点 Play 它就念给你听,就像小秘书给老板汇报:是带细节的转述,不是照着屏幕念。整个 app 只有一个小秘书,在窗口最上面一条,手机 app 最上面也有一条。

**需要什么:**

- **写汇报:** 要装好 Claude Code CLI 并登录。小秘书用的是你电脑上现成的 `claude`,模型和登录方式都用它的默认设置,也就是直接运行 `claude` 时从你的 `~/.claude/settings.json` 读到的那一套,所以什么账号都行,也不需要另外的密钥。思考强度(effort)是小秘书自己定的,不跟你的设置走:做完的汇报用 low,确认框用 high。所以就算你的会话开着 xhigh,一条汇报也只要 7 秒左右,确认框 12 秒左右。小秘书总是调用 `claude`,所以就算你的会话全是 OpenCode,也要装 Claude Code。没装的话小秘书就是关着的:**Secretary Mode** 开关按不了,Secretary 面板里会写明需要 Claude Code。装好以后不用重启,小秘书会按你原来的设置回来。每次都是一次性调用:不带任何工具,也不会存进你的会话历史
- **语音(可选):** 下面两种语音服务器选一种,Multi-Code 按地址分辨是哪一种:
  - 用 `deploy/tts-server/` 搭起来的服务器(Qwen3-TTS,声音是 Serena)。其他同样是 OpenAI 语音接口的引擎过不了 **Test**,因为请求里点名要 Serena 这个声音
  - Cloudflare Workers AI 的 MeloTTS,在 Cloudflare 每天的免费额度内不花钱。地址填 `https://api.cloudflare.com/client/v4/accounts/<account id>/ai/run/@cf/myshell-ai/melotts`,Key 填 Workers AI 的 API token(在 Cloudflare 后台打开 Workers AI → **REST API** → **Create a Workers AI API Token**)。每种语言只有一个声音,也不能调语气

  没有服务器的话,每条汇报都只有文字

**设置:**

1. 工具箱 → **Secretary**。想要声音的话,在 **Speech server** 下填好 **Address** 和 **Key**,点 **Save**,再点 **Test**。Test 会告诉你服务器通不通、密钥认不认、能不能拿回一段试听。两个都留空就是只要文字
2. 点 **Secretary Mode: OFF** 打开。对所有会话生效,重启后还是开着。已经亮着红点的会话会马上开始准备汇报

**用法:**

- 提示音、红色未读数、Dock 未读数都跟以前一模一样,小秘书只是在同样的时刻多加一条汇报
- 小秘书模式开着时,窗口最上面的一条显示一条汇报:会话名、小秘书在干什么(写汇报、语音在路上、好了、正在播)和前三行。点 **More** 看全文
- 等你处理的汇报排成一队:需要你的在前,做完的在后,同类先来的在前。用 **‹ n / N ›** 翻。新来的汇报排进队里,不会换掉你正在看或正在听的那条
- 点 **▶ Play** 才念。同一时间只播一条,翻到别的汇报就停
- 做完的汇报播完,或者点 **Got it**,就算看过了这个会话:它的红点、Dock 未读数和手机上的 Finished 都会清掉。需要你的汇报,要等确认框答完才离开队列
- 点这一条上的会话名会打开那个会话,不会播
- 没有要处理的了,这一条还留着最近一条汇报,可以重播
- 关掉小秘书模式会停止播放,这一条也会消失

**用话回答确认框:**

权限确认、提问、计划审批的汇报,在这一条上展开(**Reply**)就有一个回复框。它不是消息编辑框,你在这里打的字不会当成文字敲进终端。回车发送,Shift+回车换行。

- 可以说"可以""不行",按名字或编号选一个选项,或者给"Other"写你自己的答案
- "不行,改成 X"会先拒绝,再把"改成 X"当成你的下一条消息发出去。打回的计划会带上你想改的地方
- 有好几个问题的提问框,或者多选的,要整个答完。可以一次说完,也可以分几次说;每个问题都有答案之前什么都不按
- "以后不再询问"和计划的"自动接受修改",只有你明确要求时才会选,而且小秘书会先跟你确认,你说"是"才按
- 回复有两种理解就反问你。问的是问题(比如"这个脚本会删什么?")就回答你。两种情况都不按任何键
- 按完之后,这一条上会有一行字说它做了什么
- 你回复的时候确认框已经没了或者变了,或者它按键的时候有人在终端里打字,它会停下来并告诉你
- OpenCode 的话,小秘书通过 OpenCode 自己的 API 按请求 id 作答,不会答到别的框上:权限确认(Reject 也可以带理由,agent 会收到),以及各种提问框,包括你自己打的答案
- 做完一轮的汇报没有回复框,照常在终端里回复

**在手机上:**

- 手机 app 每个页面最上面都有同样的一条,收起来是一行:会话名、汇报第一句和 **▶**。点开能看全文、**‹ ›**、**Got it**、回复记录和回复框(这里只有点 **Send** 才发,回车是换行)
- 跟电脑上是同一个小秘书、同一个队列:手机上发的回复电脑上看得到,反过来也一样;在一边看过,两边都算看过。两边各翻各的
- 列表标题下面的 **Secretary Mode** 和电脑上是同一个开关。Mac 上没装 Claude Code,或者没网的时候打不开
- 只有你点了才出声。Mac 把音频压缩到每分钟不到 1 MB,通过手机互联发过来,手机放完不留
- 小秘书开着时,通知会等汇报写好(从事件起最多 30 秒),正文是汇报的第一句

**隐私:**

- 会话记录的片段只发给写汇报的那个模型,汇报的文字只发给你的语音服务器
- 汇报和音频只放在内存里,不写盘,Mac 和手机都是(手机缓存聊天记录时,可能连汇报文字一起存)
- 汇报的音频只通过手机互联到手机,地址是给这台手机、这条汇报专门生成的;汇报换了或者手机被撤销,地址就失效
- 语音密钥单独放在 Multi-Code 数据目录里一个权限 `0600` 的文件里。保存后不再显示,不写日志,也不会发给界面
- 小秘书模式关着的时候,什么都不调用,不花一分钱

**跟手机一样的限制:** 对 Claude Code,回答靠的是按 CLI 的选项键,这是界面上的习惯,不是 API(OpenCode 的确认框走它的 API 回答)。小秘书没法把你的回答对应到一个它信得过的按键时,会直说,并让你去终端操作。

### 数据持久化

Multi-Code 自己存的东西都在 Electron 的 userData 目录里。macOS 上安装版是 `~/Library/Application Support/Multi-Code/`,从源码跑是 `~/Library/Application Support/multi-code/`。macOS 默认的磁盘格式文件名不分大小写,所以这其实是同一个文件夹:开发版和安装版共用一份联系人列表,两个同时开会互相覆盖对方的文件。

- `contacts.json`:实例列表(目录 + alias + 后端 + 它的会话,留了言的话还有留言),按侧边栏顺序。先写临时文件再改名替换,写到一半出错时旧列表保持完好
- `contacts.lock`:Multi-Code 运行时一直锁着,这样同一个数据目录上再开一个 Multi-Code(比如正式版开着时又从源码跑开发版),它不会把前一个正开着的 session 再启动一遍;退出或崩溃时由系统释放
- `settings.json`:主题、手机互联开没开、小秘书模式、语音服务器地址、每个项目拖文件的默认文件夹、New 对话框的浏览器从哪个文件夹打开、侧边栏的折叠状态,以及侧边栏的宽度(拖它的右边缘调整,180 到 480 px)
- `speech-key`:小秘书的语音服务器密钥,单独一个 `0600` 文件。不放进 `settings.json`,不写日志,重启后保留
- `remote-identity.json`、`remote-devices.json`:手机互联的密钥,以及已配对的手机(含每台手机的通知订阅和上次推送失败的原因);`0600`
- `remote-push.json`:Mac 给通知签名用的 Web Push 密钥;`0600`,生成一次后一直保留。丢了会重新生成一对,每台手机下次打开 App 时重新订阅
- `alert-settings.json`、`alert-hook.curl`:每个 Claude 实例的 `--settings`(只有提醒 hooks)和存 `/alert` token 的 curl 配置;`0600`,退出时删除
- `opencode/tui/tui.js`、`opencode/alert.json`:Multi-Code 启动的每个 OpenCode 终端加载的只上报插件,以及它读取的 `/alert` 地址和 token;`0600`,退出时删除
- App 重启后自动恢复联系人列表;Multi-Code 停下时(退出、崩溃或者 Mac 重启)还开着的 session 会自己重新启动,接着它自己的对话,不会给它发任何东西。你停掉的、删掉的,或者自己结束的 session 保持停止(`contacts.json` 里的 `open` 标记哪些要启动)
- Session 内容由后端 CLI 自己管(Claude Code 在 `~/.claude/`,OpenCode 在 `~/.local/share/opencode/`),Multi-Code 不存任何对话内容,也从不往这些目录里写。对话记录和 context 用量是只读地从 OpenCode 2 的数据库里读的

## 工作原理

1. 用户选一个项目目录和后端(Claude Code / OpenCode)创建实例
2. App 通过 node-pty 在该目录 spawn 对应后端 CLI(`claude` / `opencode`,有历史 session 就续上)。OpenCode 会拿到你登录 shell 的环境变量(每次运行读一次),所以它的工具跟在终端里一样找得到;OpenCode 后台服务还没起来时,Multi-Code 先用这份环境把它启动。Multi-Code 也按这份环境去找 OpenCode 的服务、数据库和配置(你在 shell 的 rc 文件里设的 `XDG_*`、`OPENCODE_DB`)。后端在 `src/main/backends/` 的一个小 `Backend` 接口后面可插拔
3. PTY stdout 实时管道到 renderer 里的 xterm.js 终端
4. 每个 agent 的状态来自 agent 自己:Claude Code 通过启动时用 `--settings` 传入的只上报 hooks 报告(做完了、在等权限确认或回答问题),OpenCode 2 通过它共用后台服务的事件流报告,再由一个只上报的终端插件说明每个终端显示的是哪个会话。手机和小秘书的作答按请求 id 发给 OpenCode 的 API。头像用的"是否正在跑一轮"也来自同样的地方:Claude Code 的 `~/.claude/sessions/<pid>.json` 里的 `status`(每秒读一次),OpenCode 的回合事件。两者都不往用户自己的配置里写任何东西
5. 做完或等你时:声音 + 头像抖动 + 红色未读数和 Dock 未读数各加一,每个实例都一样。红点一直留着,直到你在那个会话里打字、点击,或选中它
6. 工具箱 sections 各自管理生命周期:
   - Git:展开期间每 5s 调用 `git`
   - Terminal:第一次展开时 lazy-spawn 一个 shell PTY,之后保活
7. 实例信息持久化到 userData 目录里的 `contacts.json`
8. 主进程在 app 打开期间一直在 `127.0.0.1` 上跑一个小 HTTP server(端口由系统分配,bearer token 鉴权)。它只有一个 `/alert` 路径,agent 的 hooks 和插件通过它上报自己的状态
9. 手机互联打开时,主进程还会在 `127.0.0.1:6768` 上起一个 server,既托管手机 App,又通过 WebSocket 把会话列表、对话记录、确认框和同一份 PTY 字节流推给已配对的手机。手机只能通过 `tailscale serve` 连到它,由 `tailscale serve` 在 Mac 的 tailnet 域名上提供 HTTPS;每一帧在这条连接里再用 NaCl box 封装。通知是 Mac 直接发给 Apple 推送服务的 Web Push 消息,按每台手机单独加密,中间没有任何 relay
10. 小秘书模式打开时,每次做完或等你的事件都交给一次性的 `claude -p --bare --no-session-persistence` 调用来写汇报,再交给语音服务器出音频。小秘书那一条上的回复(电脑或手机上)走第二次这样的调用,由它决定按什么;只有同一个确认框还显示着的时候才会按键

## 许可

[MIT](./LICENSE)
