# Vostlinx Release 占位分支

本仓库用于托管 Vostlinx 官方网站： https://vostlinx.dekuan.org/ 。
官网源码与部署继续在 main 分支维护。

none 是独立的 Release 占位分支，仅包含本说明，不包含官网源码。
创建新版本 Release 时，请创建新标签并选择 Target: none，再上传 DMG 安装包。
GitHub 自动生成的 Source code (zip / tar.gz) 仍会存在，但其中仅包含 README.md。
已存在的标签仍指向原有提交，不会因选择分支而自动迁移。
请勿将本分支合并到 main，或用它部署 GitHub Pages。
