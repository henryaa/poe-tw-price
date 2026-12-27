using System;
using System.IO;
using System.Reflection;
using Microsoft.Win32;
using XingHengSetup;

// 傳入建置後的安裝程式及空白測試根目錄，不會使用系統解除安裝清單或開始選單。
class MaintenanceChecks {
    static void Check(bool value,string description){
        if(!value)throw new Exception(description);
        Console.WriteLine("通過 "+description);
    }
    [STAThread] static void Main(string[] args){
        Console.OutputEncoding=System.Text.Encoding.UTF8;
        var installer=Assembly.LoadFrom(args[0]).GetType("XingHengSetup.Package");
        var install=installer.GetMethod("Install",BindingFlags.NonPublic|BindingFlags.Static);
        var link=installer.GetMethod("Link",BindingFlags.NonPublic|BindingFlags.Static);
        string id=Guid.NewGuid().ToString("N");
        string root=Path.Combine(args[1],"安裝 測試 "+id);
        Directory.CreateDirectory(root);
        string registry=@"Software\XingHeng-Test-"+id;
        using(var key=Registry.CurrentUser.CreateSubKey(registry)){
            foreach(string scenario in new[]{"clean","keep"}){
                bool keep=scenario=="keep";
                var place=Path.Combine(root,scenario);
                Directory.CreateDirectory(place);
                string exe=(string)install.Invoke(null,new object[]{place});
                var dir=Path.GetDirectoryName(exe);
                var tag=new DirectoryInfo(dir).Name;
                var data=Path.Combine(place,"XingHeng","WebView2");
                Directory.CreateDirectory(data);
                var watches=Path.Combine(data,"watches.test");
                File.WriteAllText(watches,"keep");
                var other=Path.Combine(place,"XingHeng","v1.0.0");
                Directory.CreateDirectory(other);
                File.WriteAllText(Path.Combine(other,"old.txt"),"keep");
                string shortPath=Path.Combine(place,"星衡 "+tag+".lnk");
                string foreign=Path.Combine(place,"XingHeng "+tag+".lnk");
                link.Invoke(null,new object[]{shortPath,exe});
                link.Invoke(null,new object[]{foreign,Path.Combine(other,"XingHeng.exe")});
                var name=Maintenance.Key(dir);
                var notice=Path.Combine(dir,"NOTICE.md");
                if(keep){
                    File.AppendAllText(notice,"original changes");
                    var app=Assembly.Load(File.ReadAllBytes(exe));
                    using(var inventory=app.GetManifestResourceStream("XingHeng.Inventory")){
                        Check(inventory!=null,"升級帶有建置清單");
                        Maintenance.Register(key,dir,inventory);
                    }
                }else{
                    Maintenance.Register(key,dir);
                    using(var stale=key.OpenSubKey(name,true))stale.SetValue("XingHeng.exe","previous");
                    Directory.Move(dir,dir+"-backup");
                    Check((string)install.Invoke(null,new object[]{place})==exe,"同版備份後安裝到原路徑");
                    Maintenance.Register(key,dir,freshInstall:true);
                    using(var current=key.OpenSubKey(name))
                        Check((string)current.GetValue("XingHeng.exe")!="previous"&&File.Exists(Path.Combine(dir+"-backup","XingHeng.exe")),"更新同版解除安裝清單，保留原包");
                }
                using(var item=key.OpenSubKey(name))
                    Check(item!=null&&(string)item.GetValue("UninstallString")=="\""+exe+"\" --uninstall","分版本含空格路徑與引號");
                var readme=Path.Combine(dir,"README.md");
                var custom=Path.Combine(dir,"自訂.txt");
                if(keep){
                    File.AppendAllText(readme,"keep");File.WriteAllText(custom,"keep");
                    Maintenance.Register(key,dir);
                }
                bool blocked=false;
                using(var locked=File.Open(exe,FileMode.Open,FileAccess.Read,FileShare.Read)){
                    try{Maintenance.Remove(key,name,place);}catch(IOException){blocked=true;}
                }
                Check(blocked&&File.Exists(exe)&&File.Exists(shortPath)&&File.Exists(Path.Combine(dir,"LICENSE")),"檔案占用時停止移除");
                var license=Path.Combine(dir,"LICENSE");
                File.SetAttributes(license,FileAttributes.ReadOnly);
                blocked=false;
                try{Maintenance.Remove(key,name,place);}catch(IOException){blocked=true;}
                finally{File.SetAttributes(license,FileAttributes.Normal);}
                Check(blocked&&File.Exists(Path.Combine(dir,"WebView2Loader.dll"))&&File.Exists(shortPath)&&File.Exists(exe),"唯讀檔阻止部分移除");
                bool empty=Maintenance.Remove(key,name,place);
                Check(empty==!keep&&!File.Exists(exe)&&!File.Exists(shortPath)&&File.Exists(foreign),"只移除目標版本及其捷徑");
                Check(!Maintenance.Matches(key,dir)&&File.ReadAllText(watches)=="keep"&&File.Exists(Path.Combine(other,"old.txt")),"保留設定、追價及其他版本，移除目標登錄");
                if(keep)Check(File.ReadAllText(notice).EndsWith("original changes"),"保留首次啟動前修改的文件");
                if(keep)Check(File.Exists(custom)&&File.ReadAllText(readme).EndsWith("keep"),"保留自訂與修改後檔案");
            }
        }
        Registry.CurrentUser.DeleteSubKey(registry);
        Console.WriteLine("PASS");
    }
}
