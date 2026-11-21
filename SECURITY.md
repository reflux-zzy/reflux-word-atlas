# 安全与隐私 / Security and privacy

## 数据去哪里

Reflux 默认将进度保存在当前浏览器，没有应用账号或追踪服务。用户可主动启用私人 GitHub 仓库同步；这会将学习进度和设置通过本机服务上传到指定仓库。本机保留同步基线与失败恢复副本，位于忽略提交的 `.local/progress-sync/`。

Progress is local by default. Opt-in GitHub sync uploads learning records and preferences to the user's private repository through the local service. Credentials remain on the machine. The app does not scan other browsers or upload course recordings, dictionaries or unrelated files.

同步接口校验本机地址和请求来源；首次启用需明确确认，后续同步请求校验当前浏览器令牌；公开仓库不上传。当前同步不等于端到端加密，GitHub 能存储这份私人仓库数据。完整规则与限制见 [进度同步说明](docs/progress-sync.md)。

## 凭据 / Credentials

网页运行不需要任何 API key。只有 `scripts/atlas/` 中的内容生成脚本需要调用模型服务，这些脚本设计为从环境变量（`SUB2_BASE_URL`、`SUB2_API_KEY`、`ELEVENLABS_API_KEY`）或仓库外的目录（`ATLAS_SECRETS`）读取凭据。不要提交这些环境文件、生成日志或本机配置；忽略规则和扫描不能保证凭据永不泄露。

- 不要使用 `VITE_*` 变量存放凭据，它们会被打包进浏览器代码。
- 公开前运行 `npm run pack:public`，它会按白名单导出并扫描凭据和个人路径。扫描是辅助手段，不能替代人工检查。
- 如果凭据意外泄露，请立刻在服务商处吊销或轮换。

## 报告问题 / Reporting

如仓库启用了 GitHub 私密漏洞报告，可通过 Security → Report a vulnerability 报告。若该入口不可用，可先提交不含漏洞细节或敏感信息的联系请求；不要公开凭据、学习备份或可直接利用的细节。
