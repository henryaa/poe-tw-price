using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Security.Cryptography;
using System.Web.Script.Serialization;

namespace XingHeng {
    // 只有在使用者於角色頁選擇來源後，才讀本機檔案或傳送角色名稱。
    internal sealed class Profiles {
        DateTime lastPublic=DateTime.MinValue;
        bool reading;
        internal static string Name(string text){
            var name=(text??"").Trim();
            if(!Regex.IsMatch(name,@"\A[\p{L}\p{M}\p{N}_ \-]{1,64}\z"))
                throw new InvalidOperationException("請輸入公開角色名稱或編年史角色連結。");
            return name;
        }
        static string Value(string html,string pattern){
            var match=Regex.Match(html,pattern,RegexOptions.CultureInvariant|RegexOptions.IgnoreCase,TimeSpan.FromMilliseconds(800));
            return WebUtility.HtmlDecode(match.Groups[1].Value).Trim();
        }
        internal static object ReadPage(string html,string name,int ticket){
            var found=Value(html,@"<h5\s+class=""card-title"">([^<]+)");
            var time=Value(html,@"<small\s+class=""text-body-secondary"">(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)");
            var code=Value(html,@"\bid=""pobCode""[^>]{0,300}\bvalue=""([A-Za-z0-9_+/=\-]+)""");
            if(found!=name||time==""||code.Length<16||code.Length>1000000)
                throw new InvalidOperationException("沒有找到同名的完整公開配裝，請到編年史更新角色或匯入本機檔。");
            return new {type="roleSource",ticket,mode="public",name,time,content=code,
                cls=Value(html,@"<p\s+class=""card-text"">Level \d+ ([^<]{1,80})"),
                league=Value(html,@"class=""card-text archnemesismodabyss"">([^<]{1,96})")};
        }
        internal static string LocalRoot(){
            var files=new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);
            int session;
            using(var process=Process.GetCurrentProcess())session=process.SessionId;
            foreach(var p in Process.GetProcessesByName("LingJian")){
                using(p)try{
                    if(p.SessionId!=session)continue;
                    string exe=p.MainModule.FileName;
                    if(!string.Equals(Path.GetFileName(exe),"LingJian.exe",StringComparison.OrdinalIgnoreCase)||exe.StartsWith(@"\\"))continue;
                    var parent=Directory.GetParent(Path.GetDirectoryName(exe));
                    if(parent==null)continue;
                    var file=Path.Combine(parent.FullName,"最新角色資料.json");
                    if(File.Exists(file)&&(File.GetAttributes(file)&FileAttributes.ReparsePoint)==0)files.Add(file);
                }catch{}
            }
            return files.Count==1?Path.GetDirectoryName(files.First()):null;
        }
        static string ReadLocal(){
            var root=LocalRoot();
            if(root==null)throw new InvalidOperationException("請先啟動一個靈鑑並更新角色，或手動選取「最新角色資料.json」。");
            using(var fs=new FileStream(Path.Combine(root,"最新角色資料.json"),FileMode.Open,FileAccess.Read,FileShare.Read|FileShare.Delete)){
                if(fs.Length<20||fs.Length>600000)throw new InvalidOperationException("角色檔不完整或太大，請改用開啟檔案。");
                using(var reader=new StreamReader(fs,Encoding.UTF8,true))return reader.ReadToEnd();
            }
        }
        // 使用靈鑑 1.0 以來源雜湊分目錄的規則。從固定的歷史目錄讀取，忽略捷徑和其他角色。
        static string[] LocalHistory(){
            var root=LocalRoot();
            if(root==null)throw new InvalidOperationException("請先開啟靈鑑。");
            var latest=new JavaScriptSerializer().DeserializeObject(ReadLocal()) as System.Collections.Generic.Dictionary<string,object>;
            if(latest==null||!latest.ContainsKey("Source")||!(latest["Source"] is string))throw new InvalidDataException();
            string code;
            using(var sha=SHA256.Create())code=BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes((string)latest["Source"]))).Replace("-","").Substring(0,20);
            var parent=Path.Combine(root,"歷史快照");
            var path=Path.Combine(parent,code);
            if(!Directory.Exists(path)||(File.GetAttributes(parent)&FileAttributes.ReparsePoint)!=0||
                (File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new InvalidOperationException("目前的靈鑑角色沒有可讀取的歷史快照。");
            var result=new System.Collections.Generic.List<string>();
            long size=0;
            foreach(var file in Directory.EnumerateFiles(path,"*.json").Where(p=>Regex.IsMatch(Path.GetFileName(p),@"^\d{8}-\d{6}-\d{7}\.json$")).OrderByDescending(p=>p,StringComparer.Ordinal).Take(40)){
                var info=new FileInfo(file);
                if((info.Attributes&FileAttributes.ReparsePoint)!=0||info.Length<20||info.Length>600000)continue;
                if(size+info.Length>950000)break;
                size+=info.Length;
                result.Add(File.ReadAllText(file,Encoding.UTF8));
            }
            return result.ToArray();
        }
        internal async Task<object> Load(int ticket,string mode,string rawName){
            if(reading)return new {type="roleSource",ticket,error="前一筆角色查詢尚在處理。"};
            reading=true;
            try{
                if(mode=="history"){
                    var rows=await Task.Run(()=>LocalHistory());
                    return new {type="roleSource",ticket,mode,rows};
                }
                if(mode=="local"){
                    var content=await Task.Run(()=>ReadLocal());
                    return new {type="roleSource",ticket,mode,content};
                }
                if(mode!="public")throw new InvalidOperationException("請重新選擇角色來源。");
                var name=Name(rawName);
                var wait=30-(DateTime.UtcNow-lastPublic).TotalSeconds;
                if(wait>0)throw new InvalidOperationException("請等 "+Math.Ceiling(wait)+" 秒再查詢編年史。");
                lastPublic=DateTime.UtcNow;
                using(var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false,
                    AutomaticDecompression=DecompressionMethods.GZip|DecompressionMethods.Deflate})){
                    http.Timeout=TimeSpan.FromSeconds(18);http.MaxResponseContentBufferSize=8000000;
                    http.DefaultRequestHeaders.UserAgent.ParseAdd("XingHeng/1.8.3 (https://github.com/henryaa/poe-tw-price)");
                    using(var resp=await http.GetAsync("https://poe2db.tw/tw/poe_build?name="+Uri.EscapeDataString(name))){
                        if(!resp.IsSuccessStatusCode)throw new InvalidOperationException("編年史未提供公開配裝（"+(int)resp.StatusCode+"）。請確認公開狀態或匯入本機檔。");
                        var html=await resp.Content.ReadAsStringAsync();
                        return await Task.Run(()=>ReadPage(html,name,ticket));
                    }
                }
            }catch(Exception ex){
                return new {type="roleSource",ticket,error=ex is InvalidOperationException?ex.Message:
                    "未能更新角色，保留先前資料。請稍後重試或改用本機檔案。"};
            }finally{reading=false;}
        }
    }
}
