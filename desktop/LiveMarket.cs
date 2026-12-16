using System;
using System.Drawing;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace XingHeng {
    // 即時連線與登入由官網處理。僅判斷行情請求是否完成，不讀取標頭、內容、Cookie 或網頁文字。
    internal sealed class LiveMarket:Form {
        readonly WebView2 browser=new WebView2();
        readonly string home,profile;
        readonly Action<string> report;
        readonly Label note=new Label{AutoEllipsis=true};
        string headline="正在開啟…",summary="";
        internal int Session {get;set;}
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
            var buttons=new FlowLayoutPanel{Dock=DockStyle.Right,Width=365,FlowDirection=FlowDirection.RightToLeft,WrapContents=false};
            Action<string,Action> add=(label,run)=>{
                var btn=new Button{Text=label,FlatStyle=FlatStyle.Flat,AutoSize=true,Padding=new Padding(4)};
                btn.Click+=delegate{run();};buttons.Controls.Add(btn);
            };
            add("停止追價",Close);
            add("瀏覽器開啟",()=>Process.Start(new ProcessStartInfo(home){UseShellExecute=true}));
            add("回到追價",()=>{if(browser.CoreWebView2!=null)browser.CoreWebView2.Navigate(home);});
            add("查看掛單",()=>report("view"));
            note.Dock=DockStyle.Fill;note.TextAlign=ContentAlignment.MiddleLeft;
            Message(headline);
            top.Controls.Add(note);top.Controls.Add(buttons);
            browser.Dock=DockStyle.Fill;browser.DefaultBackgroundColor=BackColor;
            Controls.Add(browser);Controls.Add(top);
            Shown+=async delegate{await Init();};
        }
        void Message(string label){
            headline=label;
            if(Valid())note.Text="台服交易站　·　"+label+"\r\n"+summary;
        }
        internal void UpdateSummary(string value){
            if(string.IsNullOrEmpty(value)||value.Length>160||Regex.IsMatch(value,@"[\x00-\x1f]"))return;
            summary=value;
            Message(headline);
        }
        bool Valid(){return !IsDisposed&&!Disposing;}
        internal static bool SameWatch(string source,string target){
            return Official(source)&&Allowed(target)&&
                string.Equals(new Uri(source).AbsolutePath.TrimEnd('/'),new Uri(target).AbsolutePath,StringComparison.Ordinal);
        }
        internal static bool ListingUpdate(string source,string target,string request,int status){
            if(status<200||status>=300||!SameWatch(source,target)||!Official(request))return false;
            var path=new Uri(request).AbsolutePath;
            var prefix=target.Contains("/trade2/search/")?"/api/trade2/fetch/":"/api/trade/fetch/";
            return path.StartsWith(prefix,StringComparison.Ordinal)&&path.Length>prefix.Length;
        }
        void Signal(string value){
            if(!Valid()||browser.CoreWebView2==null||!SameWatch(browser.CoreWebView2.Source,home))return;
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
                    if(Official(c.Source))report(SameWatch(c.Source,home)?"livePage":"site");
                };
                c.NavigationCompleted+=(s,a)=>{
                    if(!Valid())return;
                    if(!a.IsSuccess){Message("網頁無法開啟，可改用一般瀏覽器");report("error");return;}
                    var live=SameWatch(c.Source,home);
                    Message(live?"請保留線上搜尋，關窗即停止":"請按「回到追價」以恢復原條件同步");
                    report(live?"livePage":"site");
                };
                // 即使官網沒放音效，也能在同一個追價頁載入新掛單後通知主畫面。
                // 只送出訊號，價格仍由星衡依自己的條件向市集查詢。
                try{
                    c.WebResourceResponseReceived+=(s,a)=>{
                        if(!Valid())return;
                        try{
                            if(ListingUpdate(c.Source,home,a.Request.Uri,a.Response.StatusCode))report("listings");
                        }catch(InvalidOperationException){}catch(System.Runtime.InteropServices.COMException){}
                    };
                }catch(NotImplementedException){}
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
