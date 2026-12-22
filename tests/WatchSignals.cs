// 僅驗證市場訊號來源與記憶體代號，不開啟瀏覽器、不連線。
using System;
using System.IO;
using System.Reflection;
using System.Text;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map=System.Collections.Generic.Dictionary<string,object>;
class WatchSignals {
    class MarketFixture:HttpMessageHandler {
        public int Count;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken cancel){
            Count++;
            var json=new JavaScriptSerializer();
            var path=request.RequestUri.AbsolutePath;
            object response;
            if(request.Method==HttpMethod.Post&&path.StartsWith("/api/trade2/search/")){
                var body=(Map)json.DeserializeObject(request.Content.ReadAsStringAsync().Result);
                var q=(Map)body["query"];
                if((string)q["name"]!="卡迪羅的詭計"||(string)q["type"]!="灌注箭袋")throw new Exception("傳奇條件錯誤");
                response=new {id="query001",total=1,result=new[]{"listing001"}};
            }else if(request.Method==HttpMethod.Get&&path=="/api/trade2/fetch/listing001"){
                response=new {result=new[]{new {id="listing001",listing=new {
                    price=new{amount=7,currency="divine"},account=new{name="SampleSeller"}},
                    item=new {id="quiver001",name="卡迪羅的詭計",baseType="灌注箭袋",typeLine="灌注箭袋",rarity="Unique"}}}};
            }else throw new Exception("測試未預期的路徑");
            return Task.FromResult(new HttpResponseMessage{Content=new StringContent(json.Serialize(response),Encoding.UTF8,"application/json")});
        }
    }
    static void CheckQuote(Type trade,IDisposable instance){
        var flags=BindingFlags.Instance|BindingFlags.NonPublic;
        var field=trade.GetField("http",flags);
        var handler=new MarketFixture();
        ((HttpClient)field.GetValue(instance)).Dispose();
        field.SetValue(instance,new HttpClient(handler));
        var json=new JavaScriptSerializer();
        var body=json.Serialize(new {query=new {name="卡迪羅的詭計",type="灌注箭袋"},sort=new {price="asc"}});
        var task=(Task<object>)trade.GetMethod("Price").Invoke(instance,new object[]{-1000002,2,"測試聯盟","search",body,false});
        string serialized=json.Serialize(task.GetAwaiter().GetResult());
        var result=(Map)json.DeserializeObject(serialized);
        var row=(Map)((object[])result["rows"])[0];
        var ids=(object[])result["watchIds"];
        Verify(handler.Count==2&&ids.Length==1&&(string)ids[0]==(string)row["watchId"]&&
            (string)row["watchItem"]!=""&&(string)row["watchSeller"]!=""&&((string)row["locate"]).Length==32&&
            ((string)result["live"]).EndsWith("/query001/live"),"同一條件產生現有掛單、定位及即時搜尋連結");
        Verify(!serialized.Contains("SampleSeller")&&!serialized.Contains("listing001")&&!serialized.Contains("quiver001"),
            "主畫面僅收到暫時代號，未傳送帳號與原始物品識別碼");
    }
    static void Verify(bool ok,string message){
        if(!ok)throw new Exception(message);
        Console.WriteLine(message);
    }
    static object Call(Type t,string method,params object[] values){
        return t.GetMethod(method,BindingFlags.Static|BindingFlags.NonPublic).Invoke(null,values);
    }
    static void Main(string[] args){
        Console.OutputEncoding=Encoding.UTF8;
        var app=Assembly.LoadFrom(Path.GetFullPath(args[0]));
        var market=app.GetType("XingHeng.LiveMarket");
        foreach(int game in new []{1,2}){
            var url=(string)Call(market,"LiveLink",game,"測試聯盟","query001");
            var fetch="https://pathofexile.tw/api/"+(game==1?"trade":"trade2")+"/fetch/abc?query=query001";
            Func<string,string,int,bool> match=(source,path,status)=>(bool)Call(market,"ListingUpdate",source,url,path,status);
            Verify(match(url,fetch,200),"同一追價頁的掛單完成訊號");
            Verify(!match(url,fetch,429)&&!match(url,fetch,403),"限流及拒絕回應不重查");
            Verify(!match(url.Replace("/live",""),fetch,200)&&!match(url.Replace("query001","other"),fetch,200),"一般頁與其他搜尋不觸發");
            Verify(!match(url,fetch.Replace("pathofexile.tw","example.org"),200)&&!match(url,"https://pathofexile.tw/login",200),"忽略站外與登入頁");
            Verify(!match(url,fetch.Replace("/fetch/","/search/"),200),"重查不會觸發下一次同步");
        }
        var trade=app.GetType("XingHeng.Trade");
        var hash=trade.GetMethod("WatchKey",BindingFlags.Instance|BindingFlags.NonPublic);
        using(var a=(IDisposable)Activator.CreateInstance(trade))
        using(var b=(IDisposable)Activator.CreateInstance(trade)){
            CheckQuote(trade,a);
            Func<IDisposable,string,string> key=(instance,kind)=>(string)hash.Invoke(instance,new object[]{kind,"test"});
            Verify(key(a,"id:")==key(a,"id:")&&key(a,"id:")!=key(a,"seller:")&&key(a,"id:")!=key(b,"id:"),"同次查詢能比對，識別類別及不同執行個體互相隔離");
        }
    }
}
