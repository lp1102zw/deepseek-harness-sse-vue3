# DeepSeek Harness SSE 工作台

一个单人旅行预算智能体。点击杭州或成都示例即可运行。工作台展示运行状态、任务答复与实时工具轨迹，支持浅色和深色主题。

前端基于原版 [Shadcn Admin](https://github.com/satnaing/shadcn-admin)，使用 React、TanStack Router 和 shadcn/ui。首页接入 FastAPI 后端，实时显示答复、工具调用参数及结果。[上游版本 `0b401ca`](https://github.com/satnaing/shadcn-admin/tree/0b401cae16ef309cf79a1fe1638f46c4778f06fa) · [MIT 许可](frontend/LICENSE)

![工作台本地实机截图，杭州示例完成后可见运行状态、两次工具调用与预算答复](docs/screenshot.png)

截图来自本地运行的应用。演示端点提供可复现的模型响应，实际工具执行由 DeepSeek Harness SDK 运行时完成。

## 启动

准备 Python 3.10+、Node.js 22.12+（或 Node.js 24）、pnpm 12.23.0 和 Git。使用 SDK [支持的平台](https://deepseek-harness.github.io/deepseek-harness/en/guide/python-sdk)。

在项目根目录启动后端。建议先创建并激活 Python 虚拟环境。

```sh
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

在另一个终端启动前端。

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm dev
```

浏览器打开 [http://127.0.0.1:5174](http://127.0.0.1:5174)。在 `frontend` 下执行 `pnpm build` 可以生成静态产物，执行 `pnpm preview` 可以在端口 4174 预览。开发和预览模式均把 `/api` 代理到 `http://127.0.0.1:8000`。若后端使用其他地址，启动前端前设置 `HARNESS_BACKEND_URL`。

## 模型与工具

- 设置后端环境变量 `DEEPSEEK_API_KEY` 后使用 DeepSeek 模型，默认 `deepseek-v4-flash`。可用 `DEEPSEEK_MODEL` 指定模型，或用 `DEEPSEEK_BASE_URL` 指定 Messages API 基础地址，例如 `https://api.deepseek.com/anthropic/v1`。
- 未设置密钥时，应用启动一个仅监听本机的演示端点。它支持诸如「杭州 2 天 1 夜，预算 800 元」或「成都 3 天 2 夜，预算 1200 元」的输入。
- `lookup_destination` 查询杭州、成都的离线参考费用，`calculate_budget` 计算预计支出和余额。数据仅供演示，市外往返交通另计。

## SSE 链路

FastAPI 的 `GET /api/health` 提供运行模式和模型信息，`POST /api/agent/stream` 接收 JSON `{"prompt":"…"}`。每次请求创建独立的 Harness 会话。后端把 SDK 通知转成 `run_start`、`tool_call`、`tool_result`、`answer`、`run_done` 或 `run_error`。工具结果按调用 ID 关联，模型文本在 SDK 提交 assistant 消息后发送。停止按钮会断开 SSE 连接并触发后端清理该请求的运行时。

本项目使用官方 [DeepSeek Harness Python SDK](https://github.com/deepseek-ai/deepseek-harness/tree/master/python/sdk) `0.2.2rc2`，自定义 profile patch 仅向模型开放两个旅行工具。
