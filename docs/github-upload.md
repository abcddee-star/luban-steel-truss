# 把项目传到 GitHub（三种方式）

> 当前电脑的检查结果：**没有安装 Git，也没有 GitHub Desktop**；有 VS Code 和 winget。  
> 推荐顺序：**A. GitHub Desktop（最省事）→ B. 网页上传（不装软件）→ C. Git 命令行（最标准）**。

---

## 0. 先准备仓库信息

| 项目 | 建议 |
|---|---|
| 仓库名 | `luban-lego-steel`（全英文，避免中文路径问题） |
| 描述 | `Steel truss disassembly dependency graph for Luban Cup` |
| 可见性 | 比赛演示建议 **Public**；想先保密就 Private，赛前再改 |
| 初始化 | **不要**勾选 Add README / .gitignore / license |

> 如果创建仓库时勾选了 README，后面 `git push` 会报 `failed to push some refs`，需要先 `git pull --rebase origin main`。空仓库最省事。

---

## A. GitHub Desktop（推荐，不碰命令行）

GitHub Desktop 自带 Git，安装后不用再装 Git。

### A1. 安装与登录

1. 打开 <https://desktop.github.com/>，下载 Windows 版；
2. 安装后打开，选择 **Sign in to GitHub.com**，浏览器登录你的账号；
3. 回到 GitHub Desktop。

### A2. 把本地文件夹变成仓库

1. 菜单 **File → Add local repository…**；
2. 选择：

   ```text
   D:\DeepSeek\工作区\luban-lego-steel
   ```

3. 如果提示 “This directory does not appear to be a Git repository”，点下面的
   **create a repository**；
4. Name 填 `luban-lego-steel`，Local path 保持
   `D:\DeepSeek\工作区\luban-lego-steel`，点 **Create Repository**。

### A3. 提交

1. 左侧 **Changes** 会列出文件；
2. `.gitignore` 已经写好，**调试截图不会进来**，只会提交 `shots/preview-*.png`；
3. 底部 Summary 填：

   ```text
   feat: steel truss disassembly dependency graph
   ```

4. 点 **Commit to main**。

### A4. 发布到 GitHub

1. 顶部点 **Publish repository**；
2. Name 填 `luban-lego-steel`；
3. 取消勾选 **Keep this code private**（如果要公开）；
4. 点 **Publish Repository**。

完成后浏览器打开：

```text
https://github.com/<你的用户名>/luban-lego-steel
```

以后每次修改：**Changes → Commit → Push origin**。

---

## B. 网页上传（完全不装软件）

适合“只想先传上去，不想折腾 Git”。

### B1. 创建空仓库

1. 打开 <https://github.com/new>；
2. Repository name 填 `luban-lego-steel`；
3. 选 Public / Private；
4. **不要**勾选 README、.gitignore、license；
5. 点 **Create repository**。

### B2. 上传文件

> **快捷入口**：直接打开  
> `https://github.com/<你的用户名>/luban-lego-steel/upload/main`  
> 可以跳过在空仓库页面上找链接。
>
> 如果界面是中文，多半是 Edge 的自动翻译；点地址栏的翻译图标选“显示原文”即可，不影响操作。

1. 在新仓库页面点 **uploading an existing file**（中文界面里是“上传现有文件”）；
2. 打开这个已经整理好的干净目录：

   ```text
   D:\DeepSeek\工作区\luban-lego-steel-upload
   ```

3. **全选里面的内容**（`index.html`、`styles.css`、`src`、`vendor`、`docs`、`shots`、`README.md` 等），
   一起拖进浏览器上传区；
4. 不要拖 `luban-lego-steel-upload` 这个文件夹本身，否则 GitHub 里会多一层目录；
5. Commit message 填：

   ```text
   feat: steel truss disassembly dependency graph
   ```

6. 点 **Commit changes**。

> 这个干净目录一共 **26 个文件、约 4.7 MB**，远低于 GitHub 的限制。  
> 里面只保留了 `shots/preview-*.png` 四张预览图，没有 20 MB 的调试截图。  
> 如果你直接拖整个 `luban-lego-steel`，会把 `shots` 里的调试图也传上去，又大又乱。

### B3. 网页上传的限制

- 单次最多 100 个文件；
- 单文件最大 25 MB（网页上传），Git 单文件 100 MB；
- 不能保留空目录（本项目没有依赖空目录）；
- 以后改文件只能再上传覆盖，版本管理不如 Git 方便。

---

## C. Git 命令行（标准做法）

### C1. 安装 Git

在 PowerShell 里执行：

```powershell
winget install --id Git.Git -e --source winget
```

或者下载：<https://git-scm.com/download/win>

安装后 **关掉并重开终端**，确认：

```powershell
git --version
```

### C2. 配置身份

```powershell
git config --global user.name "你的名字"
git config --global user.email "你的GitHub邮箱"
```

### C3. 初始化并提交

```powershell
cd /d "D:\DeepSeek\工作区\luban-lego-steel"
git init -b main
git add .
git commit -m "feat: steel truss disassembly dependency graph"
```

### C4. 在 GitHub 创建空仓库

打开 <https://github.com/new>，名称 `luban-lego-steel`，**不要**勾选 README/.gitignore/license，创建。

### C5. 关联远程并推送

把 `<你的用户名>` 换成你的 GitHub 用户名：

```powershell
git remote add origin https://github.com/<你的用户名>/luban-lego-steel.git
git push -u origin main
```

第一次推送会弹出浏览器登录，按提示授权即可。

> 如果提示 `Support for password authentication was removed`：  
> 不要输入账号密码。去 GitHub **Settings → Developer settings → Personal access tokens**  
> 生成一个 classic token，勾选 `repo`，用它当密码。  
> 更推荐直接用 GitHub Desktop，省掉 token。

---

## 上传后：开启 GitHub Pages，给评委一个链接

这是最值得做的一步：项目是纯静态页面，GitHub Pages 可以直接跑，评委点链接就能玩。

1. 进入仓库 **Settings → Pages**；
2. **Build and deployment → Source** 选 **Deploy from a branch**；
3. **Branch** 选 `main`，目录选 `/(root)`；
4. 点 **Save**；
5. 等 1–2 分钟，访问：

   ```text
   https://<你的用户名>.github.io/luban-lego-steel/
   ```

如果 404：

- 确认 `index.html` 在仓库根目录；
- 确认 Pages 的 branch 是 `main`、目录是 `/ (root)`；
- 看 **Actions** 里 `pages build and deployment` 是否成功；
- 私有仓库的 Pages 可能需要 GitHub Pro；比赛建议先 Public。

---

## 常见问题

| 现象 | 原因 / 解决 |
|---|---|
| `git: 无法将“git”项识别为...` | Git 没装，或装完没重开终端 |
| GitHub Desktop 提示 not a Git repository | 点 “create a repository” 在原地初始化 |
| `remote origin already exists` | `git remote set-url origin https://github.com/...` |
| `failed to push some refs` | 远程仓库不是空的；先 `git pull --rebase origin main`，或重建空仓库 |
| 提示 password authentication removed | 用 Personal Access Token，或改用 GitHub Desktop |
| 文件太大 | 本项目最大文件约 1.2 MB，没问题；GitHub 单文件上限 100 MB |
| 中文路径报错 | 一般没事；如果 Git 报错，把项目复制到 `C:\dev\luban-lego-steel` 再操作 |
| 想先私有 | 创建时选 Private；赛前 Settings → General → 改 Public |

---

## 建议的仓库信息

```text
Name:        luban-lego-steel
Description: Steel truss disassembly dependency graph for Luban Cup
Topics:      steel-structure, truss, threejs, dependency-graph, construction, luban-cup
License:     MIT
```

---

## 一句话总结

- **不想装软件**：用 `luban-lego-steel-upload` 目录，网页拖拽上传；
- **想长期维护**：装 GitHub Desktop，Add local repository → Commit → Publish；
- **想要标准流程**：装 Git，`git init` → `git add .` → `git commit` → `git push`；
- **传完一定开 GitHub Pages**，把 `https://<user>.github.io/luban-lego-steel/` 发给评委。

