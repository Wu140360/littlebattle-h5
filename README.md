# 小小战役 · Cocos2d-html5 移植版

将 `小小战役.apk`（Cocos2d-x 2.x 原生安卓塔防游戏，包名 `org.cocos2dx.LittleBattle`）按原样移植为 H5 游戏。
运行时使用 Cocos2d-x 官方 HTML5 分支 **Cocos2d-html5 v2.2.3**（`frameworks/cocos2d-html5`），没有使用 Cocos Creator 等新引擎重写。
原始 APK 的 `assets/` 资源（CocoStudio GUI JSON、TexturePacker plist、关卡 XML、i18n、音乐音效）保持原文件不动，直接在浏览器里解析加载。

## 运行

需要用 HTTP 静态服务器打开（`file://` 下无法读取资源 / 播放音频）：

```bash
cd littlebattle-h5
python -m http.server 8765
# 浏览器访问 http://127.0.0.1:8765/index.html
```

## 目录结构

```
littlebattle-h5/
├── index.html                  # 960x640 canvas + Cocos2d-html5 启动
├── cocos2d.js                  # ccConfig / appFiles（engineDir 指向本地 cocos2d-html5）
├── main.js                     # cc.Application：设置 960x640 SHOW_ALL、加载 Data/Store、进入 BootScene
├── frameworks/cocos2d-html5/   # 官方 Cocos2d-html5 v2.2.3 源码（未改动）
├── assets/                     # APK 原始 assets（未改动）
└── src/
    ├── core/utils.js           # LB 常量/工具：UI 加载(UILayer 包装)、plist 预注册、弹窗、i18n 格式化
    ├── core/ui.js              # Toast、Alert、触摸拦截层
    ├── core/data.js            # 解析 i18n/cn.xml、leveldescription_cn.xml、config.xml、mapXXXXX.xml
    ├── core/store.js           # localStorage 存档（星级/最佳时间/解锁/设置/宝石）
    ├── resource.js             # 资源清单、图片预加载、SpriteFrame plist 注册、音乐/音效
    ├── game/entities.js        # 战斗核心模拟 LB.Core（建筑、士兵、训练、产粮、箭塔、AI、技能、占点）
    ├── scenes/boot.js          # 启动加载页
    ├── scenes/stage.js         # 世界地图关卡选择（leveldisplay.json 原版 UI）+ 出征面板（tobattle.json）
    └── scenes/battle.js        # 战场渲染（5x5 地形瓦片、装饰、建筑/兵种动画、HUD、暂停/信息/确认/胜负面板）
```

## 已实现的原版内容

- **资源与数据**：全部 30 关 × 普通/困难共 60 张地图（`level/mapXXXXX.xml`）的地形 25 瓦片、装饰、建筑/雕像/跳板/广场、路径邻接与兵营/英雄初始配置；`config.xml` 建筑与兵种属性；`i18n/cn.xml` 中文文案；TexturePacker plist 图集。
- **界面**：启动页；世界地图（可拖拽平移、关卡标记、解锁/通关旗帜、玩家名与修改名称、声音/音乐开关、商店/英雄/强化/成就占位弹窗）；出征面板（关卡名/描述/缩略图/推荐兵力/难度切换/开始战斗）；战斗 HUD（主堡/食物/时间/宝石/兵力、底部建筑信息/技能、缩放按钮）。
- **战斗规则**（数值与逻辑按 `lib/game.so` 反编译复原）：
  - 兵种：步兵（warrior）、弓手（archer）、武士/巨人（duzi）及 AI 的骷髅、圣骑、死亡猎手、泰坦、Tvastar、龙、法师等；属性公式 `hp=(energy/7+20)*hpMul[lv]`、`atk=(strength/12+4)*atkMul[lv]`、`speed=40*(vigor/100+1.1)*spdMul[lv]`，兵种克制表取自 `config.xml`。
  - 建筑：地基(space)、农场(mine)、箭塔(tower，10/15 级变为迫击炮/法师塔)、兵营(barrack)、主堡(castle)；建造消耗 10 驻军并继承升级等级；拆除返还 `sale*(1+0.15*lv)`；摧毁后需 10 己方士兵重建/占领。
  - 兵营训练（按 `trainMs[lv]` 周期、消耗食物、上限 150）、农场每 5 秒产粮、箭塔自动索敌攻击（随等级提高攻速/射程/伤害）。
  - 派遣：选择己方建筑 →「派遣/移动」→ 点击目标据点，士兵沿地图 path 寻路行军，途中遇敌/受阻就近作战，到达后驻守、攻打或占领（空地基/雕像/跳板/广场规则）。
  - 技能（消耗 20 宝石）：圣光（治疗建筑与周围友军）、征兵（+10 骷髅兵）、加速（周围友军 15 秒加速）。
  - AI 机器人按 `army_size` 周期派兵、选择目标并建造；主堡全灭判负、敌方主堡全灭判胜、超时判负；按用时结算 1~3 星。
  - 暂停/继续/重新开始/退出关卡、拆除确认、信息面板（能量/力量/活力进度条与说明）、胜负结算面板、本地存档与关卡解锁、宝石奖励。
- **音频**：使用原版 `.ogg` 音乐（stageui/bgm）与音效（攻击/建造/按钮/胜负等），由 Cocos2d-html5 的 WebAudioEngine 播放。

## 反编译依据（未提交的 `work/` 目录）

逆向分析在 `../work/` 完成（WSL 独立目录 `/opt/lb-tools` 中的 Ghidra 12.2 + JDK 25，未改动 WSL 原用户目录）：

- `work/analysis/decomp`, `decomp2`, `decomp3`, `decomp4`：`libgame.so` 的符号/反编译结果，覆盖 `uGameScene`、`uSceneBuilding`、`uSceneBarrack`、`uSceneMine`、`uSceneArrowTower`、`uSceneWarrior`、`uRobot`、`uMainUI`、`uVictory`、`uLost`、`uToBattle` 及原生 CocoStudio UI 读取/布局函数。
- 关键还原点：兵种属性倍率表、训练/产粮/箭塔/克制公式、`uMainUI::onEnter/show_info/on_pause` 中信息面板与暂停面板从屏幕外滑入/滑出的位置（闭合 y=782/900，打开目标 y=469/540）、`uLost` 依赖相对布局、`main_ui.json` 中上下文按钮使用编辑器 x/y 绝对位置而非过期的相对边距等。

## 已知差异与限制

- 原版联网/内购/广告/排行榜/英雄抽取/账号登录等在线功能不包含；地图上的商店、强化、英雄、幸运罗盘、成就入口保留原版位置并弹出“移植版暂未开放”说明。
- 关卡外的主堡经营成长（`uUpgradeUI`/`uHeroUI` 等）未完整实现，玩家建筑初始等级沿用默认 5；关卡内战斗按原版规则运行。
- 原版建筑上下文菜单使用代码动态创建的 `newui` 节点；本移植版复用 `main_ui.json` 中现成的 product/build/sell/moveTo/info 按钮布局。
- 原版部分特效/粒子与过场动画在 Cocos2d-html5 v2.2.3 下用 Sprite/帧动画与位移缩放近似；音效已简化按兵种/动作节流播放。
- 反编译中部分与 `libgame.so` 数据段/静态表相关的数值（如个别兵种训练时间表）为按经验拟合，整体节奏与原版可能存在细微差异。

## 验证

使用无头 Edge（Playwright-core + SwiftShader）跑通了完整链路：启动加载 → 世界地图拖拽/点击关卡 → 出征面板 → 进入第 1 关 → 选主堡/派遣/占领空地基/建农场/产粮/建兵营/切兵种训练/拆除确认/信息面板/暂停继续退出/圣光与征兵技能/胜利与失败结算/返回世界地图与存档写入；同时批量解析了全部 60 张地图 XML 无报错。
