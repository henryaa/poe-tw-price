using System;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Diagnostics;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows.Forms;

[assembly: AssemblyTitle("星衡 · 安裝")]
[assembly: AssemblyVersion("1.6.5.0")]
[assembly: AssemblyProduct("XingHeng Setup")]
[assembly: AssemblyCompany("henryaa")]

namespace XingHengSetup {
    static class Package {
        internal const string Revision="1.6.5";
        internal static string VersionPath(string root){
            return Path.GetFullPath(Path.Combine(root,"XingHeng","v"+Revision));
        }
        internal static string Install(string root){
            var output=VersionPath(root);
            if(Directory.Exists(output)&&Directory.EnumerateFileSystemEntries(output).Any())
                throw new IOException("這個版本的目錄已有檔案。請使用原有版本，或選擇另一個位置。");
            if(output.Length>205)throw new IOException("路徑太長，請選較短的安裝路徑。");
            if(!Path.IsPathRooted(root)||!Directory.Exists(root))throw new IOException("請選擇已存在的資料夾。");
            var parent=Path.GetDirectoryName(output);
            foreach(string dir in new[]{parent,output})if(Directory.Exists(dir)&&(File.GetAttributes(dir)&FileAttributes.ReparsePoint)!=0)
                throw new IOException("目的地含資料夾連結，請選擇一般目錄。");
            var input=Assembly.GetExecutingAssembly().GetManifestResourceStream("XingHeng.package");
            if(input==null)throw new InvalidDataException("安裝包不完整。");
            using(input)
            using(var zip=new ZipArchive(input,ZipArchiveMode.Read)){
                string[] mandatory={"XingHeng.exe","WebView2Loader.dll","Microsoft.Web.WebView2.Core.dll","Microsoft.Web.WebView2.WinForms.dll","LICENSE","NOTICE.md","README.md"};
                if(mandatory.Any(f=>zip.GetEntry(f)==null))throw new InvalidDataException("安裝包缺少必要的檔案。");
                foreach(var e in zip.Entries){
                    var rel=e.FullName.Replace('\\','/');
                    if(!mandatory.Contains(rel)&&!System.Text.RegularExpressions.Regex.IsMatch(rel,@"\Alicenses/[A-Za-z0-9_-]+\.(txt|MIT)\z"))
                        throw new InvalidDataException("安裝包包含未預期的內容。");
                }
                Directory.CreateDirectory(Path.Combine(output,"licenses"));
                foreach(var e in zip.Entries){
                    string full=Path.GetFullPath(Path.Combine(output,e.FullName));
                    if(!full.StartsWith(output+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
                    using(var stream=e.Open())
                    using(var file=new FileStream(full,FileMode.CreateNew,FileAccess.Write,FileShare.None))stream.CopyTo(file);
                }
            }
            return Path.Combine(output,"XingHeng.exe");
        }
        internal static void Link(string shortcut,string exe){
            if(File.Exists(shortcut))throw new IOException("相同名稱的捷徑已存在，已保留原檔。");
            object obj=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell",true));
            dynamic shell=obj;
            dynamic link=shell.CreateShortcut(shortcut);
            try{
                link.TargetPath=exe;
                link.WorkingDirectory=Path.GetDirectoryName(exe);
                link.Description="星衡 · 台服查價器";
                link.IconLocation=exe+",0";
                link.Save();
            }finally{
                Marshal.FinalReleaseComObject((object)link);
                Marshal.FinalReleaseComObject(obj);
            }
        }
    }

    sealed class Setup : Form {
        readonly TextBox target=new TextBox();
        readonly CheckBox menu=new CheckBox();
        readonly Button install=new Button();
        readonly Button browse=new Button();
        readonly Label note=new Label();
        string exe;
        static readonly Color Gold=Color.FromArgb(236,197,137);
        static readonly Color Ink=Color.FromArgb(24,22,18);

        [STAThread]static void Main(){
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Setup());
        }
        Button ActionButton(Button control,string label,int x,int y,int width,bool accent){
            control.FlatStyle=FlatStyle.Flat;control.Text=label;
            control.SetBounds(x,y,width,38);control.BackColor=accent?Gold:BackColor;
            control.ForeColor=accent?Ink:Gold;control.FlatAppearance.BorderColor=Gold;
            control.Cursor=Cursors.Hand;
            Controls.Add(control);return control;
        }
        Label Line(Label control,string text,int x,int y,int width,int height,Color color){
            control.Text=text;control.SetBounds(x,y,width,height);control.ForeColor=color;
            Controls.Add(control);return control;
        }
        public Setup(){
            Text="星衡　·　Windows 安裝";
            Icon=Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            BackColor=Ink;ForeColor=Color.WhiteSmoke;Font=new Font("Microsoft JhengHei UI",10f);
            StartPosition=FormStartPosition.CenterScreen;
            AutoScaleMode=AutoScaleMode.Dpi;
            AutoScaleDimensions=new SizeF(96,96);
            FormBorderStyle=FormBorderStyle.FixedDialog;MinimizeBox=true;MaximizeBox=false;
            ClientSize=new Size(550,380);
            var title=Line(new Label(),"星衡   ｜   聽潮  v"+Package.Revision,26,22,500,40,Gold);
            title.Font=new Font(Font.FontFamily,18f,FontStyle.Bold);
            Line(new Label(),"流亡黯道一代、二代台服查價器。僅安裝在你選的位置。",28,75,492,28,ForeColor);
            Line(new Label(),"安裝位置",28,120,440,25,Gold);
            target.SetBounds(28,153,395,30);
            target.Text=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            Controls.Add(target);
            ActionButton(browse,"瀏覽",438,146,82,false).Click+=delegate{
                using(var dir=new FolderBrowserDialog{Description="選擇安裝位置",SelectedPath=target.Text}){
                    if(dir.ShowDialog(this)==DialogResult.OK)target.Text=dir.SelectedPath;
                }
            };
            menu.Text="在目前使用者的「開始」選單建立捷徑";
            menu.Checked=true;menu.SetBounds(28,190,480,30);Controls.Add(menu);
            Line(note,"將建立 XingHeng\\v"+Package.Revision+"，不覆蓋舊版。需要 Windows x64、.NET Framework 4.8 與 WebView2。",28,230,495,74,Color.FromArgb(203,191,164));
            ActionButton(install,"安裝星衡",357,315,163,true).Click+=Install;
            ActionButton(new Button(),"關閉",230,315,110,false).Click+=delegate{Close();};
        }
        void Install(object sender,EventArgs e){
            try{
                if(exe!=null){
                    Process.Start(new ProcessStartInfo(exe){WorkingDirectory=Path.GetDirectoryName(exe),UseShellExecute=true});
                    Close();return;
                }
                exe=Package.Install(target.Text.Trim());
                target.Text=Path.GetDirectoryName(exe);target.ReadOnly=true;browse.Enabled=false;menu.Enabled=false;
                note.Text="安裝完成。要移除時，關閉程式並移除這個版本目錄及對應捷徑。";
                install.Text="開啟星衡";
                if(menu.Checked){
                    var shortcut=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"星衡 v"+Package.Revision+".lnk");
                    try{Package.Link(shortcut,exe);}
                    catch{note.Text="程式已安裝，未建立捷徑。可從上方目錄執行 XingHeng.exe。";}
                }
            }catch(Exception ex){MessageBox.Show(this,ex.Message,"星衡",MessageBoxButtons.OK,MessageBoxIcon.Information);}
        }
    }
}
