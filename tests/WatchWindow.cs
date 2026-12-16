// 在隔離的 WebView2 設定目錄執行，全部回應來自記憶體。測試程式不會打包進星衡。
using System;
using System.IO;
using System.Diagnostics;
using System.Reflection;
using System.Linq;
using System.Collections.Generic;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

class WatchWindow {
    const BindingFlags Members=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
    [STAThread] static void Main(string[] args){
        Console.OutputEncoding=Encoding.UTF8;
        Application.EnableVisualStyles();
        Environment.SetEnvironmentVariable("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
            "--mute-audio --disable-background-networking --proxy-server=http://127.0.0.1:1");
        string dir=Path.Combine(Path.GetFullPath(args[0]),"watch-check-"+Guid.NewGuid().ToString("N"));
        var market=Assembly.LoadFrom(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"XingHeng.exe")).GetType("XingHeng.LiveMarket");
        string site="https://pathofexile.tw";
        string page=site+"/trade2/search/poe2/"+Uri.EscapeDataString("測試聯盟")+"/demo/live";
        var states=new List<string>();
        Action<string> report=value=>states.Add(value);
        int hits=0;
        using(var form=(Form)Activator.CreateInstance(market,Members,null,new object[]{dir,page,"測試箭袋",report,true},null)){
            form.Opacity=0;form.ShowInTaskbar=false;
            var browser=(WebView2)market.GetField("browser",Members).GetValue(form);
            browser.CoreWebView2InitializationCompleted+=(sender,e)=>{
                if(!e.IsSuccess)throw e.InitializationException;
                var core=browser.CoreWebView2;
                core.AddWebResourceRequestedFilter("*",CoreWebView2WebResourceContext.All);
                core.WebResourceRequested+=(s,r)=>{
                    string request=r.Request.Uri;
                    bool doc=request==page;
                    bool offer=request==site+"/api/trade2/fetch/example?query=demo";
                    if(offer)hits++;
                    var data=doc?"<!doctype html><title>Offline</title><script>fetch('/api/trade2/fetch/example?query=demo')</script>":"{}";
                    var content=doc?"text/html":"application/json";
                    r.Response=core.Environment.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(data)),
                        doc||offer?200:404,doc||offer?"OK":"Not Found","Content-Type: "+content+"\r\nCache-Control: no-store");
                };
            };
            market.GetMethod("UpdateSummary",Members).Invoke(form,new object[]{"預算內 2 位賣家 · 最低 5 神聖石"});
            form.Show();
            var timer=Stopwatch.StartNew();
            while(timer.Elapsed.TotalSeconds<25&&(!states.Contains("livePage")||!states.Contains("listings"))&&!states.Contains("error")){
                Application.DoEvents();Thread.Sleep(20);
            }
            var label=(Label)market.GetField("note",Members).GetValue(form);
            if(hits!=1||states.Count(s=>s=="listings")!=1||states.Contains("sound")||states.Contains("error")||
                !states.Contains("livePage")||!label.Text.Contains("最低 5 神聖石"))
                throw new Exception("離線追價窗收到 "+hits+" 次掛單請求，狀態 "+string.Join(",",states));
            var controls=form.Controls.OfType<Panel>().SelectMany(p=>p.Controls.OfType<FlowLayoutPanel>()).First();
            foreach(var button in controls.Controls.OfType<Button>())
                if(!controls.ClientRectangle.Contains(button.Bounds))throw new Exception("按鈕超出監看窗 "+button.Text);
            if(Environment.GetEnvironmentVariable("WATCH_PREVIEW")=="1"){
                var folder=Directory.CreateDirectory(Path.Combine(Path.GetFullPath(args[0]),"watch-preview"));
                var bar=form.Controls.OfType<Panel>().First();
                using(var png=new System.Drawing.Bitmap(bar.Width,bar.Height)){
                    bar.DrawToBitmap(png,bar.ClientRectangle);
                    png.Save(Path.Combine(folder.FullName,"monitor.png"),System.Drawing.Imaging.ImageFormat.Png);
                }
            }
            controls.Controls.OfType<Button>().First(b=>b.Text=="查看掛單").PerformClick();
            if(!states.Contains("view")||form.IsDisposed)throw new Exception("查看掛單不應關閉追價");
            Console.WriteLine("Windows WebView2 靜音追價、顯示預算內摘要與查看掛單通過，全部使用離線回應。");
            form.Close();
        }
    }
}
