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
    static void CheckJourney(Assembly program,string root){
        var window=program.GetType("XingHeng.PanelWindow");
        var reader=program.GetType("XingHeng.TrailReader");
        var serialize=new System.Web.Script.Serialization.JavaScriptSerializer();
        var flags=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
        var area="2026/12/15 20:53:19 015 145 [DEBUG Client 77] Generating level 33 area \"G3_2\" with seed 1234";
        var zone=serialize.Serialize(Call(reader,"Parse",area));
        Check(zone.Contains("G3_2")&&zone.Contains("20:53:19")&&!zone.Contains("1234"),"只傳區域和時間，不包含原始記錄");
        var lv=serialize.Serialize(Call(reader,"Parse","[INFO Client 11] : 測試員 (武僧) 目前等級： 51"));
        Check(lv.Contains("51")&&!lv.Contains("測試員")&&!lv.Contains("武僧"),"升級事件不傳角色資料");
        var chat="[INFO Client 77] : #玩家 "+area;
        Check(Call(reader,"Parse",chat)==null&&Call(reader,"Parse","[INFO Client 11] : 測試員 (武僧) is now level 101")==null&&
              Call(reader,"Parse",new string('a',800)+area)==null,"聊天、非法等級和過長行均略過");
        var path=Path.Combine(root,"Client.txt");
        File.WriteAllText(path,chat+"\n"+area+"\n",Encoding.UTF8);
        var events=new List<string>();
        Action<object> collect=o=>events.Add(serialize.Serialize(o));
        using(var watcher=(IDisposable)Activator.CreateInstance(reader,flags,null,new object[]{path,852,collect},null)){
            Action advance=()=>reader.GetMethod("Advance",flags).Invoke(watcher,null);
            advance();
            Check(events.Count==1&&events[0].Contains("\"initial\":true")&&events[0].Contains("G3_2")&&!events[0].Contains("玩家"),"首次連結僅提示最後記錄");
            File.AppendAllText(path,chat+"\n"+area.Replace("G3_2","G4_1_1"),Encoding.UTF8);
            advance();
            Check(events.Count==1,"分次寫入的區域行等到結尾才處理");
            File.AppendAllText(path,"\r\n",Encoding.UTF8);
            advance();advance();
            Check(events.Count==2&&events[1].Contains("G4_1_1")&&events[1].Contains("\"initial\":false"),"新的區域事件只送出一次");
            File.WriteAllText(path,area+"\n",Encoding.UTF8);
            advance();
            Check(events.Count==3&&events[2].Contains("\"reset\":true")&&events[2].Contains("\"initial\":true"),"記錄檔輪替不產生新分段");
        }
        foreach(string link in new[]{"https://poe2db.tw/tw/Flying_Spear","https://poe2db.tw/tw/Spears#ModifiersCalc","https://www.poe2wiki.net/wiki/Headhunter"})
            Check((bool)Call(window,"CanReadBook",link),"二代百科及詞綴庫網址");
        foreach(string link in new[]{"https://poe2db.tw/tw/..","https://www.poe2wiki.net/wiki/%2fredirect","https://poe2db.tw.example.org/tw/Item","https://poe2db.tw/tw/Item?url=abc"})
            Check(!(bool)Call(window,"CanReadBook",link),"略過不符合百科格式的網址");
        var screen=new Size(1366,768);
        var region=new Rectangle(410,150,600,420);
        Check((bool)Call(window,"Reusable",screen,screen,region)&&
              !(bool)Call(window,"Reusable",screen,new Size(900,600),region)&&
              !(bool)Call(window,"Reusable",screen,screen,new Rectangle(1350,730,100,40)),"只沿用同一解析度且完全在畫面內的範圍");
        var card=program.GetType("XingHeng.TrailCard");
        var display=new Rectangle(-1920,0,1920,1080);
        Check(new[]{"tl","tr","bl","br"}.All(side=>display.Contains((Rectangle)Call(card,"Place",display,side,1.8f)))&&
              ((Rectangle)Call(card,"Place",new Rectangle(0,0,190,104),"tr",1f)).IsEmpty,"左側副螢幕的旅程卡位置與極小視窗保護");
        var options=program.GetType("XingHeng.Options");
        var config=Call(options,"Read",new Map{{"reuseRegion",true},{"dbKey","Ctrl+Alt+X"},{"wikiKey","Ctrl+Alt+Delete"},{"split",""},{"next","Ctrl+Shift+Q"}});
        var keys=(string[])options.GetField("Keys").GetValue(config);
        Check((bool)options.GetField("ReuseRegion").GetValue(config)&&keys.Length==13&&keys[12]=="Ctrl+Shift+G"&&keys[4]=="Ctrl+Alt+X"&&keys[5]=="Ctrl+Alt+W"&&keys[8]==""&&keys[11]=="Ctrl+Shift+Q","二代快捷鍵與停用設定");
        var trade=program.GetType("XingHeng.Trade");
        using(var client=(IDisposable)Activator.CreateInstance(trade)){
            var extra=trade.GetProperty("ExtraWait",flags);
            extra.SetValue(client,5,null);
            trade.GetMethod("Cooldown",flags).Invoke(client,new object[]{"search",2});
            int delay=(int)trade.GetMethod("RetryDelay",flags).Invoke(client,new object[]{"search"});
            Check(delay>=4&&delay<=5&&(int)extra.GetValue(client,null)==3,"保留原查詢間隔，額外等待最多三秒");
            extra.SetValue(client,-30,null);
            Check((int)extra.GetValue(client,null)==0,"額外等待不可縮短交易站的間隔");
        }
        var mine="Merchant#0001";
        Check(Call(trade,"SellerLabel",mine,false,"")==null&&Call(trade,"SellerLabel",mine,false,"Merchant")==null,"隱藏賣家時不傳帳號，不能只比對部分名稱");
        var privateBadge=serialize.Serialize(Call(trade,"SellerLabel",mine,false,"merchant#0001"));
        Check(privateBadge.Contains("\"own\":true")&&!privateBadge.Contains("Merchant"),"不顯示帳號也能核對自己的掛單");
        Check(serialize.Serialize(Call(trade,"SellerLabel",mine,true,"")).Contains(mine)&&Call(trade,"SellerLabel","bad\nname",true,"")==null,"選擇顯示公開賣家時略過異常帳號");
        var labels=program.GetType("XingHeng.ScanLabels");
        var row=new Map{{"x",40},{"y",51},{"w",193},{"h",27}};
        var source=(Rectangle)Call(labels,"ReadRow",region,row);
        Check(source==new Rectangle(450,201,193,27),"標記依裁切區域還原螢幕位置");
        row["x"]=int.MaxValue;
        Check(((Rectangle)Call(labels,"ReadRow",region,row)).IsEmpty,"標記拒絕超出裁切範圍");
        var busy=new List<Rectangle>();
        Func<Rectangle,Rectangle> place=r=>(Rectangle)Call(labels,"Place",screen,r,new Size(150,32),busy);
        var box=place(source);busy.Add(box);
        var other=place(source);busy.Add(other);
        Check(box.Left>=source.Right&&other.Right<=source.Left&&place(source).IsEmpty&&!box.IntersectsWith(other),"標記優先放文字旁，左右都擁擠便略過");
        var edge=place(new Rectangle(1220,740,125,25));
        Check(new Rectangle(Point.Empty,screen).Contains(edge)&&edge.Right<1220,"靠近視窗右下角的標記切換方向");
    }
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
        var trade=program.GetType("XingHeng.Trade");
        var testJson=new System.Web.Script.Serialization.JavaScriptSerializer();
        foreach(int version in new[]{1,2}){
            var one=(string)Call(market,"SearchLink",version,"測試聯盟","Ab9-01_z");
            Check((bool)Call(market,"SearchPage",one)&&!(bool)Call(market,"Allowed",one)&&one.EndsWith("/Ab9-01_z"),"定位只開啟一般台服搜尋 PoE "+version);
            var body=(Map)testJson.DeserializeObject(@"{""query"":{""stats"":[],""filters"":{""trade_filters"":{""filters"":{""collapse"":{""option"":""true""}}}}}}");
            Call(trade,"Narrow",body,version,"範例帳號","divine",1.5m,"藍玉戒指",82);
            string narrowed=testJson.Serialize(body);
            Check(narrowed.Contains("範例帳號")&&narrowed.Contains("藍玉戒指")&&!narrowed.Contains("collapse")&&
                narrowed.Contains(version==1?"misc_filters":"type_filters")&&narrowed.Contains("\"min\":1.5")&&narrowed.Contains("\"max\":1.5"),"保留精確單價並依版本設定物等 PoE "+version);
        }
        Check((string)Call(market,"SearchLink",2,"範例","abc?x=3")==""&&(string)Call(market,"SearchLink",2,"範例","/login")=="","定位連結拒絕非搜尋識別碼");
        var sourceMods=(Map)testJson.DeserializeObject(@"{""rarity"":""Rare"",""explicitMods"":[{""description"":""+8 力量"",""hash"":""stat.explicit.stat_10"",""domain"":""explicit""},{""description"":""+12% 冰冷抗性"",""hash"":""stat.explicit.stat_15"",""domain"":""explicit""},{""description"":""+6 智慧"",""hash"":""stat.explicit.stat_10"",""domain"":""explicit""},{""description"":""等級 9"",""hash"":""../outside"",""domain"":""explicit""},{""description"":""+1"",""hash"":""explicit.stat_1"",""domain"":""crafted""}]}");
        var traits=(string[])Call(trade,"ListingAffixes",sourceMods);
        Check(traits.SequenceEqual(new[]{"explicit.stat_10","explicit.stat_15"}),"同價同底材採用原件可辨識的不同詞綴");
        var detailed=(Map)testJson.DeserializeObject(@"{""query"":{""stats"":[{""type"":""and"",""filters"":[{""id"":""explicit.stat_10"",""value"":{""min"":7}}]}]}}");
        Call(trade,"WithAffixes",detailed,traits);
        string ids=testJson.Serialize(detailed);
        Check(ids.Contains("\"min\":7")&&ids.Contains("explicit.stat_15")&&ids.IndexOf("explicit.stat_10")==ids.LastIndexOf("explicit.stat_10"),"精確定位保留原本上下限並避免重複條件");
        var listing=(Map)testJson.DeserializeObject(@"{""id"":""offer"",""item"":{""id"":""gear""},""listing"":{""account"":{""name"":""merchant""},""price"":{""currency"":""divine"",""amount"":1.5}}}");
        Func<string,string,string,string,decimal,bool> same=(o,g,a,c,p)=>(bool)Call(trade,"SameListing",listing,o,g,a,c,p);
        Check(same("offer","gear","merchant","divine",1.5m),"原裝備、原掛單和原價同時吻合");
        Check(!same("offer2","gear","merchant","divine",1.5m)&&!same("offer","gear2","merchant","divine",1.5m),"同價不同件或不同單拒絕開啟");
        Check(!same("offer","gear","merchant","divine",1.6m)&&!same("offer","gear","merchant","chaos",1.5m),"阻擋幣別或金額變更");
        Check(!same("offer","gear","merchant2","divine",1.5m),"阻擋賣家不符");
        listing.Remove("item");
        Check(!same("offer","gear","merchant","divine",1.5m),"下架時不以其他物品替代");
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
        CheckJourney(program,root);
        Console.WriteLine("PASS");
    }
}
