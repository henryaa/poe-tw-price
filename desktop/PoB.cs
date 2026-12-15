using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Xml;

namespace XingHeng {
    // 獨立程序使用固定的官方壓縮檔。只解壓縮試算必需的程式與資料，從不執行路徑旁的外部腳本。
    internal static class PoB {
        internal const string Release="https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/tag/v0.26.0";
        const string Expected="4DFB354FAA4BE433D7DE7B48478B406C591117D24DAAB57D10A6DB9D0FF96358";
        internal static string Locate(){
            string root=Profiles.LocalRoot();
            if(string.IsNullOrEmpty(root))return null;
            var folders=new List<string>{root};
            folders.AddRange(Directory.EnumerateDirectories(root).Take(24).Where(d=>(File.GetAttributes(d)&FileAttributes.ReparsePoint)==0));
            return folders.Select(d=>Path.Combine(d,"pob.zip")).FirstOrDefault(p=>File.Exists(p)&&
                (File.GetAttributes(p)&FileAttributes.ReparsePoint)==0&&new FileInfo(p).Length==421640197);
        }
        static readonly string[] allowed={"manifest.xml","help.txt","changelog.txt","lua51.dll","lua-utf8.dll","lzip.dll",
            "zlib1.dll","z.dll","vcruntime140.dll","msvcr100.dll"};
        static readonly HashSet<string> elements=new HashSet<string>{"PathOfBuilding2","Build","Items","Item","ItemSet","Slot","Skills",
            "SkillSet","Skill","Gem","Tree","Spec","Sockets","Socket","Overrides","VariantOverride","AttributeOverride","WeaponSet1","WeaponSet2"};
        internal static void Validate(string xml){
            if(string.IsNullOrEmpty(xml)||xml.Length>450000||!xml.StartsWith("<PathOfBuilding2>"))throw new InvalidDataException();
            var settings=new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=450000};
            int count=0;
            using(var reader=XmlReader.Create(new StringReader(xml),settings)){
                while(reader.Read()){
                    if(reader.Depth>8||++count>10000)throw new InvalidDataException();
                    if(reader.NodeType==XmlNodeType.Element&&(!elements.Contains(reader.Name)||reader.AttributeCount>25))throw new InvalidDataException();
                    if(reader.NodeType==XmlNodeType.DocumentType||reader.NodeType==XmlNodeType.ProcessingInstruction)throw new InvalidDataException();
                }
            }
        }
        static void Extract(string file,string dir){
            using(var stream=new FileStream(file,FileMode.Open,FileAccess.Read,FileShare.Read)){
                if(stream.Length!=421640197)throw new InvalidDataException();
                using(var sha=SHA256.Create()){
                    if(BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","")!=Expected)throw new InvalidDataException();
                }
                stream.Position=0;
                using(var zip=new ZipArchive(stream,ZipArchiveMode.Read,true)){
                    foreach(var entry in zip.Entries){
                        string name=entry.FullName;
                        if(!name.EndsWith(".lua",StringComparison.OrdinalIgnoreCase)&&!allowed.Contains(name))continue;
                        var path=Path.GetFullPath(Path.Combine(dir,name));
                        if(!path.StartsWith(dir+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
                        Directory.CreateDirectory(Path.GetDirectoryName(path));
                        using(var source=entry.Open())using(var dest=new FileStream(path,FileMode.CreateNew,FileAccess.Write))source.CopyTo(dest);
                    }
                }
            }
            foreach(string name in new[]{"_SimpleGraphic.def.lua","HeadlessWrapper.lua"})
                File.WriteAllBytes(Path.Combine(dir,name),Asset(name));
        }
        static byte[] Asset(string name){
            using(var s=Assembly.GetExecutingAssembly().GetManifestResourceStream("pob."+name))
            using(var output=new MemoryStream()){s.CopyTo(output);return output.ToArray();}
        }
        [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)]static extern IntPtr LoadLibraryEx(string file,IntPtr reserved,uint flags);
        [DllImport("kernel32.dll",CharSet=CharSet.Ansi,ExactSpelling=true)]static extern IntPtr GetProcAddress(IntPtr lib,string name);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate IntPtr NewState();
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate void LuaState(IntPtr state);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate void Push(IntPtr state,byte[] buf,UIntPtr size);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate void Field(IntPtr state,int num,string key);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate int Load(IntPtr state,byte[] buf,UIntPtr size,string name);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate int Call(IntPtr state,int a,int b,int err);
        [UnmanagedFunctionPointer(CallingConvention.Cdecl)]delegate IntPtr Get(IntPtr state,int k,out UIntPtr size);
        static T Proc<T>(IntPtr dll,string name) where T:class{
            var addr=GetProcAddress(dll,name);
            if(addr==IntPtr.Zero)throw new InvalidOperationException();
            return Marshal.GetDelegateForFunctionPointer(addr,typeof(T)) as T;
        }
        static string Compute(string dir,string before,string after){
            Environment.CurrentDirectory=dir;
            var dll=LoadLibraryEx(Path.Combine(dir,"lua51.dll"),IntPtr.Zero,0x100|0x800);
            if(dll==IntPtr.Zero)throw new InvalidOperationException();
            var state=Proc<NewState>(dll,"luaL_newstate")();
            if(state==IntPtr.Zero)throw new InvalidOperationException();
            try{
                Proc<LuaState>(dll,"luaL_openlibs")(state);
                var push=Proc<Push>(dll,"lua_pushlstring");
                var field=Proc<Field>(dll,"lua_setfield");
                foreach(var input in new[]{new{key="xhOld",value=before},new{key="xhNew",value=after}}){
                    var payload=Encoding.UTF8.GetBytes(input.value);
                    push(state,payload,(UIntPtr)payload.Length);
                    field(state,-10002,input.key);
                }
                byte[] code=Asset("Compute.lua");
                if(Proc<Load>(dll,"luaL_loadbuffer")(state,code,(UIntPtr)code.Length,"XingHeng")!=0||
                   Proc<Call>(dll,"lua_pcall")(state,0,1,0)!=0)throw new InvalidOperationException();
                UIntPtr len;
                var result=Proc<Get>(dll,"lua_tolstring")(state,-1,out len);
                if(result==IntPtr.Zero||len.ToUInt64()>100000)throw new InvalidOperationException();
                var output=new byte[(int)len.ToUInt64()];Marshal.Copy(result,output,0,output.Length);
                return Encoding.UTF8.GetString(output);
            }finally{Proc<LuaState>(dll,"lua_close")(state);}
        }
        internal static void Worker(){
            // 僅接收父程序導入的配裝與引擎檔路徑。標準輸出不包含帳號、物品文字或路徑。
            using(var stdin=new StreamReader(Console.OpenStandardInput(),new UTF8Encoding(false)))
            using(var stdout=new StreamWriter(Console.OpenStandardOutput(),new UTF8Encoding(false))){
                try{
                    var json=new JavaScriptSerializer{MaxJsonLength=2000000};
                    var input=json.Deserialize<Dictionary<string,string>>(stdin.ReadLine());
                    Validate(input["before"]);Validate(input["after"]);
                    var dir=Environment.CurrentDirectory;
                    if(!Regex.IsMatch(Path.GetFileName(dir),@"^xingheng-verify-[a-f0-9]{32}$")||Directory.EnumerateFileSystemEntries(dir).Any())
                        throw new InvalidOperationException();
                    Extract(input["zip"],dir);
                    var result=Compute(dir,input["before"],input["after"]);
                    stdout.WriteLine(result);
                }catch(InvalidDataException){stdout.WriteLine("zip");}
                catch(Exception){stdout.WriteLine("error");}
            }
        }
        internal static async Task<object> Run(string archive,string before,string after){
            Validate(before);Validate(after);
            if(!File.Exists(archive)||archive.StartsWith(@"\\")||!archive.EndsWith(".zip",StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("找不到本機的官方 ZIP。請選取 PoB 2 v0.26.0 免安裝壓縮檔。");
            var settings=new ProcessStartInfo(Assembly.GetExecutingAssembly().Location,"--pob2"){
                UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden,RedirectStandardInput=true,
                RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=new UTF8Encoding(false)
            };
            string parent=Path.GetFullPath(Path.GetTempPath());
            string stage=Path.Combine(parent,"xingheng-verify-"+Guid.NewGuid().ToString("N"));
            if(Directory.Exists(stage))throw new IOException();
            Directory.CreateDirectory(stage);
            settings.WorkingDirectory=stage;
            try{
                var json=new JavaScriptSerializer{MaxJsonLength=2000000};
                var data=json.Serialize(new {zip=archive,before,after});
                using(var p=Process.Start(settings)){
                    var read=p.StandardOutput.ReadToEndAsync();
                    var errors=p.StandardError.ReadToEndAsync();
                    var ping=Task.Run(async delegate{
                        using(var writer=new StreamWriter(p.StandardInput.BaseStream,new UTF8Encoding(false)))await writer.WriteLineAsync(data);
                        p.WaitForExit();
                    });
                    if(await Task.WhenAny(ping,Task.Delay(60000))!=ping){
                        if(!p.HasExited)p.Kill();
                        p.WaitForExit();
                        throw new InvalidOperationException("PoB 2 計算逾時，已停止本次驗算。");
                    }
                    await ping;
                    var result=(await read).Trim();
                    await errors;
                    if(result=="zip")throw new InvalidOperationException("檔案未通過官方版本校驗。請使用 v0.26.0 原始免安裝 ZIP。");
                    if(p.ExitCode!=0||!result.StartsWith("{")||result.Length>100000)
                        throw new InvalidOperationException("PoB 2 未完成計算，請核對技能、天賦版本及裝備。");
                    return json.DeserializeObject(result);
                }
            }finally{
                try{
                    var folder=new DirectoryInfo(stage);
                    if(folder.Exists&&folder.Parent.FullName.TrimEnd('\\')==parent.TrimEnd('\\')&&
                        (folder.Attributes&FileAttributes.ReparsePoint)==0&&Regex.IsMatch(folder.Name,@"^xingheng-verify-[a-f0-9]{32}$"))
                        folder.Delete(true);
                }catch{}
            }
        }
    }
}
