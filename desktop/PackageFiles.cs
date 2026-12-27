using System;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace XingHengSetup {
    // 安裝程式與內建更新共用檔案清單。禁止額外的可執行檔及路徑片段。
    internal static class PackageFiles {
        static string L(string tw,string en){
            return System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="zh"?tw:en;
        }
        static readonly string[] Required={"XingHeng.exe","WebView2Loader.dll","Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll","LICENSE","NOTICE.md","README.md"};
        internal static void Extract(Stream input,string output){
            using(var zip=new ZipArchive(input,ZipArchiveMode.Read,true)){
                var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                long remaining=128*1024*1024;
                if(zip.Entries.Count>128)throw new InvalidDataException();
                foreach(var entry in zip.Entries){
                    var name=entry.FullName.Replace('\\','/');
                    if(!names.Add(name)||entry.Length>remaining||
                       (!Required.Contains(name)&&!System.Text.RegularExpressions.Regex.IsMatch(name,@"\Alicenses/[A-Za-z0-9_-]+\.(txt|MIT)\z")))
                        throw new InvalidDataException(L("套件內容或容量異常。","Unexpected package contents or size."));
                    remaining-=entry.Length;
                }
                if(!Required.All(names.Contains))throw new InvalidDataException(L("安裝包缺少必要檔案。","Required files missing."));
                Directory.CreateDirectory(Path.Combine(output,"licenses"));
                foreach(var entry in zip.Entries){
                    string dest=Path.Combine(output,entry.FullName);
                    using(var source=entry.Open())
                    using(var file=new FileStream(dest,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                        var buffer=new byte[65536];
                        int n;
                        while((n=source.Read(buffer,0,buffer.Length))>0){
                            if(file.Length+n>entry.Length)throw new InvalidDataException();
                            file.Write(buffer,0,n);
                        }
                        if(file.Length!=entry.Length)throw new InvalidDataException();
                    }
                }
            }
        }
        internal static void Link(string shortcut,string exe){
            if(File.Exists(shortcut))throw new IOException(L("相同名稱的捷徑已存在，已保留原檔。","Existing shortcut kept."));
            object obj=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            dynamic shell=obj;
            dynamic link=shell.CreateShortcut(shortcut);
            try{
                link.TargetPath=exe;
                link.WorkingDirectory=Path.GetDirectoryName(exe);
                link.Description="星衡 · XingHeng";
                link.IconLocation=exe+",0";
                link.Save();
            }finally{
                Marshal.FinalReleaseComObject((object)link);
                Marshal.FinalReleaseComObject(obj);
            }
        }
    }
}
