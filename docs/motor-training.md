# 运动发育「怎么练」

生长页 → 运动发育，每个里程碑右侧都有「怎么练 ›」，点开是一张示意图 + 3 条具体玩法 + 1 条注意事项。

## 覆盖范围（17 项）

| 分类 | 项目 | 示意图 |
|------|------|--------|
| 大运动 | 抬头稳 / 翻身 / 独坐 / 匍匐爬行 / 扶站 / 独站 / 独走 / 跑 / 双脚跳 | 趴、侧卧、坐、四点跪、扶站、走、跑、跳 |
| 精细运动 | 抓握玩具 / 双手传递 / 拇指食指捏 / 用勺子 / 搭2块积木 / 翻书页 / 画线条 / 搭6块积木 | 摇铃、双手传递、捏取、勺子、积木、书、蜡笔 |

## 内容结构

- `utils/motor.js`：里程碑清单 + `TRAINING` 表（steps / tip / art key）
- `trainingFor(key, colors)`：返回 `{ name, month, steps[], tip, art }`，`art` 是随主题变色的 SVG data URI
- 交互：运动面板每行右侧「怎么练」，用独立浮层打开（`showMotorHow`），不打断原来的勾选
- 文案口径：每天几次、每次 1-3 分钟；强调清醒、看护、不比较、不用学步车；小物件防误吞

## 自测

自检脚本保存在本地开发的 `work/` 目录（不随仓库分发）：

```bash
node work/motor_selftest.js      # 17 项齐全、每项 3 步 + 图 + 注意
node work/grow_harness.js        # 面板打开、怎么练弹层、图与步骤渲染
node work/build_motor_preview.js # 示意图静态预览（可传 key，如 -- m1 m3 f3）
```

## 插图风格（2026-10 更新）

现在是**黑白医学教学图风格**（Agnes `agnes-image-2.1-flash` 生成，灰阶 JPEG）：

- 位置：`assets/motor/m1–m9、f1–f8.jpg`，`assets/firstaid/infant.jpg、child.jpg`
- 规格：统一裁成 4:3、宽 800px、灰度 JPEG q78，单张 25–65 KB，19 张共约 780 KB
- 代码里 `motor.trainingFor()` 返回 `/assets/motor/<key>.jpg`，`firstaid.illustrationFor()` 返回 `/assets/firstaid/<kind>.jpg`
- 卡片容器背景固定白色，深色模式下也像一页纸质图解
- 生成用的提示词统一为「black and white instructional illustration in pediatric textbook style」，需要重画时按动作改描述即可
