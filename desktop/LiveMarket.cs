using System;
using System.Drawing;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace XingHeng {
    // 官方搜尋自身處理即時連線與登入。此視窗不注入腳本、不攔截網路或讀取 Cookie。
    internal sealed class LiveMarket:Form {
        readonly WebView2 browser=new WebView2();
        readonly string home,profile;
        readonly Action<string> report;
        readonly Label note=new Label();
        DateTime last=DateTime.MinValue;
        bool silent;
        internal static bool Official(string url){
            Uri uri;
            return Uri.TryCreate(url,UriKind.Absolute,out uri)&&uri.Scheme=="https"&&uri.IsDefaultPort&&uri.UserInfo==""&&
                (uri.Host=="pathofexile.tw"||uri.Host=="www.pathofexile.tw");
        }
        internal static bool Allowed(string url){
            return url!=null&&url.Length<6000&&Official(url)&&
                Regex.IsMatch(url,@"\Ahttps://pathofexile\.tw/(?:trade/search/|trade2/search/poe2/)[^/\\\s?#""]+/[a-zA-Z0-9_\-]{1,4096}/live\z");
        }
        internal static bool SearchPage(string url){
            if(!Official(url))return false;
            var path=new Uri(url).AbsolutePath;
            return Regex.IsMatch(path,@"\A/(?:trade/search/|trade2/search/poe2/)[^/]+/[A-Za-z0-9_\-]{1,4096}(?:/live)?/?\z");
        }
        internal static string SearchLink(int game,string league,string id){
            var live=LiveLink(game,league,id);
            return live==""?"":live.Substring(0,live.Length-5);
        }
        internal static string LiveLink(int game,string league,string id){
            if((game!=1&&game!=2)||string.IsNullOrEmpty(id)||!Regex.IsMatch(id,@"\A[A-Za-z0-9_\-]{1,4096}\z"))return "";
            var url="https://pathofexile.tw/"+(game==1?"trade/search/":"trade2/search/poe2/")+Uri.EscapeDataString(league)+"/"+id+"/live";
            return Allowed(url)?url:"";
        }
        internal LiveMarket(string dir,string url,string title,Action<string> changed,bool muted){
            if(!Allowed(url))throw new ArgumentException();
            home=url;profile=dir;report=changed;silent=muted;
            Text="星衡追價　·　"+title+"　｜　pathofexile.tw";
            StartPosition=FormStartPosition.CenterScreen;
            MinimumSize=new Size(660,460);ClientSize=new Size(1090,750);
            BackColor=Color.FromArgb(22,20,17);ForeColor=Color.Wheat;
            Font=new Font("Microsoft JhengHei UI",9f);
            var top=new Panel{Dock=DockStyle.Top,Height=66,Padding=new Padding(10,6,8,5)};
            var buttons=new FlowLayoutPanel{Dock=DockStyle.Right,Width=310,FlowDirection=FlowDirection.RightToLeft};
            Action<string,Action> add=(label,run)=>{
                var btn=new Button{Text=label,FlatStyle=FlatStyle.Flat,AutoSize=true,Padding=new Padding(4)};
                btn.Click+=delegate{run();};buttons.Controls.Add(btn);
            };
            add("停止追價",Close);
            add("瀏覽器開啟",()=>Process.Start(new ProcessStartInfo(home){UseShellExecute=true}));
            add("回到追價",()=>{if(browser.CoreWebView2!=null)browser.CoreWebView2.Navigate(home);});
            note.Text="台服官方交易站　·　正在開啟…";note.Dock=DockStyle.Fill;note.TextAlign=ContentAlignment.MiddleLeft;
            top.Controls.Add(note);top.Controls.Add(buttons);
            browser.Dock=DockStyle.Fill;browser.DefaultBackgroundColor=BackColor;
            Controls.Add(browser);Controls.Add(top);
            Shown+=async delegate{await Init();};
        }
        void Message(string label){
            if(Valid())note.Text="台服官方交易站　·　"+label+"\r\n請在官網確認登入及即時搜尋，關閉本視窗即停止。";
        }
        bool Valid(){return !IsDisposed&&!Disposing;}
        void Signal(string value){
            if(!Valid()||browser.CoreWebView2==null||!SearchPage(browser.CoreWebView2.Source))return;
            if((DateTime.UtcNow-last).TotalSeconds<3)return;
            last=DateTime.UtcNow;report(value);
        }
        async Task Init(){
            try{
                var env=await CoreWebView2Environment.CreateAsync(null,profile,null);
                if(!Valid())return;
                await browser.EnsureCoreWebView2Async(env);
                if(!Valid())return;
                var c=browser.CoreWebView2;
                c.Settings.AreHostObjectsAllowed=false;
                c.Settings.IsWebMessageEnabled=false;
                c.Settings.AreDevToolsEnabled=false;
                c.Settings.IsPasswordAutosaveEnabled=false;
                c.Settings.IsGeneralAutofillEnabled=false;
                c.Settings.IsStatusBarEnabled=true;
                c.DownloadStarting+=(s,a)=>{a.Cancel=true;};
                c.NewWindowRequested+=(s,a)=>{
                    a.Handled=true;
                    if(Official(a.Uri))c.Navigate(a.Uri);
                    else Message("請在一般瀏覽器完成外部登入");
                };
                c.PermissionRequested+=(s,a)=>{
                    if(!Official(a.Uri)||a.PermissionKind!=CoreWebView2PermissionKind.Notifications)a.State=CoreWebView2PermissionState.Deny;
                };
                c.NavigationStarting+=(s,a)=>{
                    if(!Official(a.Uri)){
                        a.Cancel=true;Message("僅開放台服官網，其他登入方式請用瀏覽器");
                    }
                };
                c.SourceChanged+=(s,a)=>{
                    if(!Valid())return;
                    if(Official(c.Source))report(Allowed(c.Source)?"livePage":"site");
                };
                c.NavigationCompleted+=(s,a)=>{
                    if(!Valid())return;
                    if(!a.IsSuccess){Message("網頁無法開啟，可改用一般瀏覽器");report("error");return;}
                    var live=Allowed(c.Source);
                    Message(live?"已載入即時搜尋連結":"請確認目前的搜尋頁面");
                    report(live?"livePage":"site");
                };
                try{
                    if(silent)c.IsMuted=true;
                    c.IsDocumentPlayingAudioChanged+=delegate{if(Valid()&&c.IsDocumentPlayingAudio)Signal("sound");};
                }catch(NotImplementedException){}
                try{
                    c.NotificationReceived+=(s,a)=>{if(Official(a.SenderOrigin))Signal("notification");};
                }catch(NotImplementedException){}
                c.Navigate(home);
            }catch{
                if(Valid()){Message("無法載入。請改用一般瀏覽器");report("error");}
            }
        }
        internal void ReturnToMarket(){
            if(WindowState==FormWindowState.Minimized)WindowState=FormWindowState.Normal;
            Show();Activate();
        }
    }
}
