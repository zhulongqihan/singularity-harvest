# 奇点收割 · SINGULARITY

第一张底片，右下角缺了一牙。<br>
第二张从黑洞的另一侧绕过来，缺口还是严丝合缝。<br>
暗房里只有你。快门还在你手上。

**[在线试玩](https://zhulongqihan.github.io/singularity-harvest/)** · [v1.0.1 基线标签](https://github.com/zhulongqihan/singularity-harvest/tree/v1.0.1)

![开屏：右侧的引力透镜与程序化吸积盘](docs/screenshots/01-title.png)

## 第一航次，20 秒

把奇点移到星骸之间，按住，让青晶在吸积盘里排成圈。环下的读数是松手时的倍率和有效捕获数。再多留一颗，冲击波就能扫得更远。松手前的锁定音、白金反冲与星尘入槽的水滴声都来自实时合成。手机上按住拖动，奇点会悬在指尖上方。

- **四种星骸。** 青晶容易击碎。从第二局起可遇到巡游金晶。红核会依次引燃邻格，紫色边缘预警标出携带暗核的彗星。
- **三种异象。** 第三航次起，每局中段出现一次 5.5 秒的异常。回卷加快来片、让外围星骸汇聚；同焦让青金环内的坍缩获得额外 1.5 倍倍率；解锁金晶或红核科技后，漏光会提高珍稀星骸权重。
- **24 个星图节点。** 调整引力、加装武装、改变生态、自动收割。沿已显影光路探索迷雾。青金呼吸环表示现在买得起，实心金环和 MAX 表示满级。单击预览费用、效果与暗房批注，再点一次或双击购买。
- **12 张主线底片、1 张挑战底片和 8 枚勋章。** 独立爆炸链、同局彗星截获和高捕获坍缩都会留下记录。右上角的金点表示有新底片，可从开屏、星图、结算或暂停界面重读。
- **终局与超载。** 在双星伴生、超新星射线、链爆盛宴中点亮两项，备齐 6,000 星尘与 12 暗核即可购买宇宙大坍缩。扣款后亲手按住并松开快门，也可以点按曝光或跳过。中途刷新会接回演出，已通关可重看。此后可在星图选择已解锁的超载层级。完整通过当前最高层，会再解锁一层。
- **暗核航线。** 暗核费用不足时，星图会说明彗星来源，并可定位到当前可研究的下一项生态节点。持核星尘加成随消费变化时可在详情预览。
- **切割环对照。** 从开屏设置进入两种定种子的练习，在相同星群中对比即时切割和松手兑现。练习战报可换一种或重试，收益与主线分开计算。
- **通关后同焦曝光。** 在 5.5 秒内带至少 6 颗星骸入环，手动松开。固定场地与构筑可以反复挑战，成功显影特别底片《双影合印》。
- **个人纪录。** 航次结算记录最高单局星尘与最高坍缩倍率。破纪录或抵达周目纪念碑时，可下载一张带试玩地址的 1200 × 630 观测纪念卡，结算页可以复制试玩链接。

![高阶航次：红核链爆与不同轨迹的射线](docs/screenshots/03-collapse-chain.png)

![底片索引和观测档案](docs/screenshots/06-archive.png)

## 操作

| 操作 | 输入 |
| --- | --- |
| 移动奇点 | 移动鼠标，或触屏按住拖动 |
| 轨道吸积 / 坍缩 | 按住 / 松开左键、空格或触屏 |
| 开局、从战报进入星图、开始下一局 | 空格或界面按钮 |
| 暂停 / 继续 | Esc、P 或右上设置 |
| 提前结算并返回星图 | 暂停菜单，已取得的收益入账 |
| 平移 / 缩放星图 | 拖动 / 滚轮或缩放按钮 |
| 恢复星图默认居中与缩放 | R 或居中按钮 |
| 购买节点 | 选中后再次点击、双击，或使用详情按钮 |
| 静音 | M 或扬声器按钮 |
| 主音量、独立深空氛围音 | 设置或暂停菜单 |

进度保存在当前浏览器的本站本地存储中。旧版 v1、v2 存档会迁至 v3 并保留原文备份。清除本机存档需要二次确认。

## 本地运行与验证

使用 Node.js 24 和 npm。在项目目录运行：

```sh
npm ci
npm run dev
```

发布构建也支持断网游玩。执行 `npm run build` 后，双击项目根目录的 `index.html`，或复制整个 `dist/` 文件夹，双击其中的 `index.html`。

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

手动预览默认使用 4173 端口。浏览器回归自行启动临时预览服务。构建完成后运行

```sh
npx playwright install chromium firefox webkit
npm run smoke
node scripts/save-check.mjs
npm run playtest
node scripts/audio-check.mjs
node scripts/saw-check.mjs
node scripts/focus-check.mjs
node scripts/save-check.mjs firefox
node scripts/save-check.mjs webkit
```

`playtest` 默认将截图放在已忽略的 `output/screenshots/`。更新 README 图片时显式设 `SCREENSHOT_DIR=docs/screenshots`。`PLAYTEST_URL` 可指定要回归的页面，`CHROME_PATH` 可指定本机 Chromium 可执行文件。物理模拟采用 60 Hz 固定步长。

- `node scripts/render-benchmark.mjs` 采样 1920 × 1080 后期实战与对象池满载的帧率和耗时。
- 音频检查在 Chromium、Firefox 和 WebKit 观察实际节点、声音包络和限频。真机扬声器、系统静音和触控操作另需人工验证。

## 候选构建与发布

**Verify and publish game** 在每个 PR 和每次合入 `main` 时验证游戏。要更新公开试玩页，在 Actions 里选择一次成功的主分支构建，按下面的步骤发布已经通过检查的同一份工件。

1. PR 运行单元测试、百种子经济校验、类型检查和发布构建，再在 Chromium 验证首局、购买、刷新读档与存档保护。合入 `main` 会追加完整浏览器回归和三引擎音频回归。成功运行保留 `verified-dist` 发布包及独立的 `balance-observations` 数值记录 90 天。解压发布包后可离线双击 `index.html`。设置中的「版本与试玩反馈」可复制版本、提交、视口、已结算局数和玩家填写的问题，复制后由玩家自行分享。
2. 为基线和候选分别填写本地[试玩观察表](docs/PLAYTEST.md)，记录候选运行 ID、短提交和验收结果。使用有意发布的**同一个工件**在 iPhone Safari、Android Chrome 和桌面实机验收。留存上一份通过验收的工件及运行 ID。
3. 在 Actions 的 **Verify and publish game** 选择 **Run workflow**，分支选 `main`，填写已验证的 main push 运行 ID，选择验收依据并勾选确认。公开候选可选择 `automated-public-candidate`，只接受带 `-rc.N` 版本号的工件，开屏明确标注真机与首次玩家验收待完成。正式版选 `device-and-player-review`，先完成设备与玩家观察。工作流检查来源、存档位置和格式、文件清单与 SHA-256，再对下载的工件跑浏览器冒烟及存档回归。向 Pages 上传已复核的同一份工件。构建候选和提交 PR 都不会直接改变试玩页。
4. 发布后工作流从 Pages URL 逐一取回清单与资源比对摘要，在全新上下文执行首局坍缩、自然结算、购入节点、刷新验证。若线上检查失败，先查看 `check-live` 的 URL、文件名或浏览器断言，再用同一手动流程提升上一个已验收、仍兼容当前存档的工件。在本地解压工件到 `dist/` 后，也可执行 `npm run smoke -- https://zhulongqihan.github.io/singularity-harvest/` 复核线上内容。

当前候选的存档标识为 `singularity-harvest:save`、格式 3。v1.0.1 读取旧键，首轮候选 1.1.0-rc.1 仅读取旧格式。回退前需用候选版已经写入的存档验证能继续航行、购买并保留进度。首次切换没有同格式的历史工件时，以兼容当前存档的修复构建恢复。工件过期后需重新构建并验收。在线页首次加载后可断网继续当前会话，断网重新打开请使用完整离线包。

首次公开发布的 v3 存档兼容样本来自提交 `17ad63e0`。验证回退时可从发布页下载 `singularity-harvest-1.1.0-rc.2.zip`，核对 ZIP 的 SHA-256 为 `ab5f5be87dd4a201f6d7db9718e8677b1237399a63c9b7578e7cdba7383c1c0b`，解压后使用独立浏览器存档测试。[候选版与离线包](https://github.com/zhulongqihan/singularity-harvest/releases/tag/v1.1.0-rc.2)

[查看世界观设计与调研依据（含结局）](docs/LORE_BIBLE.md)
