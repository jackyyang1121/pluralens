# Pluralens 世界來信

一個匿名問答 PWA。每題收集不同人的來信。讀者可翻閱每封信，只有提問者與該封回信者能輪流接著寫。提問者也能對整題公開分享後續。

- [本機 PWA 預覽](http://127.0.0.1:18177/) 使用正式建置，支援離線開啟和撰寫提問草稿。
- [Vite 開發模式](http://127.0.0.1:18176/) 提供熱更新，沒有註冊 service worker。
- [Django 後台](http://127.0.0.1:8000/admin/) 管理示例以外的投稿、推薦內容、檢舉、停權與評讀。[實驗報表](http://127.0.0.1:8000/admin/pilot/) 需要後台權限。

## 最快體驗一封真實回信

1. 在普通瀏覽器視窗打開 PWA，選「提問」。輸入自己的問題，預覽後匿名寄出。
2. 從問題下方的分享按鈕複製連結，用同一台電腦的無痕視窗打開。這兩個瀏覽器環境各有自己的信箱。
3. 在無痕視窗寫回信，回到原來的視窗打開「收件匣」，試著送感謝、追問，或分享整題後續。
4. 在第三個獨立瀏覽器開啟連結，能翻閱公開的信件，也能寫自己的回信。它不能代替原作者接續別人的對話。

示例、示例愛心和示例回信均為虛構素材。向示例發出的回信會公開，但示例作者不會真的閱讀或回信。本機網址只供這台電腦使用。

## 本機開發

本專案使用 Python 3.12、Django 5.2、PostgreSQL 17、Node 22、TypeScript、React 19 與 Vite 7。所有命令從專案根目錄執行。已安裝依賴時可跳過安裝。

### Windows（Git Bash）與 Conda

```bash
conda activate pluralens
python -m pip install -r backend/requirements.txt
powershell -ExecutionPolicy Bypass -File tools/local-pg/postgres.ps1 start
python backend/manage.py migrate
python backend/manage.py seed_demo
python backend/manage.py runserver 127.0.0.1:8000
```

第二個終端機啟動前端。

```bash
cd frontend
npm ci
npm run dev
```

若要預覽安裝與離線行為，在前端目錄執行以下命令。

```bash
npm run build
npm run preview
```

- 第一次啟動 PostgreSQL 的腳本會下載 Windows x64 執行檔、產生隨機口令並建立獨立叢集。只監聽 `127.0.0.1:55476`。資料在 `.pgdata/`，連線設定在 `.local/postgres.env`，兩者皆已排除於 Git。停止資料庫可執行 `powershell -ExecutionPolicy Bypass -File tools/local-pg/postgres.ps1 stop`，重新啟動不會重建資料。
- 若 Conda 尚未初始化於 Bash，可先執行 `conda init bash` 後重開終端機，或用 `conda run -n pluralens --no-capture-output python backend/manage.py runserver`。
- 另一種做法是自行提供 PostgreSQL。可用根目錄的 `compose.yaml`，先設定 `POSTGRES_PASSWORD` 再執行 `docker compose up -d db`。將對應的 `DATABASE_URL` 寫入 `backend/.env`。環境變數優先於 `backend/.env`，然後才使用本機腳本的設定。
- 正式資料庫請勿執行 `seed_demo`。空資料庫有自己的首次提問畫面。示例只可於 DEBUG 模式手動匯入。
- 首次使用後台，在啟用環境的終端機用 `python backend/manage.py createsuperuser` 建立私人管理者帳號。專案沒有預設管理者密碼。

## 產品規則

- 分享網址支援單題與指定回信。每個匿名身分對每題可寫一封主信，之後由雙方輪流追問。回信本身、追問與後續都公開。沒有公開使用者 ID、個人頁、粉絲數或排行榜。
- 提問和回信都有公開愛心數。重按取消，不能給自己愛心。收藏問題後會在收件匣收到新回信和後續。只有回信者會收到感謝及提問者選擇的原因。
- 推薦參考所選主題、回信缺口、時效和是否已回覆。只有開啟歷史配對才能用自己最近的問答比對相似情境或不同選擇。愛心不影響分配。邀請另行選擇加入，發文後勾選只會加入該主題及邀請，歷史配對維持原設定。
- 邀請以台北日曆日計，每人每天最多一封，同一題不重複。每題每實驗組最多十人。已滿三封或已過一天的題目停止新邀請。有人剛開啟邀請時，會優先尋找還沒收到回信的相關提問。站內通知靠開頁與輪詢更新，沒有系統推播、郵件或外部傳送。
- 右上角圖示可切換繁中、日文、英文，變更偏好、複製復原碼或刪除資料。復原碼等同這個信箱的完整登入權限，切勿分享。不同瀏覽器、網域及連接埠各有自己的本機儲存。伺服器只保存碼的雜湊。
- 公開文字可檢舉或自行撤回。撤回會連帶刪除所屬回信、通知、互動和事件。刪除信箱也會刪除該身分的內容。草稿只存在瀏覽器本機，離線可繼續寫提問。寄送、讀取公開內容或開啟收件匣需要連線。

## AI 與跨語

`backend/.env.example` 列出可用設定。預設不會把投稿傳出站外。範例使用人工準備的三語文字。新投稿保留原文，使用內建多語關鍵詞和主題配對。

設定伺服器端的 `AI_URL`、`AI_MODEL`，以及供應商需要的 `AI_KEY` 後，發送預覽會告知使用者，發布時由相容 Chat Completions JSON 格式的服務翻譯到其他兩種語言並抽取情境標籤。模型只接收標題及內文。地點、身分碼和歷史不會另行傳入。模型異常時仍以原文發表。不自動生成回信，不會回填過去的內容。真實使用前應確認供應商資料處理條款與翻譯品質。

## 測試

```bash
python backend/manage.py check
python backend/manage.py makemigrations --check --dry-run
python backend/manage.py test letters
```

後端測試會在測試用 PostgreSQL 建立獨立資料庫。請使用本機資料庫及具建立資料庫權限的角色。翻譯使用模擬的 HTTP 回應。

端對端測試需要安裝 Chrome，並啟動載入示例的 Django 與正式版預覽。以下從前端目錄執行。測試使用全新的瀏覽器環境，並刪除自己的測試信箱。

```bash
TEST_BASE="http://127.0.0.1:18177" npm run test:e2e
```

[兩週實驗與資料定義](docs/pilot.md) · [部署準備](docs/deployment.md) · [插畫與生成指令](docs/artwork.md)
