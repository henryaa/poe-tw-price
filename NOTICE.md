# 來源與授權

星衡的網頁介面、Windows 介面、安裝程式、台服資料處理與整合測試採 [MIT](LICENSE) 授權。第三方元件、測試素材及遊戲資料的授權和權利各自獨立。遊戲名稱、物品與詞綴等遊戲資料屬於 Grinding Gear Games。星衡不隸屬於 Grinding Gear Games，也未獲其背書。

## 解析、查詢與資料

以 Hsiung-Shao 的 [ExileAppraiser v0.6.9](https://github.com/Hsiung-Shao/exile-appraiser/tree/2c6bd1ee600d420138133f2da322830abd97687a) 為基礎，保留 [MIT 授權](licenses/ExileAppraiser.MIT)。

- `tools/engine.py` 取用固定版本的核心、解析、條件預設、查詢組裝、數值範圍、拆粉、褻瀆與符文匹配模組，編譯成 `docs/engine/poe1.mjs` 與 `poe2.mjs`。星衡提供本機資料載入、未鑑定候選、範圍及拆粉工具的整合入口，並在 `docs/analysis.mjs` 等檔案處理台服選項、繁中排版差異、快查與備援。
- `*.pack` 為離線資料，包含繁中物品與詞綴索引、查價用對照表及二代褻瀆階級與底材資料。二代保留上游用於解析的英文名稱對照，沒有國際服報價。`tools/catalog.py` 另產生 `docs/data/` 名稱建議與備援索引。
- `tests/fixtures/` 節錄該版本的繁中剪貼簿文字、台服預期查詢及繁中 OCR 文字座標，用於離線回歸測試。發行包不含原作者的遊戲截圖、未標示授權的速查表、音樂或應用程式執行檔。
- 一代解析器與資料使用 [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) 及其繁中版，見 [MIT 授權](licenses/AwakenedPoETrade.MIT)。
- 二代解析器與資料使用 [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) 及其繁中版，見 [MIT 授權](licenses/ExiledExchange2.MIT)。
- 褻瀆階級與底材對照由上游 [Path of Building Community PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) 資料及 [PoENavi](https://github.com/buri34/poenavi) 相關生成規則衍生。見 [Path of Building 授權](licenses/path-of-building.MIT) 與 [PoENavi 授權](licenses/poenavi.MIT)。
- 解析核心包含 @sindresorhus/fnv1a、dot-prop、fflate、luxon、neverthrow、object-hash 等 MIT 套件。版本及全文見 [套件授權](licenses/parser-dependencies.txt)，建置時以原版套件鎖定檔的 SHA-512 驗證依賴。esbuild 僅在重建解析核心時使用。
- 台服資料來自[一代交易站](https://pathofexile.tw/trade)及[二代交易站](https://pathofexile.tw/trade2)，網站功能與資料可能變動。玩家可參閱 [Grinding Gear Games 開發者指南](https://www.pathofexile.com/developer/docs)。

## 桌面執行元件

兩種 Windows 發行包均包含 Microsoft.Web.WebView2 1.0.4402.50 中的 Core、WinForms 與 x64 Loader。見 [授權](licenses/WebView2.txt) 與 [第三方聲明](licenses/WebView2-NOTICE.txt)。WebView2 Runtime 與 [Windows OCR](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr.ocrengine) 由使用者的 Windows 環境提供。

## 《觀瀾》的角色與換裝驗算

- 二代底材、插槽、天賦選項及一般詞綴範圍對照來自 [Path of Building Community PoE2 v0.26.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.26.0)。中英文名稱與詞綴對照來自上述 ExileAppraiser v0.6.9。重建腳本為 `tools/equipment.py`，使用 `Data/ModItem.lua` 與底材標籤建立本機推定用的階級表，不含私人配裝。
- 桌面程式內嵌該版本 [HeadlessWrapper.lua](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/HeadlessWrapper.lua) 與 [_SimpleGraphic.def.lua](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/_SimpleGraphic.def.lua)，另有星衡的 `Compute.lua` 呼叫與驗算邏輯。適用 [Path of Building 授權](licenses/path-of-building.MIT)。完整 PoB 引擎及其 DLL 由使用者提供官方原始 ZIP，未隨星衡散布。
- 原始 ZIP 須為 `PathOfBuildingCommunity-PoE2-Portable.zip`，SHA-256 為 `4dfb354faa4be433d7de7b48478b406c591117d24daab57d10a6db9d0ff96358`。使用前核對來源與版本，啟用時僅擷取試算所需的檔案。
- 面板試算參考 [一代護甲公式](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/dev/src/Modules/CalcDefence.lua)、[二代物品數值計算](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/Classes/Item.lua)、[二代護甲公式](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/Modules/CalcDefence.lua)、[二代護甲參數](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/Modules/Data.lua)與[最大抗性](https://poe2db.tw/tw/Maximum_Resistances)。基本護甲試算只考慮指定原始物理擊中，不含其他減免與轉傷。裝備每擊均傷乘攻速不含技能倍率、觸發或持續傷害。
- 靈鑑相容功能只讀使用者選取或主動連結的本機紀錄，發行包未包含靈鑑執行檔或角色資料。[編年史登入與角色匯入](https://poe2db.tw/tw/account)由第三方網站及官方授權頁提供。台服即時搜尋由[一代](https://pathofexile.tw/trade)與[二代](https://pathofexile.tw/trade2)交易站提供，請遵守[使用條款](https://pathofexile.tw/legal/terms-of-use-and-privacy-policy)。
