# DevSnapKit「URL-to-Launch-Kit」收敛开发规格书（v2.0）

- **文档版本**：v2.0（已吸收 [URL-to-Launch-Kit-方案评审-2026-11-24.md](file:///d:/workspace/MarkMoney/docs/devsnapkit-规格/URL-to-Launch-Kit-方案评审-2026-11-24.md) 全部评审意见）
- **更新日期**：2026-11-24
- **适用基线**：DevSnapKit `main` 分支 `3b50965`（已具备 Creem 收款、平台尺寸选择器、19 套模板路径无关自适应重排与 Launch Pack ZIP）
- **当前立项结论**：**启动 Phase 0 人工需求验证 + 2～3 天受控技术预研（白名单域名、邀请制）**；暂缓公开首页入口与开放公网抓取，待实测质量、出站隔离、单次成本与导出转化达标后再决策公测。

---

## 0. v1.0 → v2.0 关键收敛变更

| 议题 | v1.0 原案 | v2.0 收敛规格（按评审修订） |
| --- | --- | --- |
| **开放范围与入口** | 首页 Hero + 编辑器入口，面向公开公网 URL | **仅编辑器内 `From URL`**，邀请制（每人 3 次、全站 50 次/天试行参数），受控阶段仅放行授权主域及必要 CDN 白名单 |
| **首版模板与场景** | 自动推荐 19 套模板，含 App Store | **首版仅落入单截图免费模板 `scene-producthunt`（`1270×760`）**，聚焦 **Product Hunt + Indie Launch**；App Store Kit 继续仅面向真实 App 截图（遵守 Apple §2.3.3） |
| **素材定位** | 模糊称作产品截图 | 明确标注为 **「网站首屏（Website hero）」**，保留显眼的本地替换截图入口；草稿确认后再提交，支持取消与编辑冲突保护 |
| **部署架构** | Pages Function 直连 Browser Rendering | **`Pages Function → Service Binding → 私有 Worker（Browser Run + Guardrails）`** |
| **限流与预算防超发** | KV 计数 + 全局开关 | **专用 Durable Object（SQLite 存储）原子预扣 + 幂等去重**（在发上游请求前扣减，失败/超时/重试全部记账）；KV 不承担硬熔断 |
| **缓存与隐私** | 同 URL 剥离参数后共享 1h 缓存 | 邀请试用期**不启用跨用户共享缓存**；完整 URL、页面原文和截图不进入遥测与浏览器历史 |
| **文本提取与模型** | 直接调用已弃用的 `gemini-2.5-flash` | **先跑规则提取基线**，再以同一样本集对比可配置稳定模型 **`gemini-3.1-flash-lite` / `gemini-3.5-flash-lite`**，有实测收益再默认开启 AI |
| **付费边界** | Pro 承诺每月 30 次固定额度 | 保留已售 Pro 终身本地编辑与 Launch Pack ZIP 权益；云端抓取作为带硬成本上限的独立用量，实测后再定配额形态 |

---

## 1. 目标用户、核心假设与产品边界

### 1.1 目标用户与待验证核心假设
- **目标用户**：已有公开产品官网、正在准备 Product Hunt 或社交发布素材（X / LinkedIn / OG）的独立开发者。
- **核心假设（最先验证）**：目标用户愿意导出由官网首屏 + 可核对短文案生成的宣传图，且从进入编辑器到**首次实际下载**的耗时明显短于手动截屏、上传与排版（试行参考门槛：≥50% 完成导出，配对样本首次导出中位耗时缩短约 30%）。
- **对照基线**：完整保留现有手动上传流程，并通过现有 `upload_image` / `export_image` 事件体系及新增受控漏斗指标（不记录原始 URL）进行横向对照；原 v1.0 关于“大部分用户在上传步骤流失”的表述明确降级为**待实测假设**。

### 1.2 差异化重点与合规边界
- 市场已有 URL 到发布素材的直接竞品（如 Marketing Pack、240fps Launch Kit），单纯“粘贴 URL”本身不构成壁垒。DevSnapKit 的核心竞争力在于：
  1. **成品可信**：截屏为真实网页、文案严格保留页面来源，不编造数据；
  2. **极易二次编辑**：生成结果落入原生可编辑文档，文字、配色、截图均可秒改；
  3. **一次编辑多平台导出**：确认草稿后直接复用现有路径无关重排与 Pro **Indie Launch ZIP**（`Product Hunt + X + LinkedIn + Facebook / OG`）。
- **App Store 合规边界**：官网首屏通常为营销 Hero 而非真实应用内界面，不符合 Apple App Review Guidelines §2.3.3（须展示应用实际使用状态）。URL 流程不导向 App Store Kit，仅服务 Product Hunt 与社交发布。

---

## 2. 收敛后的首版产品与交互规格

### 2.1 入口与邀请控制
- **入口位置**：仅在编辑器画布上方工具区提供 `From URL` 按钮（公测前不改动落地页首屏 Hero）。
- **邀请制准入**：
  - 受控预览阶段需通过邀请码（或已验签 Pro 测试授权 + 邀请白名单）启用；
  - 试行默认配额：**每位受邀用户 3 次**，**全站每日最多 50 次新抓取尝试**（均为服务端可配置参数，用完即平滑停止并保留本地编辑）。

### 2.2 端到端交互状态机
1. **输入与校验**：
   - 用户在弹窗内输入公开官网 URL，提示该功能会捕获公开网站首屏并提取标题/描述（不抓取登录页），支持客户端格式初检。
2. **提交、真实等待态与取消**：
   - 单次同步请求不伪造“三段假进度条”，展示真实等待态（`Capturing website hero & extracting copy…`）并提供 **Cancel（取消）** 按钮（触发 `AbortController` 并通知服务端释放会话）。
3. **草稿预览与确认套用（Draft-before-Commit）**：
   - 请求完成后先在弹窗内展示草稿预览卡片：
     - 首屏截图缩略图（明确标注 **`Website hero`**，提示“如需展示产品真实界面，套用后可一键替换为本地截图”）；
     - 提炼出的 `Headline` 与 `Description` 及**提取来源字段标注**（如 `From <h1>` / `From <meta description>`，可核对、可直接在草稿确认前微调）；
   - 提供两个明确动作：**`Apply to canvas`** 与 **`Discard`**。
4. **冲突保护与单步撤销**：
   - 对齐 [App.tsx](file:///d:/workspace/MarkMoney/apps/shotcraft/src/App.tsx) 既有模板异步应用冲突检查机制：在等待抓取期间若用户继续修改了当前画布，结果返回时必须弹出**覆盖确认**，不静默替换；
   - 已取消请求、过期请求（旧 `requestSerial`）返回时直接丢弃，绝不写入画布；
   - 确认套用后通过单个 `editorHistory.applyCommand(next)` 原子提交，按 `Ctrl+Z` 整步恢复原画布。

### 2.3 模板落点与防示例残留规则
- **首版唯一默认模板**：[scene-producthunt](file:///d:/workspace/MarkMoney/apps/shotcraft/src/templates/collection/scenes.ts#L40)（`1270×760`，免费，`singleScreenshot: true`，仅含 `main` 主图 + `headline` + `description`，无多余装饰与独立 CTA 按钮）。
- **应用逻辑**：
  1. 复用 [buildCuratedSnapshot](file:///d:/workspace/MarkMoney/apps/shotcraft/src/templates/collection/apply.ts#L45) 生成 `scene-producthunt` 快照；
  2. 将提取结果写入 `headline` / `description`（清除旧 `runs` 避免 `validateText` 冲突），将捕获的网站首屏写入 `imageSrc` 并标记 `primaryMediaOrigin: { kind: 'user' }`；
  3. 同步复用 [adaptCuratedLayoutToCanvas](file:///d:/workspace/MarkMoney/apps/shotcraft/src/templates/collection/responsive.ts) 与导出前实际渲染排版检测（[exportMockup.tsx](file:///d:/workspace/MarkMoney/apps/shotcraft/src/export/exportMockup.tsx)），保证套用后直接切到 Product Hunt、X、LinkedIn、Facebook / OG 及导出 Indie Launch ZIP 均无裁切、无溢出报错。
- **未来扩展多字段模板时的硬规则**：当后续阶段扩展到含独立图形/CTA 对象的模板（例如 `paper-launch-duo` 的独立 CTA 按钮 `Meet folio` 或 `brand / eyebrow / website`）时，**所有可编辑文本与独立 CTA 对象必须全部由可信来源填充；任何无可靠来源的字段（含 CTA 按钮）必须从草稿中隐藏或置空交由用户填写，严禁残留原模板示例品牌文案**。

### 2.4 失败、拦截与优雅降级策略

| 场景 | 判定依据 | 前端与后端行为 |
| --- | --- | --- |
| **登录墙 / 验证码 / 盾页** | HTTP 401/403/429、标题命中常见挑战页特征（如 `Just a moment…` / `Verify you are human` / `Sign in`）、或登录表单占满首屏 | 立即终止抓取（绝不尝试绕过），不填充不可信文本，保留用户当前画布，提示用户手动上传截图或手填文案 |
| **robots 策略不允许** | 目标站 `robots.txt` 明确禁止抓取该路径 | 停止抓取，不调用浏览器，保留当前画布并引导本地上传 |
| **截屏失败但拿到可信公开文本** | 浏览器渲染超时/画布为空白，但安全抓取到可核对的公开 `title / meta / h1` | 展示降级草稿：仅填充可信文本，主图槽位保持占位引导用户拖入本地截图；绝不强塞报错白屏图 |
| **Cookie 横幅 / 遮挡** | 仅处理已验证的常见已知横幅选择器 | 若存在未知遮挡不强行破坏页面 DOM，套用后通过显眼 **`Replace screenshot`** 引导用户按需换图 |
| **额度用尽 / 全站预算熔断** | Durable Object 预扣返回配额不足或开关关闭 | 返回 `429` / `503`，**不启动浏览器与模型**，提示额度已满并无缝退回本地上传编辑 |
| **入口拒绝 / 非白名单域名 / 出站违规** | URL 校验失败、不在受控白名单、或运行中触发 Guardrails 拦截 | 拒绝请求或立即终止会话并丢弃截图，响应体不返回任何图片数据 |

---

## 3. 技术架构与开放抓取前的三大硬门槛

### 3.1 总体部署拓扑

```mermaid
flowchart LR
    FE[编辑器 From URL 弹窗<br/>AbortController + Idempotency-Key] --> PF[Cloudflare Pages Function<br/>POST /api/url-to-kit]
    PF --> TS[Turnstile 服务端验签<br/>+ 身份/邀请/Pro 授权校验]
    TS --> DO[(Durable Object · SQLite<br/>原子配额预扣 + 全局预算开关 + 幂等去重)]
    DO -- 预扣成功 --> SB[Service Binding]
    SB --> WK[私有 Worker<br/>URL/Redirect 校验 + robots 检查]
    WK --> BR[Cloudflare Browser Run<br/>Guardrails 白名单 + 隔离上下文 + 1440x900]
    BR --> |单次会话: 首屏图 + 可见文本/Meta| EXT[规则提取基线<br/>可选: Flash-Lite A/B 对比]
    EXT --> RESP[返回草稿 JSON<br/>不写入跨用户共享缓存]
    RESP --> FE
```

### 3.2 门槛一：部署链路与可信出站隔离（上线前必验）
1. **Pages → 私有 Worker 分层**：
   - 现有 `devsnapkit` Pages 项目继续托管编辑器与同源 `/api/url-to-kit` 入口；
   - 新增独立私有 Worker 挂载 **Cloudflare Browser Run**，Pages Function 通过 **Service Binding** 调用该 Worker（私有 Worker 不暴露公网无鉴权入口）。
2. **全链路出站限制（不仅校验入口 URL）**：
   - 入口严格限制 `http/https`、标准端口 `80/443`，拒绝 `localhost`、`*.local`、`*.internal` 及全部 IPv4/IPv6 私网与保留段，重定向限 ≤3 跳且逐跳校验；
   - 启用 **Cloudflare Browser Sessions Guardrails**，对浏览过程中加载的所有子资源、重定向和 XHR/Fetch 强制执行主机白名单；
   - **受控邀请期**：仅放行经授权的测试主域及必要静态资源 CDN 白名单；
   - **资源硬上限**：单会话总请求数上限、总下载字节上限、单次渲染总超时（10s），并在 `try / finally` 中强制关闭 Page/Context/Session，支持客户端取消时提前中止；
   - **安全放行红线**：超出白名单的公网开放能力必须另行完成出站安全评审后才能放开。

### 3.3 门槛二：原子配额预扣与幂等防重（上线前必验）
1. **独立风控层**：
   - **Turnstile 服务端验证**（防自动化脚本）、**按身份/IP 与目标域名限速**、**并发数限制**各自独立配置；
   - 免费试用按邀请资格计数，Pro 用户按服务端验签后的授权哈希（`SHA-256(licenseKey)`）计数，**日志与存储严禁记录原始激活码**。
2. **强一致记账（Durable Object SQLite）**：
   - 在发出任何 Browser Run 或 LLM 上游请求**之前**，必须向专用 Durable Object 发起一次原子事务：
     1. 校验全局预算开关是否开启、全站日上限（试行 50 次/日）是否未超、单用户额度（试行 3 次）是否充足；
     2. 校验 `idempotencyKey`：同一幂等键的并发/重复提交复用同一任务状态，绝不重复开启浏览器或二次计费；
     3. **先预扣、后调用**：所有实际发起上游调用的尝试（包括超时、失败、重试）均计入预算消耗，彻底避免并发穿仓。
   - **严禁使用 KV 执行全站硬熔断或配额扣减**（KV 为最终一致性，高并发下必然超发）。
   - 全局关停开关、试用截止时间与额度调整支持即时生效，触顶时前端平滑退回本地编辑。

### 3.4 门槛三：隐私边界与缓存策略（上线前必验）
1. **邀请期无共享缓存**：
   - 受控预览阶段**不启用跨用户共享缓存**，抓取结果仅作为当前用户当次会话草稿返回，杜绝不同地区/语言/AB 版本页面串图与跨用户数据泄漏。
2. **零敏感数据进入遥测与 URL 历史**：
   - 严禁将用户输入的完整 URL、页面原文、截图内容送入 `/api/telemetry/event`、第三方统计、服务端明文日志或浏览器地址栏历史；
   - 遥测仅记录脱敏状态事件（如 `url_kit_start`、`url_kit_draft_ready`、`url_kit_applied`、`url_kit_exported`、`url_kit_failed`，仅含错误分类与耗时桶）。
3. **后续若引入缓存的键设计前提**：
   - 仅当实测证明同一公开页面存在显著复用收益时再评估开启；
   - 截图缓存键与文案缓存键分开：包含实际规范 URL、最终重定向落地 URL、视口与语言参数（**绝不简单剥离全部查询参数共用 `origin + pathname`**），文案键额外纳入提取器/模型 ID 与 Prompt 版本；临时存储必须为私有对象、限时访问并配可核对的过期自动清理。

---

## 4. 文本提取与排版质量保障

### 4.1 规则提取基线优先，AI 按实测增益决定是否启用
1. **基线（零模型成本，首版必做）**：
   - 在 Browser Run 同一次会话中读取可见 DOM 语义字段：`og:site_name` / 域名、`<h1>` / `og:title` / `<title>`、`og:description` / `meta[name="description"]` / 首屏首段可见副标题；
   - 做确定性清洗（去尾缀如 `| Home`、去多余空白、按词/句边界安全截断），并为每个字段保留可追溯来源标签（`source`）。
2. **可选 AI 增强（严格受控对比）**：
   - **废弃 `gemini-2.5-flash`**（Google 官方公告自 2026-12-01 起弃用并自动路由至 `gemini-3.5-flash-lite` 按新价计费）；
   - 通过环境变量可配置模型 ID，首测稳定型号 **`gemini-3.1-flash-lite`**，并以同一批 30–50 个样本对照 **`gemini-3.5-flash-lite`** 与**规则提取基线**；
   - 模型调用铁律：仅传入提取后的必要公开短文本（不传整页 HTML）、明确将网页文本作为不可信数据隔离（防 Prompt Injection）、关闭一切工具调用、使用 Structured Output；
   - **上线判据**：只有当 AI 相比规则基线在“用户直接采用率、文案准确性或首次导出省时”上产生可量化正增益时，才默认启用 AI。

### 4.2 实际渲染排版检测（不只靠固定字符数）
- 短字数（如标题/描述软上限）仅用于粗筛，不能假设在所有字体与语种下不溢出（尤其是中日韩 CJK、德语长词、URL 长单词与多行换行）。
- 最终以 DevSnapKit 现有的真实字体渲染检测（`useTextLayoutValidation` + `exportMockup.tsx` 导出前校验）为准，并在受控预览样本集中逐一验证 Product Hunt、X、LinkedIn、Facebook / OG 四个目标画布均无裁切与溢出。

---

## 5. 实测前成本复算与付费边界

### 5.1 单次直接边际成本估算（待实测校准）
按 `gemini-3.1-flash-lite` Standard 付费文本价（1,500 输入 tokens + 200 含思考输出 tokens ≈ **$0.000675**）+ Cloudflare Browser Run 超额时长（`$0.09/小时`，单次 6 秒 ≈ **$0.00015**）估算，两项直接边际成本约 **$0.000825 / 次**（不含重试、长输出、额外并发实例、临时存储及税费）：

| 月新增抓取次数 | 浏览器总时长（按 6s/次） | Browser Run 超额费（计入 10h 含额） | 模型费用 | 含 $5 Workers Paid 底费合计 |
| --- | ---: | ---: | ---: | ---: |
| 1,000 次 | 1.67 小时 | $0.00 | $0.68 | **$5.68** |
| 3,000 次 | 5.00 小时 | $0.00 | $2.03 | **$7.03** |
| 30,000 次 | 50.00 小时 | $3.60 | $20.25 | **$28.85** |

> 注：Workers Free 每日含 10 分钟 Browser Run 免费时长（但新会话创建频率受限），可用于最早期受控技术预研；账号是否已有 Workers Paid 底费需按实际增量核算。

### 5.2 商业化与成本封顶原则
- **不承诺 `$9.90` 终身无限云端抓取**：若按 `$0.002/次` 验收上限估算、单用户每月用满 30 次，5 年仅单名活跃 Pro 用户的抓取成本即可达 `$3.60`（尚未分摊免费试用成本与支付手续费）。
- **核心权益清晰切割**：
  - 已购及新购 Pro 用户的**本地上传、全套模板、4K 与 Launch Pack ZIP 权益保持终身有效**；
  - 云端 URL 抓取作为**带硬成本上限的独立用量**管理。
- **定价决策依据**：受控阶段必须记录 **`总云端花费 ÷ 可用草稿数`** 与 **`可用草稿 → 实际导出率`**，再用真实单位经济模型决定公测采用「一次性赠送次数包」「月度有限额度」还是「按需加购包」。

---

## 6. 分阶段推进计划与放行条件

| 阶段 | 时间盒与范围 | 必须交付的实测证据与放行门槛 |
| --- | --- | --- |
| **Stage 1：Phase 0 人工需求验证** | **2～3 天（0 代码）**<br/>邀请 15–20 位独立开发者使用自己的公开项目，对照「手动截图上传」与「模拟一键草稿」流程 | - 记录到首次**实际导出**的耗时、完成导出人数、是否手动换成真实产品图、是否愿意用于公开发布；<br/>- **放行试行门槛**：至少过半完成实际导出，且配对样本的首次导出中位耗时缩短约 **30%**（称赞/回复仅作辅助参考）。 |
| **Stage 2：受控技术预研（白名单预览）** | **2～3 天时间盒**<br/>独立分支搭建 `Pages → Service Binding → 私有 Worker (Browser Run + Guardrails) + Durable Object` + 编辑器内 `From URL`（仅 `scene-producthunt`） | **质量门槛（30–50 个预设样本站，覆盖静态站/SPA/深浅主题/长文案/跨语言/登录墙/慢站）**：<br/>- 按「首屏可用且文案可核对」「降级可继续」「完全失败」分类统计，批准范围端到端可用率 **≥85%**；<br/>- 所有降级 100% 保留当前画布；<br/>- 实测导出 Product Hunt、X、LinkedIn、Facebook / OG 的 PNG 与 Indie Launch ZIP：**0 文字裁切、0 示例品牌/CTA 残留**。<br/>**系统与安全门槛**：<br/>- 分别统计冷请求、失败、降级的端到端 P50/P95（含字体加载、截屏、提取、草稿应用），以 **P95 ≤12s** 为目标；<br/>- 幂等重试、取消与过期请求 0 覆盖画布；<br/>- 入口拒绝与超配额 0 上游调用；运行中非白名单出站立即拦截并终止，拒绝响应 0 图片泄漏；并发压测下 Durable Object 配额 0 超发。 |
| **Stage 3：扩大开放（公测决策）** | 按 Stage 1 + Stage 2 数据决定是否开通公网开放、首页入口与商业化配额 | - 在同类流量中对比 `开始生成 → 可用草稿 → 首次导出` 与 `手动上传 → 首次导出`；<br/>- 核算真实单次成本与错误率，并单独通过公网出站安全评审后，再决定首页入口、多模板推荐、次图抓取或分享链接等二期特性。 |

---

## 7. 当前已拍板事项与待确认项

- **已按评审拍板**：
  1. 优先执行 **Phase 0 人工验证**，并可并行开展 **2～3 天白名单域名受控技术预研**；
  2. 首版严格收敛为编辑器内 `From URL` + `scene-producthunt` 单模板 + 草稿确认 + 显眼换图；
  3. 架构锁定 `Pages → Service Binding → 私有 Worker (Browser Run + Guardrails)` + `Durable Object` 原子预扣 + 邀请期无共享缓存；
  4. 文本提取先跑**规则基线**，再对比 **`gemini-3.1-flash-lite` / `gemini-3.5-flash-lite`**。
- **进入 Stage 2 预研前需由项目负责人确认的 2 个操作准备**：
  1. 确认 Cloudflare 账号用于预研的 **白名单测试域名清单**（自有或获授权域名，建议 5～10 个起步，逐步扩至 30–50 个评估样本）；
  2. 确认受控预览是否先使用 Workers Free 每日 10 分钟 Browser Run 额度跑通链路，还是直接为预研 Worker 启用 Workers Paid（$5/月）。
