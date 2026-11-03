# 云测（MiniTest）接入

把「生长花园」的**预览版本（开发版）**直接提到微信云测跑真机，拿截图、报告和通过率。

- 官方接口文档：[测试任务 API](https://developers.weixin.qq.com/miniprogram/dev/devtools/minitest/api_plan)、[接口说明](https://developers.weixin.qq.com/miniprogram/dev/devtools/minitest/api_exe)
- 开发版提测说明：[使用开发中版提测指引](https://developers.weixin.qq.com/miniprogram/dev/devtools/minitest/preview_test)
- 图片对比：[图片对比能力](https://developers.weixin.qq.com/miniprogram/dev/devtools/minitest/image_diff)

## 目录

```
scripts/minitest/
├─ cli.js       命令入口（check/tasks/preview/submit/status/report）
├─ api.js       云测第三方接口封装（不依赖第三方库）
├─ config.js    本地配置读取 + token 脱敏
├─ preview.js   调微信开发者工具 CLI 生成预览二维码
└─ test/        接口层单测（node --test，本地 mock server）
```

## 一、本地配置

`minitest.config.json` 放在项目根目录，**已在 .gitignore 中**，不要提交：

```json
{
  "token": "云测「我的信息」里的 token",
  "groupEnId": "云测「项目管理/产品管理」里的项目英文 ID",
  "appid": "wxdd4c7c1fdfdd418e",
  "defaults": {
    "testType": 2,
    "testPlanId": null,
    "platforms": "android,ios",
    "devAccountNo": null,
    "devAccount": ""
  },
  "preview": {
    "cliPath": "D:\\Program Files (x86)\\Tencent\\微信web开发者工具\\cli.bat"
  }
}
```

也可以用环境变量覆盖（适合 CI）：`MINITEST_TOKEN`、`MINITEST_GROUP_EN_ID`、`MINITEST_BASE_URL`。
token 不会被打印，`check` 只显示前 4 位和后 4 位。

## 二、云测侧前置

1. 云测项目已绑定小程序 AppID（项目管理 / 产品管理）。
2. 账号管理里已添加要用来测试的账号（真实微信号扫码授权，或使用虚拟账号）。
3. 要跑 Minium / 录制回放 + 图片对比，需要先在「测试用例管理 / 测试计划」建好计划，记下 `test_plan_id`。
4. 免费额度 150 分钟/周，提交任务会消耗时长。

## 三、常用命令

```bash
# 1. 验证 token / 项目 ID，顺带看任务总数
node scripts/minitest/cli.js check

# 2. 看最近任务
node scripts/minitest/cli.js tasks --limit 10

# 3. 生成预览版本（开发版），二维码落在 work/minitest/preview-<时间戳>/qr.jpg
node scripts/minitest/cli.js preview

# 4. 提测开发版（先 dry-run 看参数，确认后加 --yes）
node scripts/minitest/cli.js submit --plan <test_plan_id> --platforms android,ios --dev-account <账号昵称>
node scripts/minitest/cli.js submit --plan <test_plan_id> --dev-account <账号昵称> --yes

# 5. 跟状态 / 等结束
node scripts/minitest/cli.js status <planId> --watch
node scripts/minitest/cli.js submit --plan <id> --dev-account <昵称> --yes --wait

# 6. 报告链接 + 截图 zip（解压后按用例名 + 设备 id 归类）
node scripts/minitest/cli.js report <planId>
```

`--type`：`1` Monkey、`2` Minium、`3` 录制回放、`5` 启动性能。
`--wx-version`：`1` 线上、`2` 体验、`3` 开发（默认 3）。
Minium / 录制回放必须给 `--plan`。

## 四、开发版为什么需要账号

云测拉起的「开发中版本」来自某个具体账号的**预览版本**，所以提测时要指定这个账号：

- 真实账号：先用该账号在开发者工具里 `preview`，提测时传 `--dev-account <微信昵称>`；
- CI 机器人：用 `miniprogram-ci` 的 `preview({ robot: 1..10 })` 生成，提测时传 `--dev-account-no 1`（需要上传私钥，本项目暂未内置）。

不指定账号就直接提 `wx_version=3`，云测会返回任务 `status=29 创建失败`（不会消耗真机时长）。
本仓库的 `preview` 走的是开发者工具 CLI，所以默认对应「真实账号」路径。

## 五、图片对比（视觉验收）

图片对比是云测自带能力，前提是任务类型为**录制回放**或 **Minium**，且截图来自：

- 录制回放里的「截屏」操作；
- Minium 的 `self.capture(name, region=self.page, region_info=...)`。

对比规则是 **5 个相同**：同 AppID、同机型、同页面 path、同图片名称、同截图类型。基准图在云测
「项目管理 → 图片对比管理」里设置，支持整图对比、部分区域对比（仅比某块 / 忽略某块）、
SSIM 或视觉对比算法；同机型仍有像素毛刺时，开「忽略面积 + 高斯模糊」。

Minium 截图时建议指定忽略区域，把状态栏/胶囊/轮播这类天然会变的部分排除：

```python
region_info = {"type": "ignore", "rects": [[0, 0, 750, 120]]}
self.capture("home_default.png", region=self.page, region_info=region_info)
```

## 六、CI 里怎么用

最小闭环（GitHub Actions 示例，凭据走 Secrets）：

```yaml
- name: 云测提测
  env:
    MINITEST_TOKEN: ${{ secrets.MINITEST_TOKEN }}
    MINITEST_GROUP_EN_ID: ${{ secrets.MINITEST_GROUP_EN_ID }}
  run: |
    node scripts/minitest/cli.js check
    node scripts/minitest/cli.js submit --plan ${{ vars.MINITEST_PLAN_ID }} \
      --platforms android,ios --dev-account "${{ vars.MINITEST_DEV_ACCOUNT }}" --yes --wait
```

注意：CI 机器上没有登录态的开发者工具，`preview` 走不通。要在流水线里生成开发版，需要换成
`miniprogram-ci` + 上传私钥（robot 1~10），提测时用 `--dev-account-no`。
另一种做法是本地 `preview` 后用 `--dev-account` 提测，CI 只负责轮询和收集报告。

## 七、故障对照

| 现象 | 原因 | 处理 |
| --- | --- | --- |
| `status=29 创建失败` | 开发版没有匹配的账号/预览 | 用 `--dev-account <昵称>` 或 `--dev-account-no <1..10>`，并确认该账号刚 preview 过 |
| `rtn=-1`，提示 token 相关 | token 失效或复制错 | 云测「我的信息」重新取 |
| 提示项目/权限 | group_en_id 不对，或不是该项目开发者 | 核对项目英文 ID |
| 一直「排队中」 | 真机资源排队 | 继续等，或错峰 |
| 报告里图片对比失败 | 基准图与当前机型/名称/类型不匹配 | 检查「5 个相同」，重设基准图后「重新对比图片」 |

## 八、测试

```bash
node --test scripts/minitest/test/api.test.js
```

覆盖：GET 参数拼接、POST JSON body（含 `wx_version=3`）、`rtn!=0` 报错、非 JSON 响应、状态文案。
不访问外网，不需要 token。
