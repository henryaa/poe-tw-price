using System;
using System.Drawing;
using System.IO;
using System.Windows.Forms;

namespace XingHeng {
    sealed partial class PanelWindow {
        readonly string closeFile;
        string closeMode;
        bool exitRequested,inBackground,closeEnglish;

        // 同一台電腦的兩個市場共用選擇。WebView 尚未載入時也能直接處理關窗。
        string ReadCloseMode(){
            try{
                if(File.Exists(closeFile)&&new FileInfo(closeFile).Length<32){
                    var mode=File.ReadAllText(closeFile).Trim();
                    if(mode=="background"||mode=="exit")return mode;
                }
            }catch(IOException){}catch(UnauthorizedAccessException){}
            return "ask";
        }
        void SaveCloseMode(string mode){
            if(mode!="ask"&&mode!="background"&&mode!="exit")return;
            closeMode=mode;
            try{
                Directory.CreateDirectory(Path.GetDirectoryName(closeFile));
                File.WriteAllText(closeFile,mode);
            }catch(Exception ex){
                if(!(ex is IOException||ex is UnauthorizedAccessException))throw;
                MessageBox.Show(this,closeEnglish?"Could not save this choice. It applies only until the app exits.":"無法儲存關窗選擇，這次執行期間仍會套用。",Text);
            }
            Reply(new{type="closeMode",mode=mode});
        }
        void RefreshTray(){
            // 即使平時關掉圖示，也必須留一個能叫回背景主窗的入口。
            tray.Visible=!isolated&&(inBackground||options.Tray);
        }
        void ExitNow(){
            exitRequested=true;
            Close();
        }
        bool KeepRunning(){
            if(dialog)return true;
            if(closeMode=="ask"){
                dialog=true;
                try{
                    using(var choice=new CloseChoice(closeEnglish)){
                        if(isolated)choice.Opacity=0;
                        var answer=choice.ShowDialog(this);
                        if(answer!=DialogResult.Yes&&answer!=DialogResult.No)return true;
                        SaveCloseMode(answer==DialogResult.Yes?"background":"exit");
                    }
                }finally{dialog=false;}
            }
            if(closeMode=="exit")return false;
            HideFloating(false);
            inBackground=true;
            RefreshTray();
            Hide();
            return true;
        }
    }

    sealed class CloseChoice:Form {
        readonly Color gold=Color.FromArgb(236,197,137);
        internal CloseChoice(bool en){
            Text=en?"XingHeng":"星衡";
            ShowInTaskbar=false;ShowIcon=false;
            FormBorderStyle=FormBorderStyle.FixedDialog;
            StartPosition=FormStartPosition.CenterParent;
            MaximizeBox=MinimizeBox=false;
            Font=new Font("Microsoft JhengHei UI",10f);
            AutoScaleDimensions=new SizeF(96,96);
            AutoScaleMode=AutoScaleMode.Dpi;
            BackColor=Color.FromArgb(24,22,18);
            ForeColor=Color.FromArgb(243,235,216);
            ClientSize=new Size(440,286);
            var title=new Label{Text=en?"When you close XingHeng":"關閉視窗時，要怎麼做？",
                ForeColor=gold,Font=new Font(Font.FontFamily,15f,FontStyle.Bold)};
            title.SetBounds(22,18,400,33);Controls.Add(title);
            var hint=new Label{Text=en?"We'll remember your choice. Change it in Settings.":"星衡會記住你的選擇，之後可在「設定」更改。"};
            hint.SetBounds(24,56,396,25);Controls.Add(hint);
            AddChoice("background",en?"Minimize to tray":"縮小至後台",
                en?"Keep alerts and hotkeys active. Double-click the tray icon to return.":"追價和熱鍵繼續運作，雙擊系統匣圖示即可回來。",86,DialogResult.Yes);
            AddChoice("exit",en?"Exit completely":"完全退出",
                en?"Stop alerts and hotkeys until you reopen XingHeng.":"停止追價和熱鍵，保留設定與追價清單。",160,DialogResult.No);
            var cancel=new Button{Name="cancel",Text=en?"Cancel":"取消",DialogResult=DialogResult.Cancel,
                FlatStyle=FlatStyle.Flat,Cursor=Cursors.Hand,ForeColor=gold};
            cancel.FlatAppearance.BorderSize=0;
            cancel.SetBounds(333,237,85,34);Controls.Add(cancel);CancelButton=cancel;
        }
        void AddChoice(string name,string title,string detail,int y,DialogResult result){
            var button=new Button{Name=name,Text=title+Environment.NewLine+detail,AccessibleName=title,
                AccessibleDescription=detail,TextAlign=ContentAlignment.MiddleLeft,Padding=new Padding(10,0,6,0),
                BackColor=Color.FromArgb(40,36,29),FlatStyle=FlatStyle.Flat,Cursor=Cursors.Hand,DialogResult=result};
            button.FlatAppearance.BorderColor=Color.FromArgb(129,104,68);
            button.FlatAppearance.MouseOverBackColor=Color.FromArgb(65,53,35);
            button.SetBounds(22,y,396,65);
            Controls.Add(button);
        }
    }
}
