using System;
using System.Drawing;
using System.Windows.Forms;

namespace XingHeng {
    sealed class Overlay : Form {
        protected override bool ShowWithoutActivation {get{return true;}}
        readonly Timer timer=new Timer{Interval=80};
        readonly Action close;
        public bool Locked {get;private set;}
        public GameTarget Source {get;private set;}
        DateTime opened,left;
        bool entered;
        public Overlay(Action close){
            this.close=close;
            Text="星衡 · 查價面板";
            BackColor=Color.FromArgb(10,17,27);
            FormBorderStyle=FormBorderStyle.None;
            StartPosition=FormStartPosition.Manual;
            ShowInTaskbar=false;TopMost=true;
            timer.Tick+=delegate{Watch();};
            FormClosing+=delegate(object s,FormClosingEventArgs e){
                if(e.CloseReason==CloseReason.UserClosing){e.Cancel=true;close();}
            };
        }
        internal static Rectangle Place(Point point,Rectangle area,float scale){
            var w=Math.Min(area.Width,(int)(1000*scale));
            var h=Math.Min(area.Height,(int)(715*scale));
            int gap=(int)(12*scale);
            int pos=point.X+gap;
            if(pos+w>area.Right && point.X-w-gap>=area.Left)pos=point.X-w-gap;
            int x=Math.Max(area.Left,Math.Min(pos,area.Right-w));
            int y=Math.Max(area.Top,Math.Min(area.Bottom-h,point.Y-(int)(110*scale)));
            return new Rectangle(x,y,w,h);
        }
        public void Display(GameTarget source,Control ui,bool pin,int opacity){
            Source=source;
            var point=Cursor.Position;
            var area=Screen.FromPoint(point).WorkingArea;
            float scale=1;
            using(var gfx=CreateGraphics())scale=Math.Max(1f,gfx.DpiX/96f);
            Bounds=Place(point,area,scale);
            Opacity=source==null?0:opacity/100d;
            if(!Controls.Contains(ui))Controls.Add(ui);
            Reset(pin);
            if(!Visible)Show();
            if(pin&&source!=null){Activate();ui.Focus();}
            timer.Start();
        }
        public void Reset(bool locked){
            Locked=locked;entered=false;opened=left=DateTime.UtcNow;
        }
        public void Dismiss(){
            timer.Stop();
            Hide();Source=null;
        }
        void Watch(){
            if(!Visible)return;
            var now=DateTime.UtcNow;
            bool focused=ContainsFocus;
            if(Source!=null&&!Source.Active()&&!focused && (now-opened).TotalMilliseconds>500){
                close();return;
            }
            if(Source!=null&&!focused&&GameTarget.Down(0x1b)){close();return;}
            if(Locked)return;
            if(Bounds.Contains(Cursor.Position)){entered=true;left=now;return;}
            if(GameTarget.Down(0x11)){left=now;return;}
            if((now-left).TotalMilliseconds>(entered?420:2200))close();
        }
        protected override void Dispose(bool disposing){
            if(disposing)timer.Dispose();
            base.Dispose(disposing);
        }
    }
}
