using System;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;
using Map=System.Collections.Generic.Dictionary<string,object>;

namespace XingHeng {
    // 小卡不取得焦點，也不在遊戲外顯示。
    internal sealed class TrailCard:Form {
        readonly Timer pulse=new Timer{Interval=350};
        readonly Stopwatch timer=new Stopwatch();
        string title,status,task,extra,next,clock,corner;
        bool running,remaining;
        long ms;
        int scale=100;
        readonly bool isolated;
        public TrailCard(bool hidden){
            isolated=hidden;
            FormBorderStyle=FormBorderStyle.None;
            StartPosition=FormStartPosition.Manual;
            ShowInTaskbar=false;TopMost=true;DoubleBuffered=true;
            BackColor=Color.FromArgb(20,17,14);Opacity=hidden?0:.94;
            pulse.Tick+=delegate{Align();};
        }
        protected override bool ShowWithoutActivation{get{return true;}}
        protected override CreateParams CreateParams{
            get{var cp=base.CreateParams;cp.ExStyle|=0x08000000|0x00000080|0x00000020|0x00080000;return cp;}
        }
        static string Line(Map m,string key){
            var s=Convert.ToString(m[key]).Replace('\r',' ').Replace('\n',' ').Replace('\t',' ');
            return s.Length>330?s.Substring(0,330):s;
        }
        public void Apply(Map data){
            title=Line(data,"title");status=Line(data,"status");task=Line(data,"task");
            extra=Line(data,"extra");next=Line(data,"next");clock=Line(data,"clock");
            running=data["running"] is bool&&(bool)data["running"];
            remaining=data["remaining"] is bool&&(bool)data["remaining"];
            ms=Math.Min(315360000000L,Math.Max(0L,Convert.ToInt64(data["ms"])));
            scale=Math.Min(120,Math.Max(85,Convert.ToInt32(data["size"])));
            corner=Line(data,"corner");
            timer.Restart();
            if(!isolated){Align();pulse.Start();}
        }
        internal static Rectangle Place(Rectangle b,string pos,float size){
            int pad=Math.Min(18,Math.Max(0,Math.Min(b.Width,b.Height)/20));
            int width=Math.Min((int)(350*size),b.Width-2*pad),height=Math.Min((int)(178*size),b.Height-2*pad);
            if(width<212||height<108)return Rectangle.Empty;
            return new Rectangle(pos.EndsWith("l")?b.Left+pad:b.Right-width-pad,
                pos.StartsWith("b")?b.Bottom-height-pad:b.Top+pad,width,height);
        }
        bool suspended;
        public bool Suspended{
            set{suspended=value;if(value)Hide();}
        }
        void Align(){
            if(suspended)return;
            try{
                var target=GameTarget.Foreground();
                if(target==null||target.Game!=2){Hide();return;}
                var box=target.Area();
                float factor;
                using(var g=Graphics.FromHwnd(target.Handle))factor=scale/100f*g.DpiX/96f;
                var rect=Place(box,corner,factor);
                if(rect.IsEmpty||!target.Active()){Hide();return;}
                if(Bounds!=rect)Bounds=rect;
                if(!Visible)Show();
                Invalidate();
            }catch{Hide();}
        }
        internal string TimeText(){
            long value=running?(remaining?Math.Max(0,ms-timer.ElapsedMilliseconds):ms+timer.ElapsedMilliseconds):ms;
            if(remaining&&value==0)return "時間到";
            long sec=value/1000;
            return (sec/3600).ToString("00")+":"+((sec/60)%60).ToString("00")+":"+(sec%60).ToString("00");
        }
        protected override void OnPaint(PaintEventArgs e){
            base.OnPaint(e);
            var rect=ClientRectangle;
            float zoom=Math.Min(rect.Width/350f,rect.Height/178f);
            if(zoom<.4f)return;
            using(var border=new Pen(Color.FromArgb(153,117,66)))
            using(var head=new Font("Microsoft JhengHei UI",16*zoom,FontStyle.Bold,GraphicsUnit.Pixel))
            using(var sub=new Font("Microsoft JhengHei UI",13*zoom,GraphicsUnit.Pixel))
            using(var numbers=new Font("Consolas",18*zoom,FontStyle.Bold,GraphicsUnit.Pixel)){
                e.Graphics.DrawRectangle(border,0,0,rect.Width-1,rect.Height-1);
                e.Graphics.DrawLine(border,12*zoom,52*zoom,rect.Width-12*zoom,52*zoom);
                var gold=Color.FromArgb(245,201,137);var ink=Color.FromArgb(233,221,199);
                var muted=Color.FromArgb(190,177,151);var teal=Color.FromArgb(123,209,191);
                Action<string,Font,Color,int,int,int,int> line=(text,font,color,x,y,w,h)=>{
                    TextRenderer.DrawText(e.Graphics,text,font,new Rectangle((int)(x*zoom),(int)(y*zoom),(int)(w*zoom),(int)(h*zoom)),
                        color,TextFormatFlags.NoPrefix|TextFormatFlags.NoPadding|TextFormatFlags.EndEllipsis|
                        (h>30?TextFormatFlags.WordBreak:TextFormatFlags.SingleLine));
                };
                line(title,head,gold,13,9,322,23);line(status,sub,muted,13,32,322,19);
                line(task,sub,ink,13,59,322,39);line(extra,sub,muted,13,100,322,20);
                line(next,sub,teal,13,122,322,20);
                line(clock,sub,gold,13,149,192,20);line(TimeText(),numbers,ink,225,147,118,24);
            }
        }
        public void Stop(){pulse.Stop();timer.Reset();Hide();}
        protected override void Dispose(bool disposing){if(disposing)pulse.Dispose();base.Dispose(disposing);}
    }
}
