// 驗證已框選後的原生編碼與圖示比對。參數為測試目錄，含 u03-stash.png 及 u01-video.png。
// 不註冊快捷鍵，不碰使用者的遊戲視窗、檔案或剪貼簿。
using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
class UniqueResultChecks {
    const BindingFlags Flags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
    static Form main,overlay;
    static string samples;
    static WebView2 web;
    static object Invoke(string name,params object[] values){
        return main.GetType().GetMethod(name,Flags).Invoke(main,values);
    }
    static async Task Wait(string expr){
        for(int i=0;i<250;i++){
            if(web.CoreWebView2!=null&&await web.ExecuteScriptAsync("!!("+expr+")")=="true")return;
            await Task.Delay(60);
        }
        throw new Exception(expr+" "+await web.ExecuteScriptAsync("document.querySelector('#uniqueLens')?.innerText.slice(0,220)"));
    }
    static async Task Run(){
        await Wait("document.querySelector('#uniqueScan:not([hidden])') && document.querySelector('#input:enabled')");
        await web.ExecuteScriptAsync("window.q=s=>document.querySelector(s)");
        for(int run=1;run<=3;run++){
            bool popup=run!=3;
            // 模擬主窗已最小化、框選結束後遊戲未取得前景，測試浮窗不取得系統焦點。
            if(popup){
                main.WindowState=FormWindowState.Minimized;
                Invoke("ShowPanel",null,true);
                if(!overlay.Visible||web.Parent!=overlay)throw new Exception("沒有掛載浮窗");
            }else main.WindowState=FormWindowState.Normal;
            main.GetType().GetField("uniqueSequence",Flags).SetValue(main,run);
            var bitmap=run==2?new Bitmap(96,96):new Bitmap(Path.Combine(samples,run==1?"u03-stash.png":"u01-video.png"));
            Invoke("ShowUniqueSelection",null,run,bitmap.Width,bitmap.Height);
            await Wait("q('#uniqueLens').open && q('#uniqueStatus').dataset.kind==='reading' && q('#uniqueStatus').offsetHeight>0");
            Console.WriteLine("PASS "+run+" "+await web.ExecuteScriptAsync("q('#uniqueStatus').innerText"));
            await (Task)Invoke("ReadUniqueSelection",bitmap,run);
            await Wait("q('#uniqueStatus').dataset.kind!=='reading'");
            Console.WriteLine(await web.ExecuteScriptAsync("q('#uniqueStatus').dataset.kind+' '+q('#uniqueCanvas').width+'×'+q('#uniqueCanvas').height"));
            var png=(await web.ExecuteScriptAsync("q('#uniqueCanvas').toDataURL().split(',')[1]")).Trim('"');
            File.WriteAllBytes(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"sample-"+run+".png"),Convert.FromBase64String(png));
            await Wait(run==2?"q('#uniqueStatus').dataset.kind==='none' && !q('.uniqueMatch')":
             "q('.uniqueMatch strong')?.innerText.includes('"+(run==1?"時空之物":"魔血")+"')");
            await Wait("q('#uniqueLens').open && !q('#uniqueText') && q('#uniqueCanvas').offsetHeight>0 && q('#uniqueStatus').offsetHeight>0");
            Console.WriteLine("PASS "+run+" "+await web.ExecuteScriptAsync("q('#uniqueStatus').innerText+' '+(q('.uniqueMatch strong')?.innerText||'')"));
            await web.ExecuteScriptAsync("q('#uniqueLens .link').click()");
            if(popup)Invoke("HideFloating",false);
            await Wait("!q('#uniqueLens').open && !document.body.classList.contains('overlay')");
        }
    }
    [STAThread] static void Main(string[] args){
        samples=Path.GetFullPath(args[0]);
        Console.OutputEncoding=System.Text.Encoding.UTF8;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        string root=AppDomain.CurrentDomain.BaseDirectory;
        var t=Assembly.LoadFrom(Path.Combine(root,"XingHeng.exe")).GetType("XingHeng.PanelWindow");
        main=(Form)Activator.CreateInstance(t,Flags,null,new object[]{Path.Combine(root,"icon-profile"),true},null);
        main.Opacity=0;main.ShowInTaskbar=false;
        web=(WebView2)t.GetField("web",Flags).GetValue(main);
        overlay=(Form)t.GetField("floating",Flags).GetValue(main);
        main.Shown+=async delegate{
            try{await Run();}catch(Exception ex){Console.WriteLine(ex);Environment.ExitCode=1;}
            main.Close();
        };
        Application.Run(main);
    }
}
