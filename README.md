# 一家医记

全家就诊与用药记录微信小程序（AppID `wxd3c4e514f3663caa`，个人主体）。只做记录：数据只存在用户手机本地，不上传服务器，不提供诊断、报告解读或用药建议。

## 第一版 0.1.0（2026-11-07）
时间线 · 记一笔/编辑 · 药方与用药情况（正在吃 / 按时用完 / 中途停药 + 备注）· 用药历史 · 搜索 · 复查提醒 · 多个家人 · 导出/导入备份。

需求文档：https://claude.ai/artifact/QRpyzNBQ2zkpTjmKZJdHSF

## 目录
- `app.*`、`pages/`、`utils/`：小程序源码（原生）
- `scripts/upload.js`、`scripts/preview.js`：用 miniprogram-ci 上传开发版 / 生成预览码

## 上传
```bash
npm install miniprogram-ci
node scripts/upload.js <上传密钥路径> <版本号> "<说明>"
node scripts/preview.js <上传密钥路径> [二维码输出路径]
```
上传密钥不进仓库（见 .gitignore），用时由管理员提供。

## 规则
- 写入本仓库、提交审核、正式发布只由「00 主控」执行；「08｜小程序·一家医记」子会话只读。
