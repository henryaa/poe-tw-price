using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Map = System.Collections.Generic.Dictionary<string, object>;

[assembly: AssemblyTitle("星衡 · 琢玉")]
[assembly: AssemblyVersion("2.3.1.0")]
[assembly: AssemblyProduct("XingHeng")]
[assembly: AssemblyCompany("henryaa")]

namespace XingHeng {
    static class Program {
        [STAThread] static void Main(string[] args) {
            if(args.Length==1&&args[0]=="--pob2"){PoB.Worker();return;}
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            if(args.Length==2&&args[0]=="--after-update"){
                int previous;
                if(!int.TryParse(args[1],out previous)||previous<=0)return;
                try{
                    using(var old=Process.GetProcessById(previous)){
                        if(!old.WaitForExit(30000)){MessageBox.Show("請先結束舊版星衡，再啟動新版。","星衡");return;}
                    }
                }catch(ArgumentException){} // 舊程序已退出。
            }
#if TIANGONG_PREVIEW
            // Standalone review artifact only. Do not adopt a production install.
            var review=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"天工驗收資料","WebView2");
            Directory.CreateDirectory(review);
#if GEAR_PREVIEW
            Application.Run(new PanelWindow(review,true,true));
#else
            Application.Run(new PanelWindow(review,true));
#endif
            return;
#else
            bool first;
            using(var instance=new System.Threading.Mutex(true,@"Local\XingHeng-TW-Price",out first)){
                if(!first){MessageBox.Show("星衡已在執行，請從工作列或系統匣開啟。","星衡");return;}
                if(args.Length==1&&args[0]=="--uninstall"){
                    XingHengSetup.Maintenance.Request(null);return;
                }
                XingHengSetup.Maintenance.AdoptUpgrade(Application.ExecutablePath);
                Application.Run(new PanelWindow(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"XingHeng","WebView2")));
            }
#endif
        }
    }

    sealed partial class PanelWindow:Form {
        const string Home="https://xingheng.local/index.html";
        const string Project="https://github.com/henryaa/poe-tw-price";
        readonly Trade trade=new Trade();
        readonly Profiles profiles=new Profiles();
        readonly System.Collections.Generic.Dictionary<string,LiveMarket> markets=new System.Collections.Generic.Dictionary<string,LiveMarket>();
        readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=3000000};
        readonly string profile;
        internal readonly WebView2 web=new WebView2();
        internal readonly Overlay floating;
        readonly GameKeys hotkeys;
        readonly NotifyIcon tray=new NotifyIcon();
        readonly bool isolated;
        readonly bool uniqueEnabled;
        Options options=new Options();
        bool capturing,closed,regionNext,dialog,computing,international;
        // 只保留同一遊戲的最後一次實體快查，不讓百科或截圖排入複製。
        GameTarget quickTarget;
        int queuedQuick=-1;
        string pobArchive;
        int selectedGame=2;
        readonly Stopwatch sinceOverlay=new Stopwatch();
        public PanelWindow(string profilePath):this(profilePath,false){}
        // 隔離驗收時不用全域熱鍵、系統匣或其他應用程式的視窗。
        internal PanelWindow(string profilePath,bool isolated):this(profilePath,isolated,!isolated){}
        internal PanelWindow(string profilePath,bool isolated,bool enableUnique){
            profile=profilePath;this.isolated=isolated;
            trade.TrackLimits(profile,isolated,Reply);
            uniqueEnabled=enableUnique;
            closeFile=Path.Combine(isolated?profile:Path.GetDirectoryName(profile),"close-mode.txt");
            closeMode=ReadCloseMode();
            // 既有隔離驗收以 Close() 清理測試視窗，不彈出對話框。
            exitRequested=isolated;
            Text="星衡　·　琢玉";
            Icon=Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            BackColor=Color.FromArgb(16,15,13);
            StartPosition=FormStartPosition.CenterScreen;
            using(var gfx=Graphics.FromHwnd(IntPtr.Zero))
                MinimumSize=SizeFromClientSize(Overlay.MinimumPanel(Math.Max(1f,gfx.DpiX/96f)));
            ClientSize=new Size(1110,815);
            Size=new Size(Math.Min(Width,Screen.FromPoint(Cursor.Position).WorkingArea.Width),
                Math.Min(Height,Screen.FromPoint(Cursor.Position).WorkingArea.Height));
            web.DefaultBackgroundColor=BackColor;web.Dock=DockStyle.Fill;
            Controls.Add(web);
            floating=new Overlay(HidePanel);
            if(isolated&&uniqueEnabled)
                hotkeys=new GameKeys(null,null,null,UniqueHotkey,UniqueKeyState,true);
            if(!isolated){
                hotkeys=new GameKeys(Triggered,s=>Reply(new {type="hotkeys",warning=s}),n=>{
                    if(n!=selectedGame)Reply(new {type="frontGame",game=n});
                },UniqueHotkey,UniqueKeyState);
                tray.Text="星衡 · 琢玉";
                tray.Icon=Icon;
                tray.ContextMenuStrip=new ContextMenuStrip();
                tray.ContextMenuStrip.Items.Add("開啟星衡",null,delegate{ShowMain();});
                tray.ContextMenuStrip.Items.Add("查價工具",null,delegate{ShowMain();Reply(new {type="menu"});});
                tray.ContextMenuStrip.Items.Add("裝備追價",null,delegate{ShowMain();Reply(new {type="showWatches"});});
                tray.ContextMenuStrip.Items.Add("結束星衡",null,delegate{ExitNow();});
                tray.DoubleClick+=delegate{ShowMain();};
            }
            Shown+=Init;
            FormClosing+=delegate(object sender,FormClosingEventArgs args){
                if(!exitRequested&&args.CloseReason==CloseReason.UserClosing&&KeepRunning()){
                    args.Cancel=true;
                    return;
                }
                closed=true;
                if(updateStop!=null)updateStop.Cancel();
                StopProbe();
                DetachMirror();
                if(bridge!=null)bridge.Dispose();
                StopJourney();
                foreach(var page in new System.Collections.Generic.List<LiveMarket>(markets.Values))page.Close();
            };
            FormClosed+=delegate{
                if(hotkeys!=null)hotkeys.Dispose();
                tray.Visible=false;tray.Dispose();
                floating.Dispose();trade.Dispose();
            };
            ConnectMirror();
        }
        async void Init(object sender,EventArgs e){
            try{
                var env=await CoreWebView2Environment.CreateAsync(null,profile,null);
                await web.EnsureCoreWebView2Async(env);
                var core=web.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled=false;
                core.Settings.AreDevToolsEnabled=false;
                core.Settings.IsStatusBarEnabled=false;
                core.Settings.AreHostObjectsAllowed=false;
                core.Settings.AreBrowserAcceleratorKeysEnabled=false;
                core.Settings.IsPasswordAutosaveEnabled=false;
                core.Settings.IsGeneralAutofillEnabled=false;
                core.NavigationStarting+=(s,a)=>{a.Cancel=a.Uri!=Home;};
                core.NewWindowRequested+=(s,a)=>{a.Handled=true;};
                core.PermissionRequested+=(s,a)=>{a.State=CoreWebView2PermissionState.Deny;};
                core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
                core.WebResourceRequested+=(s,a)=>{
                    var uri=new Uri(a.Request.Uri);
                    // 圖鑑僅允許物品縮圖，其他資源維持本機限制。
                    if(a.ResourceContext==CoreWebView2WebResourceContext.Image && a.Request.Method=="GET" &&
                       System.Text.RegularExpressions.Regex.IsMatch(uri.AbsoluteUri,
                         @"^https://(web\.poecdn\.com/gen/image/[\w%-]+/[a-f0-9]{10}/[\w%-]+\.png|cdn\.poe2db\.tw/image/Art/2DItems/[\w%/-]+\.webp)$"))return;
                    var name=uri.AbsolutePath.TrimStart('/');
                    var resource=uri.GetLeftPart(UriPartial.Authority)=="https://xingheng.local" ?
                        Assembly.GetExecutingAssembly().GetManifestResourceStream("app."+name.Replace('/','.')):null;
                    if(resource==null){a.Response=env.CreateWebResourceResponse(null,404,"Not found","");return;}
                    string mime=name.EndsWith(".mjs")?"text/javascript":name.EndsWith(".css")?"text/css":
                        name.EndsWith(".json")?"application/json":name.EndsWith(".svg")?"image/svg+xml":
                        name.EndsWith(".pack")?"application/octet-stream":"text/html";
                    a.Response=env.CreateWebResourceResponse(resource,200,"OK","Content-Type: "+mime+
                        (name.EndsWith(".pack")?"":"; charset=utf-8")+"\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                };
                core.WebMessageReceived+=Message;
#if GEAR_PREVIEW
                await core.AddScriptToExecuteOnDocumentCreatedAsync("window.gearReview=true");
                Text="星衡　·　琢玉　｜　工作台試用版";
#elif TIANGONG_PREVIEW
                await core.AddScriptToExecuteOnDocumentCreatedAsync("window.forgeReview=true");
                Text="星衡　·　琢玉　v2.3.1　｜　隔離驗收";
#endif
                core.Navigate(Home);
            }catch(Exception ex){
                if(closed)return;
                if(!isolated)MessageBox.Show("無法開啟星衡，請確認已完整解壓縮且已安裝 Microsoft Edge WebView2 Runtime。\n"+ex.Message,"星衡");
                ExitNow();
            }
        }
        internal void Reply(object data){
            if(!closed&&!IsDisposed&&web.CoreWebView2!=null)web.CoreWebView2.PostWebMessageAsJson(json.Serialize(data));
        }
        void Configure(Map settings){
            currentOptions=settings;
            if(bridge!=null)bridge.Update(settings);
            options=Options.Read(settings);
            object gap;
            trade.ExtraWait=settings!=null&&settings.TryGetValue("buffer",out gap)&&gap is int?(int)gap:0;
            if(!options.ReuseRegion)previousRegion=Rectangle.Empty;
            if(hotkeys!=null)hotkeys.Apply(options);
            RefreshTray();
            if(!isolated&&floating.Visible)floating.Opacity=options.Opacity/100d;
        }
        void OverlayStatus(){
            Reply(new {type="overlay",open=floating.Visible,locked=floating.Locked,moveSession=floating.MoveSession});
        }
        internal void HideFloating(bool restoreGame){
            if(changingPanel||!floating.Visible)return;
            var game=floating.Source;
            var returnFocus=restoreGame&&floating.ContainsFocus;
            changingPanel=true;
            try{
                DetachMirror();
                Controls.Add(web);
                floating.Dismiss();
                sinceOverlay.Restart();
            }finally{changingPanel=false;}
            OverlayStatus();
            if(returnFocus&&game!=null&&!isolated)GameTarget.SetForegroundWindow(game.Handle);
        }
        void HidePanel(){
            if(dialog)return;
            if(floating.Visible)HideFloating(true);
            else WindowState=FormWindowState.Minimized;
        }
        void ShowMain(){
            HideFloating(false);
            if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
            if(inBackground||!isolated)Show();
            if(inBackground){
                inBackground=false;
                RefreshTray();
            }
            if(!isolated){Activate();web.Focus();}
        }
        internal void ShowPanel(GameTarget target,bool locked){
            if(options.Overlay){
                changingPanel=true;
                try{floating.Display(target,web,locked,options.Opacity);}
                finally{changingPanel=false;}
                LayoutMirror();
                OverlayStatus();
            }else ShowMain();
        }
        void DisplayLanguage(Map m){
            bool en=m.ContainsKey("english")&&true.Equals(m["english"]);
            closeEnglish=en;
            Text=en?"XingHeng · Jadecraft | "+(international?"Global":"TW"):"星衡　·　琢玉　｜　"+(international?"國際服":"台服");
#if GEAR_PREVIEW
            Text=en?"XingHeng · Workbench preview":"星衡　·　琢玉　｜　工作台試用版";
#endif
            if(tray.ContextMenuStrip==null)return;
            tray.Text=en?"XingHeng · Jadecraft":"星衡 · 琢玉";
            string[] names=en?new[]{"Open XingHeng","Tools","Price alerts","Exit"}:new[]{"開啟星衡","查價工具","裝備追價","結束星衡"};
            for(int i=0;i<names.Length;i++)tray.ContextMenuStrip.Items[i].Text=names[i];
        }
        internal static bool InternationalTrade(string url){
            Uri uri;
            if(string.IsNullOrEmpty(url)||url.Length>18500||!Uri.TryCreate(url,UriKind.Absolute,out uri)
               ||uri.Scheme!="https"||!uri.IsDefaultPort||uri.UserInfo!=""||uri.Fragment!="")return false;
            return (uri.Host=="www.pathofexile.com"&&Regex.IsMatch(url,@"\Ahttps://www\.pathofexile\.com/trade/(?:search|exchange)/(?!\.{1,2}\?)[^/\\\s?#""]+\?q=%7B[^\s""#\\]+%7D\z"))
                || (uri.Host=="pathofexile2.com"&&Regex.IsMatch(url,@"\Ahttps://pathofexile2\.com/trade/(?:search|exchange)/poe2/(?!\.{1,2}/)[^/\\\s?#""]+/H4sI[A-Za-z0-9_-]+\z"));
        }
        internal static bool CanOpen(string url){
            if(InternationalTrade(url))return true;
            if(CanReadBook(url))return true;
            if(LiveMarket.Allowed(url)||url==PoB.Release||url=="https://poe2db.tw/tw/account"||url==Project||url==Project+"/issues/new"||url==Project+"/releases/latest")return true;
            Uri uri;
            return url!=null&&url.Length<=19000&&Uri.TryCreate(url,UriKind.Absolute,out uri)
                &&uri.Scheme=="https"&&uri.Host=="pathofexile.tw"&&uri.IsDefaultPort&&uri.UserInfo==""&&
                Regex.IsMatch(url,@"\Ahttps://pathofexile\.tw/(?:trade/(?:search|exchange)/|trade2/(?:search|exchange)/poe2/)[^/\\\s?#""]+\?q=[^\s""#\\]+\z");
        }
        async void Message(object sender,CoreWebView2WebMessageReceivedEventArgs e){
            if(closed||e.Source!=Home)return;
            int id=-1;string action="";
            try{
                string payload=e.TryGetWebMessageAsString();
                if(payload.Length>1500000)return;
                var m=(Map)json.DeserializeObject(payload);
                action=(string)m["action"];
                if(action!="calculate"&&payload.Length>72000)return;
#if TIANGONG_PREVIEW
                if(action=="update")return;
                if(Regex.IsMatch(action,@"\A(?:updateNow|installUpdate|restartUpdated|uninstall|profile|watchPage|locate|openLocated|calculate|logStart|bridgeOpen|pob|login)\z")){
                    Reply(new{type="toast",text="驗收版不啟用更新、登入或外部角色操作。"});return;
                }
#endif
                if(international&&Regex.IsMatch(action,@"\A(?:price|more|leagues|boardRates|exchangeValue|profile|watchPage|locate|openLocated)\z"))return;
                switch(action){
                    case "ready":
                        Configure(m["options"] as Map);
                        Reply(trade.LimitState());
                        Reply(new{type="closeMode",mode=closeMode});
                        break;
                    case "configure":Configure(m["options"] as Map);break;
                    case "closeMode":
                        if(!dialog&&m.ContainsKey("mode"))SaveCloseMode(m["mode"] as string);
                        break;
                    case "language":DisplayLanguage(m);break;
                    case "diagnose":await Diagnose(Convert.ToInt32(m["ticket"]));break;
                    case "cancelDiagnosis":StopProbe();break;
                    case "setGame":
                        StopProbe();
                        international=m.ContainsKey("realm")&&"intl".Equals(m["realm"]);
                        DisplayLanguage(m);
                        int selected=Convert.ToInt32(m["game"]);
                        if(selected==1||selected==2)selectedGame=selected;
                        if(selectedGame!=2){StopJourney();regionNext=false;}
                        break;
                    case "bookFailed":
                        if(!isolated){ShowMain();Reply(new{type="toast",text="無法確認物品百科頁，請在遊戲上重新複製完整的二代物品。"});}
                        break;
                    case "sellerOptions":
                        trade.SellerOptions(m["show"] is bool&&(bool)m["show"],m["mine"] as string,Convert.ToInt32(m["revision"]));
                        break;
                    case "bridgeOpen":PreviewSettings();break;
                    case "bridgeStop":if(bridge!=null)bridge.Dispose();break;
                    case "logStart":
                        if(selectedGame==2&&!dialog&&!isolated)ChooseTrail(Convert.ToInt32(m["ticket"]));
                        else Reply(new {type="locationLog",ticket=Convert.ToInt32(m["ticket"]),stopped=true});
                        break;
                    case "logStop":StopLog();break;
                    case "travelCard":
                        if(selectedGame==2)SetCard(m);
                        break;
                    case "showMarks":await ShowMarks(m);break;
                    case "clearRegion":
                        previousRegion=Rectangle.Empty;regionNext=false;Reply(new{type="regionState",saved=false});break;
                    case "minimize":HidePanel();break;
                    case "returnMain":
                        if(!dialog&&floating.Visible&&m.ContainsKey("session")&&m["session"] is int&&
                           (int)m["session"]==floating.MoveSession)ShowMain();
                        break;
                    case "dragOverlay":
                        if(!dialog&&m.ContainsKey("session")&&m["session"] is int&&m.ContainsKey("phase")&&m["phase"] is string&&
                            m.ContainsKey("dx")&&m["dx"] is int&&m.ContainsKey("dy")&&m["dy"] is int)
                            floating.Drag((int)m["session"],(string)m["phase"],(int)m["dx"],(int)m["dy"]);
                        break;
                    case "pin":
                        if(floating.Visible){floating.Reset(!floating.Locked);OverlayStatus();}
                        break;
                    case "open":
                        string url=(string)m["url"];
                        if(international&&url!=null&&url.StartsWith("https://pathofexile.tw/",StringComparison.OrdinalIgnoreCase))break;
                        if(CanOpen(url)&&!isolated)Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
                        break;
                    case "copy":
                        string value=(string)m["text"];
                        if(!isolated&&!string.IsNullOrWhiteSpace(value)&&value.Length<=4096){
                            Clipboard.SetText(value);
                            Reply(new {type="toast",text="已複製到剪貼簿。"});
                        }
                        break;
                    case "locate":
                        id=Convert.ToInt32(m["id"]);
                        Reply(await trade.Locate(id,(string)m["ticket"]));
                        break;
                    case "openLocated":
                        id=Convert.ToInt32(m["id"]);
                        var link=trade.Redeem((string)m["receipt"]);
                        if(link==null)throw new InvalidOperationException("核價已逾時，請重新定位這筆掛單。");
                        if(!isolated)Process.Start(new ProcessStartInfo(link){UseShellExecute=true});
                        Reply(new {type="locationDone",id});
                        break;
                    case "watchPage":MarketPage(m);break;
                    case "calculate":
                        if(selectedGame==2)await Calculate(m);
                        break;
                    case "profile":
                        if(selectedGame!=2)break;
                        Reply(await profiles.Load(Convert.ToInt32(m["ticket"]),(string)m["mode"],(string)m["name"]));
                        break;
                    case "update":await CheckVersion();break;
                    case "uninstall":
                        if(isolated||dialog||checkingVersion||updateStop!=null||capturing||computing){
                            Reply(new{type="toast",text="請先完成目前的操作，再試一次。"});break;
                        }
                        ShowMain();
                        dialog=true;
                        try{if(XingHengSetup.Maintenance.Request(this))ExitNow();}
                        finally{dialog=false;}
                        break;
                    case "updateNow":await InstallUpdate("",true);break;
                    case "installUpdate":await InstallUpdate(m["tag"] as string);break;
                    case "cancelUpdate":if(updateStop!=null){updateCancelled=true;updateStop.Cancel();}break;
                    case "restartUpdated":RestartUpdated();break;
                    case "readImage":
                        if(!isolated&&!capturing&&!dialog)await FromFile();
                        break;
                    case "uniqueFile":
                    case "uniqueClipboard":
                        if(uniqueEnabled)await UniqueOcr(action,null);
                        break;
                    case "selectRegion":
                        regionNext=true;
                        Reply(new {type="toast",text="下次在遊戲按辨識熱鍵時，請拖曳選取區域。"});
                        break;
                    case "leagues":
                        int game=Convert.ToInt32(m["game"]);
                        var list=await trade.Leagues(game);
                        Reply(new {type="leagues",game,list});
                        break;
                    case "crossPrice":{
                        // 只回另一服同一款傳奇的價格，沿用主查價的遊戲和伺服器。
                        id=Convert.ToInt32(m["id"]);
                        if(id<=0||Convert.ToInt32(m["game"])!=selectedGame||!international.Equals(m["fromIntl"]))break;
                        var quote=await trade.CrossPrice(international,selectedGame,(string)m["league"],(string)m["name"],(string)m["basis"]);
                        Reply(new {type="crossPrice",id,quote});
                        break;
                    }
                    case "exchangeValue":
                        id=Convert.ToInt32(m["id"]);
                        if(selectedGame==2&&Convert.ToInt32(m["game"])==2)
                            Reply(m.ContainsKey("includeChance")&&true.Equals(m["includeChance"])?
                                await trade.ExchangeWithChance(id,(string)m["league"]):await trade.ExchangeCurrencyValue(id,(string)m["league"],
                                    m.ContainsKey("currencyTag")?m["currencyTag"] as string:null));
                        break;
                    case "boardRates":
                        id=Convert.ToInt32(m["id"]);
                        if(selectedGame!=2||Convert.ToInt32(m["game"])!=2){Reply(new {type="result",id,hourly=new object[0]});break;}
                        Reply(await trade.BoardRates(id,(string)m["league"]));
                        break;
                    case "price":
                        id=Convert.ToInt32(m["id"]);
                        if(m.ContainsKey("scout")&&true.Equals(m["scout"])){
                            if(selectedGame!=2||Convert.ToInt32(m["game"])!=2||!true.Equals(m["sampleOnly"])||(string)m["op"]!="search")throw new ArgumentException();
                            Reply(await trade.ScoutPrice(id,(string)m["league"],(string)m["body"]));
                            break;
                        }
                        Reply(await trade.Price(id,Convert.ToInt32(m["game"]),(string)m["league"],(string)m["op"],(string)m["body"],m.ContainsKey("multiBase")&&true.Equals(m["multiBase"]),m.ContainsKey("sampleOnly")&&true.Equals(m["sampleOnly"])));
                        break;
                    case "more":
                        id=Convert.ToInt32(m["id"]);
                        if(m.ContainsKey("scout")&&true.Equals(m["scout"])){
                            if(selectedGame!=2||Convert.ToInt32(m["game"])!=2)throw new ArgumentException();
                            Reply(await trade.ScoutMore(id,(string)m["league"],(string)m["ticket"],Convert.ToInt32(m["offset"])));
                        }else Reply(await trade.More(id,(string)m["ticket"]));
                        break;
                }
            }catch(Exception ex){
                if(closed)return;
                if(action=="boardRates"){Reply(new {type="result",id,hourly=new object[0]});return;}
                if(action=="exchangeValue"){
                    var wait=ex as TradeWait;
                    if(wait!=null)Reply(new {type="exchangeValue",id,error=wait.Message,retry=wait.Seconds,day=new object[0]});
                    else Reply(new {type="exchangeValue",id,day=new object[0]});
                    return;
                }
                if(action=="price"||action=="more"||action=="locate"||action=="openLocated"){
                    var delay=ex as TradeWait;
                    var detail=ex is InvalidOperationException||delay!=null?ex.Message:
                        ex is TaskCanceledException?"查詢逾時，請稍後重試。":
                        ex is HttpRequestException?"連線失敗，請確認網路或改用交易站。":
                        "無法讀取這筆報價，請檢查條件或改用交易站。";
                    if(action=="openLocated"&&!(ex is InvalidOperationException))detail="無法啟動預設瀏覽器，請檢查瀏覽器設定。";
                    Reply(new {type=action=="locate"||action=="openLocated"?"located":"result",id,error=detail,sortRejected=ex is SortRejected,retry=delay==null?0:delay.Seconds});
                }else if(action=="update")Reply(new {type="update",error=true});
                else if(action=="leagues")Reply(new {type="toast",text="聯盟暫時無法更新，目前使用內建清單。"});
                else Reply(new {type="toast",text="操作未完成，請稍後再試。"});
            }
        }
        string ImageError(Exception ex){
            return ex is InvalidOperationException?ex.Message:"無法辨識這張圖片。請改用繁中、清晰的 PNG 截圖或手動貼上。";
        }
        void MarketPage(Map m){
            string key=(string)m["key"],mode=(string)m["mode"];
            if(!Regex.IsMatch(key,@"\A[0-9a-f\-]{36}\z"))return;
            LiveMarket page;
            string summary=m.ContainsKey("summary")?m["summary"] as string:null;
            int session=m.ContainsKey("session")?Convert.ToInt32(m["session"]):0;
            if(mode=="summary"){
                if(markets.TryGetValue(key,out page)&&page.Session==session)page.UpdateSummary(summary);
                return;
            }
            if(markets.TryGetValue(key,out page)){
                if(mode=="stop")page.Close();
                else page.ReturnToMarket();
                return;
            }
            if(mode!="open"){Reply(new{type="watchPage",key,state="closed"});return;}
            string url=(string)m["url"],title=(string)m["title"];
            if(title.Length>100||!LiveMarket.Allowed(url)||Regex.IsMatch(title,@"[\x00-\x1f]"))return;
            if(markets.Count>=6){Reply(new{type="watchPage",key,session,state="full"});return;}
            var dir=Path.Combine(Path.GetDirectoryName(profile),"MarketProfile");
            page=new LiveMarket(dir,url,title,state=>{
                if(closed)return;
                if(state=="view")ShowMain();
                Reply(new{type="watchPage",key,session,state});
                if(!isolated&&tray.Visible&&state=="sound")tray.ShowBalloonTip(4000,"星衡 · "+title,"官網即時頁的提示音已響起，請開啟頁面確認掛單。",ToolTipIcon.Info);
            },isolated);
            if(isolated){page.ShowInTaskbar=false;page.Opacity=0;}
            page.FormClosed+=delegate{
                markets.Remove(key);
                if(!closed)Reply(new{type="watchPage",key,session,state="closed"});
            };
            page.Session=session;
            page.UpdateSummary(summary);
            markets[key]=page;
            page.Show();
            Reply(new{type="watchPage",key,session,state="opening"});
        }
        async Task Calculate(Map m){
            int ticket=Convert.ToInt32(m["ticket"]);
            if(computing||dialog){Reply(new {type="pobResult",ticket,error="請等上一筆驗算結束。"});return;}
            computing=true;
            try{
                string mode=(string)m["engine"];
                if(mode=="local")pobArchive=PoB.Locate();
                else if(mode=="pick"&&!isolated){
                    dialog=true;
                    using(var choose=new OpenFileDialog{Title="選擇官方 PoB 2 v0.26.0 的原始 ZIP",Filter="官方免安裝 ZIP|*.zip",RestoreDirectory=true}){
                        if(choose.ShowDialog(floating.Visible?(Form)floating:this)!=DialogResult.OK){
                            Reply(new {type="pobResult",ticket,error="已取消選取。"});return;
                        }
                        pobArchive=choose.FileName;
                    }
                }
                if(string.IsNullOrEmpty(pobArchive))throw new InvalidOperationException("找不到靈鑑附帶的 PoB 2 原始壓縮檔，請手動選取。");
                var data=await PoB.Run(pobArchive,(string)m["before"],(string)m["after"]);
                Reply(new {type="pobResult",ticket,data});
            }catch(Exception e){
                Reply(new {type="pobResult",ticket,error=e is InvalidOperationException?e.Message:"無法啟動本機 PoB 2。請檢查壓縮檔和角色資料。"});
            }finally{dialog=false;computing=false;}
        }
        void UniqueKeyState(bool enabled,bool conflict){
            Reply(new{type="uniqueKey",enabled,conflict});
        }
        async void UniqueHotkey(GameTarget target){
            if(closed||dialog||capturing||target==null||target.Game!=2||!target.Active())return;
            await UniqueOcr("hotkey",target);
        }
        async Task<Bitmap> UniqueImage(string source,GameTarget target){
            if(source=="uniqueClipboard"){
                using(var image=Clipboard.GetImage()){
                    if(image==null)throw new InvalidOperationException("剪貼簿中沒有圖片，請先複製一件裝備圖示的截圖。");
                    if(image.Width>9600||image.Height>9600||(long)image.Width*image.Height>36000000)
                        throw new InvalidOperationException("剪貼簿圖片過大，請先裁切成一件裝備圖示。");
                    return new Bitmap(image,image.Width,image.Height);
                }
            }
            if(source=="uniqueFile"){
                using(var file=new OpenFileDialog{Title="選擇一件裝備圖示的截圖",Filter="截圖|*.png;*.bmp;*.jpg;*.jpeg",
                    CheckFileExists=true,RestoreDirectory=true,DereferenceLinks=false}){
                    if(file.ShowDialog(floating.Visible?(Form)floating:this)!=DialogResult.OK)return null;
                    string root=Path.GetPathRoot(file.FileName);
                    if(string.IsNullOrEmpty(root)||root.StartsWith(@"\\")||new DriveInfo(root).DriveType==DriveType.Network)
                        throw new InvalidOperationException("請選擇本機磁碟上的截圖。");
                    return await Recognition.LoadFile(file.FileName,true);
                }
            }
            if(source!="hotkey"||target==null||target.Game!=2||!target.Active())return null;
            bool wait=floating.Visible||sinceOverlay.IsRunning&&sinceOverlay.ElapsedMilliseconds<100||
                marks!=null&&marks.Visible||card!=null&&card.Visible;
            ClearMarks();
            if(card!=null)card.Suspended=true;
            if(floating.Visible)HideFloating(false);
            if(wait)await Task.Delay(52);
            if(closed||!target.Active())return null;
            Rectangle area;
            using(var frame=target.Grab(out area))
            using(var picker=new RegionPicker(frame,area,"星衡　框選一件裝備圖示　·　Esc 或右鍵取消",true)){
                if(!target.Active()||picker.ShowDialog()!=DialogResult.OK)return null;
                return frame.Clone(picker.Selected,System.Drawing.Imaging.PixelFormat.Format32bppRgb);
            }
        }
        int uniqueSequence;
        // 聯繫遊戲與擷取時仍須前景檢查。放開滑鼠後，選取視窗本身就可能
        // 使原遊戲失焦。先掛載結果視窗再處理圖示。
        internal void ShowUniqueSelection(GameTarget target,int id,int width,int height){
            if(!isolated){
                if(target.Available())ShowPanel(target,true);
                else ShowMain();
            }
#if GEAR_PREVIEW
            else if(uniqueEnabled){
                ShowMain();
                Activate();
                web.Focus();
            }
#endif
            Reply(new{type="uniqueOcr",id,hotkey=true,reading=true,width,height});
        }
        async Task ReadUniqueSelection(Bitmap image,int id){
            // 工作執行緒擁有輸入圖。逾時後即使編碼仍在進行也不搶先釋放。
            var read=UniqueResult(image,id);
            var finished=await Task.WhenAny(read,Task.Delay(15000));
            if(closed||id!=uniqueSequence)return;
            if(finished==read)Reply(await read);
            else Reply(new{type="uniqueOcr",id,error="處理截圖逾時。請縮小範圍，只框選一件裝備圖示。"});
        }
        static string UniqueImageError(Exception ex){
            return ex is InvalidOperationException?ex.Message:"無法讀取圖示，請重新框選一件裝備或改用清晰的 PNG 截圖。";
        }
        Task<object> UniqueResult(Bitmap image,int id){
            return Task.Run<object>(()=>{
                using(image){
                    try{
                        string mime;
                        string data=Recognition.EncodeUniqueIcon(image,out mime);
                        return new{type="uniqueOcr",id,image=data,mime};
                    }catch(Exception ex){
                        return new{type="uniqueOcr",id,error=UniqueImageError(ex)};
                    }
                }
            });
        }
        async Task UniqueOcr(string source,GameTarget target){
            if(closed)return;
            const string type="uniqueOcr";
            if(dialog||capturing){
                Reply(new{type,error="其他操作進行中，請稍後再試。"});
                return;
            }
            bool presented=false;
            int id=++uniqueSequence;
            Bitmap image=null;
            dialog=true;
            try{
                image=await UniqueImage(source,target);
                if(closed)return;
                if(image==null){Reply(new{type,id,cancelled=true});return;}
                if(target!=null)ShowUniqueSelection(target,id,image.Width,image.Height);
                else Reply(new{type,id,reading=true,width=image.Width,height=image.Height});
                presented=true;
                var processing=ReadUniqueSelection(image,id);
                image=null;
                await processing;
            }catch(Exception ex){
                if(!closed){
                    if(target!=null&&!presented)ShowMain();
                    Reply(new{type,id,error=UniqueImageError(ex)});
                }
            }finally{
                if(image!=null)image.Dispose();
                if(target!=null&&card!=null)card.Suspended=false;
                dialog=false;
            }
        }
        async Task FromFile(){
            dialog=true;
            try{
                using(var choose=new OpenFileDialog{Title="選取靈魂之井或符文塑形的截圖",Filter="遊戲截圖|*.png;*.bmp;*.jpg;*.jpeg",RestoreDirectory=true}){
                    if(choose.ShowDialog(floating.Visible?(Form)floating:this)!=DialogResult.OK)return;
                    Reply(new {type="toast",text="正在本機辨識截圖…"});
                    using(var image=await Recognition.LoadFile(choose.FileName)){
                        var lines=await Recognition.Read(image);
                        Reply(new {type="ocr",lines,game=2});
                    }
                }
            }catch(Exception ex){Reply(new {type="ocrError",error=ImageError(ex)});}
            finally{dialog=false;}
        }
        async void Triggered(int kind,GameTarget target){
            if(closed||dialog||isolated||!target.Active())return;
            if(capturing){
                if((kind==0||kind==1)&&quickTarget!=null&&quickTarget.Handle==target.Handle&&quickTarget.Active())
                    queuedQuick=kind;
                return;
            }
            capturing=true;
            // 上次浮窗的最後一幀可能還蓋在物品格上。等待合成器更新後仍然只擷取一張。
            var needClear=floating.Visible||(sinceOverlay.IsRunning&&sinceOverlay.ElapsedMilliseconds<100)||
                (marks!=null&&marks.Visible)||(card!=null&&card.Visible);
            ClearMarks();
            int game=options.Auto&&target.Game!=0?target.Game:selectedGame;
            try{
                if(kind>=4&&game!=2)return;
                if(floating.Visible)HideFloating(false);
                if(kind==12&&international){Reply(new{type="toast",text="整頁掃價目前只支援台服。"});return;}
                if(kind==12){await CaptureBoard(target,needClear);return;}
                if(kind>=6){
                    if(kind==6)ShowPanel(target,true);
                    Reply(new{type="travelKey",game=2,key=Options.Fields[kind]});return;
                }
                if(kind==4||kind==5){
                    var copied=await target.CopyOnce(2);
                    if(closed||!target.Active())return;
                    if(copied.Length==0)ShowPanel(target,true);
                    Reply(new{type="itemBook",game=2,text=copied,site=kind==4?"db":"wiki"});return;
                }
                if(kind==3){
                    if(game!=2)throw new InvalidOperationException("請切換到 PoE 2 再使用辨識。");
                    Rectangle area;
                    if(card!=null)card.Suspended=true;
                    if(needClear)await Task.Delay(52);
                    if(closed||!target.Active())return;
                    using(var image=target.Grab(out area)){
                        Rectangle region=new Rectangle(Point.Empty,image.Size);
                        if(options.ReuseRegion&&!previousRegion.IsEmpty){
                            if(Reusable(image.Size,previousSize,previousRegion))region=previousRegion;
                            else{previousRegion=Rectangle.Empty;regionNext=true;Reply(new{type="regionState",saved=false});}
                        }
                        if(regionNext){
                            regionNext=false;
                            using(var picker=new RegionPicker(image,area)){
                                if(picker.ShowDialog()!=DialogResult.OK)return;
                                region=picker.Selected;
                                if(options.ReuseRegion&&Reusable(image.Size,image.Size,region)){
                                    previousRegion=region;previousSize=image.Size;
                                    Reply(new{type="regionState",saved=true});
                                }
                            }
                        }
                        using(var chosen=image.Clone(region,System.Drawing.Imaging.PixelFormat.Format32bppArgb)){
                            var lines=await Recognition.Read(chosen);
                            if(closed||!target.Active())return;
                            ShowPanel(target,true);
                            if(target.Game==2&&target.Area()==area)lastFrame=new ScanFrame(target,area,region);
                            Reply(new {type="ocr",game,lines,manualCapture=true,frame=lastFrame==null?null:lastFrame.Id});
                        }
                    }
                }else if(kind==2){
                    ShowPanel(target,true);
                    Reply(new {type="menu",game});
                }else{
                    quickTarget=target;
                    try{
                        // 先等浮窗退出。等待期間連按只需要擷取一次。
                        if(needClear)await Task.Delay(52);
                        while(!closed&&!dialog&&target.Active()){
                            if(queuedQuick>=0){kind=queuedQuick;queuedQuick=-1;}
                            var text=await target.CopyOnce(game,true);
                            if(closed||dialog||!target.Active())return;
                            // 舊一次完成後才重取基準序號，避免兩次複製相互搶讀。
                            if(queuedQuick>=0)continue;
                            ShowPanel(target,kind==1);
                            Reply(new {type="item",text,game,issue=target.CopyIssue});
                            return;
                        }
                    }finally{quickTarget=null;queuedQuick=-1;}
                }
            }catch(Exception ex){
                if(!closed){
                    ShowMain();
                    if(kind==12)Reply(new {type="boardImage",game,error=ImageError(ex)});
                    else if(kind==3)Reply(new {type="ocrError",error=ImageError(ex),game});
                    else Reply(new {type="toast",text="遊戲熱鍵暫時無法使用，請手動貼上物品。"});
                }
            }finally{if((kind==3||kind==12)&&card!=null)card.Suspended=false;capturing=false;}
        }
    }
}
