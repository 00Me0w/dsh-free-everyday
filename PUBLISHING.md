# 发布记录

`dsh-free-everyday` 已发布到 npm。

- 包页面：https://www.npmjs.com/package/dsh-free-everyday
- 仓库：https://github.com/00Me0w/dsh-free-everyday
- 首次发布：0.8.3（2026-12-23）

## 后续发新版

```sh
npm version patch      # 或 minor / major
git push --follow-tags
npm publish
```

npm 12 的 2FA 是**网页授权**：命令会打印一个链接并在浏览器打开，点 Authorize 即可，不用在终端输 OTP。

注意：npm 版本号一旦发布不可覆盖，只能升版本重发。

## 首次发布的特殊情况

全新包名首次发布时，registry 会先出现一个 `0.0.0-stage` 占位版本
（描述为 "Temporary package placeholder for staged publishing"），
真正的版本在后台校验通过后 `latest` 才会指向它。这是正常中间状态。

## 取消发布

```sh
npm unpublish dsh-free-everyday@0.8.3
```

24 小时内有效，之后只能联系 npm 支持。版本号本身永久占用。