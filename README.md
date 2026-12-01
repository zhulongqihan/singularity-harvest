# 奇点收割 · SINGULARITY

一款可以在浏览器直接游玩的短篇主动增量游戏。按住吸积，松手坍缩。一次收割从 20 秒开始，留下的星尘与暗核可用于探索下一片星图。

**[在线试玩](https://zhulongqihan.github.io/singularity-harvest/)**

![开屏的程序化黑洞与吸积盘](docs/screenshots/01-title.png)

## 第一次跃迁

1. 点击「启动奇点」，移动指针寻找成群的青晶。手机上直接按住并拖动。
2. 按住左键或空格，等星骸绕视界成环再松手。捕获越多，冲击范围与星尘倍率越高。
3. 回合结束后进入技能星图。扩张视界可以吸住更远的晶体，时间膨胀会延长下一次收割。
4. 从星域生态分支解锁暗物质彗星。看到紫色预警时提前截住航线，打碎彗核获取暗核。
5. 双星伴生奇点、超新星射线、链爆盛宴，点亮其中两个，再积攒 6,000 星尘和 12 暗核，即可触发宇宙大坍缩。通关后每完成一次无尽收割，超载层级上升一级。

![红核触发连锁冲击波](docs/screenshots/03-collapse-chain.png)

## 技能星图

24 个节点分布在引力、武装、生态、自动化四条分支。带青金呼吸环和亮点的节点可立即升级，实心金环与 MAX 表示已满级。单击查看下一级效果与费用，再点一次即可购买，双击也可直接升一级。

![可平移、缩放的迷雾星图](docs/screenshots/04-skill-tree.png)

| 操作 | 输入 |
| --- | --- |
| 移动主奇点 | 移动鼠标 / 触屏拖动 |
| 蓄力与释放 | 按住及松开左键、触屏或空格 |
| 开局 / 跳过战报 / 再次跃迁 | 空格或界面按钮 |
| 平移 / 缩放星图 | 拖拽 / 滚轮或星图缩放按钮 |
| 星图居中 | R |
| 切换静音 | M |
| 调节音量、重置存档 | 右上设置 |

进度保存在当前浏览器的本站本地存储中。重置存档需要二次确认。

## 本地运行

已有构建的电脑可以直接双击项目根目录的 `index.html` 离线游玩。首次下载源码时，先执行 `npm ci` 和 `npm run build` 生成离线版。也可以把整个 `dist/` 文件夹复制到另一台电脑，双击其中的 `index.html`。

使用 Node.js 24 和 npm。在项目目录执行：

```sh
npm ci
npm run dev
```

物理引擎采用可注入随机种子的 60 Hz 固定步长。深空、引力透镜吸积盘、晶体和辉光均通过 Canvas 2D 生成。音效使用 Web Audio API 实时合成。

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

保持预览服务运行，在另一个终端执行浏览器验收。默认访问 4173 端口，可用 `PLAYTEST_URL` 指定其他预览地址，`CHROME_PATH` 可指定本机 Chromium 内核浏览器。截图将写入 `docs/screenshots/`。

```sh
npx playwright install chromium
npm run playtest
```

推送到 `main` 后，GitHub Actions 会运行测试和构建，再将 `dist/` 发布到 GitHub Pages。

### M2 验测

`npm run playtest` 包含浏览器实操、断网双击启动、四种窗口尺寸的拾取目标校验、个人纪录和连续两层超载结算。另有两个可独立运行的专项检查。

- `node scripts/render-benchmark.mjs` 在 1920×1080、DPR 1 下分别采样后期实战与对象池满载场景，输出实际 FPS、帧间隔和主线程耗时。默认使用无头 Chromium。
- `npx playwright install chromium firefox webkit` 后运行 `node scripts/audio-check.mjs`，检查限频、蓄力包络、购买琶音、终局音景和游戏事件接线。缺少 Web Audio API 的浏览器单列静音回退结果。
