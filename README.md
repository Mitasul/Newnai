# New NAI（GitHub 双端版：Windows / Termux）

同一套代码同时支持：
- 电脑本地（Windows/macOS/Linux）
- 手机本地（Android Termux）

> 说明：手机/Termux 环境无法像 Windows 那样弹窗选择目录、也不能由服务端自动打开文件夹；但不影响生成与下载。

## 1. 目录结构

- `server.js`：Node/Express 服务
- `novelai.js`：调用 NovelAI 上游 + 解包返回
- `frontend/`：前端页面（手机/电脑自适应）
- `backend/config.json`：运行时配置（首次启动自动生成；不要上传到 GitHub）
- `output/`：输出目录（默认会自动创建；不要上传到 GitHub）

## 2. Windows 一键启动

- 方式 A（推荐）：双击 `run.bat`
  - 会自动下载便携 Node 到 `_node/`（仅 Windows 用）
  - 安装依赖并启动
- 方式 B：已安装 Node 的情况下双击 `run_simple.bat`

启动后浏览器访问：`http://127.0.0.1:9180`

## 3. Android / Termux 启动

### 3.1 准备

在 Termux 执行：

```bash
pkg update && pkg install -y git nodejs
termux-setup-storage
```

### 3.2 拉取并运行

```bash
git clone <你的GitHub仓库地址>
cd <仓库目录>

npm install
HOST=127.0.0.1 PORT=9180 node server.js
```

手机浏览器打开：`http://127.0.0.1:9180`

### 3.3 输出目录（重要）

- Termux 会优先把输出写到：`/sdcard/NewNAI/output`
- 如果没有权限或不可写，会自动回退到仓库目录下的 `output/`

## 4. 配置说明

打开网页的「配置」页，填写 NovelAI Key 并保存。

- 配置文件位置：`backend/config.json`
- 出于安全考虑，建议不要把 `backend/config.json` 提交到 GitHub（本仓库已在 `.gitignore` 忽略）。

## 5. 局域网访问（可选）

如果你想让同一 Wi-Fi 下的其它设备访问（例如电脑/平板）：

- Termux / 电脑启动时用：

```bash
HOST=0.0.0.0 PORT=9180 node server.js
```

然后访问：`http://<运行设备的局域网IP>:9180`
