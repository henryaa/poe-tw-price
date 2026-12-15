using System;
using System.Drawing;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Map=System.Collections.Generic.Dictionary<string,object>;

namespace XingHeng {
    sealed partial class PanelWindow {
        TrailReader logs;
        TrailCard card;
        Size previousSize;
        Rectangle previousRegion;
        internal static bool Reusable(Size current,Size saved,Rectangle box){
            return current==saved&&box.Width>=12&&box.Height>=12&&box.X>=0&&box.Y>=0&&
                box.Width<=current.Width-box.X&&box.Height<=current.Height-box.Y;
        }
        internal static bool CanReadBook(string url){
            if(string.IsNullOrWhiteSpace(url)||url.Length>680)return false;
            var match=Regex.Match(url,@"\Ahttps://(?:poe2db\.tw/tw/|www\.poe2wiki\.net/wiki/)((?:[A-Za-z0-9_\-~.]|%[A-Fa-f0-9]{2}){1,450})(?:#ModifiersCalc)?\z");
            if(!match.Success)return false;
            var segment=Uri.UnescapeDataString(match.Groups[1].Value);
            return segment.Length<=170&&Regex.IsMatch(segment,@"[a-zA-Z0-9]")&&
                !Regex.IsMatch(segment,@"[\x00-\x1F\\/:?#%""<>]|^\.+$");
        }
        void StopLog(){
            if(logs!=null){logs.Dispose();logs=null;}
        }
        void StopJourney(){
            ClearMarks();StopLog();
            if(card!=null){card.Dispose();card=null;}
        }
        void SetCard(Map m){
            if(!(m["enabled"] is bool&&(bool)m["enabled"])){
                if(card!=null)card.Stop();
                return;
            }
            if(card==null)card=new TrailCard(isolated);
            card.Apply(m);
        }
        void FollowLog(string path,int ticket){
            StopLog();
            logs=new TrailReader(path,ticket,Reply);
            logs.Start();
        }
        void ChooseTrail(int ticket){
            dialog=true;
            try{
                using(var f=new OpenFileDialog{Title="選取二代遊戲記錄　·　logs\\Client.txt",Filter="遊戲記錄檔|Client.txt",CheckFileExists=true,RestoreDirectory=true}){
                    if(f.ShowDialog(floating.Visible?(Form)floating:this)!=DialogResult.OK||selectedGame!=2||closed){
                        Reply(new {type="locationLog",ticket,stopped=true});return;
                    }
                    FollowLog(f.FileName,ticket);
                }
            }catch{Reply(new {type="locationLog",ticket,error="請選擇本機二代遊戲 logs 資料夾的 Client.txt。"});}
            finally{dialog=false;}
        }
    }
}
