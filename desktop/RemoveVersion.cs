using System;
using System.Diagnostics;
using System.Windows.Forms;
using Microsoft.Win32;
using XingHengSetup;

static class RemoveVersion {
    [STAThread] static int Main(string[] args){
        int previous;
        if(args.Length!=2||!int.TryParse(args[0],out previous)||previous<=0)return 1;
        try{
            try{
                using(var parent=Process.GetProcessById(previous))
                    if(!parent.WaitForExit(30000))throw new TimeoutException();
            }catch(ArgumentException){}
            bool empty;
            using(var root=Registry.CurrentUser.OpenSubKey(Maintenance.Branch,true))
                empty=Maintenance.Remove(root,args[1],Environment.GetFolderPath(Environment.SpecialFolder.Programs));
            MessageBox.Show(empty?Maintenance.L("已解除安裝，保留設定與追價資料。","Uninstalled. Settings and watches were kept."):
                Maintenance.L("已解除安裝。設定、追價資料及額外或已修改的檔案均已保留。","Uninstalled. Settings, watches and added or modified files were kept."),"星衡");
            return 0;
        }catch{
            MessageBox.Show(Maintenance.L("解除安裝未完成。請關閉使用此版本的程式，核對目錄與權限後再試。","Uninstall incomplete. Close running copies and check the folder and permissions."),"星衡");
            return 1;
        }
    }
}
