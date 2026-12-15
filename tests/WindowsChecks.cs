using System;
using System.Text;
using System.Drawing;
using System.Reflection;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Collections.Generic;
using System.Windows.Forms;
using Map=System.Collections.Generic.Dictionary<string,object>;

class WindowsChecks {
    const BindingFlags Static=BindingFlags.Static|BindingFlags.Public|BindingFlags.NonPublic;
    static void Check(bool pass,string title) {
        if(!pass)throw new Exception("驗證失敗　"+title);
        Console.WriteLine("通過　"+title);
    }
    static string Hash(string path){
        using(var s=File.OpenRead(path))using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(s));
    }
    static object Call(Type t,string method,params object[] args){return t.GetMethod(method,Static).Invoke(null,args);}
    [STAThread]static void Main(string[] args) {
        Console.OutputEncoding=Encoding.UTF8;
        var build=Path.GetFullPath(args[0]);
        var root=Path.Combine(build,"check-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(root);
        var setup=Assembly.LoadFrom(Path.Combine(build,"XingHeng-Setup-x64.exe"));
        var package=setup.GetType("XingHengSetup.Package");
        var exe=(string)Call(package,"Install",root);
        var installed=Path.GetDirectoryName(exe);
        var files=Directory.GetFiles(installed,"*",SearchOption.AllDirectories);
        Check(files.Length>=15&&files.All(f=>Hash(f)==Hash(Path.Combine(build,"XingHeng",f.Substring(installed.Length+1)))),"安裝檔完整，與免安裝版一致");
        bool refused=false;
        try{Call(package,"Install",root);}
        catch(TargetInvocationException e){refused=e.InnerException is IOException;}
        Check(refused,"保留已存在的同版目錄");
        var link=Path.Combine(root,"星衡測試.lnk");
        Call(package,"Link",link,exe);
        Check(File.Exists(link)&&new FileInfo(link).Length>0,"隔離目錄內的捷徑");
        var program=Assembly.LoadFrom(exe);
        var window=program.GetType("XingHeng.PanelWindow");
        foreach(string linkUrl in new []{"https://pathofexile.tw/trade2/search/poe2/%E6%A8%99?q=%7B%7D","https://github.com/henryaa/poe-tw-price/releases/latest"})
            Check((bool)Call(window,"CanOpen",linkUrl),"允許官方與版本頁");
        foreach(string other in new []{"file:///wrong","https://example.org/trade/search/x?q=1","https://pathofexile.tw/other"})
            Check(!(bool)Call(window,"CanOpen",other),"拒絕無關連結");
        var profiles=program.GetType("XingHeng.Profiles");
        Check((string)Call(profiles,"Name"," 驗算_01 ")=="驗算_01","編年史只接受公開角色名");
        bool wrongName=false;
        try{Call(profiles,"Name","https://example.org/");}catch(TargetInvocationException){wrongName=true;}
        Check(wrongName,"不接受自訂角色伺服器");
        var source="<h5 class=\"card-title\">測試</h5><small class=\"text-body-secondary\">2026-01-01 12:30:00</small><input id=\"pobCode\" value=\"eNpAAAAAAA1234567890\" />";
        var read=Call(profiles,"ReadPage",source,"測試",31);
        var payload=new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(read);
        Check(payload.Contains("2026-01-01 12:30:00")&&payload.Contains("eNpAAAAAAA1234567890"),"保留來源時間和匯出碼");
        bool mismatch=false;
        try{Call(profiles,"ReadPage",source,"其他角色",32);}catch(TargetInvocationException){mismatch=true;}
        Check(mismatch,"同一查詢拒絕不同角色的資料");
        var engine=program.GetType("XingHeng.PoB");
        bool wrongData=false;
        try{Call(engine,"Validate","<PathOfBuilding2><Unknown/></PathOfBuilding2>");}catch(TargetInvocationException){wrongData=true;}
        Check(wrongData,"驗算器拒絕未知資料區段");
        Check(program.GetManifestResourceNames().Count(n=>n.StartsWith("pob.")&&n.EndsWith(".lua"))==3,"內建引擎整合程式");
        var market=program.GetType("XingHeng.LiveMarket");
        var targetUrl=(string)Call(market,"LiveLink",2,"測試聯盟","Ab9-01_z");
        Check((bool)Call(window,"CanOpen",targetUrl)&&(bool)Call(market,"SearchPage",targetUrl),"允許官方即時查價連結");
        Check((bool)Call(market,"SearchPage",targetUrl.Replace("/live","")),"保留交易站切換頁面後的通知");
        Check(!(bool)Call(market,"Allowed","https://example.org/trade/search/league/abc/live"),"拒絕外部即時搜尋網域");
        Check(!(bool)Call(market,"SearchPage","https://pathofexile.tw/login"),"登入頁不視為搜尋結果");
        var game=program.GetType("XingHeng.GameTarget");
        Check((int)Call(game,"Detect","PathOfExile_x64Steam","Path of Exile")==1&&
              (int)Call(game,"Detect","PathOfExile","Path of Exile 2")==2&&
              (int)Call(game,"Detect","PathOfExile2.exe".Replace(".exe",""),"流亡黯道 2")==2&&
              (int)Call(game,"Detect","chrome","Path of Exile 2")<0,"遊戲視窗判斷");
        var overlay=program.GetType("XingHeng.Overlay");
        foreach(var area in new[]{new Rectangle(-1920,0,1920,1080),new Rectangle(0,0,800,600),new Rectangle(0,-1440,2560,1440)}){
            foreach(var point in new[]{area.Location,new Point(area.Right-1,area.Bottom-1),new Point(area.Left+15,area.Bottom-20)})
                Check(area.Contains((Rectangle)Call(overlay,"Place",point,area,1.25f)),"跨螢幕浮窗邊界");
        }
        var input=new Map{{"name","測試"},{"note","不得保留"},{"explicitMods",new object[]{"+30 最大生命",new Map{{"description","增加20%移動速度"},{"domain","fractured"},{"mods",new object[]{new Map{{"tier","S2"}}}}}}}};
        var detail=Call(program.GetType("XingHeng.Trade"),"Details",input);
        var text=new System.Web.Script.Serialization.JavaScriptSerializer().Serialize(detail);
        Check(text.Contains("破裂")&&text.Contains("S2")&&text.Contains("移動速度")&&text.Contains("最大生命")&&!text.Contains("不得保留"),"新舊格式掛單與隱私欄位");
        Console.WriteLine("PASS");
    }
}
