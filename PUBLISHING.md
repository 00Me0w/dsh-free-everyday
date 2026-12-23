# 发布前检查清单

这个文件不会被打包进 npm（`package.json` 的 `files` 里没有它）。

仓库地址已配置为 `https://github.com/00Me0w/dsh-free-everyday`。

## 还没做的

- [ ] **创建 GitHub 仓库**（现在访问是 404）
      新建一个空仓库，名字必须是 `dsh-free-everyday`，不要勾选自动生成 README。
      建好后填 `repository` 里的地址才能真正对上。
- [ ] 确认包名 `dsh-free-everyday` 在 npm 上没被占用：
      `npm view dsh-free-everyday` —— 返回 404 才说明可用

## 发布前确认

- [ ] 仓库已建好，且 `README.md` / `README.zh.md` / `LICENSE` 已推上去
- [ ] `.gitignore` 生效，**确认没有把密钥提交进去**：
      检查 `白嫖API.txt`、`.credentials.yaml`、`.env*`、`state/` 都不在仓库里
- [ ] `cordis.patch.yml` 里 `cloudflareAccountId` 和 `proxyUrl` 都是**空字符串**
      （真实值存在宿主状态文件里，不进仓库）
- [ ] 版本号已递增（npm 一旦发布同一版本号不能覆盖）

## 发布

```sh
# 1. 解锁
#    删掉 package.json 里的 "private": true 这一行

# 2. 登录（首次）
npm login

# 3. 预演：看看最终会打包哪些文件，不真正上传
npm pack --dry-run

# 4. 发布
npm publish
```

发布后别人就能：

```sh
dsh plugin --profile desktop add dsh-free-everyday
```

## 想反悔怎么办

- **只是删了 `private` 还没 `publish`**：加回 `"private": true` 即可，无副作用。
- **已经发布了**：`npm unpublish dsh-free-everyday@0.8.3`（24 小时内有效，之后只能联系 npm 支持），
  或者发布一个新的补丁版本把内容盖掉。**版本号本身永久占用。**

## 备注

- `repository` 指向的仓库不存在时，`npm publish` 不会失败，但 npm 页面上的「Repository」链接会 404，
  而 `bugs` 链接会让用户点进一个不存在的 issues 页。所以建仓应该先于发布。
