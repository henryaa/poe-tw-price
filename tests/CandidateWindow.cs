// 由測試包內的 WebView2 接收局部指標事件。隔離資料夾、停用系統匣和全域熱鍵，不移動桌面滑鼠。
using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

class CandidateWindow {
    const BindingFlags Instance=BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Instance;
    const BindingFlags Static=BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Static;
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
    static Form app,popup;
    static WebView2 view;
    static string dir;
    static Task<string> Eval(string script){return view.ExecuteScriptAsync(script);}
    static object Invoke(object target,string name,params object[] args){
        return target.GetType().GetMethod(name,Instance).Invoke(target,args);
    }
    static void Check(bool ok,string name){
        if(!ok)throw new Exception(name);
        Console.WriteLine("通過 "+name);
    }
    static async Task Wait(string condition,string title){
        for(int i=0;i<720;i++){
            if(view.CoreWebView2!=null&&await Eval("!!("+condition+")")=="true")return;
            await Task.Delay(80);
        }
        throw new Exception("逾時 "+title+await Eval("document.querySelector('#error')?.innerText"));
    }

    static async Task Snapshot(string key){
        await Task.Delay(450);
        using(var file=File.Create(Path.Combine(Environment.GetEnvironmentVariable("CL_PROOF"),key+".png"))){
            await view.CoreWebView2.CapturePreviewAsync(Microsoft.Web.WebView2.Core.CoreWebView2CapturePreviewImageFormat.Png,file);
        }
    }
    static async Task Run(){
        await Wait("document.querySelector('#input:enabled')&&document.querySelector('#league').value","載入");
        await Eval("window.q=s=>document.querySelector(s);window.pages=[];window.chrome.webview.addEventListener('message',e=>{let d=e.data;if(d.type==='result')pages.push({total:d.total,sample:d.sample,error:d.error,retry:d.retry})})");
        await Task.Delay(2100);
        var done=false;
        view.CoreWebView2.WebMessageReceived+=(sender,e)=>{
            var data=Json.Deserialize<System.Collections.Generic.Dictionary<string,object>>(e.TryGetWebMessageAsString());
            if((string)data["action"]=="price"){
                Console.WriteLine("{0:O} {1} {2}",DateTimeOffset.Now,data["league"],data["body"]);
                done=true;
            }
        };
        string mode=Environment.GetEnvironmentVariable("CL_CASE")??"stone";
        if(mode=="net"){
            await Eval("q('#navToggle').click();q('#prefs').click()");
            await Wait("q('#preferences').open","設定");
            await Eval("q('#networkCheck summary').click();q('#networkRun').click()");
            await Wait("q('#networkReport p')&&q('#networkStop').hidden","網路診斷");
            await Eval("q('#networkCheck').scrollIntoView({block:'center'})");
            Console.WriteLine(await Eval("q('#networkReport').innerText"));
            await Snapshot("network");
            Check(await Eval("q('#networkReport').innerText.includes('HTTP')&&q('#networkRun').disabled")=="true","診斷及冷卻");
            return;
        }
        if(mode=="book"){
            await Eval("q('#navToggle').click();q('#openCodex').click()");
            await Wait("q('.cxBar')","圖鑑");
            await Snapshot("book");
            return;
        }
        var stone=mode=="stone";
        string line=stone?"物品種類: 換界石\n稀有度: 稀有\n星隕\n換界石（階級 15）\n--------\n物品稀有度: +28% (augmented)\n怪群大小: +15%\n怪物稀有度: +18%\n怪物效能: +13%\n換界石掉落機率: +95%":
        "物品種類: 碑牌\n稀有度: 普通\n神廟碑牌\n--------\n物品等級: 80\n--------\n在地圖內加入瓦爾烽塔\n剩餘10次使用次數 (implicit)";
        if(stone){
            Invoke(app,"ShowPanel",null,false);
            await Wait("q('.overlay')","浮窗");
        }
        // 在隔離視窗輸入等同 Ctrl+D 已完成物品複製後的訊息，不向任何程式模擬熱鍵。
        Invoke(app,"Reply",new {type="item",game=2,text=line});
        await Wait("q('#precisionBox')||!q('#error').hidden","物品辨識");
        Console.WriteLine(await Eval("[q('#name').innerText,q('#precisionBox')?.innerText,q('#error').innerText]"));
        await Wait("!q('#price').disabled&&(q('.precisionLine')||/暫時無法|沒有符合|沒有可比較/.test(q('#output').innerText)||!q('#error').hidden)","實際查詢");
        await Task.Delay(650);
        Console.WriteLine(await Eval("[window.pages,q('#precisionBox')?.innerText,...Array.from(document.querySelectorAll('.precisionLine'),e=>[e.innerText,e.closest('.row').querySelector('b').innerText]),q('#error').innerText,q('.precisionLine')?'':q('#output').innerText.slice(0,150)]"));
        // 僅保留匿名結果。
        await Eval("document.querySelectorAll('[id^=offerSeller],.sellerBadge').forEach(el=>el.style.visibility='hidden')");
        await Snapshot(mode);
        Check(done,"原生即查入口");
        Check(await Eval("!!q('.precisionLine')||q('#output').innerText.includes('沒有符合')")=="true","交易站回應");
        if(stone){
            await Eval("q('#returnMain').click()");
            await Wait("!q('.overlay')","接回主窗");
            Check(await Eval("!!q('#precisionBox')")=="true","主窗接回比對條件");
        }
    }
    [STAThread] static void Main(string[] args){
        dir=Path.GetFullPath(args[0]);
        Console.OutputEncoding=System.Text.Encoding.UTF8;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var program=Assembly.LoadFrom(Path.Combine(dir,"XingHeng.exe"));
        var t=program.GetType("XingHeng.PanelWindow");
        app=(Form)Activator.CreateInstance(t,Instance,null,new object[]{Path.Combine(dir,"candidate-test"),true},null);
        app.Opacity=0;app.ShowInTaskbar=false;
        view=(WebView2)t.GetField("web",Instance).GetValue(app);
        popup=(Form)t.GetField("floating",Instance).GetValue(app);
        app.Shown+=async delegate{
            try{await Run();Console.WriteLine("PASS");}
            catch(Exception ex){Console.WriteLine(ex);Environment.ExitCode=1;}
            app.Close();
        };
        Application.Run(app);
    }
}
