# Reflux 公开发布与私人数据

公开代码仓库为 `reflux-zzy/reflux-word-atlas`，原项目为 `designfuchen/word-atlas`。页面、README 和项目元数据已使用 Reflux 名称；这不改变现有词库 ID、浏览器存储键和私人进度仓库。

## 三类内容分开

| 位置 | 保存内容 |
| --- | --- |
| 公开 Reflux 仓库 | 源码、本机启动与导入／同步服务、离线词形、公开词库与媒体、说明及许可。 |
| 私人进度仓库 | 页面自动维护的 `progress/latest.json`，包括学习状态、复习、收藏、统计、句子位置和设置；不带音频或词典。 |
| 用户本机课程目录 | 使用者自行导入的音频、字幕及目录清单；不随源码或进度同步分发。 |

## 导出公开目录

```bash
python3 scripts/package_public.py --out ../reflux-public
```

导出采用白名单；`.local`、个人备份、MDX／MDD、密钥、依赖、构建结果、Git 历史和赞助配置不进入公开目录。源码中的课程播放器与小型听写答题音效仍是程序所需文件，会保留。
选中的文本还会扫描凭据与个人主目录路径；即使个人进度被误命名成源码目录里的 JSON，或者字幕放错到允许的 JSON 路径，也会阻止导出。需要的运行文件和第三方许可缺失也会失败。

目标目录必须尚不存在，脚本不会清空已有目录。先扫描，再写入临时目录，完成后生成 `PUBLIC_MANIFEST.json` 并移到目标位置。清单记录文件大小和 SHA-256，不包含源电脑绝对路径。

可用 `python3 -m unittest discover -s scripts/packaging -p 'test_*.py'` 单独检查打包规则。运行 `npm test` 时，找到 Python 或设置 `ATLAS_PYTHON` 也会执行这组检查；未安装 Python 不影响浏览器应用本身的测试和运行。

公开包保留中英文 README、CHANGELOG 和演示截图。打包会跳过 `.agents/`，精读 Skill 通过 README 中的源码链接单独获取。发布前确认该链接可访问。

## 发布前检查

在导出目录安装锁定依赖后，运行 TypeScript／生产构建、`npm test` 与 `npm run check:atlas`，确认公开包自身可用。确认没有 `.local`、个人备份、词典、Ethan 课程和赞助文件，也没有验证时使用的 `node_modules`、`dist` 或临时文件。

将导出目录作为新公开仓库的内容，不直接把本机工作目录或旧 Git 历史推送过去。保留 `LICENSE`、`CONTENT_LICENSE.md`、第三方许可及原项目入口。程序内容已准备好不代表远端仓库已创建或已推送。

另一台电脑下载公开程序并启动，另行复制自己导入的同一份课程资源，在「我的」启用同一个私人进度仓库，即可继续学习。课程文件迁移与进度自动同步是两条独立流程。
