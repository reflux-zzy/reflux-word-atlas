# 部署

本版主要面向本机使用。安装和启动见 [README](../README.md) 与 [本机说明](../README.local.md)。

`npm run build` 生成 `dist/`。静态托管可提供图鉴和浏览器内学习功能，但不包含本地词典、课程文件导入、系统朗读和 GitHub 自动同步所需的本机服务。不要将本机服务或 `.local/` 目录直接暴露到公网。

## 子路径

在支持该语法的 shell 中使用 `ATLAS_BASE=/words/ npm run build`。Windows PowerShell 可先设置 `$env:ATLAS_BASE='/words/'`，再运行构建。

当前仓库未提供 GitHub Pages 部署工作流；如需部署，应自行配置托管和构建流程。公开插图与音频约数百 MiB，删除资源会使对应图片或发音不可用。
