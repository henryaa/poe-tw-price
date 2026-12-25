using System;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;

namespace XingHeng {
    // 僅回報模式及統計值。PAC 網址、代理位置、DNS 答案與回應內容不離開此類別。
    sealed class ConnectionReport {
        public string host,route="unknown",status="pending";
        public bool? autoDetect,pac,manual;
        public int v4=-1,v6=-1,dns=-1,elapsed=-1,code,retry;
    }
    static class ConnectionProbe {
        [StructLayout(LayoutKind.Sequential)]
        struct WindowsProxy {public int detect;public IntPtr script,server,skip;}
        [DllImport("winhttp.dll",SetLastError=true)]
        static extern bool WinHttpGetIEProxyConfigForCurrentUser(out WindowsProxy cfg);
        [DllImport("kernel32.dll")]
        static extern IntPtr GlobalFree(IntPtr memory);
        internal static Uri Endpoint(bool intl,int game){
            return new Uri(intl?(game==2?"https://pathofexile2.com/":"https://www.pathofexile.com/"):"https://pathofexile.tw/");
        }
        static void Settings(ConnectionReport result){
            WindowsProxy w;
            if(!WinHttpGetIEProxyConfigForCurrentUser(out w))return;
            try {
                result.autoDetect=w.detect!=0;
                result.pac=w.script!=IntPtr.Zero;
                result.manual=w.server!=IntPtr.Zero;
            }finally{
                foreach(var p in new[]{w.script,w.server,w.skip})if(p!=IntPtr.Zero)GlobalFree(p);
            }
        }
        // .NET Framework 的網域解析、系統代理判定都可能同步阻塞。取消只結束等待，
        // 背景工作只做解析，不會在取消後自行發出 HTTP 請求。
        internal static async Task<T> Await<T>(Task<T> work,CancellationToken token){
            var cancel=new TaskCompletionSource<bool>();
            using(token.Register(()=>cancel.TrySetResult(true))){
                if(await Task.WhenAny(work,cancel.Task)!=work){
                    Observe(work);
                    throw new OperationCanceledException(token);
                }
                token.ThrowIfCancellationRequested();
                return await work;
            }
        }
        static async void Observe(Task work){try{await work;}catch{}}
        internal static async Task Inspect(Uri uri,ConnectionReport report,CancellationToken token){
            Settings(report);
            var direct=await Await(Task.Run(()=>{
                var proxy=WebRequest.DefaultWebProxy;
                return proxy==null||proxy.IsBypassed(uri);
            }),token);
            report.route=direct?"direct":"proxy";
            // 代理端負責解析時不另發本機 DNS 查詢，亦不嘗試直連。
            if(!direct)return;
            var clock=Stopwatch.StartNew();
            var ips=await Await(Task.Run(()=>Dns.GetHostAddresses(uri.Host)),token);
            report.dns=(int)clock.ElapsedMilliseconds;
            report.v4=ips.Count(ip=>ip.AddressFamily==AddressFamily.InterNetwork);
            report.v6=ips.Count(ip=>ip.AddressFamily==AddressFamily.InterNetworkV6);
        }
        internal static int Backoff(HttpResponseMessage res){
            var h=res.Headers.RetryAfter;
            double seconds=h==null?0:h.Delta.HasValue?h.Delta.Value.TotalSeconds:
                h.Date.HasValue?(h.Date.Value-DateTimeOffset.UtcNow).TotalSeconds:0;
            if(seconds>0)return (int)Math.Min(int.MaxValue-10,Math.Ceiling(seconds)+1);
            return (int)res.StatusCode==429?60:(int)res.StatusCode>=500?30:0;
        }
    }

    sealed partial class Trade {
        internal async Task TestRoute(bool intl,int game,ConnectionReport report,CancellationToken token){
            var uri=ConnectionProbe.Endpoint(intl,game);
            report.host=uri.Host;
            var key="diagnose-"+uri.Host;
            report.retry=RetryDelay(key);
            if(report.retry>0){report.status="wait";return;}
            Cooldown(key,10);
            try{
                await ConnectionProbe.Inspect(uri,report,token);
                token.ThrowIfCancellationRequested();
                report.retry=RetryDelay("*");
                if(report.retry>0){report.status="wait";return;}
                // 只向本服固定官方首頁發 HEAD。沿用系統路徑，不強制直連、不帶 Cookie。
                using(var client=new HttpClient(new HttpClientHandler{
                    UseCookies=false,AllowAutoRedirect=false,UseDefaultCredentials=false
                })){
                    using(var req=new HttpRequestMessage(HttpMethod.Head,uri)){
                        req.Headers.UserAgent.ParseAdd("XingHeng/1.8.6");
                        var sw=Stopwatch.StartNew();
                        using(var res=await ConnectionProbe.Await(Task.Run(()=>client.SendAsync(req,HttpCompletionOption.ResponseHeadersRead,token),token),token)){
                            report.elapsed=(int)sw.ElapsedMilliseconds;
                            report.code=(int)res.StatusCode;
                            Limits(key,res);
                            var delay=ConnectionProbe.Backoff(res);
                            if(delay>0)Cooldown(report.code==429?"*":key,delay);
                            report.status=report.code==429?"limited":res.IsSuccessStatusCode?"ok":"http";
                        }
                    }
                }
            }catch(OperationCanceledException){throw;}
            catch(SocketException){report.status="dns";}
            catch(Exception){report.status=report.route=="unknown"?"routing":"failed";}
            finally{report.retry=RetryDelay(key);}
        }
    }

    sealed partial class PanelWindow {
        CancellationTokenSource probing;
        void StopProbe(){if(probing!=null)probing.Cancel();}
        async Task Diagnose(int ticket){
            if(probing!=null){Reply(new{type="diagnosis",ticket,report=new ConnectionReport{status="busy"}});return;}
            var report=new ConnectionReport();
            using(var source=new CancellationTokenSource())
            using(var timer=CancellationTokenSource.CreateLinkedTokenSource(source.Token)){
                probing=source;
                timer.CancelAfter(12000);
                try{await trade.TestRoute(international,selectedGame,report,timer.Token);}
                catch(OperationCanceledException){report.status=source.IsCancellationRequested?"cancelled":"timeout";}
                finally{probing=null;}
            }
            Reply(new{type="diagnosis",ticket,report});
        }
    }
}
