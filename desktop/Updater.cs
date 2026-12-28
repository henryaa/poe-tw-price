using System;
using System.Diagnostics;
using System.IO;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using XingHengSetup;

namespace XingHeng {
    sealed partial class PanelWindow {
        CancellationTokenSource updateStop;
        Release installedUpdate;
        bool checkingVersion,updateCancelled;
        async Task CheckVersion(){
            if(checkingVersion||updateStop!=null||installedUpdate!=null)return;
            checkingVersion=true;
            try{
                using(var http=Release.Client()){
                    var v=await Release.Latest(http,CancellationToken.None);
                    Reply(new {type="update",tag=v.Tag,newer=v.Newer,canInstall=v.Url!=null});
                }
            }finally{checkingVersion=false;}
        }
        void UpdateState(string phase,string tag,int percent=0){
            Reply(new{type="update",phase,tag,percent});
        }
        async Task InstallUpdate(string tag,bool direct=false){
            if(updateStop!=null||installedUpdate!=null)return;
            if(isolated||checkingVersion||capturing||dialog){UpdateState("busy",tag);return;}
            using(var stop=new CancellationTokenSource(TimeSpan.FromMinutes(3)))
            using(var http=Release.Client()){
                updateStop=stop;updateCancelled=false;
                string error="network";
                try{
                    UpdateState("checking",tag);
                    var release=await Release.Latest(http,stop.Token);
                    if(direct){
                        if(!release.Newer){Reply(new{type="update",tag=release.Tag,newer=false});return;}
                        tag=release.Tag;
                        Reply(new{type="update",phase="checking",tag,direct=true});
                    }
                    if(!release.Newer||release.Tag!=tag){UpdateState("changed",tag);return;}
                    if(release.Url==null){UpdateState("unverified",tag);return;}
                    byte[] data=await release.Download(http,n=>UpdateState("download",tag,n),stop.Token);
                    stop.Token.ThrowIfCancellationRequested();
                    UpdateState("verify",tag);
                    error="unverified";
                    await Task.Run(()=>release.Verify(data));
                    stop.Token.ThrowIfCancellationRequested();
                    UpdateState("install",tag);
                    error="disk";
                    string current=AppDomain.CurrentDomain.BaseDirectory;
                    string exe=await Task.Run(()=>release.Install(data,current));
                    if(closed)return;
                    installedUpdate=release;
                    bool shortcut=true,registered=true;
                    var parent=new DirectoryInfo(current).Parent;
                    if(parent!=null&&parent.FullName.Equals(Path.GetDirectoryName(release.Folder),StringComparison.OrdinalIgnoreCase)
                       &&Maintenance.Registered(Path.GetDirectoryName(Application.ExecutablePath))){
                        registered=Maintenance.TryRegister(exe);
                        try{
                            var menu=Environment.GetFolderPath(Environment.SpecialFolder.Programs);
                            var name=System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="zh"?"星衡 ":"XingHeng ";
                            PackageFiles.Link(Path.Combine(menu,name+tag+".lnk"),exe);
                        }catch{shortcut=false;}
                    }
                    UpdateState(!registered?"noRegistration":shortcut?"ready":"noShortcut",tag);
                }catch(Exception ex){
                    if(!closed)UpdateState(updateCancelled?"cancelled":ex is InvalidDataException?"unverified":error,tag);
                }finally{updateStop=null;}
            }
        }
        void RestartUpdated(){
            if(isolated||installedUpdate==null)return;
            try{
                if(capturing||dialog||!installedUpdate.Intact(installedUpdate.Folder))throw new InvalidOperationException();
                var info=new ProcessStartInfo(Path.Combine(installedUpdate.Folder,"XingHeng.exe"),"--after-update "+Process.GetCurrentProcess().Id){
                    UseShellExecute=false,WorkingDirectory=installedUpdate.Folder
                };
                using(var next=Process.Start(info)){
                    if(next==null)throw new InvalidOperationException();
                }
                ExitNow();
            }catch{UpdateState("restartFailed",installedUpdate.Tag);}
        }
    }
}
