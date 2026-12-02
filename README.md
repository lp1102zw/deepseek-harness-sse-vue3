# DeepSeek Harness · Shadcn Admin 工作台

本项目基于 [satnaing/shadcn-admin](https://github.com/satnaing/shadcn-admin) 的原版仓库，根目录沿用原版 React 项目结构。原版 Dashboard 和示例页面可以从侧栏打开。新增的「智能体工作台」接入旅行预算智能体，展示运行状态、模型答复、工具调用参数、返回值和 SSE 事件计数。[上游版本 `0b401ca`](https://github.com/satnaing/shadcn-admin/tree/0b401cae16ef309cf79a1fe1638f46c4778f06fa) · [MIT 许可](LICENSE)

![Chrome 实机截图，杭州示例完成后的智能体答复与工具轨迹](docs/screenshot.png)

## 本地启动

需要 Node.js 22.12+（或 Node.js 24）、pnpm 12.23.0 和 Python 3.10+。在项目根目录打开两个终端。

启动 FastAPI 后端。建议先创建并激活 Python 虚拟环境。

```sh
python -m pip install -r backend/requirements.txt
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

启动前端。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

打开浏览器访问 [原版 Dashboard](http://127.0.0.1:5174/)，从侧栏进入 [智能体工作台](http://127.0.0.1:5174/harness)。点击「杭州 · 2 天 1 夜」即可试用，运行时可以点击「停止」取消订阅。

开发和预览模式均把 `/api` 代理到 `http://127.0.0.1:8000`。如果后端使用其他地址，启动 Vite 前设置 `HARNESS_BACKEND_URL`。执行 `pnpm build` 可构建静态前端，使用 `pnpm preview` 在端口 4174 预览。

## 后端接入

- 使用 `deepseek-harness-sdk==0.2.2rc2`。无密钥时使用本地演示模型端点，工具仍由 SDK 运行时执行。设置 `DEEPSEEK_API_KEY` 启用 DeepSeek 模型，可通过 `DEEPSEEK_MODEL` 和 `DEEPSEEK_BASE_URL` 选择模型和兼容地址。
- `GET /api/health` 提供连接状态和模型信息。 `POST /api/agent/stream` 接收 `{"prompt":"…"}` 并返回 SSE。前端按调用 ID 将参数和结果关联在同一条工具记录中。

上游 GitHub Actions 的 CI 和 Stale 定义原样收录在 [docs/upstream-workflows](docs/upstream-workflows)，当前仓库未启用这两条工作流。

## 上游 Shadcn Admin Dashboard

Admin Dashboard UI crafted with Shadcn and Vite. Built with responsiveness and accessibility in mind.

![alt text](public/images/shadcn-admin.png)

I've been creating dashboard UIs at work and for my personal projects. I always wanted to make a reusable collection of dashboard UI for future projects; and here it is now. While I've created a few custom components, some of the code is directly adapted from ShadcnUI examples.

> This is not a starter project (template) though. I'll probably make one in the future.

## Features

- Light/dark mode
- Responsive
- Accessible
- With built-in Sidebar component
- Global search command
- 10+ pages
- Extra custom components
- RTL support

<details>
<summary>Customized Components (click to expand)</summary>

This project uses Shadcn UI components, but some have been slightly modified for better RTL (Right-to-Left) support and other improvements. These customized components differ from the original Shadcn UI versions.

If you want to update components using the Shadcn CLI (e.g., `npx shadcn@latest add <component>`), it's generally safe for non-customized components. For the listed customized ones, you may need to manually merge changes to preserve the project's modifications and avoid overwriting RTL support or other updates.

> If you don't require RTL support, you can safely update the 'RTL Updated Components' via the Shadcn CLI, as these changes are primarily for RTL compatibility. The 'Modified Components' may have other customizations to consider.

### Modified Components

- scroll-area
- sonner
- separator

### RTL Updated Components

- alert-dialog
- calendar
- command
- dialog
- dropdown-menu
- select
- table
- sheet
- sidebar
- switch

**Notes:**

- **Modified Components**: These have general updates, potentially including RTL adjustments.
- **RTL Updated Components**: These have specific changes for RTL language support (e.g., layout, positioning).
- For implementation details, check the source files in `src/components/ui/`.
- All other Shadcn UI components in the project are standard and can be safely updated via the CLI.

</details>

## Tech Stack

**UI:** [ShadcnUI](https://ui.shadcn.com) (TailwindCSS + RadixUI)

**Build Tool:** [Vite](https://vitejs.dev/)

**Routing:** [TanStack Router](https://tanstack.com/router/latest)

**Type Checking:** [TypeScript](https://www.typescriptlang.org/)

**Linting/Formatting:** [ESLint](https://eslint.org/) & [Prettier](https://prettier.io/)

**Icons:** [Lucide Icons](https://lucide.dev/icons/), [Tabler Icons](https://tabler.io/icons) (Brand icons only)

## Run Locally

Clone the project

```bash
  git clone https://github.com/satnaing/shadcn-admin.git
```

Go to the project directory

```bash
  cd shadcn-admin
```

Install dependencies (pnpm 10 or newer)

```bash
  pnpm install
```

Start the server

```bash
  pnpm run dev
```

## Sponsoring this project ❤️

If you find this project helpful or use this in your own work, consider [sponsoring me](https://github.com/sponsors/satnaing) to support development and maintenance. You can [buy me a coffee](https://buymeacoffee.com/satnaing) as well. Don’t worry, every penny helps. Thank you! 🙏

For questions or sponsorship inquiries, feel free to reach out at [satnaingdev@gmail.com](mailto:satnaingdev@gmail.com).

### Current Sponsors

<table>
  <tr>
    <td align="center" width="140">
      <a href="https://www.shadcnblocks.com/admin-dashboard">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset=".github/assets/sponsors/shadcnblocks-white.svg">
          <img src=".github/assets/sponsors/shadcnblocks.svg" alt="" height="64">
        </picture>
        <br>
        <b>Shadcnblocks</b>
      </a>
    </td>
    <td align="center" width="140">
      <a href="mailto:satnaingdev@gmail.com?subject=shadcn-admin%20sponsorship">Your logo here</a>
    </td>
  </tr>
</table>

## Author

Crafted with 🤍 by [@satnaing](https://github.com/satnaing)

## License

Licensed under the [MIT License](https://choosealicense.com/licenses/mit/)
