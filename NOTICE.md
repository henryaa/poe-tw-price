# 來源與授權

星衡的網頁介面、Windows 介面、安裝程式、台服資料處理與整合測試採 [MIT](LICENSE) 授權。第三方元件、測試素材及遊戲資料的授權和權利各自獨立。遊戲名稱、物品與詞綴等遊戲資料屬於 Grinding Gear Games。星衡不隸屬於 Grinding Gear Games，也未獲其背書。

## 跨服比價

Windows 版的傳奇跨服比價使用 [POE2 Scout](https://poe2scout.com/) 的二代聯盟報價快照及 [poe.watch](https://docs.poe.watch/) 的一代最低參考價。二代讀取聯盟資料，一代依聯盟與傳奇英文名搜尋。台服價格來自台服交易站同名同底材查詢。報價可能延遲，資料權利歸各自提供者所有。

## 解析、查詢與資料

以 Hsiung-Shao 的 [ExileAppraiser v0.6.9](https://github.com/Hsiung-Shao/exile-appraiser/tree/2c6bd1ee600d420138133f2da322830abd97687a) 為基礎，保留 [MIT 授權](licenses/ExileAppraiser.MIT)。

- `tools/engine.py` 取用固定版本的核心、解析、條件預設、查詢組裝、數值範圍、拆粉、褻瀆與符文匹配模組，編譯成 `docs/engine/poe1.mjs` 與 `poe2.mjs`。星衡提供本機資料載入、未鑑定候選、範圍及拆粉工具的整合入口，並在 `docs/analysis.mjs` 等檔案處理台服選項、繁中排版差異、快查與備援。
- `*.pack` 為離線資料，包含繁中物品與詞綴索引、查價用對照表及二代褻瀆階級與底材資料。二代保留上游用於解析的英文名稱對照，沒有國際服報價。`tools/catalog.py` 另產生 `docs/data/` 名稱建議與備援索引。
- 《寰星》使用相同版本的英文物品與詞綴資料產生兩代的 `*-en.pack` 與 `*-en.json`，並以 `*-en.mjs` 載入英文解析器及國際服官方交易頁連結產生器。
- 自選詞綴使用同一版本的台服交易詞綴表與繁中解析資料。星衡補上合計、選單與多行條件，按機制和代碼索引，將資料已指明等效的同名代碼合併查詢。
- PoE 2 當季增補採 2026-12-24 的[台服詞綴表](https://pathofexile.tw/api/trade2/data/stats)及[國際服詞綴表](https://www.pathofexile.com/api/trade2/data/stats)。由 `tools/season.py` 比對代碼，保留原有別名。「賽季」包括本次補收的詞綴與熔爐、鮮血標記，部分詞綴也會在其他聯盟出現。
- `tests/fixtures/` 節錄該版本的繁中剪貼簿文字、台服預期查詢及繁中 OCR 文字座標，用於離線回歸測試。發行包不含原作者的遊戲截圖、未標示授權的速查表、音樂或應用程式執行檔。
- 一代解析器與資料使用 [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) 及其繁中版，見 [MIT 授權](licenses/AwakenedPoETrade.MIT)。
- 二代解析器與資料使用 [Exiled Exchange 2](https://github.com/Kvan7/Exiled-Exchange-2) 及其繁中版，見 [MIT 授權](licenses/ExiledExchange2.MIT)。
- 褻瀆階級與底材對照由上游 [Path of Building Community PoE2](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2) 資料及 [PoENavi](https://github.com/buri34/poenavi) 相關生成規則衍生。見 [Path of Building 授權](licenses/path-of-building.MIT) 與 [PoENavi 授權](licenses/poenavi.MIT)。
- 解析核心包含 @sindresorhus/fnv1a、dot-prop、fflate、luxon、neverthrow、object-hash 等 MIT 套件。版本及全文見 [套件授權](licenses/parser-dependencies.txt)，建置時以原版套件鎖定檔的 SHA-512 驗證依賴。esbuild 僅在重建解析核心時使用。
- 台服資料來自[一代交易站](https://pathofexile.tw/trade)及[二代交易站](https://pathofexile.tw/trade2)，網站功能與資料可能變動。玩家可參閱 [Grinding Gear Games 開發者指南](https://www.pathofexile.com/developer/docs)。

## 《循光》的二代旅程和物品資料

- `tools/trail.py` 核對前述 v0.6.9 封存檔後，取用 [二代章節資料](https://github.com/Hsiung-Shao/exile-appraiser/blob/v0.6.9/data/poe2/campaign/guide.json) 的區域順序、別名、等級、頭目、傳送點、職業及寶石資料，以及 [繁中物品資料](https://github.com/Hsiung-Shao/exile-appraiser/blob/v0.6.9/data/poe2/cmn-Hant/items.ndjson) 的中英文名稱，輸出 `docs/data/trail.json` 和 `docs/data/lexicon.json`。上游資料整理由 ExileAppraiser 提供，見 [MIT 授權](licenses/ExileAppraiser.MIT) 和上述 Path of Building 授權。
- `tools/trail.txt` 按站重新整理勾選提示，並參考編年史的[第五章](https://poe2db.tw/tw/Act_5)與[第六章](https://poe2db.tw/tw/Act_6)公開區域資訊。英文 Wiki 與編年史透過連結開啟，沒有將網站頁面或遊戲截圖收進發行包。
- 遊戲記錄中的區域和升級訊息格式參照上游 [Client.txt 解析程式](https://github.com/Hsiung-Shao/exile-appraiser/blob/v0.6.9/core/src/speedrun/client-log.ts)。星衡以 C# 在本機讀取使用者選取的記錄檔，只轉交區域代碼、時間和等級。旅程卡、手動辨識後的暫時標記、分段計時及本機設定頁由星衡實作。

## 《攬星》的二代物品格辨識

- `tools/board_icons.py` 依上述固定版本的二代繁中名稱、物品尺寸和台服交易資料列出的官方靜態縮圖，從 `web.poecdn.com` 讀取外觀。固定版缺少圖示的 62 款二代傳奇，在 `tools/board-extra.json` 列出對應的[編年史傳奇索引](https://poe2db.tw/tw/Unique_item)圖示路徑，只在離線重建特徵時讀取 `cdn.poe2db.tw`。遊戲美術權利屬於 Grinding Gear Games。`tools/board.py` 計算亮度與色差向量，合併同圖的候選名稱，寫入 `docs/data/board.json`。這個索引與辨識演算法在本機執行，沒有捆綁原始縮圖或玩家畫面。
- 重建時需要 Python 3、Pillow 與 NumPy。先執行 `python tools/board_icons.py build/ref` 核對來源數量，正式取圖時加上 `--fetch 1574`，逐筆限速快取並尊重來源暫停回應。再執行 `python tools/board.py build/ref`。只有重建資料時需要這些步驟。
- 驗證曾使用 [PoE2Pricer 公開祭祀範例](https://github.com/saxe78/poe2pricer/blob/1cfc78b83e3c87ee1a0c1176853866a1cd39f8bb/data/guide/ritual.png) 與 [POE2Fix 的商店操作示例](https://www.poe2fix.com/2026/12/poe-2-1-0-tips-before-you-play.html)。兩者只作格線及辨識檢查，皆未收錄於本專案。程式內的試用範例、預覽與手冊使用星衡自製的幾何符號及示意價格。

## 《潮汐》與《映月》的台服兌價

- Windows 版二代查價從 [台服交易站](https://pathofexile.tw/trade2/) 取得當前聯盟公開掛單。當季普通聯盟另參考流亡 2 編年史的台服[崇高石](https://poe2db.tw/tw/Economy_exalted)和[神聖石](https://poe2db.tw/tw/Economy_divine)成交表。參考[編年史作者的資料說明](https://forum.gamer.com.tw/C.php?bsn=82273&snA=2985)和 [Grinding Gear Games 通貨交換文件](https://www.pathofexile.com/developer/docs/reference#currencyexchange)。
- 讀取的數值用於核對已完成時段的兌價、24 小時交易對及成交量。只解析數字與交易對，不執行網站指令碼。程式內的試用價格與匯率屬教學範例，發行包不含網頁或歷史圖表。

## 桌面執行元件

兩種 Windows 發行包均包含 Microsoft.Web.WebView2 1.0.4402.50 中的 Core、WinForms 與 x64 Loader。見 [授權](licenses/WebView2.txt) 與 [第三方聲明](licenses/WebView2-NOTICE.txt)。WebView2 Runtime 與 [Windows OCR](https://learn.microsoft.com/en-us/uwp/api/windows.media.ocr.ocrengine) 由使用者的 Windows 環境提供。

## 《觀瀾》的角色與換裝驗算

- 二代底材、插槽、天賦選項及一般詞綴範圍對照來自 [Path of Building Community PoE2 v0.26.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.26.0)。中英文名稱與詞綴對照來自上述 ExileAppraiser v0.6.9。重建腳本為 `tools/equipment.py`，使用 `Data/ModItem.lua` 與底材標籤建立本機推定用的階級表，不含私人配裝。
- 桌面程式內嵌該版本 [HeadlessWrapper.lua](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/HeadlessWrapper.lua) 與 [_SimpleGraphic.def.lua](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/_SimpleGraphic.def.lua)，另有星衡的 `Compute.lua` 呼叫與驗算邏輯。適用 [Path of Building 授權](licenses/path-of-building.MIT)。完整 PoB 引擎及其 DLL 由使用者提供官方原始 ZIP，未隨星衡散布。
- 原始 ZIP 須為 `PathOfBuildingCommunity-PoE2-Portable.zip`，SHA-256 為 `4dfb354faa4be433d7de7b48478b406c591117d24daab57d10a6db9d0ff96358`。使用前核對來源與版本，啟用時僅擷取試算所需的檔案。
- 面板試算參考 [一代護甲公式](https://github.com/PathOfBuildingCommunity/PathOfBuilding/blob/dev/src/Modules/CalcDefence.lua)、[二代物品數值計算](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/Classes/Item.lua)、[二代護甲公式](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/Modules/CalcDefence.lua)、[二代護甲參數](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/Modules/Data.lua)與[最大抗性](https://poe2db.tw/tw/Maximum_Resistances)。基本護甲試算只考慮指定原始物理擊中，不含其他減免與轉傷。裝備每擊均傷乘攻速不含技能倍率、觸發或持續傷害。
- 靈鑑相容功能只讀使用者選取或主動連結的本機紀錄，發行包未包含靈鑑執行檔或角色資料。[編年史登入與角色匯入](https://poe2db.tw/tw/account)由第三方網站及官方授權頁提供。台服即時搜尋由[一代](https://pathofexile.tw/trade)與[二代](https://pathofexile.tw/trade2)交易站提供，請遵守[使用條款](https://pathofexile.tw/legal/terms-of-use-and-privacy-policy)。

## 澄光的資料來源

- 掉落來源、首領及親和索引取自 [PoE2Lab 快照](https://github.com/a1006542588/poe2lab/tree/72ae4bfc88c12362631994485cbe2c645de84b2b/server) 的 drop_sources.json 與 affinity_data.json。程式授權見 [MIT](licenses/PoE2Lab.MIT)。遊戲資料、商標、美術等權利仍屬原權利人。未收錄該專案的遊戲圖像、價格快照或執行檔。
- 台服詞綴名稱對照[交易站](https://pathofexile.tw/api/trade2/data/stats)與[編年史](https://poe2db.tw/tw/Pale_Sovereigns_Demand)。機率沿用快照的資料性質，缺值不推算。
- 天賦摘錄自 [Path of Building Community PoE2 v0.26.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/tree/v0.26.0/src/TreeData/1_0)，以 [MIT](licenses/path-of-building.MIT) 授權。乘區只比較所選適用加成，不預測實戰 DPS。

## 《詞譜》台服 PoE 2 詞綴分類

- 分類方法與介面為星衡本機實作。核對 [ExileAppraiser 主授權](https://github.com/Hsiung-Shao/exile-appraiser/blob/7df7e0d468a8b220b6aaeb7d6af0507bb4c1290d/LICENSE)與[第三方聲明](https://github.com/Hsiung-Shao/exile-appraiser/blob/7df7e0d468a8b220b6aaeb7d6af0507bb4c1290d/NOTICE.md)，參考其詞綴分組、逐條機制與推定階級標示。詞譜分類沒有匯入上游程式、資料包或圖片。

## PoE 2 自動辨識規則
- 原解析引擎依舊使用上述 v0.6.9 核心。另依 [ExileAppraiser v0.9.7 第三方聲明](https://github.com/Hsiung-Shao/exile-appraiser/blob/7df7e0d468a8b220b6aaeb7d6af0507bb4c1290d/NOTICE.md) 中 Exiled Exchange 2 的 MIT 授權範圍，將 [繁中與英文](https://github.com/Hsiung-Shao/exile-appraiser/tree/7df7e0d468a8b220b6aaeb7d6af0507bb4c1290d/data/poe2) 各自的 stats.ndjson、stats-ref.index.bin、stats-matcher.index.bin 同步至二代核心。沿用 [ExileAppraiser](licenses/ExileAppraiser.MIT) 與 [Exiled Exchange 2](licenses/ExiledExchange2.MIT) 的授權全文。遊戲資料權利仍屬 Grinding Gear Games。
- tools/recognition.py 只核對並封裝這六個固定雜湊的靜態檔案。交易條件另外使用 2026-12-28 的兩服官方 stats，依完整機制及選項 ID 核對。未引入上游交易快照、安裝程式或線上腳本。
- 上游另列 Awakened PoE Trade、Exiled Exchange 2、Path of Building、PoENavi、poe-disenchant-tool、exile-leveling、Exile UI 七份 MIT 文字。Exiled Exchange 2 的資料說明明確排除交易快照，遊戲資料權利仍屬 GGG。此次不取用拆粉、章節、倉庫、速查圖、RePoE 或第三方快照。
- 交易代碼與分類依 [台服](https://pathofexile.tw/api/trade2/data/stats)及[國際服英文](https://www.pathofexile.com/api/trade2/data/stats)核對。僅台服代碼可進入新索引，2026-12-28 以完整交易 ID 補齊台服原文及英文別名，未引入其他工具的資料檔。台服只提供英文時，星衡提供繁中暫譯。破裂「配置雙刃之力」缺少相同 ID 英文對照，另列顯性英文參考。這兩種提示僅供檢索。語義分類為關鍵字索引，並非官方詞綴標籤或裝備可出詞證明。
- 前後綴及數值範圍重用既有 PoB 2 v0.26.0 底材池，見[該版本完整授權](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/LICENSE.md)和本機 licenses/path-of-building.MIT。未新增 Lua、執行元件或新的 PoB 資料。其餘解析和桌面相依的原始聲明與授權檔照舊保留。

## 《精衡》與《鑑金》

查價條件的方向與特殊數值測試參考 [ExileAppraiser 版本說明](https://github.com/Hsiung-Shao/exile-appraiser/releases)及[台服交易條件](https://pathofexile.tw/api/trade2/data/stats)。數值修正、分組試查、同幣別逐條估價及介面為星衡本機實作。驗證使用公開掛單，不收錄賣家資訊。

## 《星流》的行情、王戰及打造試算

沿用原有台服[分時資料](https://poe2db.tw/tw/Economy_exalted)、[機會石交易對](https://poe2db.tw/tw/Economy_chance)與同聯盟交易站。行情於執行時讀取，沒有封裝歷史行情或原始掛單。入場材料與活動以本機交換代碼、既有 PoE2Lab 圖鑑和[巔峰鑰匙資料](https://poe2db.tw/tw/Pinnacle_Keys)核對。機率與來源沿用本機圖鑑的限制。前後綴參照[物品稀有度說明](https://poe2db.tw/tw/Item_Rarity)及已有的 PoB 2 v0.26.0 底材詞綴池。未加入新的第三方執行元件或付費服務。

## 天工 · 裝備打造資料

一般詞池及精髓、褻瀆候選取自 [Path of Building Community PoE2 v0.26.0](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.26.0) 的 Data/ModItem.lua、Data/Essence.lua、Data/ModVeiled.lua 與底材資料。沿用 licenses/path-of-building.MIT。遊戲資料權利歸 Grinding Gear Games。tools/forge_pool.py 和 tools/forge_special.py 讀取經雜湊核對的現有壓縮檔生成獨立快照。

《簡鍊》單手情境依[預兆效果](https://poe2db.tw/tw/Omen)和[共用標籤實例](https://mobalytics.gg/poe-2/profile/lolcohol/guides/omen-crafting-path-of-exile-2)推算。大幅提升採依序重抽，大幅廢止假設可移除詞的兩兩組合等機率。20% 品質的催化倍率參考 [ExileDesk 整理的模型](https://exiledesk.com/en/blog/catalysing-exaltation-multiplier/)。戒指末格揭露參考 [CraftGaz 的 0.5 版 563 次紀錄](https://craftgaz.com/guides/desecration/)及[原始統計](https://www.reddit.com/r/PathOfExile2/comments/1uslcts/)，只取分組計數，並假設古老鎖骨的選項數分布與保存良好的鎖骨相同。上述試算均非官方公布機率。

規則比對參考 [精髓](https://poe2db.tw/tw/Essence)、[褻瀆](https://poe2db.tw/tw/Desecrated_Modifiers)、[鮮血標記](https://poe2db.tw/tw/Bloodmarks)、[破裂](https://poe2db.tw/tw/Fractured_Modifiers)、[預兆](https://poe2db.tw/tw/Omen)、[通貨詞等](https://poe2crafting.com/guides/poe2-greater-perfect-orbs)。普通詞池的社群權重另見下節。示範流程參考[做裝仙人教學](https://www.bilibili.com/video/BV1Av1ZzeEXv/)，未封裝原影片或其圖像。

## 《衡準》社群權重

[Craft of Exile 2](https://beta.craftofexile.com/?game=poe2) 的 1.0.1.1 快照提供普通詞綴的相對權重。參考 [推估方法](https://www.craftofexile.com/weightings?game=poe2)、[編年史比重說明](https://poe2db.tw/tw/weightings)、[1.0.1 改動](https://poe2db.tw/tw/Version_1.0.1) 與 [創生之樹](https://poe2db.tw/tw/The_Genesis_Tree)。編年史的戒指、腰帶、權杖、弓及項鍊頁僅用於比對。兩站有共同社群來源。沒有公開完整官方機率，不能將社群數字視為實測保證。

tools/forge_pool.py 與 tools/forge_weights.py 只讀本機核對過的輸入，快照版本及雜湊列在 docs/data/forge.json。星衡按 PoB 的詞族、底材及階序建立相對權重模型。用共同的階級倍率曲線、詞族尺度及部位差異計算，再與上述社群數值核對。感謝 Krakenbul、Prohibited Library 社群與 Craft of Exile 的研究。未隨附 CoE 原始資料庫、網頁或程式碼，未取得 CoE 整批資料庫的再散布授權。第三方內容不適用星衡的 MIT 授權。

## 《籌星》花費預測

沿用《衡準》快照。機率為社群相對權重及已知規則下的模型值。追加核對[編年史比重來源](https://poe2db.tw/tw/weightings)、[最低詞綴等級](https://poe2db.tw/tw/Minimum_Modifier_Level)、[破裂](https://poe2db.tw/tw/Fractured_Modifiers)與[預兆](https://poe2db.tw/tw/Omen)。加權模擬沒有使用玩家帳號或進行遊戲操作。計算方式、適用範圍及限制見 README。

## 《拾璞》半成品比價

歷史範例取自 2026-12-29 台服瓦爾克拉斯征服者聯盟的[交易站](https://pathofexile.tw/trade2/search/poe2/瓦爾克拉斯征服者)掛單與編年史[崇高石](https://poe2db.tw/tw/Economy_exalted)、[神聖石](https://poe2db.tw/tw/Economy_divine)成交換算。衡選另補入同日沙誓便鞋一件。歷史範例未保存賣家、聯絡資訊、帳號或原始交易站資料檔。補救規則參考[虛空熔劑](https://poe2db.tw/tw/Void_Flux)、[預兆](https://poe2db.tw/tw/Omen)與[褻瀆詞綴](https://poe2db.tw/tw/Desecrated_Modifiers)。第三方資料權利歸各自權利人。

## 《熔星》賽季與特殊工藝

血鍛與賽季精髓交叉核對 [PoB 2 v0.28.0 的 ModBloodmarked.lua](https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.28.0/src/Data/ModBloodmarked.lua)、CoE 2 1.0.1.1 詞綴與部位資料及台服詞庫。套用前述第三方權利限制，未包含整站快照。規則參照[熔爐標記](https://poe2db.tw/tw/Forgemarks)、[血鍛](https://poe2db.tw/tw/Bloodmarks)、[詞綴數量變動](https://poe2db.tw/tw/Changes_to_Allowed_Modifier_Count)、[特殊通貨](https://poe2db.tw/tw/Stackable_Currency)和[催化劑](https://poe2db.tw/tw/Catalysts)。詳細來源見 forge-season.mjs 與 forge-crafts.mjs。社群權重無法證明賽季抽取的實際分布。

## 《星鑑》傳奇掉落與報價

傳奇條目依 [台服物品表](https://pathofexile.tw/api/trade2/data/items)、[編年史](https://poe2db.tw/tw/Unique_item)、[符文鍛造](https://poe2db.tw/tw/Runeforging)及 PoE2Lab 校對，差異表與來源見 docs/data/codex-unique.json 和 tools/codex_unique.py。符文探求者之喚另參考 [Dreamcore 的探險任務說明](https://mobalytics.gg/poe-2/profile/dreamcore/guides/poe-2-how-to-craft-runeseeker-s-call)。無法核實的取得方式及掉率保留未知。

此版封裝 [台服交易站](https://pathofexile.tw/trade2/search/poe2) 瓦爾克拉斯征服者聯盟 826 組傳奇名稱與底材的分批查詢摘要，只含品名、底材、時間、價格統計與樣本狀態。未收錄原始掛單、交易身分或連絡資訊。每組取首批最多 10 筆已鑑定、未汙染、可交易報價，每位賣家只計最低掛價。至少三位賣家、幣別可換算且中位數嚴格超過設定門檻（預設 10 神聖石）才列入高價區。樣本涵蓋有限，不能當作完整市場或成交價。Windows 版可在圖鑑內自行更新，換算依台服交換行情。

## 《流光》高價掉落

寶石依台服物品詞庫分類，核對編年史的[族裔輔助來源](https://poe2db.tw/tw/Lineage_Supports)、[技能](https://poe2db.tw/tw/Uncut_Skill_Gem)、[精魂](https://poe2db.tw/tw/Uncut_Spirit_Gem)與[輔助寶石](https://poe2db.tw/tw/Support_Gems)。切割方式與掉落機率分開。圖鑑使用官方與編年史的物品縮圖網址。開啟圖鑑時會連線到 web.poecdn.com 和 cdn.poe2db.tw 讀取縮圖，網站可收到連線與圖片請求。未捆綁原始圖片，遊戲圖像權利屬於 Grinding Gear Games。

新增的台服快照依[編年史神聖石](https://poe2db.tw/tw/Economy_divine)、[崇高石](https://poe2db.tw/tw/Economy_exalted)交易對和台服可交易寶石掛單統計。成交彙總與掛價分列，交易量以來源的計價幣為單位。已切割寶石不分等級和品質，缺少樣本不估算。預設高價門檻超過 10 D，可自行調整。

## 傳奇圖示比對

`docs/data/unique-icons.json` 補充 15 筆外觀特徵，來源為台服交易站物品縮圖及[流亡 2 編年史傳奇索引](https://poe2db.tw/tw/Unique_item)和對應物品頁。以 `tools/board.py` 的亮度與色差特徵搭配 `board.json` 在本機比對。相同圖示可對應多種底材與稀有度，辨識結果僅作候選。未將玩家圖片或這些原始縮圖收進辨識索引。
