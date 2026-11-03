# 自绘下拉刷新 · 视觉与交互规格

> 适用页面：`pages/home/home`（后续 `pages/log/log`、`pages/garden/garden` 可原样复用）
> 单位：全文尺寸统一 **rpx**（750rpx = 屏宽）；凡涉及底层 API 的 px 值会同时标注换算
> 作者：郝美琳（UI） ｜ 交付对象：寇豆码（开发）
> 状态：**待主理人确认第 2.2 节「位置决策」后开工**

---

## 1. 结论速览

| 项目 | 决策 |
|---|---|
| 指示器位置 | **自绘顶栏正下方**，从顶栏底边「抽」出来；顶栏改为固定在页面顶部（不随内容滚走） |
| 视觉母题 | **「露珠 · 抽芽」**：一颗水珠 + 一条会抽长的芽茎 + 两片会张开的叶子 + 一条向两侧生长的藤线（进度条） |
| 核心动效 | 下拉：**芽随手指抽长**（高度/叶子/藤线全部绑定下拉进度 p）；达标：**水珠鼓一下**；刷新中：**芽循环「抽长—展叶—回落」**（不用转圈，不用系统 spinner）；完成：**芽变对勾 + 水珠鼓一次 + 外扩一圈涟漪** |
| 实现方案 | `scroll-view` 自定义下拉刷新（`refresher-enabled` + `refresher-default-style="none"` + `slot="refresher"`），**移除 `enablePullDownRefresh`** |
| 新增图标 | **不需要**。①~③ 用纯 CSS 形状画的芽（因为图标是整张 data-URI 图，无法拆分笔画做动画）；④ 复用 `utils/icons.js` 里已有的 `check`；失败态用文字「!」 |
| 暗色 | 全程用现有 token，另加 2 个本地变量做高光/阴影压暗，在 `pages/home/home.wxss` 里用 `.dark .pr-xxx{}` 覆盖，**不动 `app.wxss`** |

---

## 2. 为什么必须自绘、以及指示器放哪

### 2.1 为什么不能用系统自带的

依据（微信官方 + 社区实测，非我推测）：

1. **原生指示器不可定制**：页面级下拉刷新的 loading 由微信客户端绘制，**不是页面里的 DOM 节点**，改不了宽高、间距，也换不掉图标。能通过 `window`/页面 json 调的只有 `backgroundColor`（背景色）和 `backgroundTextStyle`（只接受 `dark` / `light` 两个明暗值）。
   来源：微信开放文档 · scroll-view <https://developers.weixin.qq.com/miniprogram/dev/component/scroll-view.html>（`refresher-default-style` 条目写明默认会渲染「系统自带的旋转圆圈」，设 `none` 才清空）；`backgroundTextStyle` 只有 `dark|light` 说明见同站《窗口配置》。
2. **本项目 `navigationStyle: custom` + 自绘顶栏**（`app.json` 第 10 行、`pages/home/home.wxml` 第 3–11 行）。自绘顶栏会**盖住**原生那三个点（社区结论：自定义导航 + `enablePullDownRefresh` 时，iOS 要拉很长才看得到三个点，Android 从屏幕顶部下拉时三个点被导航栏压住），所以现在虽然 `home.json` 里开着 `enablePullDownRefresh: true`，用户大概率什么反馈都看不到，或只看到一点点。
   依据性质：**社区经验，非官方结论**（uni-app 文档及其转载、《微信小程序胶囊按钮自定义导航栏》系列），所以下一步必须由开发在 iOS / Android 真机各跑一次确认现状。
3. 结论：想要「看得见、且好看」的反馈，**只能自绘**。

### 2.2 位置决策：为什么放在自绘顶栏「下方」

需求硬约束：**不能遮挡「生长花园」品牌名**。三个候选位置：

| 候选 | 描述 | 判断 |
|---|---|---|
| A. 顶栏**上方**（整页一起被推下去） | 顶栏跟着内容一起被推下去，指示器占据最顶部一条（含状态栏区） | ❌ 不推荐。状态栏本身就有 88–118rpx 高（随机型），指示器只能在这条细缝里露一点点；而且画面视觉上被系统状态栏的时间/电量压着 |
| **B. 顶栏下方（本规格采用）** | 顶部 `*status bar* + 自绘顶栏` 固定在页面顶端不滚走，指示器从**顶栏底边**抽出来，内容区整体下移 | ✅ **采用** |
| C. 浮层盖在内容上 | 指示器 `position:fixed` 悬浮，内容不动 | ❌ 不可行：要做到这个必须自己接管手势（页面级下拉拿不到 `dy`），成本和 bug 面都远大于收益 |

**选 B 的三条理由：**

1. **零冲突**：指示器永远在品牌名下方那条边之外，既不压「生长花园」，也不进状态栏区，任何机型都不会打架。
2. **行程可控且手感正常**：脱离状态栏之后，指示器可用高度是完整的 120rpx（60px），下拉总行程 = 60px，和微信原生（默认阈值 45px）同一量级，手指不用拉很长。
3. **最像「生长花园」**：像从屋檐下抽出一条藤——拉动时有"从顶栏里长出来"的方向感，这是 A 方案做不到的记忆点。

**代价（必须先跟客户讲清楚）**：顶栏从「跟着内容滚走」变成「常驻顶端」，可视内容区永久少约 100rpx。**如果不接受这个变化，回退到方案 A′（见第 3.4 节），数字已一并给出。**

---

## 3. 结构与关键数值

### 3.1 DOM 结构（方案 B）

```
.app  (height:100vh; display:flex; flex-direction:column; 背景渐变不变)
├─ .topbar                       ← 移出滚动容器，固定在顶端（含 sbH 状态栏高度）
└─ scroll-view.pr-scroll         ← flex:1; min-height:0
   ├─ view[slot=refresher].pr-band   ← 自绘指示器（高度固定 120rpx，overflow:hidden）
   └─ view.pr-body                   ← 原页面内容整体搬进来
        (baby-prompt / ov-card / 各 section …)
.fixed 层（sheet-mask / sheet / modal / toast / undo / ftbar）保持在 .app 下、scroll-view 之外
```

> 关键点：用 **flex 列布局**给 scroll-view 撑高，**不要**在 JS 里算 `height: calc(100vh - xxx)`。理由：不用测顶栏实际高度、不用管 `sbH` 机型差异，也不会因为以后顶栏多一行文案就算错。
> 注意：现在 `home.wxml` 里那些 `position:fixed` 的弹层必须留在 scroll-view **外面**，否则会被滚动容器裁掉。

### 3.2 关键数值表

| 名称 | 值（rpx） | 值（px@375pt） | 说明 |
|---|---|---|---|
| `refresher-threshold` | **120** | 60 | 下拉到此距离松手即触发；**同时也是指示器的最大高度**（一套数字，不用记两个） |
| 指示器带高 `H` | **120** | 60 | `slot="refresher"` 容器固定高度，`overflow:hidden` |
| 触发判定进度 `p` | `p = dy / 120rpx` | `p = dy / 60` | `0 ≤ p ≤ 1`，在 WXS 里算 |
| 水珠直径 | 64 | 32 | 正圆，`border-radius:50%` |
| 水珠内图形区 | 40 | 20 | 装「芽」或「对勾」 |
| 芽茎 | 4 × 22 | 2 × 11 | `border-radius:4rpx`，`transform-origin:bottom` |
| 单片叶子 | 20 × 13 | 10 × 6.5 | 用 `border-radius:0 100% 0 100%` 做叶片形，左右镜像 |
| 藤线（进度线） | 高 4，宽 0 → 240 | 2 / 0 → 120 | `border-radius:4rpx`，跟随 p 从中间向两侧长开 |
| 文案字号 | 26 | 13 | ① ③ 用 `--ink-2`；② ④ 用 `--leaf-d` + 字重 800 |
| 指示器中轴线水平位置 | 居中 | 居中 | 左右保留 `--app` 的 36rpx 内边距即可（视觉居中） |
| 状态③最短展示时长 | — | **700ms** | 见 4.3，防止秒回数据时动画闪一下 |
| 状态④停留 | — | **480ms** | 之后才置 `refresher-triggered=false` |
| 失败态停留 | — | **900ms** | |
| 收回 | — | 客户端控制，约 200–300ms | `refresher-triggered=false` 触发，**CSS 无法改时长，别试图用 transition 覆盖** |

### 3.3 缓动曲线（全部写成显式 `cubic-bezier`，不要用 `ease` 让实现自由发挥）

| 用途 | 时长 | 曲线 |
|---|---|---|
| 达标「水珠鼓一下」 | 220ms | `cubic-bezier(.34,1.35,.5,1)`（带一次轻过冲） |
| 刷新中 芽茎循环 | 1200ms | `cubic-bezier(.4,0,.35,1)` `infinite` |
| 刷新中 展叶循环 | 1200ms，`delay 120ms / 240ms` | `cubic-bezier(.34,1.3,.5,1)` `infinite` |
| 刷新中 水珠呼吸 | 1200ms | `ease-in-out` `infinite` |
| 刷新中 藤线跑光 | 1400ms | `linear` `infinite` |
| 完成「鼓 + 定形」 | 320ms | `cubic-bezier(.34,1.35,.5,1)` 1 次 |
| 完成 涟漪外扩 | 380ms | `cubic-bezier(.2,.7,.3,1)` 1 次 `forwards` |
| 整条带 opacity 过渡 | 180ms | `ease` |

### 3.4 备选方案 A′（若客户不接受「顶栏常驻」）

结构改回：顶栏**留在滚动容器内**，指示器整条贴在页面最顶端（含状态栏那条缝）。数值变化：

| 名称 | A′ 取值 |
|---|---|
| 顶栏 | 仍在 `scroll-view` 内第一位结点，行为与今天一致（会滚走） |
| 带高 `H` | `sbH(px)` **+** 96rpx（状态栏区留白 + 96rpx 可见图形区） |
| `refresher-threshold` | 同上，`≈ 44px + 48px = 92px` 左右，**要在真机上按机型取值**（`sbH` 每台机器不同，得用 setData 传进去） |
| 其余组件尺寸 | 全部不变 |

> 我不推荐 A′ 的原因：`refresher-threshold` 变成随机型变化的值，露出的高度在不同手机上不一致（刘海机型和普通机型差 30px 以上），而且可选择区间更大更容易拉过头。**先确认 B，A′ 只作为客户否决 B 时的退路。**

---

## 4. 四态（+失败态）详细规格

统一约定：`p = min(dy / 60px, 1)`，在 WXS 里算好后写入内联 style。

### 4.1 状态① · 下拉中（未达阈值，0 ≤ p < 1）

**用户看到的**：手指往下拖，顶栏底边像掀开一条缝，缝里露出水珠和一条正在抽长的芽，底下还有一条向两侧长开的藤线。拉多少，长多少。

逐个元素的映射（全部写进 WXS，逐帧更新，**不走 setData**）：

| 元素 | 计算式 | 备注 |
|---|---|---|
| 整条带 | 高度 = `dy`，内容底对齐（像从缝里抽出来） | 由 scroll-view 原生位移驱动，不要自己 translate |
| 水珠 `.pr-drop` | `transform: scale(0.5 + 0.5p)`；`opacity: min(p/0.5, 1)` | p=0.5 时就完全不透明 |
| 芽茎 `.pr-stem` | `transform: scaleY(p)`；`transform-origin: bottom`；`opacity: min(p/0.35,1)` | 从下往上抽长 |
| 左叶 / 右叶 | `opacity: clamp((p-0.55)/0.45, 0, 1)`；`transform: rotate(±(26-26p)) scale(0.6+0.4p)` | p<0.55 不出现，过半后展开转正 |
| 藤线 `.pr-vine` | `width: 240rpx * p`；`opacity: p` | 居中向两侧长开，同时充当「还差多少才够」的进度条 |
| 文案 | 「**下拉刷新**」，24rpx→26rpx 之间由 prototype 定，颜色 `--ink-2` | |

### 4.2 状态② · 达到阈值（`p ≥ 1`，待松手）

**触发**：WXS 里判断 `dy >= 60`，通过 `callMethod` 只通知一次；Skyline 下也可另接 `bind:refresherwillrefresh`（官方文档标注 **2.29.0 起、Skyline 专有**，WebView 拿不到，别依赖它）。

**视觉变化**（一次性，220ms）：
- 水珠播 `pr-pop`（`scale 1 → 1.16 → 0.97 → 1`），同时 `border-color` 从 `--leaf-l` 变 `--leaf`，光环 `box-shadow` 加一档（`0 0 0 6rpx var(--leaf-xxl)` 出现一次即退）
- 两片叶子转到 0°、`scale(1)`（长到位）
- 藤线满宽 240rpx，右端出现一枚 `--blossom` 色 12rpx 小花苞（=「够了」的信号）
- 文案换「**松手刷新**」，`--leaf-d`、字重 800，整段上移 8rpx
- 可选：`wx.vibrateShort({type:'light'})`，**只在穿过阈值那一瞬间**触发一次，别每次 pulling 都震

### 4.3 状态③ · 刷新中（`refresher-triggered = true`）

**用户看到的**：指示器和内容都停在拉开的位置（第一屏下移 120rpx），水珠微微呼吸，里面的芽**一遍遍抽长、展叶、回落**，藤线上有一道亮光从左往右跑。

| 元素 | 关键帧 | 参数 |
|---|---|---|
| 水珠 | `pr-breathe` | `scale 1 → 1.06 → 1` + 阴影同步呼吸，1200ms `ease-in-out` `infinite` |
| 芽茎 | `pr-stem` | `scaleY .18 → 1 → .94 → .18`，opacity `.45 → 1 → .45`，1200ms `cubic-bezier(.4,0,.35,1)` `infinite` |
| 左叶 | `pr-leaf-l` | `rotate(-26°) scale(0)` → `rotate(0) scale(1.08)` → `scale(1)` → 回(0)，1200ms，`delay 120ms` |
| 右叶 | `pr-leaf-r` | 同上镜像，`delay 240ms` |
| 藤线 | 满宽；内部再叠一条 `.pr-shimmer`（宽 40%，更亮的渐变），`translateX(-260rpx → 260rpx)` 1400ms `linear` `infinite` | 只对这一个元素做 translate，是合成层，性能好 |
| 文案 | 「**正在刷新…**」，`--ink-2`，26rpx | |

**⚠ 最短展示 700ms（重要，别省）**
`home.js` 现有下拉逻辑（`onPullDownRefresh`，第 429 行）里，**没开多端同步时是本地 `loadRecent()`，瞬间就返回**；开了同步也可能命中 1500ms 防抖窗口直接 `wx.stopPullDownRefresh()`。如果不做兜底，③会闪一下就没、④也跟着闪，看起来像 bug。
**规格**：进入③时记 `t0`；数据回来后若 `Date.now() - t0 < 700`，补足剩余时间再进④。命中防抖分支时（压根没真刷新）**也要走完 ③→④**，保持反馈一致。

**⚠ 兜底超时**：③持续超过 15s 没有结果 → 转失败态（见 4.5）。8s 以内不要提示，让藤线上的跑光继续转就行（不要加倒计时数字，那是另一种焦虑）。

### 4.4 状态④ · 完成（成功反馈 + 收回）

- 数据到位后 `setData({ 'pull.state': 'done' })`，指示器**仍停在拉开位置**，播：
  - 芽换掉，改渲染 `icons.js` 的 **`check`**（已有，不需要新图标），白色，`stroke-width 2`
  - 水珠背景切成 `linear-gradient(150deg, var(--leaf), var(--leaf-dk))`（用现有 banner 同款渐变，全站一致），播 `pr-done` 320ms
  - 外扩涟漪 `.pr-ripple`：`border 2rpx solid var(--leaf-l)`，`scale .7 → 2`，`opacity .55 → 0`，380ms
  - 文案「**已更新**」，`--leaf-d`，字重 800
- 停留 **480ms** → `setData({ 'pull.triggered': false })` → 由客户端执行收回动画；**收回期间不要再 setData 改文案**（会被看到文字突变）
- `bind:refresherrestore` 里重置 `pull.state` 回 `idle`、清掉 WXS 写过的内联样式

### 4.5 状态⑤ · 失败（必须设计，别漏）

- 触发：`sync.pullNow()` reject、或③超时 15s
- 视觉：水珠底 `--warn-bg`、描边 `--warn-line`；中心不是图标，直接写文字「**!**」（36rpx，字重 800，`--warn`）；不播扩散涟漪，改为水珠自己轻轻横向抖一下（`translateX(±4rpx)` 两来回，240ms）——off的形态要和成功区分开
- 文案「**刷新失败，下拉重试**」，`--warn`，26rpx，字重 700
- 停留 **900ms** 后收回

> 浅色下 `--warn(#B4553F)` 在 `--bg(#F3EFE4)` 上约 4.0:1，低于正文 4.5:1，但因为它是瞬时大字号提示（26rpx + 700 字重），可接受；暗色下 `--warn(#FF9E86)` 在 `#171D14` 上约 7:1，很好。**这条是我主动交代的取舍，不是漏算。**

---

## 5. 可直接落地的代码

> 下面几段代码的目标只有一个：让开发能 1:1 还原，不用回头问「这里到底多大」。变量名统一带 `pr-` 前缀，避免和现有样式撞车。

### 5.1 WXML（`pages/home/home.wxml`）

```xml
<!-- 顶栏：移出滚动容器 -->
<view class="topbar" style="padding-top:{{sbH}}px">
  <view class="sprout"><image src="{{sproutIcon}}" /></view>
  <view class="topbar-main">
    <view class="brand-name">生长花园</view>
    <view class="brand-sub">…</view>
  </view>
</view>

<scroll-view class="pr-scroll" scroll-y
  refresher-enabled="{{true}}"
  refresher-default-style="none"
  refresher-threshold="120rpx"
  refresher-background="transparent"
  refresher-triggered="{{pull.triggered}}"
  bindrefresherpulling="{{prwxs.onPulling}}"
  bindrefresherrefresh="onPullRefresh"
  bindrefresherrestore="onPullRestore"
  bindrefresherabort="onPullRestore">
  <!-- 自绘指示器：★ slot 结点必须常驻，不要加 wx:if（会丢 slot 绑定） -->
  <view slot="refresher" class="pr-band pr-s-{{pull.state}}">
    <view class="pr-row">
      <view class="pr-drop">
        <view class="pr-sprout" wx:if="{{pull.state!=='done' && pull.state!=='fail'}}">
          <view class="pr-leaf pr-leaf-l"></view>
          <view class="pr-leaf pr-leaf-r"></view>
          <view class="pr-stem"></view>
        </view>
        <image wx:elif="{{pull.state==='done'}}" class="pr-check" src="{{checkIcon}}" />
        <text wx:else class="pr-bang">!</text>
        <view class="pr-ripple" wx:if="{{pull.state==='done'}}"></view>
      </view>
      <text class="pr-text">{{pull.label}}</text>
    </view>
    <view class="pr-vine"><view class="pr-shimmer"></view></view>
  </view>

  <view class="pr-body">
    <!-- 原页面的 baby-prompt / ov-card / section … 原样搬进来 -->
  </view>
</scroll-view>

<wxs module="prwxs" src="./pull-refresh.wxs" />
```

### 5.2 WXSS（`pages/home/home.wxss`）

```css
/* ---------- 容器：用 flex 撑高，别在 JS 里算 height ---------- */
.app{height:100vh;display:flex;flex-direction:column;padding-bottom:0;}
.topbar{flex:none;}                       /* 顶栏常驻 */
.pr-scroll{flex:1;min-height:0;}          /* ★ min-height:0 不能省，否则 flex 子项撑不开 */
.pr-body{padding-bottom:calc(160rpx + env(safe-area-inset-bottom));}

/* ---------- 指示器 ---------- */
.pr-band{
  --pr-hi:rgba(255,255,255,.65);          /* 水珠左上高光 */
  height:120rpx;overflow:hidden;
  display:flex;flex-direction:column;align-items:center;justify-content:flex-end;
  gap:12rpx;padding:0 36rpx;box-sizing:border-box;
  transition:opacity .18s ease;
}
.pr-row{display:flex;align-items:center;gap:14rpx;height:64rpx;}

/* 水珠 */
.pr-drop{
  position:relative;width:64rpx;height:64rpx;border-radius:50%;flex:none;
  border:2rpx solid var(--leaf-l,#A9C88C);
  background:radial-gradient(120% 120% at 32% 26%,var(--pr-hi) 0%,var(--leaf-l,#A9C88C) 52%,var(--leaf,#7BA05B) 100%);
  box-shadow:0 6rpx 18rpx var(--glow-3,rgba(123,160,91,.18));
  display:flex;align-items:center;justify-content:center;
}
/* 芽：纯 CSS 形状（图标是整图，拆不了笔画，必须自己画） */
.pr-sprout{position:relative;width:40rpx;height:40rpx;display:flex;align-items:flex-end;justify-content:center;}
.pr-stem{width:4rpx;height:20rpx;border-radius:4rpx;background:linear-gradient(180deg,var(--leaf-l,#A9C88C),var(--leaf-d,#4A6B3A));transform-origin:bottom;transform:scaleY(.18);opacity:.45;}
.pr-leaf{position:absolute;bottom:14rpx;width:20rpx;height:13rpx;background:linear-gradient(135deg,var(--leaf-l,#A9C88C),var(--leaf,#7BA05B));border-radius:0 100% 0 100%;opacity:0;}
.pr-leaf-l{right:50%;transform-origin:right bottom;transform:rotate(-26deg) scale(0);}
.pr-leaf-r{left:50%;transform-origin:left bottom;border-radius:100% 0 100% 0;transform:rotate(26deg) scale(0);}
.pr-check{width:32rpx;height:32rpx;}
.pr-bang{font-size:36rpx;font-weight:800;color:var(--warn,#B4553F);line-height:1;}
.pr-ripple{position:absolute;left:0;top:0;right:0;bottom:0;border-radius:50%;border:2rpx solid var(--leaf-l,#A9C88C);animation:pr-ripple .38s cubic-bezier(.2,.7,.3,1) forwards;}

/* 文案 */
.pr-text{font-size:26rpx;color:var(--ink-2,#7A8676);line-height:1.3;}

/* 藤线（进度条） */
.pr-vine{position:relative;height:4rpx;border-radius:4rpx;overflow:hidden;width:0;background:linear-gradient(90deg,transparent,var(--leaf-l,#A9C88C),var(--leaf,#7BA05B),var(--leaf-l,#A9C88C),transparent);}
.pr-shimmer{position:absolute;top:0;bottom:0;width:40%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.75),transparent);}

/* ---------- 状态样式 ---------- */
.pr-s-idle{opacity:0;}
.pr-s-pulling{opacity:1;}
.pr-s-armed{opacity:1;}
.pr-s-armed .pr-drop{border-color:var(--leaf,#7BA05B);animation:pr-pop .22s cubic-bezier(.34,1.35,.5,1);}
.pr-s-armed .pr-text{color:var(--leaf-d,#4A6B3A);font-weight:800;transform:translateY(-8rpx);}
.pr-s-refreshing .pr-drop{animation:pr-breathe 1.2s ease-in-out infinite;}
.pr-s-refreshing .pr-stem{animation:pr-stem 1.2s cubic-bezier(.4,0,.35,1) infinite;}
.pr-s-refreshing .pr-leaf-l{opacity:1;animation:pr-leaf-l 1.2s cubic-bezier(.34,1.3,.5,1) .12s infinite;}
.pr-s-refreshing .pr-leaf-r{opacity:1;animation:pr-leaf-r 1.2s cubic-bezier(.34,1.3,.5,1) .24s infinite;}
.pr-s-refreshing .pr-shimmer{animation:pr-shimmer 1.4s linear infinite;}
.pr-s-done .pr-drop{background:linear-gradient(150deg,var(--leaf,#7BA05B),var(--leaf-dk,#4A6B3A));border-color:var(--leaf-dk,#4A6B3A);animation:pr-done .32s cubic-bezier(.34,1.35,.5,1);}
.pr-s-done .pr-text{color:var(--leaf-d,#4A6B3A);font-weight:800;}
.pr-s-fail .pr-drop{background:var(--warn-bg,#FBE7E0);border-color:var(--warn-line,#E8B4A4);animation:pr-shake .24s ease 2;}

/* ---------- 关键帧（开发照抄，别改成长/spring/其他感觉词） ---------- */
@keyframes pr-pop{0%{transform:scale(1)}40%{transform:scale(1.16)}70%{transform:scale(.97)}100%{transform:scale(1)}}
@keyframes pr-stem{0%{transform:scaleY(.18);opacity:.45}42%{transform:scaleY(1);opacity:1}62%{transform:scaleY(.94)}100%{transform:scaleY(.18);opacity:.45}}
@keyframes pr-leaf-l{0%{transform:rotate(-26deg) scale(0);opacity:0}30%{transform:rotate(0) scale(1.08);opacity:1}52%{transform:rotate(0) scale(1)}82%{transform:rotate(0) scale(1);opacity:1}100%{transform:rotate(-26deg) scale(0);opacity:0}}
@keyframes pr-leaf-r{0%{transform:rotate(26deg) scale(0);opacity:0}30%{transform:rotate(0) scale(1.08);opacity:1}52%{transform:rotate(0) scale(1)}82%{transform:rotate(0) scale(1);opacity:1}100%{transform:rotate(26deg) scale(0);opacity:0}}
@keyframes pr-breathe{0%,100%{transform:scale(1);box-shadow:0 6rpx 18rpx var(--glow-3)}50%{transform:scale(1.06);box-shadow:0 10rpx 26rpx var(--glow-3)}}
@keyframes pr-shimmer{0%{transform:translateX(-260rpx)}100%{transform:translateX(260rpx)}}
@keyframes pr-done{0%{transform:scale(1)}38%{transform:scale(1.24)}68%{transform:scale(.95)}100%{transform:scale(1)}}
@keyframes pr-ripple{0%{transform:scale(.7);opacity:.55}100%{transform:scale(2);opacity:0}}
@keyframes pr-shake{0%,100%{transform:translateX(0)}25%{transform:translateX(-4rpx)}75%{transform:translateX(4rpx)}}

/* ---------- 暗色：只提/压这几个，不动 app.wxss ---------- */
.dark .pr-band{--pr-hi:rgba(255,255,255,.20);}
```

### 5.3 WXS（`pages/home/pull-refresh.wxs`）

```js
var TRIGGER = 60;            // px，等于 120rpx（375pt 屏）
var armed = false;           // 本次下拉是否已经报过「达阈值」

function clamp(v){ return v < 0 ? 0 : (v > 1 ? 1 : v); }

function onPulling(e, owner){
  var dy = e.detail.dy || 0;
  var p  = clamp(dy / TRIGGER);
  var band  = owner.selectComponent('.pr-band');
  var drop  = owner.selectComponent('.pr-drop');
  var stem  = owner.selectComponent('.pr-stem');
  var ll    = owner.selectComponent('.pr-leaf-l');
  var lr    = owner.selectComponent('.pr-leaf-r');
  var vine  = owner.selectComponent('.pr-vine');
  if (band) band.setStyle({ height: (dy > 0 ? dy : 0) + 'px' });
  if (drop) drop.setStyle({ transform: 'scale(' + (0.5 + 0.5 * p) + ')', opacity: clamp(p / 0.5) });
  if (stem) stem.setStyle({ transform: 'scaleY(' + p + ')', opacity: clamp(p / 0.35) });
  var lop = clamp((p - 0.55) / 0.45), lsc = 0.6 + 0.4 * p, deg = 26 - 26 * p;
  if (ll) ll.setStyle({ opacity: lop, transform: 'rotate(' + (-deg) + 'deg) scale(' + lsc + ')' });
  if (lr) lr.setStyle({ opacity: lop, transform: 'rotate(' + deg  + 'deg) scale(' + lsc + ')' });
  if (vine) vine.setStyle({ width: (120 * p) + 'px', opacity: p });   // 240rpx = 120px
  if (dy >= TRIGGER && !armed) {
    armed = true;
    owner.callMethod('onPullArmed');            // 只报一次：切状态② + 轻震动
  } else if (dy < TRIGGER && armed) {
    armed = false;
    owner.callMethod('onPullDisarmed');         // 手指又往回拉：退回状态①
  }
}

module.exports = { onPulling: onPulling };
```

> `owner.selectComponent()` 只能接 **class 或 id 选择器**，且目标结点在 WXML 里必须存在（WXS 拿不到 `wx:if` 为 false 的结点）。上面 6 个结点全都是常驻结点，没有 `wx:if`，符合。
> 官方也在《scroll-view · Bug & Tip》第 6 条明确推荐：**「scroll-view 自定义下拉刷新可以结合 WXS 事件响应开发交互动画」**——走 WXS 是为了绕开「视图层↔逻辑层」的通信延迟。

### 5.4 JS（`pages/home/home.js` 增量）

```js
// data 新增
pull: { state: 'idle', label: '下拉刷新', triggered: false }

onPullArmed()   { this.setData({ 'pull.state': 'armed', 'pull.label': '松手刷新' }); wx.vibrateShort({ type: 'light' }); },
onPullDisarmed(){ if (this.data.pull.state === 'armed') this.setData({ 'pull.state': 'pulling', 'pull.label': '下拉刷新' }); },

onPullRefresh() {                       // 取代原 onPullDownRefresh()
  var that = this, t0 = Date.now();
  var done = function (ok) {
    var wait = Math.max(0, 700 - (Date.now() - t0));   // ★ 最短展示 700ms
    setTimeout(function () {
      that.setData({ 'pull.state': ok ? 'done' : 'fail', 'pull.label': ok ? '已更新' : '刷新失败，下拉重试' });
      setTimeout(function () { that.setData({ 'pull.triggered': false }); }, ok ? 480 : 900);
    }, wait);
  };
  if (this._lastPullReq && (Date.now() - this._lastPullReq) < PULL_DOWN_DEBOUNCE) {   // 复用现有防抖
    return done(true);
  }
  this._lastPullReq = Date.now();
  if (!babysync.enabled()) { this.loadRecent(); return done(true); }
  sync.pullNow().then(function () { that.loadRecent(); that.loadTodo(); done(true); })
                .catch(function () { done(false); });
},
onPullRestore() { this.setData({ 'pull.state': 'idle', 'pull.label': '下拉刷新' }); }
```

> **必须知道的一条：** 上面用了两套渲染机制，不要混用。**①状态（下拉跟随）必须走 WXS 的 `setStyle`**（见 5.3），而 **②/③/④/⑤ 的 CSS 类切换走 `setData`**。原因：拉升过程是逐帧的（60fps），走 `setData` 一定会掉帧；而 ②/③/④/⑤ 是一次性的状态切换，用 `setData` 切 class 既简单又能和 WXS 写过的内联样式天然分层。
> **注意 WXS 写过内联样式的6个结点，进出 ③ 时不要再用内联样式去改**——内联优先级高于类，会和类里的 `animation` 打架。稳妥做法：`onPullRestore` 时把这几个结点的内联样式清一遍（`setStyle({})`），或者统一让 WXS 只在 ① 状态下工作。

`pages/home/home.json`：删掉 `"enablePullDownRefresh": true`（保留 `usingComponents`）。原 `onPullDownRefresh` 方法可整体替换为 `onPullRefresh`。

---

## 6. 暗色模式

| 项 | 处理 |
|---|---|
| 取值 | **全部走现有 token**，一个硬编码色都不写（`app.wxss` 的 `.app.dark` 已经替我们把 `--leaf-l` / `--leaf-d` 反过来了：`--leaf-d:#A9C88C`、`--leaf-l:#7BA05B`） |
| 水珠左上高光 | 新增本地变量 `--pr-hi`，暗色下从 `rgba(255,255,255,.65)` 压到 `.20`。**理由**：暗背景下 .65 的白高光会过曝，水珠看着像塑料球而不是水珠 |
| halo / 描边 | **用 `--leaf-l`，不要用 `--leaf-xxl`**。理由：暗色下 `--leaf-xxl` 是 `rgba(123,160,91,.16)` 的半透明值，当光环叠在页面背景上会发脏 |
| 阴影 | 用 `--glow-3`（暗色已自动降到 `.10`），不要另写阴影色 |
| 成功态渐变 | `linear-gradient(150deg,var(--leaf),var(--leaf-dk))`，暗色下 `--leaf-dk:#27401F`，对比够 |
| 失败态 | 用 `--warn` / `--warn-bg` / `--warn-line`（`app.wxss` 第 79 行已有暗色定义） |
| 覆盖位置 | 只在 `pages/home/home.wxss` 写 `.dark .pr-band{}`，**不动 `app.wxss`** |

---

## 7. 开发必看的坑

1. **`refresher-threshold` 的单位**：官方属性表里它是 `number` 默认 `45`，而同页顶部写明「组件属性的长度单位默认为 px，2.4.0 起支持传入单位(rpx/px)」。**建议先传 `120rpx` 试，若不生效就退成数字 `60`。**这个必须真机验一次，别假设。
2. **`e.detail.dy` 的单位**：官方没有在属性表里写 `refresherpulling` 的 detail 结构（只有 Skyline 的 `refresherstatuschange` 文档写了 `{status, dy}`）。社区实现一律按 **px** 处理（`120rpx → 60px`）。**开发第一次联调请 console.log 一次 `e.detail` 确认，按实际单位改 WXS 里的 `TRIGGER`。**
3. **`slot="refresher"` 结点不能加 `wx:if`**，否则 slot 绑定会丢；要隐藏就改 class / opacity。
4. **CSS 变量能否继承进 refresher 插槽**：`--leaf` 等变量定义在 `.app` 上，而 refresher 插槽内容是 `scroll-view` 内部结点。**WebView 渲染器下能否继承到，文档没写**，这是本方案最大的未知项。
   - 首次联调必测：如果插槽内继承不到变量，**在该结点上再声明一次**（`.pr-band{--leaf:#7BA05B;--leaf-l:#A9C88C;…}`），或者给 slot 结点补 `class="app theme-{{theme}}"` 但要同时覆盖掉 `.app` 的背景/内边距/min-height。
   - 这也是我在 5.2 里所有 `var()` 都写了**兜底字面色**的原因（`var(--leaf,#7BA05B)`）——继承断了也不会变成全黑一堆。
5. **基础库版本**：refresher 系列要 **≥ 2.10.1**（官方文档标注）。请确认 `project.config.json` 的 `libVersion` 与线上用户分布，低于此版本的要有降级（降级 = 不显示自绘指示器，也不强依赖下拉：页面内已有的手动入口承担刷新）。
6. **`slot="refresher"` 结点建议永远保留**（見坑 3），`.pr-s-idle` 状态下 `opacity:0` 即可。
7. **Android 不支持 bool 属性简写**：官方建议写 `refresher-enabled="{{true}}"`，别写裸的 `refresher-enabled`。
8. **`.app` 改成 `height:100vh` + flex 之后**：`pages/home/home.wxss` 里所有依赖「页面级滚动」的东西要复查一遍——`onReachBottom`（要换成 `bindscrolltolower`）、iOS 点击状态栏回顶（**会失效**，官方文档 Bug & Tip 第 4 条就是这个意思：`scroll-view` 滚动时没法用点击状态栏回顶）。用不用接受这条，请一并进 ♖确认清单。
9. **`refresher-background`**：默认就是透明。**不要**填 `--bg` 之类的 token 变量进属性（属性是字符串，不吃 CSS 变量）；要填就填 `#F3EFE4` 这种字面值，或者直接不填让它透明，露出 `.app` 的背景渐变，视觉更整体。
10. **主题切换时应重画**：`.pr-band` 里若最终采用了「再声明一次变量」的方案，注意 token 值要随 `theme-xxx` 一起变（可参考 `themeCfg.canvasColors(theme, dark)` 的写法）。

---

## 8. 验收走查表（逐条过）

- [ ] iPhone（带刘海 / 不带刘海）、Android 各一台真机走一遍下拉
- [ ] 下拉过程中**任何时刻都看不到「生长花园」被遮住**
- [ ] 状态栏（时间/电量）不被指示器压住
- [ ] 拉到一半松手 → 不触发刷新，指示器平滑收回，无残留样式
- [ ] 拉满松手 → 进入③，第一屏下移 120rpx，不再抖动位移
- [ ] 本地数据秒回场景：③至少展示满 700ms，不闪
- [ ] 命中 1500ms 防抖场景：也走完 ③→④
- [ ] 断网：走到失败态，900ms 后收回
- [ ] 浅色 / 暗色 / 5 套主题（spring/summer/autumn/sakura/lavender）下，水珠、芽、藤线、文案都不糊不脏
- [ ] 暗色下水珠**不过曝、halo 不发脏**（重点看左上高光和光环两处）
- [ ] `position:fixed` 的 sheet / toast / ftbar / undo 全部仍在原位、不被 scroll-view 裁切
- [ ] 滚动到底、`scrolltolower`（如有上拉加载）仍正常
- [ ] 主题切换后立刻下拉，颜色跟着变
- [ ] 低端安卓上，下拉过程无掉帧（达不到就要检查①是不是把 WXS 改成了 setData）

---

## 9. 需要主理人 / 客户确认的事

① **顶栏是否接受改成常驻**（第 2.2 节 B 方案的核心代价）。不接受则回退 A′，但 A′ 的下拉行程会随机型（`sbH`）变化。
② **`bind:refresherpulling` 拿不到 `dy` 的降级策略**：万一这个 detail 在目标基础库上不稳定，是否接受退回「不做跟随手势的成长动画，只做 ①→②→③→④ 的四态切换」（视觉损失：少了「拉多少长多少」的手感）。
③ **文案口径**：现在写的是「下拉刷新 / 松手刷新 / 正在刷新… / 已更新 / 刷新失败，下拉重试」。若将来保证一定走云端同步，是否改成「同步」系列更准确？
④ **iOS 点击状态栏回顶失效**（坑 8）可否接受。

---

## 10. 附：本规格的依据来源

| 结论 | 来源 | 性质 |
|---|---|---|
| `refresher-enabled` / `refresher-threshold`(默认45) / `refresher-default-style`(black·white·none) / `refresher-background`(默认透明) / `refresher-triggered` / `bind:refresherpulling|refresh|restore|abort`，最低基础库 **2.10.1** | <https://developers.weixin.qq.com/miniprogram/dev/component/scroll-view.html> | **官方** |
| 自定义下拉刷新节点需声明 `slot="refresher"` | 同上 · Bug & Tip 第 5 条 | **官方** |
| 自定义下拉刷新建议结合 WXS 做动画 | 同上 · Bug & Tip 第 6 条 | **官方** |
| `scroll-view` 内滚动不会触发 `onPullDownRefresh`；且用 scroll-view 会失去「点状态栏回顶」 | 同上 · Bug & Tip 第 3、4 条 | **官方** |
| 组件属性长度单位默认 px，2.4.0 起支持 rpx/px | 同上 · 功能描述段 | **官方** |
| `bind:refresherwillrefresh` 为 **Skyline 专有、2.29.0 起** | 同上 · Skyline 特有属性表 | **官方** |
| `refresherstatuschange` 返回 `{status, dy}`，`RefreshStatus` 含 Idle/CanRefresh/Refreshing/Completed/Failed | 同上 · bind:refresherstatuschange 段 | **官方（Skyline）** |
| 原生下拉 loading 由客户端绘制、改不了样式；能调的只有 `backgroundColor` + `backgroundTextStyle`(dark/light) | 同上 + 社区多篇一致结论 | 半官方（官方文档未直接成句，社区共识） |
| 自定义导航 + `enablePullDownRefresh` 时，原生三个点会被自绘顶栏盖住 / iOS 需拉很长才看得到 | uni-app 文档及其转载、多篇自定义导航栏教程 | **社区经验，需真机复核** |
| `e.detail.dy` 单位为 px | 社区实现（含 WXS 动画教程、uni-app refresh 组件文档） | **社区经验，需首次联调复核** |
