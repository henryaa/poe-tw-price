using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Windows.Forms;

namespace XingHeng {
    // Only a manually selected local Client.txt can be followed. Never forward raw log lines or names.
    sealed class TrailReader:IDisposable {
        internal sealed class Event {
            public string area="",at="";
            public int level;
        }
        static readonly Regex Area=new Regex(@"\A(?:(?<stamp>\d{4}[/\-]\d\d[/\-]\d\d \d\d:\d\d:\d\d)[^\[\]\n\r]{0,100})?\[DEBUG Client \d+\] Generating level \d+ area ""(?<zone>[a-zA-Z0-9_]{1,100})""(?:\s|$)");
        static readonly Regex Level=new Regex(@"\A(?:(?<stamp>\d{4}[/\-]\d\d[/\-]\d\d \d\d:\d\d:\d\d)[^\[\]\n\r]{0,100})?\[INFO Client \d+\] : [^\s()（）]{1,80} ?[(（][^()（）]{1,60}[)）] ?(?:is now level|現在等級|目前等級[：:]) ?(?<lv>\d{1,3})\s*\z");
        static readonly Regex ZoneId=new Regex(@"\AG[1-6]_[A-Za-z0-9_]{1,40}\z");
        internal static Event Parse(string raw){
            if(string.IsNullOrEmpty(raw)||raw.Length>640)return null;
            var text=raw.TrimStart('\uFEFF').TrimEnd('\r');
            var m=Area.Match(text);
            if(m.Success){
                var id=m.Groups["zone"].Value;
                return new Event{area=ZoneId.IsMatch(id)?id:"outside",at=m.Groups["stamp"].Value};
            }
            var lv=Level.Match(text);
            int n;
            if(lv.Success&&int.TryParse(lv.Groups["lv"].Value,out n)&&n>0&&n<=100)
                return new Event{level=n,at=lv.Groups["stamp"].Value};
            return null;
        }
        readonly Timer poll=new Timer{Interval=900};
        readonly string path;
        readonly int ticket;
        readonly Action<object> reply;
        readonly byte[] chunk=new byte[16384],line=new byte[2400];
        DateTime created;
        long offset;
        int used,errors;
        bool overflow,initial=true,prior,closed;
        internal TrailReader(string source,int id,Action<object> send){
            var abs=Path.GetFullPath(source);
            if(!string.Equals(Path.GetFileName(abs),"Client.txt",StringComparison.OrdinalIgnoreCase)||
               abs.StartsWith(@"\\")||new DriveInfo(Path.GetPathRoot(abs)).DriveType==DriveType.Network)
                throw new ArgumentException();
            path=abs;ticket=id;reply=send;
            poll.Tick+=delegate{Check();};
        }
        internal void Start(){Check();if(!closed)poll.Start();}
        void Check(){
            if(closed)return;
            try{Advance();errors=0;}
            catch{
                if(initial||++errors>=5){
                    Dispose();
                    reply(new {type="locationLog",ticket,error="無法繼續讀取 Client.txt，已中斷。請檢查檔案或重新連結。"});
                }
            }
        }
        internal void Advance(){
            if(closed)return;
            var birth=File.GetCreationTimeUtc(path);
            using(var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.ReadWrite|FileShare.Delete)){
                long end=file.Length;
                bool reset=initial||end<offset||created!=birth||end-offset>1048576;
                if(reset){
                    created=birth;offset=Math.Max(0,end-524288);
                    used=0;overflow=offset!=0;prior=true;
                }
                file.Position=offset;
                Event last=null;
                int n;
                while(file.Position<end&&(n=file.Read(chunk,0,(int)Math.Min(end-file.Position,chunk.Length)))>0){
                    for(int i=0;i<n;i++){
                        if(chunk[i]!=10){
                            if(used<line.Length)line[used++]=chunk[i];else overflow=true;
                            continue;
                        }
                        var hit=overflow?null:Parse(Encoding.UTF8.GetString(line,0,used));
                        if(hit!=null){
                            if(reset||prior){if(hit.area!="")last=hit;}
                            else reply(new {type="locationLog",ticket,area=hit.area,level=hit.level,at=hit.at,initial=false});
                        }
                        used=0;overflow=false;prior=false;
                    }
                }
                offset=file.Position;
                if(reset){
                    prior=used>0||overflow;
                    reply(new {type="locationLog",ticket,area=last==null?"":last.area,at=last==null?"":last.at,initial=true,reset=!initial});
                }else if(last!=null)reply(new {type="locationLog",ticket,area=last.area,at=last.at,initial=true});
                initial=false;
                Array.Clear(chunk,0,chunk.Length);
                if(used<line.Length)Array.Clear(line,used,line.Length-used);
            }
        }
        public void Dispose(){
            if(closed)return;
            closed=true;poll.Stop();poll.Dispose();
            Array.Clear(chunk,0,chunk.Length);Array.Clear(line,0,line.Length);
        }
    }
}
