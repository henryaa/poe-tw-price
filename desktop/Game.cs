using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Map=System.Collections.Generic.Dictionary<string,object>;

namespace XingHeng {
    sealed class Options {
        public bool Auto=true,Overlay=true,Tray=true,ReuseRegion=false;
        public int Opacity=100;
        public string[] Keys={"Ctrl+D","Ctrl+Alt+D","Shift+Space","Ctrl+Shift+R","Ctrl+Alt+B","Ctrl+Alt+W","Ctrl+Shift+J","Ctrl+Shift+K","Ctrl+Shift+S","Ctrl+Shift+Y","Ctrl+Shift+H","Ctrl+Shift+N","Ctrl+Shift+G"};
        internal static readonly string[] Fields={"quick","locked","menu","scan","dbKey","wikiKey","journey","pinRoute","split","pause","prev","next","board"};
        public static Options Read(Map m){
            var o=new Options();
            if(m==null)return o;
            object x;
            if(m.TryGetValue("autoGame",out x)&&x is bool)o.Auto=(bool)x;
            if(m.TryGetValue("overlay",out x)&&x is bool)o.Overlay=(bool)x;
            if(m.TryGetValue("tray",out x)&&x is bool)o.Tray=(bool)x;
            if(m.TryGetValue("opacity",out x)&&x is int)o.Opacity=Math.Max(80,Math.Min(100,(int)x));
            if(m.TryGetValue("reuseRegion",out x)&&x is bool)o.ReuseRegion=(bool)x;
            var fields=Fields;
            var patterns=new[]{@"^Ctrl\+[DEFGHJKMPQRTUY]$",@"^Ctrl\+Alt\+[DEFGHJKMPQRTUY]$",
                @"^(?:Shift\+Space|Ctrl\+Space|Ctrl\+Shift\+[MF])$",@"^Ctrl\+Shift\+[RDTP]$"};
            for(int i=0;i<fields.Length;i++)
                if(m.TryGetValue(fields[i],out x)&&x is string&&((string)x==""||Regex.IsMatch((string)x,i<4?patterns[i]:i<6?@"\ACtrl\+Alt\+[BILNOWXZ]\z":@"\ACtrl\+Shift\+[ABEFGHIJKLNOQSUWXYZ]\z")))
                    o.Keys[i]=(string)x;
            return o;
        }
    }
    sealed class GameTarget {
        [DllImport("user32.dll")] internal static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
        [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,StringBuilder buf,int length);
        [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h,out Rect r);
        [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h,ref Point p);
        [DllImport("user32.dll")] internal static extern bool SetForegroundWindow(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
        [DllImport("user32.dll")] static extern uint GetClipboardSequenceNumber();
        [DllImport("user32.dll")] static extern IntPtr GetClipboardOwner();
        [DllImport("user32.dll")] static extern bool OpenClipboard(IntPtr window);
        [DllImport("user32.dll")] static extern bool CloseClipboard();
        [DllImport("user32.dll")] static extern IntPtr GetClipboardData(uint format);
        [DllImport("kernel32.dll")] static extern UIntPtr GlobalSize(IntPtr memory);
        [DllImport("kernel32.dll")] static extern IntPtr GlobalLock(IntPtr memory);
        [DllImport("kernel32.dll")] static extern bool GlobalUnlock(IntPtr memory);
        [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
        [DllImport("user32.dll",SetLastError=true)] static extern uint SendInput(uint n,Input[] keys,int size);
        [StructLayout(LayoutKind.Sequential)] struct Rect {public int left,top,right,bottom;}
        // x64 INPUT / KEYBDINPUT，僅組成一次複製，避免修改實體按鍵狀態。
        [StructLayout(LayoutKind.Explicit,Size=40)] struct Input {
            [FieldOffset(0)]public uint type;
            [FieldOffset(8)]public ushort vk;
            [FieldOffset(12)]public uint flags;
        }
        public readonly IntPtr Handle;
        public readonly int Game;
        readonly uint pid;
        GameTarget(IntPtr handle,uint process,int game){Handle=handle;pid=process;Game=game;}
        public static bool Down(int vk){return (GetAsyncKeyState(vk)&0x8000)!=0;}
        internal static int Detect(string process,string title){
            if(!Regex.IsMatch(process,@"^PathOfExile2?(?:[_-]?(?:x64|Steam|egs|kakao|kg|garena|tw))*$",RegexOptions.IgnoreCase))return -1;
            if(Regex.IsMatch(title,@"(?:Path\s*of\s*Exile|流亡黯道|PoE)\s*(?:2|II)\b",RegexOptions.IgnoreCase)
                || Regex.IsMatch(process,"^PathOfExile2",RegexOptions.IgnoreCase))return 2;
            if(Regex.IsMatch(title,@"^(?:Path of Exile|流亡黯道)(?:$|\s*[-–—])",RegexOptions.IgnoreCase))return 1;
            return 0;
        }
        public static GameTarget Foreground(){
            try{
                var h=GetForegroundWindow();uint id;
                if(h==IntPtr.Zero||!IsWindowVisible(h)||IsIconic(h))return null;
                GetWindowThreadProcessId(h,out id);
                if(id==0)return null;
                var title=new StringBuilder(256);GetWindowText(h,title,256);
                using(var p=Process.GetProcessById((int)id)){
                    var game=Detect(p.ProcessName,title.ToString());
                    if(game<0)return null;
                    return new GameTarget(h,id,game);
                }
            }catch{return null;}
        }
        public bool Available(){
            uint now;
            GetWindowThreadProcessId(Handle,out now);
            return pid==now&&IsWindowVisible(Handle)&&!IsIconic(Handle);
        }
        public bool Active(){return Handle==GetForegroundWindow()&&Available();}
        public Rectangle Area(){
            Rect r;Point p=new Point();
            if(!GetClientRect(Handle,out r)||!ClientToScreen(Handle,ref p))return Rectangle.Empty;
            return Rectangle.Intersect(new Rectangle(p.X,p.Y,r.right-r.left,r.bottom-r.top),Screen.FromHandle(Handle).Bounds);
        }
        public Bitmap Grab(out Rectangle bounds){
            bounds=Area();
            if(!Active()||bounds.Width<80||bounds.Height<80||bounds.Width*bounds.Height>36000000)
                throw new InvalidOperationException("請切回遊戲前景，再按畫面辨識鍵。");
            var image=new Bitmap(bounds.Width,bounds.Height);
            try{
                using(var g=Graphics.FromImage(image))g.CopyFromScreen(bounds.Location,Point.Empty,bounds.Size);
                if(!Active())throw new InvalidOperationException("擷取時已切換視窗，本次畫面已捨棄。");
                return image;
            }catch{image.Dispose();throw;}
        }
        static Input Key(ushort key,bool up){return new Input{type=1,vk=key,flags=up?2u:0u};}
        internal string CopyIssue {get;private set;}
        static bool CopyBlocked(){return Down(0x10)||Down(0x5b)||Down(0x5c)||Down(0x43);}
        // 在同一次開啟內確認寫入程式與序號再讀純文字，避免檢查後被其他程式替換。
        // null 表示暫時忙碌，可重讀同一序號。空字串只等下一次更新。
        string ReadGameText(uint changed,bool allowOwnerless){
            CopyIssue="busy";
            if(!OpenClipboard(IntPtr.Zero))return null;
            try{
                if(!Active()||GetClipboardSequenceNumber()!=changed)return "";
                var owner=GetClipboardOwner();
                uint writer;
                CopyIssue="source";
                if(owner==IntPtr.Zero){
                    // 有些遊戲複製不會提供擁有者視窗。先等同一個新序號穩定，再限快查核對完整結構。
                    if(!allowOwnerless)return null;
                }else{
                    if(GetWindowThreadProcessId(owner,out writer)==0||writer!=pid)return "";
                    CopyIssue="format";
                }
                var block=GetClipboardData(13); // CF_UNICODETEXT
                if(block==IntPtr.Zero)return null;
                var chars=(int)Math.Min(16001UL,GlobalSize(block).ToUInt64()/2);
                if(chars<2)return null;
                var ptr=GlobalLock(block);
                if(ptr==IntPtr.Zero)return null;
                string text;
                try{text=Marshal.PtrToStringUni(ptr,chars);}
                finally{GlobalUnlock(block);}
                if(!Active()||GetClipboardSequenceNumber()!=changed||GetClipboardOwner()!=owner)return "";
                int end=text.IndexOf('\0');
                if(end<1)return "";
                text=text.Substring(0,end);
                if(owner==IntPtr.Zero)return CompleteItem(text)?text:"";
                return Regex.IsMatch(text,@"(?m)^(?:稀有度|Rarity)\s*[:：]")?text:"";
            }finally{CloseClipboard();}
        }
        internal static bool CompleteItem(string text){
            if(String.IsNullOrEmpty(text)||text.Length>16000)return false;
            string normalized=text.Replace("\r\n","\n");
            if(Regex.IsMatch(normalized,@"[\x00-\x08\x0B-\x1F]"))return false;
            var lines=normalized.Split('\n');
            if(lines.Length<5)return false;
            bool tw=Regex.IsMatch(lines[0],@"^物品種類 *[:：] *\S.{0,95}$");
            if(!tw&&!Regex.IsMatch(lines[0],@"^Item Class *: *\S.{0,95}$"))return false;
            if(!Regex.IsMatch(lines[1],tw?@"^稀有度 *[:：] *(普通|一般|魔法|稀有|傳奇|通貨|寶石|占卜卡|任務) *$":
                @"^Rarity *: *(Normal|Magic|Rare|Unique|Currency|Gem|Divination Card|Quest) *$"))return false;
            int split=lines[3]=="--------"?3:4;
            if(lines.Length<=split+1||lines[split]!="--------")return false;
            for(int i=2;i<lines.Length;i++){
                string line=lines[i].Trim();
                if(Regex.IsMatch(line,@"(?:物品種類|Item Class|^稀有度|^Rarity)\s*[:：]",RegexOptions.IgnoreCase))return false;
                if(i<split&&(line.Length>160||!Regex.IsMatch(line,@"[\p{L}\p{N}]")))return false;
            }
            return Regex.IsMatch(lines[split+1],@"[\p{L}\p{N}]");
        }
        public async Task<string> CopyOnce(int game,bool quick=false){
            CopyIssue="keys";
            if(!Active()||CopyBlocked())return "";
            // 一代的鎖定快速鍵可能仍按著 Alt，不搶先放開使用者的按鍵。
            if(game==1){
                for(int i=0;i<25&&Down(0x12);i++){
                    await Task.Delay(20);
                    if(!Active())return "";
                }
            }
            var sequence=new List<Input>();
            uint before;
            // 放開熱鍵的瞬間只重建組合，不重送按鍵，也不讓複製退化為 Alt+C。
            for(int attempt=0;;attempt++){
                bool ctrl=Down(0x11),alt=Down(0x12);
                if(game==1&&alt)return "";
                sequence.Clear();
                if(!ctrl)sequence.Add(Key(0x11,false));
                if(game==2&&!alt)sequence.Add(Key(0x12,false));
                sequence.Add(Key(0x43,false));sequence.Add(Key(0x43,true));
                if(game==2&&!alt)sequence.Add(Key(0x12,true));
                if(!ctrl)sequence.Add(Key(0x11,true));
                before=GetClipboardSequenceNumber();
                if(!Active()||CopyBlocked())return "";
                if(ctrl==Down(0x11)&&alt==Down(0x12))break;
                if(attempt==1)return "";
            }
            CopyIssue="input";
            if(SendInput((uint)sequence.Count,sequence.ToArray(),40)!=(uint)sequence.Count)return "";
            CopyIssue="timeout";
            var elapsed=Stopwatch.StartNew();
            uint rejected=before,observed=before;
            // 缺少擁有者時只接受送鍵後第一筆新序號，且必須在短時間內連續觀察到兩次。
            uint firstChange=before;
            for(int i=0;i<50&&elapsed.ElapsedMilliseconds<900;i++){
                await Task.Delay(18);
                if(!Active())return "";
                var changed=GetClipboardSequenceNumber();
                if(changed==before||changed==rejected)continue;
                bool stable=changed==observed;
                if(firstChange==before)firstChange=changed;
                observed=changed;
                bool allowOwnerless=quick&&Game==2&&game==2&&stable&&changed==firstChange&&elapsed.ElapsedMilliseconds<=400;
                var text=ReadGameText(changed,allowOwnerless);
                if(text==null)continue;
                if(text.Length>0){CopyIssue=null;return text;}
                rejected=changed;
            }
            return "";
        }
    }

    // 只向目前的遊戲前景註冊，不安裝全域鍵盤鉤子。
    sealed class GameKeys : NativeWindow, IDisposable {
        [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h,int id,uint mods,uint vk);
        [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h,int id);
        readonly Timer timer=new Timer{Interval=180};
        readonly List<int> installed=new List<int>();
        readonly Action<int,GameTarget> trigger;
        readonly Action<string> warning;
        readonly Action<int> switched;
        IntPtr previous;
        Options settings;
        DateTime examined;
        const int First=0x4290;
        internal const string UniqueChord="Ctrl+Shift+U";
        const int UniqueId=0x42D0;
        readonly Action<GameTarget> unique;
        readonly Action<bool,bool> uniqueState;
        readonly bool uniqueOnly;
        public GameKeys(Action<int,GameTarget> trigger,Action<string> warning,Action<int> switched,
            Action<GameTarget> unique=null,Action<bool,bool> uniqueState=null,bool uniqueOnly=false){
            this.trigger=trigger;this.warning=warning;this.switched=switched;
            this.unique=unique;this.uniqueState=uniqueState;this.uniqueOnly=uniqueOnly;
            CreateHandle(new CreateParams{Caption="XingHeng.Keys",Parent=new IntPtr(-3)});
            timer.Tick+=delegate{Check(false);};
        }
        public void Apply(Options value){settings=value;timer.Start();Check(true);}
        static uint Modifiers(string chord){
            uint mods=0;
            if(chord.Contains("Ctrl+"))mods|=2;
            if(chord.Contains("Alt+"))mods|=1;
            if(chord.Contains("Shift+"))mods|=4;
            return mods;
        }
        static uint VirtualKey(string chord){return chord.EndsWith("+Space")?32u:(uint)chord[chord.Length-1];}
        internal static bool Matches(string chord,IntPtr raw){
            if(string.IsNullOrEmpty(chord))return false;
            uint vk=VirtualKey(chord);
            uint payload=unchecked((uint)raw.ToInt64());
            return vk!=0x43&&(payload>>16)==vk&&(payload&0xbfff)==Modifiers(chord);
        }
        void Release(){foreach(int key in installed)UnregisterHotKey(Handle,key);installed.Clear();}
        internal static bool CanUseUnique(int game,Options o){
            return game==2&&o!=null&&Array.IndexOf(o.Keys,UniqueChord)<0;
        }
        void RegisterUnique(GameTarget target){
            if(unique==null)return;
            bool active=target!=null&&target.Game==2&&target.Active();
            bool enabled=active&&CanUseUnique(target.Game,settings)&&
                RegisterHotKey(Handle,UniqueId,0x4000|Modifiers(UniqueChord),VirtualKey(UniqueChord));
            if(enabled)installed.Add(UniqueId);
            if(uniqueState!=null)uniqueState(enabled,active&&!enabled);
        }
        void Check(bool force){
            var foreground=GameTarget.GetForegroundWindow();
            if(!force&&foreground==previous&&(DateTime.UtcNow-examined).TotalSeconds<4)return;
            bool different=foreground!=previous;
            previous=foreground;examined=DateTime.UtcNow;
            var target=GameTarget.Foreground();
            if(!different&&!force&&target!=null&&installed.Count>0){
                if(unique!=null&&CanUseUnique(target.Game,settings)&&!installed.Contains(UniqueId))RegisterUnique(target);
                return;
            }
            if(!different&&!force&&target==null&&installed.Count==0)return;
            Release();
            if(target==null||uniqueOnly){RegisterUnique(target);return;}
            if(settings.Auto&&target.Game!=0&&different)switched(target.Game);
            var errors=new List<string>();
            for(int i=0;i<settings.Keys.Length;i++){
                if(i>=3&&target.Game==1)continue;
                string chord=settings.Keys[i];if(string.IsNullOrEmpty(chord))continue;
                uint vk=VirtualKey(chord);
                if(vk==0x43)continue;
                if(RegisterHotKey(Handle,First+i,0x4000|Modifiers(chord),vk))installed.Add(First+i);else errors.Add(chord);
            }
            warning(errors.Count==0?"":"熱鍵已被占用，請到設定更改　"+string.Join("、",errors));
            RegisterUnique(target);
        }
        protected override void WndProc(ref Message m){
            if(m.Msg==0x0312){
                var id=m.WParam.ToInt32();
                if(id==UniqueId){
                    if(unique==null||!installed.Contains(id)||!Matches(UniqueChord,m.LParam))return;
                    var target=GameTarget.Foreground();
                    if(target!=null&&target.Handle==previous&&CanUseUnique(target.Game,settings)&&target.Active())unique(target);
                    return;
                }
                if(uniqueOnly)return;
                if(!installed.Contains(id)||!Matches(settings.Keys[id-First],m.LParam))return;
                var game=GameTarget.Foreground();
                if(game!=null&&game.Handle==previous&&game.Active())trigger(id-First,game);
                return;
            }
            base.WndProc(ref m);
        }
        public void Dispose(){timer.Stop();timer.Dispose();Release();DestroyHandle();}
    }
}
