using System;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

namespace XingHengSetup {
    // 不從登錄或 WebView 接受待刪檔案清單。只認這一版實際隨附的檔名。
    internal static class Maintenance {
        internal const string Branch=@"Software\Microsoft\Windows\CurrentVersion\Uninstall";
        static readonly string[] files={
            "WebView2Loader.dll","Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll",
            "LICENSE","NOTICE.md","README.md",@"licenses\AwakenedPoETrade.MIT",@"licenses\ExileAppraiser.MIT",
            @"licenses\ExiledExchange2.MIT",@"licenses\parser-dependencies.txt",@"licenses\path-of-building.MIT",
            @"licenses\PoE2Lab.MIT",@"licenses\poenavi.MIT",@"licenses\WebView2-NOTICE.txt",@"licenses\WebView2.txt",
            "XingHeng.exe"
        };
        internal static string L(string zh,string en){
            return System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="zh"?zh:en;
        }
        static string Digest(Stream input){
            using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","");
        }
        internal static string Key(string dir){
            using(var data=new MemoryStream(System.Text.Encoding.UTF8.GetBytes(dir.ToUpperInvariant())))
                return "XingHeng-"+Digest(data);
        }
        static string HashFile(string path){
            if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)throw new IOException();
            using(var input=File.OpenRead(path))return Digest(input);
        }
        static void Validate(string dir){
            var folder=new DirectoryInfo(dir);
            if(dir!=folder.FullName||folder.Parent==null||!folder.Parent.Name.Equals("XingHeng",StringComparison.OrdinalIgnoreCase))throw new IOException();
            for(var d=new DirectoryInfo(Path.Combine(dir,"licenses"));d!=null;d=d.Parent){
                if(!d.Exists||(d.Attributes&FileAttributes.ReparsePoint)!=0)throw new IOException();
            }
            var exe=Path.Combine(dir,"XingHeng.exe");
            if((File.GetAttributes(exe)&FileAttributes.ReparsePoint)!=0)throw new IOException();
            var name=AssemblyName.GetAssemblyName(exe);
            if(name.Name!="XingHeng"||folder.Name!="v"+name.Version.ToString(3))throw new IOException();
        }
        static string Command(string dir){return "\""+Path.Combine(dir,"XingHeng.exe")+"\" --uninstall";}
        internal static bool Registered(string dir){
            using(var root=Registry.CurrentUser.OpenSubKey(Branch))
                return root!=null&&Matches(root,dir);
        }
        internal static bool Matches(RegistryKey root,string dir){
            using(var key=root.OpenSubKey(Key(dir)))
                return key!=null&&dir.Equals(key.GetValue("InstallLocation"))&&Command(dir).Equals(key.GetValue("UninstallString"));
        }
        internal static void Register(RegistryKey root,string dir,Stream inventory=null,bool freshInstall=false){
            Validate(dir);
            // 只有安裝程式剛在空目錄解壓成功時才可更新同路徑的檔案清單。
            // 一般啟動與重複登錄仍保留原雜湊，避免把玩家改過的檔案當成原始檔。
            if(!freshInstall&&Matches(root,dir))return;
            var version=new DirectoryInfo(dir).Name;
            var hashes=files.Select(f=>HashFile(Path.Combine(dir,f))).ToArray();
            if(inventory!=null){
                using(var reader=new StreamReader(inventory)){
                    string line;
                    while((line=reader.ReadLine())!=null){
                        var pair=line.Split('|');
                        int index=Array.IndexOf(files,pair[0]);
                        if(index>=0&&pair.Length==2)hashes[index]=pair[1];
                    }
                }
            }
            using(var key=root.CreateSubKey(Key(dir))){
                key.SetValue("InstallLocation",dir);
                key.SetValue("DisplayVersion",version.Substring(1));
                key.SetValue("DisplayIcon","\""+Path.Combine(dir,"XingHeng.exe")+"\",0");
                key.SetValue("Publisher","henryaa");
                key.SetValue("NoModify",1);
                key.SetValue("NoRepair",1);
                for(int i=0;i<files.Length;i++)key.SetValue(files[i],hashes[i]);
                key.SetValue("UninstallString",Command(dir));
                key.SetValue("DisplayName",L("星衡 ","XingHeng ")+version);
            }
        }
        internal static bool TryRegister(string exe,bool freshInstall=false){
            try{
                using(var root=Registry.CurrentUser.CreateSubKey(Branch))Register(root,Path.GetDirectoryName(exe),freshInstall:freshInstall);
                return true;
            }catch{return false;}
        }
        static bool PointsTo(string linkPath,string exe){
            if(!File.Exists(linkPath)||(File.GetAttributes(linkPath)&FileAttributes.ReparsePoint)!=0)return false;
            dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            try{
                dynamic shortcut=shell.CreateShortcut(linkPath);
                try{return exe.Equals((string)shortcut.TargetPath,StringComparison.OrdinalIgnoreCase);}
                finally{Marshal.FinalReleaseComObject((object)shortcut);}
            }finally{Marshal.FinalReleaseComObject((object)shell);}
        }
        static string[] Links(string dir,string menu){
            var leaf=new DirectoryInfo(dir).Name+".lnk";
            return new[]{Path.Combine(menu,"星衡 "+leaf),Path.Combine(menu,"XingHeng "+leaf)};
        }
        // v1.8.7 的舊更新器只會建立捷徑，首次開啟新版時才補登錄。
        internal static void AdoptUpgrade(string exe){
            try{
                string dir=Path.GetDirectoryName(exe);
                if(Registered(dir))return;
                var menu=Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                if(!Links(dir,menu).Any(link=>PointsTo(link,exe)))return;
                using(var inventory=Assembly.GetExecutingAssembly().GetManifestResourceStream("XingHeng.Inventory")){
                    if(inventory==null)return;
                    using(var root=Registry.CurrentUser.CreateSubKey(Branch))Register(root,dir,inventory);
                }
            }catch{}
        }
        internal static bool Remove(RegistryKey root,string id,string menu){
            if(!System.Text.RegularExpressions.Regex.IsMatch(id,@"\AXingHeng-[0-9A-F]{64}\z"))throw new IOException();
            string dir;
            using(var reg=root.OpenSubKey(id)){
                if(reg==null)throw new IOException();
                dir=(string)reg.GetValue("InstallLocation");
                if(Key(dir)!=id||!Matches(root,dir))throw new IOException();
                Validate(dir);
                string exe=Path.Combine(dir,"XingHeng.exe");
                var owned=files.Select(f=>Path.Combine(dir,f)).Where(File.Exists)
                    .Where(p=>HashFile(p).Equals(reg.GetValue(p.Substring(dir.Length+1)))).ToList();
                if(!owned.Contains(exe))throw new IOException();
                var links=Links(dir,menu).Where(link=>PointsTo(link,exe)).ToList();
                // 全部通過唯讀及占用檢查後才改名。權限或鎖定有變化時還原已移動的原件。
                var targets=owned.Concat(links).ToList();
                foreach(string path in targets){
                    if((File.GetAttributes(path)&(FileAttributes.ReadOnly|FileAttributes.ReparsePoint))!=0)throw new IOException();
                    using(var input=File.Open(path,FileMode.Open,FileAccess.Read,FileShare.None)){}
                }
                string suffix=".remove-"+Guid.NewGuid().ToString("N");
                int moved=0;
                try{
                    foreach(string path in targets){
                        File.Move(path,path+suffix);
                        moved++;
                    }
                }catch{
                    for(int i=moved-1;i>=0;i--)File.Move(targets[i]+suffix,targets[i]);
                    throw;
                }
                foreach(string path in targets)File.Delete(path+suffix);
            }
            root.DeleteSubKey(id);
            foreach(var folder in new[]{Path.Combine(dir,"licenses"),dir})
                if(!Directory.EnumerateFileSystemEntries(folder).Any())Directory.Delete(folder,false);
            return !Directory.Exists(dir);
        }
        internal static bool Request(IWin32Window owner){
            var dir=Path.GetDirectoryName(Application.ExecutablePath);
            try{
                if(!Registered(dir)){
                    MessageBox.Show(owner,L("此副本沒有安裝紀錄。免安裝版請關閉後自行移除解壓縮的程式檔。","This copy is not registered. For a portable copy, close it and remove the extracted files manually.")+"\n\n"+dir,"星衡");
                    return false;
                }
                Validate(dir);
                string version=new DirectoryInfo(dir).Name;
                string text=L("即將關閉並解除安裝星衡 ","Close and uninstall XingHeng ")+version+"?\n\n"+dir+"\n\n"+
                    L("會移除這個版本及其捷徑。保留其他版本、設定、追價資料與自行加入的檔案。","Only this version and its shortcut will be removed. Other versions, settings, watches and added files will be kept.");
                if(MessageBox.Show(owner,text,L("解除安裝星衡","Uninstall XingHeng"),MessageBoxButtons.YesNo,
                    MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return false;
                var temp=Path.Combine(Path.GetTempPath(),"XingHeng-"+Guid.NewGuid().ToString("N")+".exe");
                using(var data=Assembly.GetExecutingAssembly().GetManifestResourceStream("XingHeng.Remove"))
                using(var output=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None))data.CopyTo(output);
                var start=new ProcessStartInfo(temp,Process.GetCurrentProcess().Id+" "+Key(dir)){
                    UseShellExecute=false,WorkingDirectory=Path.GetDirectoryName(temp)
                };
                using(var child=Process.Start(start)){if(child==null)throw new IOException();}
                return true;
            }catch{
                MessageBox.Show(owner,L("無法啟動解除安裝。請先核對安裝目錄和權限。","Unable to start uninstall. Check the installation folder and permissions."),"星衡");
                return false;
            }
        }
    }
}
