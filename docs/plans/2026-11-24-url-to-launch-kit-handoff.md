# URL-to-Launch-Kit 新会话交接记忆（Task Handoff）

- **创建日期**：2026-11-24
- **所在仓库**：`D:\workspace\MarkMoney\apps\shotcraft`（Remote: `git@github.com:whywhy898/DevSnapKit.git`）
- **工作分支**：`feat/url-to-launch-kit`（切自已发布上线基线 `main` `3b50965`）
- **主规格文档**：[url-to-launch-kit-proposal.md](file:///d:/workspace/MarkMoney/apps/shotcraft/docs/url-to-launch-kit-proposal.md)（v2.0 收敛规格书）
- **上游评审依据**：[URL-to-Launch-Kit-方案评审-2026-11-24.md](file:///d:/workspace/MarkMoney/docs/devsnapkit-规格/URL-to-Launch-Kit-方案评审-2026-11-24.md)
- **前序会话**：[原任务会话](conversation://3c7af8a4-44bb-44c0-b785-57a830efe22b)

---

## 1. 当前项目基线（已上线，切勿破坏）

- **线上生产站点**：`https://devsnapkit.com`（Cloudflare Pages 项目 `devsnapkit`，Account ID：`ab9f0a2f436cf62c7b16b57cd253fb3d`）。
  - 执行 `wrangler` 命令前，在 PowerShell 中先设置：
    ```powershell
    $env:CLOUDFLARE_ACCOUNT_ID = "ab9f0a2f436cf62c7b16b57cd253fb3d"
    ```
- **`main` (`3b50965`) 已完成并验收上线的功能**：
  1. **Creem Live 收款闭环**：正式商品 `prod_5KPq67G2pp9FDzj6veh53Z`（\$9.90 USD 一次性买断，含税模式）、Webhook `checkout.completed`、回跳自动发码与未支付弹窗停止轮询均已上线验证。
  2. **平台尺寸选择器 + 19 套模板路径无关重排 + Pro Launch Pack ZIP**：已在两轮 GPT 验收后合并并发布。
- **预览隔离要求**：实验性与预研代码只留在 `feat/url-to-launch-kit` 分支及对应 Cloudflare Pages Preview 环境，**不得改动线上 `main` 与生产绑定**。

---

## 2. 本任务已拍板的全部架构与产品决策（v2.0）

开始写任何代码前，务必完整阅读 [url-to-launch-kit-proposal.md](file:///d:/workspace/MarkMoney/apps/shotcraft/docs/url-to-launch-kit-proposal.md)，核心不可动摇的边界如下：

1. **产品范围与入口**
   - **仅在编辑器内新增 `From URL` 入口**（公测前不改落地页 Hero）。
   - **邀请制受控试行**：试行默认参数为每人 **3 次**、全站每日 **50 次**新抓取尝试（均为服务端可配置）。
   - **首版唯一默认模板**：[scene-producthunt](file:///d:/workspace/MarkMoney/apps/shotcraft/src/templates/collection/scenes.ts#L40)（`1270×760`，免费，`singleScreenshot: true`，仅含 `main` 主图 + `headline` + `description`，无多余装饰与独立 CTA 按钮）。
   - **目标场景**：聚焦 **Product Hunt + Indie Launch**；App Store Kit 仍严格限于真实应用内截图（遵守 Apple App Review Guidelines §2.3.3）。
   - **交互铁律（Draft-before-Commit）**：
     - 同步真实等待态（不做伪造多阶段进度条）+ **Cancel** 取消按钮（`AbortController` + 服务端中止）；
     - 返回后先在弹窗展示草稿预览：明确标注 **`Website hero`** 并提供显眼本地换图提示、展示 `Headline` / `Description` 及其来源字段（如 `From <h1>`），用户点击 **`Apply to canvas`** 后才写入画布，点 **`Discard`** 放弃；
     - 复用 [App.tsx](file:///d:/workspace/MarkMoney/apps/shotcraft/src/App.tsx) 异步套用冲突检测：抓取期间若用户修改了画布，必须弹窗确认覆盖；已取消或过期请求（旧 `requestSerial`）必须丢弃；确认后经单步 `editorHistory.applyCommand(next)` 写入，支持 `Ctrl+Z` 一键撤销；
     - 后续若扩展到多字段模板（如含独立 CTA 对象 `Meet folio` 的 `paper-launch-duo`），所有无可靠来源的字段与 CTA 必须隐藏或置空，**严禁残留示例品牌文案**。

2. **Cloudflare 部署架构与三大硬门槛**
   - **部署拓扑**：`Pages Function (/api/url-to-kit)` → **Service Binding** → **私有 Worker（Cloudflare Browser Run + Guardrails）**。
     - 注：Pages Functions 不能直接绑定 Browser Run，也不能直接托管 Durable Object，因此必须通过独立私有 Worker 承接。
     - 预研阶段可先使用 **Workers Free**（每天 10 分钟 Browser Run 免费额度 + SQLite-backed Durable Object 免费基础额度，零月租防超费；并发与创建频率受限，进入高并发压测或公测前再切 Workers Paid \$5/月）。
   - **门槛一（出站隔离）**：入口仅允许 `http/https` 与 `80/443`，拒绝私网/回环/保留段 IP 与 `*.local`/`*.internal`，重定向 ≤3 跳逐跳校验；启用 **Browser Sessions Guardrails** 约束浏览期全部子资源与 XHR/Fetch；受控邀请期仅放行授权测试主域及必要 CDN 白名单；单会话设置请求数上限、下载字节上限、10s 超时及 `try / finally` 强制释放。
   - **门槛二（强一致配额与幂等）**：使用专用 **Durable Object（SQLite 存储）** 在发上游请求**之前**原子预扣额度 + `idempotencyKey` 去重（超时/失败/重试均计账）；**严禁使用 KV 做全站硬熔断或配额扣减**。独立配置 Turnstile 服务端验签、按身份/IP/域名限速与并发上限；Pro 用户按 `SHA-256(licenseKey)` 计数，**严禁记录明文激活码**。
   - **门槛三（隐私与缓存）**：受控邀请期**不启用跨用户共享缓存**；完整 URL、页面原文与截图**绝不写入** `/api/telemetry/event`、第三方统计、服务端明文日志或浏览器 URL 历史。

3. **文本提取与排版验证**
   - **先做零成本规则提取基线**（同一次 Browser Run 会话内提取可见 `og:site_name` / `<h1>` / `og:title` / `meta description` / 首屏副标题 + 清洗 + 来源标注）。
   - **模型对照（待实测增益后再决定是否默认开启）**：**严禁使用已宣布弃用的 `gemini-2.5-flash`**；模型 ID 环境变量可配置，在同一批 30–50 个样本上对照规则基线、**`gemini-3.1-flash-lite`** 与 **`gemini-3.5-flash-lite`**；网页文本按不可信数据隔离、禁用所有工具调用、使用 Structured Output。
   - **真实排版校验**：不只依赖字符长度上限，最终以现有真实字体渲染检测（`useTextLayoutValidation` + [exportMockup.tsx](file:///d:/workspace/MarkMoney/apps/shotcraft/src/export/exportMockup.tsx)）验证 Product Hunt / X / LinkedIn / Facebook OG 四个画布及 Indie Launch ZIP（注意验证 CJK、长单词、多行换行）。

4. **商业化与成本边界**
   - 不承诺 \$9.90 终身无限云端抓取；保留已售 Pro 终身本地编辑与 Launch Pack ZIP 权益；云端抓取作为带硬成本上限的独立用量，受控阶段必须统计 `总云端花费 ÷ 可用草稿数` 与 `可用草稿 → 实际导出率`。

---

## 3. 代码库关键接入点速查

- **目标模板定义**：[src/templates/collection/scenes.ts](file:///d:/workspace/MarkMoney/apps/shotcraft/src/templates/collection/scenes.ts#L40)（`scene-producthunt`）
- **模板快照构建**：[src/templates/collection/apply.ts](file:///d:/workspace/MarkMoney/apps/shotcraft/src/templates/collection/apply.ts#L45)（`buildCuratedSnapshot`）
- **路径无关自适应重排**：[src/templates/collection/responsive.ts](file:///d:/workspace/MarkMoney/apps/shotcraft/src/templates/collection/responsive.ts)（`adaptCuratedLayoutToCanvas`）
- **编辑器状态、冲突保护与历史栈**：[src/App.tsx](file:///d:/workspace/MarkMoney/apps/shotcraft/src/App.tsx)
- **导出与排版验证**：[src/export/exportMockup.tsx](file:///d:/workspace/MarkMoney/apps/shotcraft/src/export/exportMockup.tsx)
- **Pages Functions 与配置**：[functions/](file:///d:/workspace/MarkMoney/apps/shotcraft/functions) 与 [wrangler.toml](file:///d:/workspace/MarkMoney/apps/shotcraft/wrangler.toml)

---

## 4. 项目红线（新会话必须遵守）

1. **定价测试守护（`tests/pricing.test.mjs`）**：切勿在 `src/` 或 `functions/` 中出现字面量 `1.00`、`$1`、`$29`、`DSK_PRO_LIFETIME`、`DevSnapKit Pro Lifetime Pass`。
2. **安全与合规**：绝不绕过 CAPTCHA、人机校验、登录墙或 `robots.txt`；绝不把任何真实密钥写入代码、文档或 Git 提交。
3. **测试门禁**：修改前后端后，至少运行 `npm run build` 以及现有相关测试（`npm run test:security`、`npm run test:pricing`、`node tests/platform-launch-pack.test.mjs`）和新增的 URL-to-Launch-Kit 单元/安全/预览验收测试。

---

## 5. 新会话立即开始的待办与待确认项

新会话接手后，按以下顺序向用户确认并推进：

1. **确认当前先执行哪一轨（可单走或并行）**：
   - **Stage 1（Phase 0 人工验证，0 代码，2～3 天）**：准备 2–3 套自然不生硬的英文外联话术（Product Hunt / GitHub / X）+ 15–20 人对比记录表（记录首次导出耗时、导出率、换图率、公开发布意愿）。
   - **Stage 2（受控技术预研，2～3 天时间盒）**：在当前 `feat/url-to-launch-kit` 分支上落地：
     1. 私有 Worker 骨架（`Browser Run` + `Guardrails` + `Durable Object SQLite` 原子预扣与幂等去重 + 规则提取基线 + 可选 Flash-Lite 对比开关）；
     2. `functions/api/url-to-kit.ts`（Turnstile 服务端验签 + 邀请码/Pro Hash 校验 + Service Binding 调用私有 Worker）；
     3. 编辑器内 `From URL` 弹窗与草稿确认流（`scene-producthunt`、`Website hero` 标注、取消、冲突保护、单步撤销）；
     4. 30–50 样本评估脚本 + SSRF/Guardrails/Durable Object 并发防超发测试 + Cloudflare Pages Preview 部署验收。
2. **进入 Stage 2 编码前需向用户确认的 2 个参数**：
   - **首批白名单测试域名清单**（自有或获授权域名，建议 5～10 个起步，如 `devsnapkit.com` 及用户指定站点）；
   - **Cloudflare Worker 套餐选择**：先用 **Workers Free**（\$0/月，每天 10 分钟 Browser Run 免费额度）跑通链路，还是直接开启 **Workers Paid（\$5/月）**。
