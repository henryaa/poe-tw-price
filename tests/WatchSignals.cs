// 僅驗證市場訊號來源與記憶體代號，不開啟瀏覽器、不連線。
using System;
using System.IO;
using System.Reflection;
using System.Text;
class WatchSignals {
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
            Func<IDisposable,string,string> key=(instance,kind)=>(string)hash.Invoke(instance,new object[]{kind,"test"});
            Verify(key(a,"id:")==key(a,"id:")&&key(a,"id:")!=key(a,"seller:")&&key(a,"id:")!=key(b,"id:"),"同次查詢能比對，識別類別及不同執行個體互相隔離");
        }
    }
}
