using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using XingHengSetup;
using Map=System.Collections.Generic.Dictionary<string,object>;

namespace XingHeng {
    // 只信任專案的正式發行資訊。WebView 不提供下載網址、雜湊或本機路徑。
    internal sealed class Release {
        const string Endpoint="https://api.github.com/repos/henryaa/poe-tw-price/releases/latest";
        const string Asset="XingHeng-win-x64.zip";
        internal string Tag,Url,Digest;
        internal Version Number;
        internal int Size;
        internal bool Newer {get{return Number>typeof(Release).Assembly.GetName().Version;}}
        internal static Release Parse(string body){
            var data=new JavaScriptSerializer().Deserialize<Map>(body);
            string tag=(string)data["tag_name"];
            Version version;
            if(!false.Equals(data["prerelease"])||!false.Equals(data["draft"])||
               !Regex.IsMatch(tag,@"\Av[0-9]{1,5}\.[0-9]{1,5}\.[0-9]{1,5}\z")||
               !Version.TryParse(tag.Substring(1),out version)||"v"+version!=tag)throw new InvalidDataException();
            var release=new Release{Tag=tag,Number=version};
            var item=((System.Collections.IEnumerable)data["assets"]).Cast<Map>().SingleOrDefault(a=>Asset.Equals(a["name"]));
            if(item==null)return release;
            var url="https://github.com/henryaa/poe-tw-price/releases/download/"+tag+"/"+Asset;
            object hash;
            if(!url.Equals(item["browser_download_url"])||!"uploaded".Equals(item["state"])||
               !item.TryGetValue("digest",out hash)||!Regex.IsMatch(hash as string??"",@"\Asha256:[a-fA-F0-9]{64}\z"))return release;
            int size=Convert.ToInt32(item["size"]);
            if(size<1||size>64*1024*1024)return release;
            release.Size=size;release.Url=url;release.Digest=((string)hash).Substring(7);
            return release;
        }
        internal static HttpClient Client(){
            var http=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false,UseCookies=false});
            http.Timeout=TimeSpan.FromSeconds(30);
            http.MaxResponseContentBufferSize=500000;
            http.DefaultRequestHeaders.UserAgent.ParseAdd("XingHeng/"+typeof(Release).Assembly.GetName().Version.ToString(3));
            return http;
        }
        internal static async Task<Release> Latest(HttpClient http,CancellationToken token){
            using(var response=await http.GetAsync(Endpoint,token)){
                response.EnsureSuccessStatusCode();
                return Parse(await response.Content.ReadAsStringAsync());
            }
        }
        internal static bool AssetHost(Uri uri){
            return uri!=null&&uri.IsAbsoluteUri&&uri.Scheme=="https"&&uri.IsDefaultPort&&
                uri.UserInfo==""&&uri.Fragment==""&&
                (uri.Host=="release-assets.githubusercontent.com"||uri.Host=="objects.githubusercontent.com");
        }
        internal async Task<byte[]> Download(HttpClient http,Action<int> progress,CancellationToken token){
            var uri=new Uri(Url);
            for(int hop=0;hop<3;hop++){
                using(var res=await http.GetAsync(uri,HttpCompletionOption.ResponseHeadersRead,token)){
                    int code=(int)res.StatusCode;
                    if(code==302||code==301||code==303||code==307||code==308){
                        uri=res.Headers.Location;
                        if(!AssetHost(uri))throw new InvalidDataException();
                        continue;
                    }
                    if(code!=200)throw new HttpRequestException();
                    if(res.Content.Headers.ContentLength.HasValue&&res.Content.Headers.ContentLength!=Size)
                        throw new InvalidDataException();
                    var bytes=new byte[Size];
                    using(var stream=await res.Content.ReadAsStreamAsync())
                    using(token.Register(()=>stream.Dispose())){
                        int offset=0,last=-1;
                        while(offset<Size){
                            int n=await stream.ReadAsync(bytes,offset,Math.Min(Size-offset,65536),token);
                            if(n==0)throw new EndOfStreamException();
                            offset+=n;
                            int value=(int)(100L*offset/Size);
                            if(value!=last){progress(value);last=value;}
                        }
                        if(await stream.ReadAsync(new byte[1],0,1,token)!=0)throw new InvalidDataException();
                    }
                    return bytes;
                }
            }
            throw new InvalidDataException();
        }
        static string Hash(Stream input){
            using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","");
        }
        internal void Verify(byte[] contents){
            using(var input=new MemoryStream(contents,false))
                if(contents.Length!=Size||!Hash(input).Equals(Digest,StringComparison.OrdinalIgnoreCase))
                    throw new InvalidDataException("SHA256");
        }
        internal static string Destination(string current,string tag){
            var dir=new DirectoryInfo(current);
            bool installed=dir.Parent!=null&&dir.Parent.Name.Equals("XingHeng",StringComparison.OrdinalIgnoreCase)
                &&Regex.IsMatch(dir.Name,@"\Av\d+\.\d+\.\d+\z");
            return Path.Combine(installed?dir.Parent.FullName:Path.Combine(dir.FullName,"XingHeng"),tag);
        }
        static void CheckDirectory(string dir){
            if((File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)throw new IOException();
        }
        static Dictionary<string,string> Inventory(string folder){
            var files=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
            foreach(var dir in new[]{folder,Path.Combine(folder,"licenses")}){
                CheckDirectory(dir);
                foreach(var path in Directory.EnumerateFileSystemEntries(dir)){
                    CheckDirectory(path);
                    if(Directory.Exists(path)){
                        if(dir!=folder||Path.GetFileName(path)!="licenses")throw new IOException();
                        continue;
                    }
                    using(var input=File.OpenRead(path))files.Add(path.Substring(folder.Length+1),Hash(input));
                }
            }
            return files;
        }
        Dictionary<string,string> expected;
        internal string Folder;
        internal bool Intact(string folder){
            var actual=Inventory(folder);
            return expected!=null&&expected.Count==actual.Count&&expected.All(p=>actual.ContainsKey(p.Key)&&actual[p.Key]==p.Value);
        }
        internal string Install(byte[] data,string current){
            Verify(data);
            if(!Newer)throw new InvalidOperationException();
            string target=Destination(current,Tag),parent=Path.GetDirectoryName(target);
            if(target.Length>205)throw new PathTooLongException();
            Directory.CreateDirectory(parent);
            CheckDirectory(parent);
            var scratch=Path.Combine(parent,".xingheng-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(scratch);
            try{
                CheckDirectory(scratch);
                using(var input=new MemoryStream(data,false))PackageFiles.Extract(input,scratch);
                var info=AssemblyName.GetAssemblyName(Path.Combine(scratch,"XingHeng.exe"));
                if(info.Name!="XingHeng"||info.Version.ToString(3)!=Number.ToString()||info.Version.Revision!=0)
                    throw new InvalidDataException();
                expected=Inventory(scratch);
                if(Directory.Exists(target)){
                    if(!Intact(target))throw new IOException("版本目錄已有其他檔案。");
                }else Directory.Move(scratch,target);
                Folder=target;
                return Path.Combine(target,"XingHeng.exe");
            }finally{
                // 僅清理本次建立的暫存資料夾，保留已安裝的各版本。
                try{
                    if(Directory.Exists(scratch)){
                        CheckDirectory(scratch);
                        foreach(var dir in new[]{Path.Combine(scratch,"licenses"),scratch}){
                            if(!Directory.Exists(dir))continue;
                            CheckDirectory(dir);
                            foreach(var file in Directory.GetFiles(dir))File.Delete(file);
                            Directory.Delete(dir);
                        }
                    }
                }catch(IOException){}catch(UnauthorizedAccessException){}
            }
        }
    }
}
