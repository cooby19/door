# 沉沒的溫室

第一人稱 3D 場景：涉水走向一扇獨自立著的門，推開它，走進門後的星空草原。[線上觀看](https://cooby19.github.io/door/)

![淹水的溫室與鐘塔之間，立著一扇藍色的門](screenshots/1-intro.webp)

| | |
| --- | --- |
| ![水面的倒影與漣漪](screenshots/2-ripple.webp) | ![走到門前](screenshots/3-walk.webp) |
| ![推開門，看見門後的星空草原](screenshots/5-door-open.webp) | ![從草原回望門另一側的水面](screenshots/4-back.webp) |

    npm install
    npm run dev      # http://localhost:5199
    npm run build    # 輸出到 dist/

- 操作：WASD 移動、滑鼠環顧、Shift 加快、E 開門、M 靜音、Esc 開選單。手機左側拖曳移動、右側拖曳環顧、點一下開門，右上角可開選單。
- 選單會暫停場景。在選單裡切換畫質會重新載入，再回到原本的位置。
- 顯示卡的連線中斷時會停下並提示重新載入，載入後回到原本的位置。
- 系統開啟「減少動態效果」時，走路不晃動，穿門也不閃光。
- 網址參數：`?q=ultra|high|smooth` 指定畫質，`?webgl` 強制使用 WebGL 2。
- 模型、貼圖、雲與聲音全部由程式產生，沒有外部素材。
