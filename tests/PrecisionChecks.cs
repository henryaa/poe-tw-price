// 對候選版原生查價入口回放交易站 HTTP，不連外。
using System;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

class PrecisionChecks : HttpMessageHandler {
    int calls;
    int code;
    string payload;
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken ct){
        calls++;
        if(req.Method!=HttpMethod.Post||!req.RequestUri.AbsoluteUri.StartsWith("https://pathofexile.tw/api/trade2/search/"))
            throw new Exception("Unexpected request");
        var res=new HttpResponseMessage((HttpStatusCode)code){Content=new StringContent(payload,Encoding.UTF8,"application/json")};
        if(code==429)res.Headers.Add("Retry-After","48");
        return Task.FromResult(res);
    }
    static void Test(Type type,int status,string data,string expected){
        using(var instance=(IDisposable)Activator.CreateInstance(type)){
            var http=type.GetField("http",BindingFlags.Instance|BindingFlags.NonPublic);
            var stub=new PrecisionChecks{code=status,payload=data};
            ((HttpClient)http.GetValue(instance)).Dispose();
            http.SetValue(instance,new HttpClient(stub));
            const string body=@"{""query"":{""filters"":{""map_filters"":{""filters"":{""map_tier"":{""min"":15,""max"":15}}}}},""sort"":{""price"":""asc""}}";
            var task=(Task<object>)type.GetMethod("Price").Invoke(instance,new object[]{10,2,"測試聯盟","search",body,false,false});
            string detail;
            try{detail=new JavaScriptSerializer().Serialize(task.GetAwaiter().GetResult());}
            catch(Exception ex){detail=ex.Message;}
            if(!detail.Contains(expected)||stub.calls!=1)throw new Exception("Unexpected reply "+detail);
            if(status==429&&(int)type.GetMethod("RetryDelay").Invoke(instance,new object[]{"*"})<47)throw new Exception("No backoff");
            Console.WriteLine("PASS "+status+" "+expected);
        }
    }
    static void Main(string[] args){
        Console.OutputEncoding=Encoding.UTF8;
        var type=Assembly.LoadFrom(args[0]).GetType("XingHeng.Trade");
        Test(type,200,@"{""id"":""search123"",""total"":0,""result"":[]}","\"total\":0");
        Test(type,200,@"{""total"":0,""result"":[]}","解析失敗");
        Test(type,200,@"{""id"":""search123"",""total"":0,""result"":[""x""]}","解析失敗");
        Test(type,200,@"{""id"":""search123"",""total"":0,""error"":{},""result"":[]}","解析失敗");
        Test(type,200,"{","解析失敗");
        Test(type,400,"{}","HTTP 400");
        Test(type,429,"{}","HTTP 429");
    }
}
