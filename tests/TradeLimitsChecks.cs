// 離線執行 TradeLimitsChecks.exe <候選程式>。只寫入測試程式旁的新建隔離目錄。
// 所有進入查價方法的案例都先換成記憶體 HttpMessageHandler，不連線、不啟動視窗。
using System;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map=System.Collections.Generic.Dictionary<string,object>;

class TradeLimitsChecks {
    const BindingFlags Flags=BindingFlags.Instance|BindingFlags.Public|BindingFlags.NonPublic;
    static Type trade;
    static string folder;
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
    static long Now(){return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();}
    static void Require(bool ok,string why){if(!ok)throw new Exception(why);}
    static object Call(object obj,string name,params object[] args){
        return trade.GetMethod(name,Flags).Invoke(obj,args);
    }
    static IDisposable New(){return (IDisposable)Activator.CreateInstance(trade);}
    static long Field(object t,string field){
        object state=Call(t,"LimitState");
        return (long)state.GetType().GetProperty(field).GetValue(state,null);
    }
    static int Delay(object t,string name){return (int)Call(t,"RetryDelay",name);}
    static void Window(object t,string key,string caps,string state){
        using(var res=new HttpResponseMessage(HttpStatusCode.OK)){
            res.Headers.Add("X-Rate-Limit-Rules","Ip, Account");
            res.Headers.Add("X-Rate-Limit-Ip",caps);
            res.Headers.Add("X-Rate-Limit-Ip-State",state);
            res.Headers.Add("X-Rate-Limit-Account","10:15:60");
            res.Headers.Add("X-Rate-Limit-Account-State","2:15:0");
            Call(t,"Limits",key,res);
        }
    }
    sealed class Offline:HttpMessageHandler {
        public int Code,Calls,Retry;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken token){
            Calls++;
            var res=new HttpResponseMessage((HttpStatusCode)Code){Content=new StringContent("{}")};
            if(Code==429&&Retry==73){
                res.Headers.Add("X-Rate-Limit-Rules","Ip");
                res.Headers.Add("X-Rate-Limit-Ip","20:180:300");
                res.Headers.Add("X-Rate-Limit-Ip-State","20:180:0");
            }
            if(Retry>0)res.Headers.RetryAfter=new RetryConditionHeaderValue(TimeSpan.FromSeconds(Retry));
            return Task.FromResult(res);
        }
    }
    static Exception Send(object t){
        try{
            var task=(Task)Call(t,"Price",1,2,"測試聯盟","search","{\"query\":{}}",false,true);
            task.GetAwaiter().GetResult();
        }catch(Exception e){return e;}
        throw new Exception("應收到拒絕或限速");
    }
    static void Status(int status,int retry){
        using(var t=New()){
            var stub=new Offline{Code=status,Retry=retry};
            var http=trade.GetField("http",Flags);
            ((HttpClient)http.GetValue(t)).Dispose();
            http.SetValue(t,new HttpClient(stub));
            var first=Send(t);
            var second=Send(t);
            Require(stub.Calls==1,"冷卻應阻止第二次連線");
            if(status==401||status==403){
                Require(first is InvalidOperationException&&second is InvalidOperationException&&
                    first.Message.Contains(status.ToString()),"驗證問題不可傳回可重試指示");
            }else{
                Require(first.GetType().Name=="TradeWait"&&second.GetType().Name=="TradeWait","限速例外");
                int seconds=(int)first.GetType().GetField("Seconds",Flags).GetValue(first);
                Require(seconds>=(retry==0?59:retry)&&Delay(t,"exchange")>=seconds-1,"全域等待秒數");
                if(retry==73)Require(seconds<=74&&Delay(t,"search")>=179&&Delay(t,"exchange")<=74,"端點期限不得放大全域等待");
            }
            Console.WriteLine("PASS HTTP "+status+" Retry-After "+retry+" one simulated response");
        }
    }
    static void Run(){
        long end;
        int notices=0;
        Action<object> notify=state=>{
            var s=Json.Deserialize<Map>(Json.Serialize(state));
            Require((string)s["type"]=="tradeLimit"&&s.Count==5,"通知格式");
            foreach(string key in new[]{"globalUntil","searchUntil","exchangeUntil","backgroundUntil"})
                Require(Convert.ToInt64(s[key])>=0,"Unix ms");
            notices++;
        };
        using(var t=New()){
            Call(t,"TrackLimits",folder,true,notify);
            Require(Field(t,"globalUntil")==0&&Field(t,"backgroundUntil")==0,"乾淨起點");
            Window(t,"search","10:30:60,50:300:600","5:300:0,2:30:0");
            long light=Field(t,"backgroundUntil");
            Require(light>Now()&&light<Now()+15000,"低使用量短等待");
            Window(t,"search","10:30:60,50:300:600","40:300:0,3:30:0");
            Require(Field(t,"backgroundUntil")>Now()+299000&&Delay(t,"search")==0,"保留手動餘量");
            Window(t,"fetch","6:20:30,invalid","6:20:0,ignored");
            Require(Delay(t,"search")>=20&&Delay(t,"exchange")==0,"取件影響搜尋而非交換");
            Window(t,"exchange","8:15:20","1:15:47");
            Require(Delay(t,"exchange")>=47&&Delay(t,"search")<=21,"端點懲罰");
            using(var res=new HttpResponseMessage((HttpStatusCode)429)){
                res.Headers.RetryAfter=new RetryConditionHeaderValue(DateTimeOffset.UtcNow.AddSeconds(38));
                Call(t,"Limits","search",res);
            }
            end=Field(t,"globalUntil");
            Require(end>Now()+36000&&Field(t,"searchUntil")==end&&Field(t,"exchangeUntil")>end,"全域與端點取較晚時間");
            Call(t,"Cooldown","*",2);
            Require(Field(t,"globalUntil")==end&&notices==5,"短期限不得覆蓋長期限");
        }
        Console.WriteLine("PASS window order, account/IP, reserve, fetch, exchange, absolute date and notifications");
        string saved=Path.Combine(folder,"trade-limits.preview.json");
        var data=Json.Deserialize<Map>(File.ReadAllText(saved));
        Require(data.Count==4&&data.ContainsKey("*")&&data.ContainsKey("background")&&data.ContainsKey("exchange")&&data.ContainsKey("fetch"),"僅限時間與端點");
        using(var t=New()){
            Call(t,"TrackLimits",folder,true,notify);
            Require(Field(t,"globalUntil")==end&&Delay(t,"search")>0&&Delay(t,"exchange")>=40&&Field(t,"backgroundUntil")>end,"重開還原");
        }
        using(var t=New()){
            Call(t,"TrackLimits",folder,false,notify);
            Require(Delay(t,"search")==0,"不得跨 profile");
        }
        File.WriteAllText(saved,"{\"*\":1,\"search\":\"bad\",\"unknown\":true}");
        using(var t=New()){
            Call(t,"TrackLimits",folder,true,notify);
            Require(Delay(t,"search")==0,"忽略失效欄位");
        }
        File.WriteAllText(saved,"invalid");
        using(var t=New()){
            Call(t,"TrackLimits",folder,true,notify);
            Require(Delay(t,"search")==0,"忽略毀損檔");
        }
        Console.WriteLine("PASS persistence, privacy, isolated profile and malformed file");
        Status(429,0);Status(429,73);Status(401,0);Status(403,71);
    }
    static int Main(string[] args){
        try{
            trade=Assembly.LoadFrom(Path.GetFullPath(args[0])).GetType("XingHeng.Trade",true);
            folder=Directory.CreateDirectory(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"limits-"+Guid.NewGuid().ToString("N"))).FullName;
            Run();return 0;
        }catch(Exception e){Console.Error.WriteLine(e);return 1;}
    }
}
