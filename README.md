# 家序 · Family Archive

> 一家人的资料，找得到，才安心。

一个移动端优先的家庭资料档案馆。它不搬运照片和视频，而是把散落在百度网盘、手机相册、加密空间和脑子里的资料，按 **成员 / 分类 / 有效期** 编成一套随时找得到的索引。

本目录包含：

1. **可直接打开的高保真交互原型**（纯 HTML / CSS / JS，无构建步骤）。
2. **可部署的 Supabase 后端**：完整表结构、RLS、中文搜索、一键索引 RPC、5 分钟签名下载 Edge Function。
3. **浏览器端 AES-256-GCM 加密上传 / 解密下载参考实现**。

---

## 在线访问

国内可直连（腾讯云 CloudBase 静态托管，上海）：

<https://anonymous-grouse-d7exbat4c6a3c08-1554544675.tcloudbaseapp.com/>

GitHub Pages（国内可能需要代理）：

<https://tssongwei.github.io/MyFamily/>

后端使用 Supabase 项目 `vvzvxmeptvbjxzenhsbf`：数据库、Storage、Edge Functions 与定时推送均已部署。

国内网络直连 `*.supabase.co` 经常失败，所以前端通过 CloudBase 云函数 `supabase-proxy` 访问 Supabase：

```text
https://anonymous-grouse-d7exbat4c6a3c08-1554544675.ap-shanghai.app.tcloudbase.com/supabase
```

代理代码在 `cloudbase/functions/supabase-proxy`，只转发 `/auth`、`/rest`、`/storage`、`/functions` 四类路径，CORS 交给 CloudBase 网关。超大文件上传可能受云函数请求体限制。

更新前端：

```bash
bash scripts/deploy-cloudbase.sh
```

更新代理函数：

```bash
MSYS_NO_PATHCONV=1 npx -p @cloudbase/cli tcb fn deploy supabase-proxy \
  --force --httpFn --path /supabase -e anonymous-grouse-d7exbat4c6a3c08 --yes
```

---

## 先看效果

直接双击打开 `index.html` 即可，不需要安装依赖。

```text
D:\git\ishop\MyFamily\index.html
```

建议用浏览器的手机模拟器（390 × 844）再走一遍：底部导航、全屏抽屉、底部弹出表单都已适配。

> 未登录时只显示登录卡片，不再包含演示数据。账号由家庭管理员创建，支持手机号或邮箱登录。

---

## 系统设计

### 核心思路

普通网盘解决「存」，家序解决「找」和「交接」：

- **两种来源并存**：照片、视频、大文件保留百度网盘链接；证件、合同等敏感文件走浏览器本地加密包。
- **三个检索维度**：归属人（谁的资料）、分类（是什么）、有效期（什么时候要用 / 会过期）。
- **一键索引**：把「目录 + 链接 + 提取码 + 有效期」导出成 CSV 或 A4 打印册，老人也能照着找。
- **生活与工作同库分区**：生活 / 工作两个空间共享一套权限，不混在一起。
- **成长时间线**：照片和视频仍在网盘，这里负责把「第一次」串成故事。

### 页面结构

| 页面 | 解决的问题 | 关键交互 |
| --- | --- | --- |
| 总览 | 今天要找什么？有什么快到期？ | 全局搜索、分类捷径、最近归档、成长片段、加密空间用量、到期提醒 |
| 资料库 | 按成员 / 分类 / 状态定位资料 | 全文搜索、生活/工作切换、成员 / 分类 / 有效期筛选、网格/列表切换 |
| 成长时光 | 查看孩子成长，按时间回看 | 孩子切换、成长数据、里程碑时间线、网盘相册入口 |
| 记事本 | 随手记、待办、个人重要提醒 | 纯文本 + ☐ 待办、全屏编辑器、标签、提醒时间、重要/置顶，重要项自动进首页「重要提醒」 |
| 家庭设备 | 家电能否纳管、怎么纳管 | 按安防/环境/生活/影音分组的设备卡、在线状态、边界说明（Home Assistant 中转，不破解厂商接口） |
| 我的 | 移动端聚合入口 | 家庭信息、成长/成员/设备/记事/资料/索引六个快捷入口、提醒与备份设置 |
| 家庭成员 | 谁能看什么、空间怎么分 | 成员归属、权限开关、存储用量、邀请链接、动态日志 |
| 添加资料 | 网盘链接或加密包入索引 | 双模式表单、拖拽文件、口令加密、进度反馈 |
| 一键索引 | 把全家资料变成可打印清单 | 范围选择、链接/提取码/有效期开关、CSV、打印/PDF |
| 资料详情 | 快速拿到文件并确认时效 | 网盘链接复制、提取码、签名下载、元数据、备注 |

### 视觉语言

- **底色**：暖纸色 `#F5F1E9`，减少「后台系统」的冷感。
- **主色**：松柏绿 `#24483A`，用于归档、安全和行动按钮。
- **强调色**：陶土橙 `#C77A50`，只用于提醒、加密包与需要被注意的内容。
- **排版**：正文使用系统中文字体；品牌、标题和文档水印使用宋体，建立「档案 / 家史」的气质。
- **材质**：细网格叠加、纸张卡片、轻微旋转的照片、印章式文档预览，营造可触摸的档案感，但不牺牲信息密度。
- **响应式**：≥1100px 使用「侧栏 + 内容 + 右栏」；<1100px 切换为底部五栏导航；<720px 卡片单列、详情全屏、表单从底部弹出。

---

## 目录

```text
MyFamily/
├─ index.html                     # 应用入口
├─ assets/
│  ├─ styles.css                  # 设计变量、骨架、基础组件
│  ├─ views.css                   # 总览 / 资料库 / 成长 / 家庭
│  ├─ overlays.css                # 弹窗、抽屉、搜索面板、Toast
│  ├─ responsive.css              # 响应式断点
│  ├─ icons.js                    # 零依赖 SVG 图标
│  ├─ data.js                     # 未登录时的空数据结构
│  ├─ lunar.js                    # 公历 / 农历生日换算与提醒计划
│  ├─ cloud.js                    # Supabase 登录 / 数据读写接入层
│  ├─ vendor/solarlunar.min.js    # 农历换算库（MIT，1900—2100）
│  └─ app.js                      # 状态、渲染与交互
├─ supabase/
│  ├─ schema.sql                  # 表结构 + RLS + RPC + 授权 + Storage 策略
│  ├─ seed-child-health.sql       # 接种证记录导入（按孩子生日匹配）
│  ├─ config.toml
│  ├─ .env.example
│  ├─ client/vault.js             # ESM 入口（转发 vault-core.js）
│  ├─ client/vault-core.js        # 加密上传 / 签名下载（经典脚本）
│  ├─ push-cron.sql               # 微信提醒定时任务（模板）
│  └─ functions/
│     ├─ signed-download/index.ts
│     ├─ push-reminders/index.ts  # 定时逐条推送提醒到 Server酱
│     ├─ push-test/index.ts       # 提醒中心「发送测试」
│     └─ _shared/
│        ├─ reminders.ts
│        ├─ child-health.ts       # 疫苗 / 儿保时间表（推送用）
│        └─ serverchan.ts
└─ README.md
```

---

## 后端已经实现的内容

`schema.sql` 可直接在 Supabase SQL Editor 整体执行。

### 数据模型

- `profiles`：登录用户的显示名。
- `families` / `family_access`：家庭空间与登录用户的角色（owner / admin / member / viewer）。
- `family_members`：资料归属人（孩子、父母等），可与登录用户绑定；`birthday_calendar` 区分公历 / 农历，`birthday_is_leap` 标记闰月。
- `member_reminders`：成员生日提醒（默认 -7 / -1 / 0 天，09:00），由触发器自动维护。
- `member_birthday_recipients`：家庭成员生日提醒的指定收件人；没有记录时发给所有绑定推送的成员。
- `relatives`：亲人（如姐姐、外婆），只用于生日提醒，不算家庭成员；`push_member_ids` 指定关注这位亲人的家人。
- `child_health_events`：孩子的疫苗接种与儿保体检记录（`kind` = `vaccine` / `checkup`），成长时光据此按广东程序推算下一针和下次体检。
- `notes`：家庭记事本，保存富文本 HTML、标签、重要 / 置顶标记、重复规则和多段提前提醒。
- `push_bindings`：每位家庭成员的 Server酱 SendKey，仅家庭管理员可读写。
- `reminder_deliveries`：推送去重记录，按接收人区分，避免同一条提醒重复发送。
- `categories`：每个家庭独立的分类，创建家庭时自动播种 7 个默认分类。
- `assets`：一条资料索引。`source` 支持 `baidu`（网盘链接）、`vault`（加密包）、`file`（普通文件），含归属人、分类、空间、标签、有效期、备注。
- `family_invites`：48 小时邀请。
- `activity_log`：家庭动态与下载审计。
- Storage bucket `vault`：私有，存放加密包，单文件 100 MB 上限。
- Storage bucket `files`：私有，存放普通文件（明文），同样按家庭目录隔离。

### 关键能力

- **RLS 全表开启**：只有本家庭成员能读；敏感写操作限制 owner / admin；加密包只允许成员在 Storage 策略下获取签名链接。
- **中文搜索**：`pg_trgm` + 规范化 `search_text`，同时匹配标题、备注、格式、标签、分类名和归属人名。搜索走 `search_assets` RPC，最多返回 500 条。
- **一键索引 RPC**：`build_family_index(family_id)` 按分类 / 成员排序返回扁平索引，可直接导出 CSV。
- **到期提醒 RPC**：`get_upcoming_expiries(family_id, days)`。
- **签名下载**：`signed-download` Edge Function 校验用户会话和 RLS 后，生成 **5 分钟** 的 Storage 签名 URL，并写入 `activity_log`。
- **创建家庭**：`create_family(name, display_name)` 一次完成 owner 权限、本人归属人和默认分类的初始化。

### 部署步骤

1. 新建 Supabase 项目。
2. 在 SQL Editor 执行 `supabase/schema.sql`。它会建表、RLS、RPC、`vault` bucket 和存储策略，并显式给 `authenticated` 授权（新版项目不会自动把 `public` 表暴露给 Data API）。如果当前项目不允许 SQL 建 bucket，也可在 Dashboard 手动创建私有 bucket，再执行文件末尾的策略部分。
   - 已经执行过旧版脚本的项目：直接**重新执行一遍** `schema.sql` 即可（幂等），它会补上生日的两个字段、`member_reminders` 表、触发器、RLS 和授权。
   - 如需导入接种证记录，再执行 `supabase/seed-child-health.sql`（按孩子生日和名字匹配，可重复执行）。
3. 安装 Supabase CLI，登录并关联项目（部署签名下载函数时需要）：

   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase functions deploy signed-download
   ```

4. 在 Dashboard → Authentication 中开启邮箱登录。手机号登录使用 `手机号@family.local` 的邮箱别名，无需短信服务；公开注册已关闭，新成员账号由管理员创建。
5. Free 计划总空间 1 GB。Storage 用量在 Dashboard 监控，单包上限 100 MB。

### 前端已经接好的部分

`assets/cloud.js` 是接入层，打开 `index.html` 会自动加载：

- 未登录：只显示登录卡片；账号由管理员在「家庭成员」里创建，支持手机号或邮箱登录。
- 登录后：成员、分类、资料从数据库读取，三种添加方式都真实写入：
  - **百度网盘链接**：照片、视频与大文件，不占 Supabase 空间。
  - **加密包上传**：浏览器本地 AES-256-GCM 加密后上传私有 `vault` bucket。
  - **普通文件上传**：不加密，直接上传到私有 `files` bucket，详情页生成 5 分钟签名下载链接。
- 首次登录且没有家庭时，用注册时填写的家庭名称调用 `create_family` 自动建好家庭、本人归属人和 7 个默认分类。
- **家庭成员管理**：「家庭成员」页可添加 / 编辑 / 删除成员（姓名、关系、生日、头像字与颜色、是否孩子）。只有 owner / admin 能看到入口，RLS 会再次校验；名下有资料的成员不能删除。
- **公历 / 农历生日**：成员生日可以在公历和农历之间切换，切换时自动换算；农历支持闰月。保存后数据库触发器自动生成三条提醒（提前 1 周、提前 1 天、当天 09:00），首页「近期生日」和通知铃铛会按下一个生日自动显示。
- **成长时光**：自动读取勾选了「这是孩子」的成员，用该孩子名下「教育成长」分类和照片 / 视频资料生成时间线与统计；没有孩子成员时显示添加引导。
- **照片墙 / 幻灯片**：照片墙支持直接上传图片到私有 `files` bucket，并生成 24 小时签名缩略图；「播放相册」会打开全屏幻灯片，默认 4.5 秒自动切换，支持暂停 / 播放、左右滑动、方向键和空格。只播放非加密照片（普通文件上传与本地压缩照片），加密包和网盘链接不会进入播放列表。
- **资料编辑 / 删除**：详情抽屉的「编辑」可改名称、分类、归属人、空间、类型、日期、有效期、标签、备注；网盘资料还能改链接、提取码和文件数。删除需二次确认，加密包 / 普通文件会同时清理 Storage 对象。只有创建者和管理员能操作，RLS 再校验一次。
- **记事本**：全屏富文本编辑器，内容自动撑满；支持加粗 / 斜体 / 下划线 / 删除线、标题、列表、待办、引用、文字颜色（8 种预设 + 自定义）、插图、撤销重做与清除格式。笔记按家庭保存到 `notes` 表，重要笔记会进入首页提醒。
- 记事本、成长时光、疫苗 / 儿保、生日与亲人提醒均已接入数据库；家庭设备仍是占位页。

连接参数在文件顶部的两个常量里（publishable key 本来就是公开的）：

```js
const SUPABASE_URL = 'https://<project-ref>.supabase.co';
const SUPABASE_KEY = 'sb_publishable_...';
```

界面更新通过 `window.FVSetData` 完成：把数据库行映射成 `data.js` 里的结构后整体替换并重绘。需要直接调用底层 API 时，仍可使用 `supabase/client/vault.js` 的 ESM 导出：

```js
import { createClient } from '@supabase/supabase-js';
import {
  createFamily,
  searchFamilyAssets,
  uploadEncryptedAsset,
  downloadEncryptedAsset,
} from './supabase/client/vault.js';

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const familyId = await createFamily(supabase, '小满一家', '林序');

const rows = await searchFamilyAssets(supabase, familyId, '疫苗', {
  ownerMemberId: null,
  categoryId: null,
  space: 'life',
  status: 'reminder',
});

await uploadEncryptedAsset({
  supabase,
  familyId,
  ownerMemberId: '...',
  categoryId: '...',
  file,
  passphrase: 'a-long-family-passphrase',
  title: '房屋不动产权证',
  space: 'life',
  expiresOn: null,
  tags: ['房产', '重要原件'],
  onProgress: ({ phase, ratio }) => console.log(phase, ratio),
});

await downloadEncryptedAsset(supabase, asset, 'a-long-family-passphrase');
```

### 加密包格式

`supabase/client/vault-core.js` 中的实现与 UI 文案一致（`vault.js` 是它的 ESM 包装）：

```text
FVLT | version(1) | PBKDF2-SHA256 salt(16) | AES-GCM iv(12) | iterations(4)
     | AES-256-GCM ciphertext + auth tag
```

- 密钥派生：PBKDF2-SHA256，310,000 次。
- 加密：AES-256-GCM，header 作为 additional authenticated data，防止参数被替换。
- 服务端只拿到密文、盐和 IV；**口令不会写库，也不会发送到 Edge Function**。
- 下载后若口令错误或文件被篡改，GCM 校验会失败并给出错误。

---

## Server酱（个人微信私发）

适合不想拉群、也不想安装额外 App。按人绑定：**笔记只发给创建者，生日和到期提醒发给所有已绑定成员**。

1. 每位家人用自己的微信打开 [sct.ftqq.com](https://sct.ftqq.com)，扫码登录后复制自己的 **SendKey**；关注「Server酱」服务号后关闭消息免打扰、置顶并设为重要通知。
2. 部署函数（SendKey 不再放全局 secret，按人绑定优先）：

   ```bash
   npx supabase secrets set \
     CRON_SECRET="一串随机长字符串" \
     APP_URL="https://你的网页地址"

   npx supabase functions deploy push-reminders --no-verify-jwt
   npx supabase functions deploy push-test
   ```

   然后打开 `supabase/push-cron.sql`，替换 `<PROJECT_REF>` 和 `<CRON_SECRET>`，在 SQL Editor 执行。

3. 管理员打开应用 → 「我的 → 微信推送」（或提醒中心 →「配置推送」），给每位成员填入 SendKey，点「保存全部」。
4. 提醒中心 →「发送测试」，测试会发到当前登录成员绑定的微信（不会测试设置弹窗里其他成员的 key）。
5. 每 15 分钟检查一次；提醒时间前后 15 分钟内的提醒，**每条单独发一条微信**，不再合并成摘要。
6. 标题压缩到 14 个字以内，优先给「谁 + 体检/疫苗 + 逾期 N 天」，例如 `诺诺体检逾期20天`，锁屏也能看全；完整信息在正文里。

说明：

- Server酱免费版每个 SendKey 每天 5 条。当天待发提醒超过剩余额度时，最后一条额度会自动改成「维护提醒」（标题 `推送已达5条·请维护`），正文列出没来得及单独发的剩余提醒，并记为已推送，避免静默丢提醒；需要更多推送请升级 Server酱或调整提醒频率。
- 单个成员的 SendKey 失效只影响他自己，不会中断其他人的推送。
- 一次性记事提醒逾期后，会在每天 09:00 补推一次，最长 30 天；清空该笔记的提醒时间即可停止。
- SendKey 存在 `push_bindings` 表，只有家庭管理员能读写，不会出现在前端代码里。
- 笔记按 `created_by` 对应成员的绑定发送；生日 / 资料到期 / 疫苗儿保发给该家庭所有已绑定成员。
- 没有绑定的人不会收到；笔记创建者没绑定，也不会转给别人。
- `SERVERCHAN_SENDKEY` 是旧的单 Key 兜底，按人绑定后不需要设置。
- 消息会经过 Server酱，单条正文只放标题、提醒时间和提醒类型，不写证件号等敏感细节。
- `APP_URL` 可选，用来在正文末尾加「打开家序」链接。

---

## 手机提醒看板

给手机收藏用的单页提醒面板，路径 `/reminders.html`：

- 用家序账号登录一次，之后加入主屏幕或收藏即可；会话会保存在本机。
- 四个数字概览下方是固定的「每日提醒内容」：放今天到期、已逾期和 30 天内生日的提醒，带「今天要处理 X 条 / Y 条已逾期」提示；不可折叠。
- 每日提醒支持**右滑或长按删除**，删除会真实更新数据库：疫苗/儿保写入 `child_health_dismissals`（不再提醒，可在完整应用恢复）；记事清空提醒（笔记内容保留）；资料清空到期日（资料保留）。生日不提供删除，避免误删生日资料。
- 下面的三个小列表默认收起，点标题展开，展开/收起状态会记住；这三个列表展示**全量数据**，不再按 30/60/90 天截断：
  1. 成长与记事：全部疫苗 / 儿保待办 + 全部记事本提醒
  2. 文件到期：全部有到期日的资料
  3. 生日：全部家庭成员 / 亲人生日
- 每日提醒可「置顶」；已逾期永远排在前面，同组内手动置顶优先。
- 三个列表和每日提醒都可点「改时间」编辑：记事本改提醒时间、资料改到期日、公历生日改生日；农历生日请在完整应用中修改。疫苗 / 儿保由生日推算，只读。
- 右下角「+」打开扇形菜单：新增笔记（标题、内容、提醒时间）或新增生日（亲人姓名、生日、公历/农历）。新增的生日优先写给 `relatives`（亲人），成员生日请在完整应用里改。
- 看板底部有「需要上传资料？」备注，点链接进入完整应用并直接打开「添加资料」的文件上传页（`?go=add&mode=file`）。
- 不展示 SendKey；微信推送仍在完整应用的「微信推送设置」里配置，由 `push-reminders` 定时任务发送。
- CloudBase 部署脚本会把 `reminders.html` 一起复制到 `dist/`；GitHub Pages 直接从仓库根目录访问。

---

## 已知边界

- **已接通**：手机号 / 邮箱登录、家庭初始化与切换、成员 / 分类 / 资料、百度网盘链接、加密包、普通文件、记事本、成长时光、疫苗 / 儿保、生日 / 亲人 / 到期提醒、微信推送、角色管理。
- **仍是占位**：家庭设备还没有对应数据库表和真实接入，页面只展示说明；批量导入与自动分类尚未实现。
- **普通文件是明文**：`files` bucket 受 RLS 保护，但项目管理员 / service_role 理论上能读取；证件、合同等敏感原件请用加密包上传。
- **加密照片无预览**：加密包里的图片不会生成缩略图，也不会进入照片墙 / 幻灯片，需要在资料详情里下载后查看。
- **笔记插图**：图片会在浏览器压缩成 JPEG（最长边 1400px）后以 data URL 存进笔记 HTML。好处是不额外建桶、随笔记一起同步；代价是笔记体积会变大，超大的图片会被拒绝。
- 应用内提醒和 Server酱推送都已接通；实际推送需要部署 Edge Functions 并配置定时任务。
- 加密包下载会先输入口令，在浏览器本地解密；`signed-download` 生成 5 分钟签名链接。
- 邀请链接已接通：已有账号的人打开链接登录后会自动加入并绑定；新账号也可以由管理员在成员卡片上直接创建。
- 1 GB Free 配额是项目级上限，RLS 不能阻止用户上传孤儿对象；生产环境建议在 Edge Function 中加入家庭配额预检，或在 Dashboard 设置预算告警。
- 分享按钮只复制资料索引文本，不生成公开分享链接。这是有意为之：家庭资料默认不公开。
- 大文件仍建议只放百度网盘链接，避免占用项目 1 GB Storage。

## 已完成 / 下一步

已完成：

- `signed-download` 已部署；加密包下载会先输入口令，在浏览器本地解密后下载，普通文件直接生成 5 分钟签名链接。
- 生日 / 到期提醒已接入 `pg_cron` + Server酱：每 15 分钟检查，每条提醒单独发送，标题压到 14 字内；超过免费版每天 5 条时，第 5 条自动发维护提醒并汇总剩余项。
- `growth_records` 表已加入：成长页可以记录身高体重，并生成时间轴和相对上次的变化。

下一步：

1. 批量导入 + 自动分类（规则 + OCR，可选 AI 视觉分类）。
2. 搜索覆盖 OCR 文本和文件内容，补齐导出 / 迁移。
3. 家庭设备的真实接入。
4. 管理员重置成员密码、账号停用。
5. 空间用量与清理建议。
