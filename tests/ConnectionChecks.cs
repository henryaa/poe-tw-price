using System;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.IO;

class ConnectionChecks {
    const BindingFlags All=BindingFlags.Public|BindingFlags.NonPublic|BindingFlags.Instance|BindingFlags.Static;
    static void Require(bool ok,string title){if(!ok)throw new Exception(title);Console.WriteLine("PASS "+title);}
    sealed class ProxyFixture:IWebProxy {
        public ICredentials Credentials{get;set;}
        public bool IsBypassed(Uri destination){return false;}
        public Uri GetProxy(Uri destination){return new Uri("https://example.invalid/private");}
    }
    static void Main(string[] args){
        var app=Assembly.LoadFrom(Path.GetFullPath(args[0]));
        var probe=app.GetType("XingHeng.ConnectionProbe");
        var result=app.GetType("XingHeng.ConnectionReport");
        var trade=app.GetType("XingHeng.Trade");
        var endpoint=probe.GetMethod("Endpoint",All);
        foreach(int g in new[]{1,2})foreach(bool intl in new[]{true,false}){
            var uri=(Uri)endpoint.Invoke(null,new object[]{intl,g});
            Require(uri.Scheme=="https"&&uri.PathAndQuery=="/"&&uri.Host==(intl?(g==2?"pathofexile2.com":"www.pathofexile.com"):"pathofexile.tw"),"official host "+uri.Host);
        }
        using(var res=new HttpResponseMessage((HttpStatusCode)429)){
            Func<int> backoff=()=>(int)probe.GetMethod("Backoff",All).Invoke(null,new object[]{res});
            Require(backoff()>=60,"429 default delay");
            res.Headers.RetryAfter=new RetryConditionHeaderValue(TimeSpan.FromSeconds(88));
            Require(backoff()>=88,"Retry-After seconds");
            res.Headers.RetryAfter=new RetryConditionHeaderValue(DateTimeOffset.UtcNow.AddMinutes(2));
            Require(backoff()>=118,"Retry-After absolute time");
        }
        using(var stop=new CancellationTokenSource()){
            var finish=new TaskCompletionSource<bool>();
            var pending=(Task)probe.GetMethod("Await",All).MakeGenericMethod(typeof(bool)).Invoke(null,new object[]{finish.Task,stop.Token});
            stop.Cancel();
            try{pending.GetAwaiter().GetResult();}catch(OperationCanceledException){}
            Require(pending.IsCanceled,"cancel blocked resolver");
            finish.SetResult(false);
        }
        using(var t=(IDisposable)Activator.CreateInstance(trade)){
            var r=Activator.CreateInstance(result);
            trade.GetMethod("Cooldown",All).Invoke(t,new object[]{"*",45});
            ((Task)trade.GetMethod("TestRoute",All).Invoke(t,new object[]{false,2,r,CancellationToken.None})).GetAwaiter().GetResult();
            Require((string)result.GetField("status").GetValue(r)=="wait"&&(int)result.GetField("retry").GetValue(r)>40,"trade backoff suppresses diagnostic");
        }
        var save=WebRequest.DefaultWebProxy;
        try{
            WebRequest.DefaultWebProxy=new ProxyFixture();
            var r=Activator.CreateInstance(result);
            ((Task)probe.GetMethod("Inspect",All).Invoke(null,new object[]{new Uri("https://pathofexile.tw/"),r,CancellationToken.None})).GetAwaiter().GetResult();
            var json=new JavaScriptSerializer().Serialize(r);
            Require((string)result.GetField("route").GetValue(r)=="proxy"&&(int)result.GetField("v4").GetValue(r)==-1&&!json.Contains("private")&&!json.Contains("invalid"),"proxy path, no local DNS or proxy address returned");
        }finally{WebRequest.DefaultWebProxy=save;}
    }
}
