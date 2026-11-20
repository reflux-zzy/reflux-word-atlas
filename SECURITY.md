# 安全与隐私 / Security and privacy

## 数据去哪里

Reflux 默认将进度保存在当前浏览器，没有应用账号或追踪服务。用户可主动启用私人 GitHub 仓库同步；这会将学习进度和设置通过本机服务上传到指定仓库。本机保留同步基线与失败恢复副本，位于忽略提交的 `.local/progress-sync/`。

Progress is local by default. Opt-in GitHub sync uploads learning records and preferences to the user's private repository through the local service. Credentials remain on the machine. The app does not scan other browsers or upload course recordings, dictionaries or unrelated files.

同步只接受本机同源请求和当前浏览器的授权令牌；公开仓库不上传。当前同步不等于端到端加密，GitHub 能存储这份私人仓库数据。完整规则与限制见 [进度同步说明](docs/progress-sync.md)。

## 凭据 / Credentials

网页运行不需要任何 API key。只有 `scripts/atlas/` 中的内容生成脚本需要调用模型服务，它们从环境变量（`SUB2_BASE_URL`、`SUB2_API_KEY`、`ELEVENLABS_API_KEY`）或仓库外的目录（`ATLAS_SECRETS`）读取凭据，不会写入仓库。

- 不要使用 `VITE_*` 变量存放凭据，它们会被打包进浏览器代码。
- 公开前运行 `npm run pack:public`，它会按白名单导出并扫描凭据和个人路径。扫描是辅助手段，不能替代人工检查。
- 如果凭据意外泄露，请立刻在服务商处吊销或轮换。

## 报告问题 / Reporting

发现安全问题请通过 GitHub 私密漏洞报告（Security → Report a vulnerability）联系维护者，不要公开贴出细节。
