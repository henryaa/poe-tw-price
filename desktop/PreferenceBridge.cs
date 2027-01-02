using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;
using Map=System.Collections.Generic.Dictionary<string,object>;

namespace XingHeng {
    // 本機設定頁只交換白名單內的外觀、查價偏好與熱鍵，不提供檔案、角色、記錄或任意桌面操作。
    internal sealed class PreferenceBridge:IDisposable {
        static readonly HashSet<string> Shared=new HashSet<string>(Options.Fields){
            "theme","motion","font","tolerance","buffer","opacity","autoGame","overlay","instant","tray"
        };
        readonly HttpListener listener=new HttpListener();
        readonly string key;
        readonly Action<object> emit;
        readonly Timer expiry=new Timer{Interval=5000};
        readonly JavaScriptSerializer json=new JavaScriptSerializer();
        readonly Map state=new Map();
        readonly string origin;
        DateTime last=DateTime.UtcNow;
        readonly DateTime deadline=DateTime.UtcNow.AddHours(2);
        int revision;
        public bool Closed{get;private set;}
        public string Url{get{return origin+"/#"+key;}}
        internal PreferenceBridge(Map options,Action<object> send){
            emit=send;
            var token=new byte[32];
            using(var rng=RandomNumberGenerator.Create())rng.GetBytes(token);
            key=BitConverter.ToString(token).Replace("-","");
            var picker=new TcpListener(IPAddress.Loopback,0);
            try{
                picker.Start();
                origin="http://127.0.0.1:"+((IPEndPoint)picker.LocalEndpoint).Port;
            }finally{picker.Stop();}
            listener.Prefixes.Add(origin+"/");
            listener.IgnoreWriteExceptions=true;
            Update(options);
            expiry.Tick+=delegate{
                if((DateTime.UtcNow-last).TotalSeconds>90||DateTime.UtcNow>=deadline)Dispose();
            };
        }
        internal void Start(){
            listener.Start();expiry.Start();Listen();
        }
        internal void Update(Map options){
            if(options==null||Closed)return;
            foreach(var name in Shared){
                object value;
                if(options.TryGetValue(name,out value)&&(value is bool||value is int||
                    (value is string&&((string)value).Length<=32)))state[name]=value;
            }
            revision++;
        }
        async void Listen(){
            try{
                while(!Closed){
                    var context=await listener.GetContextAsync();
                    bool stop=false;
                    try{
                        if(!Closed)stop=await Serve(context.Request,context.Response);
                    }catch{try{context.Response.StatusCode=400;}catch{}}
                    finally{try{context.Response.Close();}catch{}}
                    if(stop){Dispose();return;}
                }
            }catch{if(!Closed)Dispose();}
        }
        static async Task Write(HttpListenerResponse r,string type,byte[] bytes){
            r.ContentType=type+"; charset=utf-8";r.ContentLength64=bytes.Length;
            await r.OutputStream.WriteAsync(bytes,0,bytes.Length);
        }
        async Task<bool> Serve(HttpListenerRequest req,HttpListenerResponse res){
            res.KeepAlive=false;
            res.Headers["Cache-Control"]="no-store";
            res.Headers["X-Content-Type-Options"]="nosniff";
            res.Headers["Referrer-Policy"]="no-referrer";
            res.Headers["Content-Security-Policy"]="default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
            if(req.RemoteEndPoint==null||!IPAddress.IsLoopback(req.RemoteEndPoint.Address)||
                "http://"+req.Headers["Host"]!=origin||req.HasEntityBody){
                res.StatusCode=403;return false;
            }
            var route=req.RawUrl;
            if(req.HttpMethod=="GET"){
                var name=route=="/"?"bridge.page.html":route=="/page.css"?"bridge.page.css":
                    route=="/page.mjs"?"bridge.page.mjs":route=="/prefs-base.mjs"?"app.prefs-base.mjs":null;
                if(name!=null){
                    using(var input=Assembly.GetExecutingAssembly().GetManifestResourceStream(name)){
                        if(input==null){res.StatusCode=404;return false;}
                        var bytes=new byte[(int)input.Length];
                        int offset=0;
                        while(offset<bytes.Length){
                            int n=input.Read(bytes,offset,bytes.Length-offset);
                            if(n<=0)throw new InvalidOperationException();
                            offset+=n;
                        }
                        await Write(res,route=="/"?"text/html":route=="/page.css"?"text/css":"text/javascript",bytes);
                    }
                    return false;
                }
            }
            if(req.Headers["X-XH-Key"]!=key||(req.Headers["Origin"]!=null&&req.Headers["Origin"]!=origin)){
                res.StatusCode=403;return false;
            }
            if(route=="/state"&&req.HttpMethod=="GET"){
                last=DateTime.UtcNow;
                await Write(res,"application/json",Encoding.UTF8.GetBytes(json.Serialize(new{revision,values=state})));
                return false;
            }
            if(req.HttpMethod=="POST"&&req.Headers["Origin"]==origin){
                if(route=="/stop"){res.StatusCode=204;return true;}
                string field=req.Headers["X-XH-Field"],choice=req.Headers["X-XH-Value"];
                if(route=="/change"&&field!=null&&Shared.Contains(field)&&choice!=null&&choice.Length<=32){
                    if(req.Headers["X-XH-Revision"]!=revision.ToString()){res.StatusCode=409;return false;}
                    last=DateTime.UtcNow;
                    emit(new{type="preferenceChange",field,choice});
                    res.StatusCode=202;return false;
                }
            }
            res.StatusCode=404;
            return false;
        }
        public void Dispose(){
            if(Closed)return;
            Closed=true;
            expiry.Stop();expiry.Dispose();
            try{listener.Close();}catch{}
            emit(new{type="bridgeState",active=false});
        }
    }

    sealed partial class PanelWindow {
        PreferenceBridge bridge;
        Map currentOptions;
        string StartBridge(){
            if(bridge!=null)bridge.Dispose();
            bridge=new PreferenceBridge(currentOptions,Reply);
            bridge.Start();
            Reply(new{type="bridgeState",active=true});
            return bridge.Url;
        }
        void PreviewSettings(){
            try{
                var url=StartBridge();
                if(!isolated)Process.Start(new ProcessStartInfo(url){UseShellExecute=true});
            }catch{
                if(bridge!=null)bridge.Dispose();
                Reply(new{type="bridgeState",active=false,error="無法開啟本機設定頁，請直接使用桌面設定。"});
            }
        }
    }
}
