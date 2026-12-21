# 余光禁区 / LAST SIGNAL

单人第一人称生存游戏。废弃中继站里，绕开掩体、搜集补给，在 3 分 30 秒内击落 8 架失控无人机。35 秒后安全区开始收缩；圈外会消耗护甲。小地图标出补给、圈线和附近的无人机。蓝色补给恢复备用能量，绿色补给修补护甲。

桌面端：WASD 移动，鼠标瞄准，左键或空格发射，R 充能，Shift 加速，P 暂停。鼠标锁定不可用时，拖动转向、点按发射，也可用左右方向键转向。触屏端：左下摇杆移动、右侧拖动瞄准、发射按钮支持按住，充能和暂停各有独立按钮。

## 运行

双击 `index.html` 或通过静态 HTTP 服务访问。本项目使用 HTML、CSS、JavaScript 和 Canvas，无需构建、服务器 API、第三方库或外部素材。首次进入时需要点击「进入禁区」。

## GitHub Pages

1. 将 `index.html`、`style.css` 和 `game.js` 上传至目标仓库分支的根目录。
2. 打开仓库 **Settings → Pages → Build and deployment**，选择 **Deploy from a branch**，指定该分支与 **/(root)** 后保存。
3. 部署成功后，使用 Pages 设置页提供的 HTTPS 地址分享游戏。项目仓库通常是 `https://<owner>.github.io/<repo>/`，用户站点仓库通常是 `https://<owner>.github.io/`。

若不希望变更已有站点，先用独立仓库，不要覆盖已有 Pages 源。
