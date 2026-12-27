// 以較舊版本號載入同一套更新程式碼。只寫入指定測試目錄，不啟動正式星衡。
using System;
using System.IO;
using System.IO.Compression;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Threading;
using System.Threading.Tasks;
using XingHeng;
using XingHengSetup;
[assembly:AssemblyVersion("1.8.5.0")]
class UpdateChecks {
    static void Check(bool value,string label){
        if(!value)throw new Exception(label);
        Console.WriteLine("通過 "+label);
    }
    static void Refuse(Action run,string label){
        try{run();}catch{Check(true,label);return;}
        throw new Exception(label);
    }
    class Broken:HttpMessageHandler{
        internal HttpResponseMessage Answer;
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req,CancellationToken token){
            token.ThrowIfCancellationRequested();
            return Task.FromResult(Answer);
        }
    }
    static int Main(string[] args){
        try{Run(args);return 0;}catch(Exception e){Console.WriteLine(e.GetType().Name+" "+e.GetBaseException().Message);return 1;}
    }
    static void Run(string[] args){
        ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12; // 與桌面版 Trade 初始化一致。
        Console.OutputEncoding=System.Text.Encoding.UTF8;
        var root=Path.Combine(Path.GetFullPath(args[0]),Guid.NewGuid().ToString("N"));
        var current=Path.Combine(root,"XingHeng","v1.8.5");
        Directory.CreateDirectory(current);
        File.WriteAllText(Path.Combine(current,"old.txt"),"keep");
        var raw=File.ReadAllText(args[1]);
        var v=Release.Parse(raw);
        Check(v.Newer&&v.Url!=null,"正式版資訊與可驗證的 ZIP");
        Check(Release.Parse(raw.Replace("sha256:","other:")).Url==null,"拒絕無雜湊更新");
        Check(Release.Parse(raw.Replace("github.com/henryaa/","example.org/henryaa/")).Url==null,"拒絕外部發行來源");
        Refuse(()=>Release.Parse(raw.Replace(v.Tag,"v9.7.1-beta")),"拒絕測試標籤");
        Check(Release.Destination(root,v.Tag)==Path.Combine(root,"XingHeng",v.Tag),"免安裝版使用獨立子目錄");
        var bad=new Broken();
        using(var http=new HttpClient(bad)){
            bad.Answer=new HttpResponseMessage(HttpStatusCode.Redirect);
            bad.Answer.Headers.Location=new Uri("https://example.org/files");
            Refuse(()=>v.Download(http,n=>{},CancellationToken.None).GetAwaiter().GetResult(),"拒絕非發行站重新導向");
            bad.Answer=new HttpResponseMessage(HttpStatusCode.OK){Content=new ByteArrayContent(new byte[4])};
            Refuse(()=>v.Download(http,n=>{},CancellationToken.None).GetAwaiter().GetResult(),"下載長度異常");
            Refuse(()=>v.Download(http,n=>{},new CancellationToken(true)).GetAwaiter().GetResult(),"取消下載");
        }
        byte[] zip;
        if(args[2]=="--download"){
            using(var http=Release.Client()){
                var latest=Release.Latest(http,CancellationToken.None).GetAwaiter().GetResult();
                Check(latest.Digest==v.Digest,"GitHub 即時資料與快照一致");
                int progress=0;
                zip=v.Download(http,n=>progress=n,CancellationToken.None).GetAwaiter().GetResult();
                Check(progress==100,"官方 ZIP 下載進度");
                v.Verify(zip);
                File.WriteAllBytes(Path.Combine(args[0],"verified.zip"),zip);
            }
        }else zip=File.ReadAllBytes(args[2]);
        zip[5]^=1;
        Refuse(()=>v.Install(zip,current),"拒絕雜湊錯誤");
        zip[5]^=1;
        var wrong=Release.Parse(raw.Replace(v.Tag,"v9.7.1"));
        Refuse(()=>wrong.Install(zip,current),"拒絕封裝程式與標籤不符");
        using(var buf=new MemoryStream()){
            using(var file=new ZipArchive(buf,ZipArchiveMode.Create,true))file.CreateEntry("../escape.exe");
            buf.Position=0;
            Refuse(()=>PackageFiles.Extract(buf,Path.Combine(root,"bad")),"拒絕越界路徑");
        }
        using(var buf=new MemoryStream()){
            using(var file=new ZipArchive(buf,ZipArchiveMode.Create,true))file.CreateEntry("XingHeng.exe");
            buf.Position=0;
            Refuse(()=>PackageFiles.Extract(buf,Path.Combine(root,"missing")),"拒絕缺少必要檔案");
        }
        var path=v.Install(zip,current);
        Check(File.Exists(path)&&v.Intact(v.Folder)&&Directory.GetParent(v.Folder).FullName==Directory.GetParent(current).FullName,"分版安裝及完整性");
        Check(v.Install(zip,current)==path,"重複安裝只重用一致版本");
        File.AppendAllText(Path.Combine(v.Folder,"README.md"),"changed");
        Check(!v.Intact(v.Folder),"重新啟動前能辨識異動");
        Refuse(()=>v.Install(zip,current),"保留已有不同內容的目錄");
        Check(File.ReadAllText(Path.Combine(current,"old.txt"))=="keep","保留原版");
        Check(Directory.GetDirectories(Path.GetDirectoryName(current),".xingheng-*").Length==0,"暫存資料已清理");
        Console.WriteLine("PASS");
    }
}
