using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Map = System.Collections.Generic.Dictionary<string, object>;

[assembly: AssemblyTitle("星衡 · 流亡黯道台服查價器")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyProduct("XingHeng")]
[assembly: AssemblyCompany("henryaa")]

namespace XingHeng {
    static class Program {
        [STAThread] static void Main() {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            bool first;
            using(var instance=new System.Threading.Mutex(true,@"Local\XingHeng-TW-Price",out first)){
                if(!first){MessageBox.Show("星衡已在執行，請從工作列開啟。","星衡");return;}
                Application.Run(new PanelWindow(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"XingHeng","WebView2")));
            }
        }
    }

    sealed class PanelWindow:Form {
        const string Home="https://xingheng.local/index.html";
        const string Project="https://github.com/henryaa/poe-tw-price";
        readonly Trade trade=new Trade();
        readonly JavaScriptSerializer json=new JavaScriptSerializer();
        readonly string profile;
        internal readonly WebView2 web=new WebView2();
        readonly GameKey hotkey;
        bool capturing;
        public PanelWindow(string profilePath){
            profile=profilePath;
            Text="星衡　·　流亡黯道台服查價器";
            BackColor=Color.FromArgb(10,17,27);
            StartPosition=FormStartPosition.CenterScreen;
            MinimumSize=new Size(600,510);
            ClientSize=new Size(1050,720);
            web.DefaultBackgroundColor=BackColor;web.Dock=DockStyle.Fill;
            Controls.Add(web);
            hotkey=new GameKey(this);
            Shown+=Init;
            FormClosed+=delegate{hotkey.Dispose();};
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
                    var name=uri.AbsolutePath.TrimStart('/');
                    var resource=uri.GetLeftPart(UriPartial.Authority)=="https://xingheng.local" ?
                        Assembly.GetExecutingAssembly().GetManifestResourceStream("app."+name.Replace('/','.')):null;
                    if(resource==null){a.Response=env.CreateWebResourceResponse(null,404,"Not found","");return;}
                    string mime=name.EndsWith(".mjs")?"text/javascript":name.EndsWith(".css")?"text/css":
                        name.EndsWith(".json")?"application/json":name.EndsWith(".svg")?"image/svg+xml":"text/html";
                    a.Response=env.CreateWebResourceResponse(resource,200,"OK","Content-Type: "+mime+"; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
                };
                core.WebMessageReceived+=Message;
                core.Navigate(Home);
            }catch(Exception ex){
                MessageBox.Show("無法開啟星衡，請確認已完整解壓縮且已安裝 Microsoft Edge WebView2 Runtime。\n"+ex.Message,"星衡");
                Close();
            }
        }
        internal void Reply(object data){
            if(!IsDisposed && web.CoreWebView2!=null)web.CoreWebView2.PostWebMessageAsJson(json.Serialize(data));
        }
        async void Message(object sender,CoreWebView2WebMessageReceivedEventArgs e){
            if(e.Source!=Home)return;
            int id=-1;
            string action="";
            try{
                string payload=e.TryGetWebMessageAsString();
                if(payload.Length>32000)return;
                var m=(Map)json.DeserializeObject(payload);
                action=(string)m["action"];
                if(action=="ready")hotkey.Start();
                if(action=="minimize")WindowState=FormWindowState.Minimized;
                if(action=="open"){
                    string url=(string)m["url"];
                    if(url==Project || Regex.IsMatch(url,@"^https://pathofexile\.tw/trade2?/(search|exchange)/(poe2/)?[^/\\\s?#""]+\?q=[^\s""]+$"))
                        Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
                }
                if(action=="leagues"){
                    int game=Convert.ToInt32(m["game"]);
                    var list=await trade.Leagues(game);
                    Reply(new {type="leagues",game,list});
                }
                if(action=="price"){
                    id=Convert.ToInt32(m["id"]);
                    Reply(await trade.Price(id,Convert.ToInt32(m["game"]),(string)m["league"],(string)m["op"],(string)m["body"]));
                }
            }catch(Exception ex){
                if(action=="price"){
                    var detail=ex is InvalidOperationException ? ex.Message :
                        ex is TaskCanceledException ? "查詢逾時，請稍後重試。" :
                        ex is System.Net.Http.HttpRequestException ? "連線失敗，請確認網路或改用交易站。" :
                        "無法讀取這筆報價，請檢查條件或改用交易站。";
                    Reply(new {type="result",id,error=detail});
                }
            }
        }
        protected override void WndProc(ref Message m){
            if(m.Msg==0x0312 && m.WParam.ToInt32()==GameKey.Id){
                if(!capturing && GameKey.InGame())CaptureItem();
                return;
            }
            base.WndProc(ref m);
        }
        async void CaptureItem(){
            capturing=true;
            try{
                string text=await GameKey.CopyOnce();
                if(IsDisposed)return;
                var point=Cursor.Position;
                var area=Screen.FromPoint(point).WorkingArea;
                if(WindowState!=FormWindowState.Normal)WindowState=FormWindowState.Normal;
                Size=new Size(Math.Min(Width,area.Width),Math.Min(Height,area.Height));
                Location=new Point(Math.Max(area.Left,Math.Min(point.X+18,area.Right-Width)),
                                   Math.Max(area.Top,Math.Min(point.Y-90,area.Bottom-Height)));
                Show();Activate();BringToFront();
                Reply(new {type="item",text});
            }finally{capturing=false;}
        }
    }

    // Ctrl+D 只在遊戲前景時註冊。每次手動觸發至多讀取一次更新後的文字。
    sealed class GameKey : IDisposable {
        public const int Id=0x4281;
        readonly Form owner;
        readonly Timer timer=new Timer {Interval=250};
        bool active;
        [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h,int id,uint mods,uint vk);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h,int id);
        [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
        [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll")] static extern void keybd_event(byte key,byte scan,uint flags,UIntPtr extra);
        public GameKey(Form parent){owner=parent;}
        public static bool InGame(){
            try{
                uint pid; GetWindowThreadProcessId(GetForegroundWindow(),out pid);
                if(pid==0)return false;
                using(var process=Process.GetProcessById((int)pid))
                    return Regex.IsMatch(process.ProcessName,@"^PathOfExile(?:2)?(?:[_-](?:x64|steam|egs|kakao|kg|garena|tw))*$",RegexOptions.IgnoreCase);
            }catch{return false;}
        }
        public void Start(){
            timer.Tick+=delegate{
                bool game=InGame();
                if(game&&!active){
                    active=RegisterHotKey(owner.Handle,Id,0x4002,0x44);
                    if(!active)owner.Text="星衡　·　Ctrl + D 已被占用，請使用手動貼上";
                }else if(!game && active){
                    UnregisterHotKey(owner.Handle,Id);active=false;
                }
            };
            timer.Start();
        }
        public static async Task<string> CopyOnce(){
            uint before=GetClipboardSequenceNumber();
            if(!InGame() || (GetAsyncKeyState(0x11)&0x8000)==0)return "";
            keybd_event(0x43,0,0,UIntPtr.Zero);keybd_event(0x43,0,2,UIntPtr.Zero);
            for(int i=0;i<24;i++){
                await Task.Delay(18);
                if(GetClipboardSequenceNumber()==before)continue;
                await Task.Delay(24);
                if(!InGame())return "";
                try{
                    string text=Clipboard.GetText();
                    return text.Length<=16000 && Regex.IsMatch(text,@"(?m)^稀有度\s*[:：]") ? text : "";
                }catch(ExternalException){return "";}
            }
            return "";
        }
        public void Dispose(){
            timer.Dispose();
            if(active && owner.IsHandleCreated)UnregisterHotKey(owner.Handle,Id);
        }
    }
}
