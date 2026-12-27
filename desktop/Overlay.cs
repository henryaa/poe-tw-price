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
            BackColor=Color.FromArgb(16,15,13);
            FormBorderStyle=FormBorderStyle.None;
            StartPosition=FormStartPosition.Manual;
            ShowInTaskbar=false;TopMost=true;
            timer.Tick+=delegate{Watch();};
            FormClosing+=delegate(object s,FormClosingEventArgs e){
                if(e.CloseReason==CloseReason.UserClosing){e.Cancel=true;close();}
            };
        }
        internal static Size MinimumPanel(float scale){
            return new Size((int)Math.Ceiling(390*scale),(int)Math.Ceiling(330*scale));
        }
        internal static Rectangle Place(Point point,Rectangle area,float scale){
            return PlaceSized(point,area,scale,Size.Empty);
        }
        internal static Rectangle PlaceSized(Point point,Rectangle area,float scale,Size preferred){
            var w=Math.Min(area.Width,(int)((preferred.IsEmpty?1000:preferred.Width)*scale));
            var h=Math.Min(area.Height,(int)((preferred.IsEmpty?715:preferred.Height)*scale));
            int gap=(int)(12*scale);
            int pos=point.X+gap;
            if(pos+w>area.Right && point.X-w-gap>=area.Left)pos=point.X-w-gap;
            int x=Math.Max(area.Left,Math.Min(pos,area.Right-w));
            int y=Math.Max(area.Top,Math.Min(area.Bottom-h,point.Y-(int)(110*scale)));
            return new Rectangle(x,y,w,h);
        }
        // 只移動本次顯示的快查或鎖定浮窗。每個位移都從按下時的原點重算，避免相加造成漂移。
        public int MoveSession {get;private set;}
        Rectangle moveOrigin;
        bool moving;
        string edge;
        Size preferredSize;
        Rectangle resizeArea;
        float scale=1;
        internal static Rectangle StayVisible(Rectangle bounds,Rectangle work){
            if(work.Width<=0||work.Height<=0)return bounds;
            int w=Math.Min(bounds.Width,work.Width),h=Math.Min(bounds.Height,work.Height);
            int x=Math.Max(work.Left,Math.Min(bounds.Left,work.Right-w));
            int y=Math.Max(work.Top,Math.Min(bounds.Top,work.Bottom-h));
            return new Rectangle(x,y,w,h);
        }
        internal static Rectangle Shift(Rectangle origin,int dx,int dy,float dpiScale){
            return new Rectangle(origin.X+(int)Math.Round(dx*dpiScale),origin.Y+(int)Math.Round(dy*dpiScale),
                origin.Width,origin.Height);
        }
        static string ResizeEdge(string phase){
            switch(phase){
                case "resize":return "se";
                case "resize-n":case "resize-ne":case "resize-e":case "resize-se":
                case "resize-s":case "resize-sw":case "resize-w":case "resize-nw":return phase.Substring(7);
                default:return null;
            }
        }
        // 固定另一側的螢幕座標，避免左、上拉到最小尺寸時整個視窗漂移。
        internal static Rectangle Stretch(Rectangle origin,Rectangle area,Size min,string side,int dx,int dy){
            int l=origin.Left,r=origin.Right,t=origin.Top,b=origin.Bottom;
            if(side.Contains("w"))l=Math.Max(area.Left,Math.Min(l+dx,r-min.Width));
            if(side.Contains("e"))r=Math.Min(area.Right,Math.Max(r+dx,l+min.Width));
            if(side.Contains("n"))t=Math.Max(area.Top,Math.Min(t+dy,b-min.Height));
            if(side.Contains("s"))b=Math.Min(area.Bottom,Math.Max(b+dy,t+min.Height));
            return Rectangle.FromLTRB(l,t,r,b);
        }
        void EndMove(){
            if(!moving)return;
            moving=false;
            entered=true;left=DateTime.UtcNow;
            // 放開時才收回工作區，拖過兩個螢幕的交界時不會卡住。
            var bounds=Bounds;
            Bounds=StayVisible(bounds,Screen.FromRectangle(bounds).WorkingArea);
        }
        internal void Drag(int session,string phase,int dx,int dy){
            if(!Visible||session!=MoveSession)return;
            var side=ResizeEdge(phase);
            if(phase=="start"||side!=null){
                edge=side;
                if(edge!=null)resizeArea=Screen.FromControl(this).WorkingArea;
                moveOrigin=Bounds;moving=true;
                return;
            }
            if(!moving)return;
            if(phase=="cancel"){EndMove();return;}
            if(phase!="move"&&phase!="end")return;
            if(dx< -131072||dx>131072||dy< -131072||dy>131072){EndMove();return;}
            var next=Shift(moveOrigin,dx,dy,scale);
            if(edge!=null){
                var bounds=Stretch(moveOrigin,resizeArea,MinimumPanel(scale),edge,next.X-moveOrigin.X,next.Y-moveOrigin.Y);
                if(bounds!=Bounds)Bounds=bounds;
                if(phase=="end")preferredSize=new Size((int)Math.Round(Width/scale),(int)Math.Round(Height/scale));
            }else if(next.Location!=Location)Location=next.Location;
            if(phase=="end")EndMove();
        }
        public void Display(GameTarget source,Control ui,bool pin,int opacity){
            Source=source;
            var point=Cursor.Position;
            var area=Screen.FromPoint(point).WorkingArea;
            using(var gfx=CreateGraphics())scale=Math.Max(1f,gfx.DpiX/96f);
            Bounds=PlaceSized(point,area,scale,preferredSize);
            Opacity=source==null?0:opacity/100d;
            if(!Controls.Contains(ui))Controls.Add(ui);
            Reset(pin);
            if(!Visible)Show();
            if(pin&&source!=null){Activate();ui.Focus();}
            timer.Start();
        }
        public void Reset(bool locked){
            EndMove();MoveSession++;
            Locked=locked;entered=false;opened=left=DateTime.UtcNow;
        }
        public void Dismiss(){
            timer.Stop();
            moving=false;Locked=false;MoveSession++;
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
            // 保留遊戲失焦與 Esc 收起，僅暫停游標移出的倒數。
            if(Locked||moving)return;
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
