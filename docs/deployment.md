# Render、Neon 和 Firebase Hosting

目前只有部署設定，尚未建立或修改任何遠端資源。部署前先用空白測試資料庫和測試專案驗證。

## 1. Neon

建立專用的資料庫與角色。將管理介面的 PostgreSQL 連線字串設為 Render 上的 `DATABASE_URL`，保留 TLS 設定。不要把連線字串、密鑰或後台帳號放入前端。此版使用短連線，並關閉伺服器端游標。[Neon 連線說明](https://neon.com/docs/connect/connect-from-any-app)

## 2. Render

根目錄的 [render.yaml](../render.yaml) 將 `backend/` 設為服務目錄。填入 `DATABASE_URL` 和 `FRONTEND_ORIGINS`，例如 `https://PROJECT.web.app,https://PROJECT.firebaseapp.com`。每個來源都包含通訊協定，結尾不含斜線。Render 會產生 `SECRET_KEY`。自訂後端網域另加到 `ALLOWED_HOSTS`。

本版設定為單一免費服務，啟動時先做 migration 再執行 Gunicorn。若改為付費多實例，應將 migration 獨立搬到 `preDeployCommand`，避免多個程序同時執行。[Render Blueprint 規格](https://render.com/docs/blueprint-spec) 與 [部署階段](https://render.com/docs/deploys) 有對應設定。

`/healthz` 是程序健康檢查。另以測試身分核對 API、資料庫和管理後台。雲端後台帳號可在有該資料庫連線權的受信任環境執行 `python manage.py createsuperuser` 建立。

## 3. Firebase Hosting

將前端 `VITE_API_URL` 設為後端網址加 `/api`，變更後要重新建置。以下示範從專案根目錄操作，請先選定要發布的 Firebase 專案。

```bash
export VITE_API_URL="https://YOUR-SERVICE.onrender.com/api"
cd frontend
npm ci
npm run build
cd ..
firebase deploy --only hosting --project YOUR_PROJECT
```

[firebase.json](../firebase.json) 會發布 `frontend/dist`，讓 `/q/...`、`/inbox` 和 `/ask` 的直接連結載入前端。[Hosting 路由說明](https://firebase.google.com/docs/hosting/full-config) 列出靜態檔與 rewrite 規則。若更換自訂 API 網域，請一併修改 CSP 的 `connect-src`。正式站要用 HTTPS。

## 封測前檢查

- 開啟兩個獨立瀏覽器，從真實網域測試提問、分享連結重整、回信、追問、檢舉、刪除與跨裝置復原。再用實機測試加入主畫面、離線草稿和版本更新。
- 使用正式環境設定執行 `python manage.py check --deploy`。僅在完全控制子網域並確認 HTTPS 適用時才啟用 `HSTS_SUBDOMAINS=1`。如決定參與預載，再設定 `HSTS_PRELOAD=1`。預設關閉這兩項。
- 檢查雲端存取日誌、資料保留、備份及使用者刪除政策。站內沒有裝置指紋或廣告追蹤。匿名僅指其他讀者看不到身分，文字仍公開，營運方能關聯內部識別碼。
- 目前限制發文頻率的快取以程序為單位。公開招募前應加入共用限流、濫用防護、真人審核值班和使用者支援流程。匿名信箱無法證明是一位獨立真人。
- 為兩週試驗設定 `PILOT_START` 後，只有首七天發出新的配對邀請。AI 端點完全選用。部署不會自動載入示例。
