# 星衡 · 流亡黯道台服查價器

[下載 Windows 免安裝版](https://github.com/henryaa/poe-tw-price/releases/latest/download/XingHeng-win-x64.zip)　·　[網頁版](https://henryaa.github.io/poe-tw-price/)　·　[版本說明](https://github.com/henryaa/poe-tw-price/releases/latest)

支援《流亡黯道》一代與二代的台灣伺服器、繁體中文客戶端。Windows 版能直接顯示台服掛單、樣本最低價和中位數。網頁版可在手機或電腦上設定搜尋條件，並前往台服交易站看價，官方網頁可能要求登入。

![星衡 Windows 版查詢二代獵首的結果](https://raw.githubusercontent.com/henryaa/poe-tw-price/main/preview/windows.png)

上圖為 2026 年 12 月 15 日台服掛單範例，實際價格請重新查詢。

## 在遊戲裡查價

1. 下載 ZIP，**完整解壓縮**後開啟 `XingHeng.exe`。請保留同資料夾中的三個 DLL。支援 Windows 10 / 11 x64，需要 .NET Framework 4.8 和 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)。程式未簽章，下載後可比對發行頁的 SHA-256。
2. 選擇遊戲版本和聯盟。預設為二代，兩代分別記住聯盟。桌面版啟動或切換遊戲時載入台服聯盟清單，失敗時使用內建清單，也可手動輸入聯盟全名。
3. 遊戲在前景時，將游標移到物品上按 **Ctrl + D**。傳奇、寶石和可交換物品會直接查價。稀有裝備請先選想比較的詞綴，再按「查詢台服價格」。按 **Esc** 收起。
4. 如果熱鍵被占用、遊戲以不同權限執行，或畫面是獨佔全螢幕，可改用 **Ctrl + C** 複製物品，到星衡按 **Ctrl + V**。直接輸入「獵首」等完整名稱也可以。按 **Ctrl + Enter** 送出查詢。
5. 按「交易站」可用瀏覽器開啟相同條件。帳號登入或驗證只在官方頁面進行。

## 價格怎麼看

- 一般物品取價格排序前 10 筆，大宗交換最多取前 100 筆。每種通貨單獨統計，同一賣家只保留最低單價。這是低價區的開價樣本，不能代表全市場中位數或成交紀錄。
- 大宗交換查的是買入每件物品需支付的通貨。整疊估值按樣本中位單價乘件數，未保證賣家有足夠庫存。大宗掛單與遊戲內通貨市集不同。
- 稀有裝備預設比對相同底材的非傳奇物品。可勾選已辨識的詞綴，輸入上下限。未選的詞綴不會送出，無法辨認的特殊詞綴不會自動換算。未鑑定傳奇以底材查詢。
- 查無掛單時可放寬條件或換支付通貨。桌面版對相同查詢快取 30 秒。交易站若限流或要求驗證，請依畫面提示等待或前往官方頁面。交易服務可能隨官方改版而異。

## 隱私

程式只連線至 `pathofexile.tw` 取得聯盟和查價資料，不要求 POESESSID、密碼或 API 金鑰。Windows 版只在遊戲前景啟用熱鍵，每次觸發送出一次複製，讀取一次更新後的剪貼簿文字，會取代先前剪貼簿內容。也可自行貼上。物品全文在本機解析，僅送出查詢條件。不讀取遊戲記憶體、不修改遊戲檔案、不自動交易或密語。偏好保存在本機，關閉後不保留掛單快取。

## 開發

- 在 Windows x64 的 PowerShell 執行 `./build.ps1`。腳本下載固定版本 WebView2 SDK，驗證 SHA-256 後使用 .NET Framework 的 C# 編譯器建置，輸出於 `build/XingHeng-win-x64.zip`。
- 網頁版為 `docs/` 的靜態網站。以 `python -m http.server 8080 --directory docs` 啟動本機預覽。
- 用 Node.js 22 或更新版本執行 `node --test tests/core.test.mjs`，不會連線台服。索引已包含在儲存庫內，若要重建可執行 `python tools/catalog.py`。
- 資料來源與授權見 [NOTICE.md](NOTICE.md)。本專案參考 [ExileAppraiser v0.6.9](https://github.com/Hsiung-Shao/exile-appraiser/releases/tag/v0.6.9) 的台服查價流程。

星衡是玩家製作的非官方工具，與 Grinding Gear Games 無關，亦未獲其背書。
