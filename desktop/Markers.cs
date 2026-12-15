using System;
using System.Diagnostics;
using System.Drawing;
using System.Collections.Generic;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Map=System.Collections.Generic.Dictionary<string,object>;

namespace XingHeng {
    // A frame contains no image or text. The subsequent overlay can only use the geometry
    // of this one manually captured foreground window, for up to 90 seconds.
    sealed class ScanFrame {
        internal readonly string Id=Guid.NewGuid().ToString("N");
        internal readonly GameTarget Source;
        internal readonly Rectangle Area,Region;
        readonly Stopwatch age=Stopwatch.StartNew();
        internal ScanFrame(GameTarget source,Rectangle area,Rectangle region){
            Source=source;Area=area;Region=region;
        }
        internal bool Valid(string id){
            return id==Id&&age.ElapsedMilliseconds<90000&&Source.Game==2&&Source.Available()&&Source.Area()==Area;
        }
    }

    internal sealed class ScanLabels:Form {
        internal sealed class LabelBox {
            internal Rectangle Bounds;
            internal string Text;
            internal bool Review;
        }
        readonly List<LabelBox> labels=new List<LabelBox>();
        readonly Timer pulse=new Timer{Interval=110};
        readonly Stopwatch age=new Stopwatch();
        readonly ScanFrame frame;
        readonly Font labelFont;
        internal static Rectangle Place(Size size,Rectangle source,Size requested,List<Rectangle> busy){
            var screen=new Rectangle(Point.Empty,size);
            if(!screen.Contains(source)||source.Width<2||source.Height<2||requested.Height<12||requested.Width<30)return Rectangle.Empty;
            int h=requested.Height;
            if(size.Height<h+4)return Rectangle.Empty;
            int pad=6;
            int right=size.Width-source.Right-2*pad,left=source.Left-2*pad;
            int y=Math.Max(2,Math.Min(size.Height-h-2,source.Y+(source.Height-h)/2));
            bool preferRight=right>=requested.Width||right>=left;
            foreach(bool side in new[]{preferRight,!preferRight}){
                int w=Math.Min(requested.Width,side?right:left);
                if(w<Math.Min(92,requested.Width))continue;
                var box=new Rectangle(side?source.Right+pad:source.Left-pad-w,y,w,h);
                if(!busy.Exists(b=>b.IntersectsWith(box)))return box;
            }
            return Rectangle.Empty;
        }
        internal static Rectangle ReadRow(Rectangle region,Map row){
            object a,b,c,d;
            if(row==null||!row.TryGetValue("x",out a)||!row.TryGetValue("y",out b)||
              !row.TryGetValue("w",out c)||!row.TryGetValue("h",out d)||
              !(a is int)||!(b is int)||!(c is int)||!(d is int))return Rectangle.Empty;
            int x=(int)a,y=(int)b,w=(int)c,h=(int)d;
            if(x<0||y<0||w<2||h<2||w>region.Width-x||h>region.Height-y)return Rectangle.Empty;
            return new Rectangle(region.X+x,region.Y+y,w,h);
        }
        internal ScanLabels(ScanFrame image,object[] rows,float density){
            frame=image;
            float factor=Math.Min(2f,Math.Max(.85f,density));
            labelFont=new Font("Microsoft JhengHei UI",14f*factor,FontStyle.Bold,GraphicsUnit.Pixel);
            FormBorderStyle=FormBorderStyle.None;StartPosition=FormStartPosition.Manual;
            ShowInTaskbar=false;TopMost=true;DoubleBuffered=true;BackColor=Color.FromArgb(23,19,17);
            Bounds=frame.Area;Opacity=.96;
            var busy=new List<Rectangle>();
            var mask=new Region();
            mask.MakeEmpty();
            foreach(object o in rows){
                var row=o as Map;
                var anchor=ReadRow(frame.Region,row);
                object text,review;
                if(anchor.IsEmpty||!row.TryGetValue("label",out text)||!(text is string))continue;
                string s=Regex.Replace((string)text,@"[\p{C}]","").Trim();
                if(s.Length==0||s.Length>90)continue;
                bool caution=row.TryGetValue("review",out review)&&review is bool&&(bool)review;
                s="快照  "+s;
                int w=TextRenderer.MeasureText(s,labelFont).Width+(int)(20*factor);
                int h=(int)Math.Max(23,Math.Round(28*factor));
                var rect=Place(frame.Area.Size,anchor,new Size(Math.Min(w,(int)(300*factor)),h),busy);
                if(rect.IsEmpty)continue;
                busy.Add(rect);mask.Union(rect);
                labels.Add(new LabelBox{Bounds=rect,Text=s,Review=caution});
            }
            Region=mask;
            pulse.Tick+=delegate{
                if(age.ElapsedMilliseconds>=12000||!frame.Source.Active()||frame.Area!=frame.Source.Area())Dispose();
            };
        }
        internal bool HasLabels{get{return labels.Count!=0;}}
        internal void Present(){age.Restart();Show();pulse.Start();}
        protected override bool ShowWithoutActivation{get{return true;}}
        protected override CreateParams CreateParams{
            get{var cp=base.CreateParams;cp.ExStyle|=0x08000000|0x00000080|0x00000020|0x00080000;return cp;}
        }
        protected override void OnPaint(PaintEventArgs e){
            foreach(var label in labels){
                var r=label.Bounds;
                var ink=label.Review?Color.FromArgb(252,177,130):Color.FromArgb(249,218,151);
                using(var border=new Pen(Color.FromArgb(150,114,65)))
                using(var detail=new SolidBrush(ink)){
                    e.Graphics.DrawRectangle(border,r.X,r.Y,r.Width-1,r.Height-1);
                    e.Graphics.FillRectangle(detail,r.X,r.Y+2,3,r.Height-4);
                }
                r.Inflate(-7,0);
                TextRenderer.DrawText(e.Graphics,label.Text,labelFont,r,ink,TextFormatFlags.NoPrefix|
                    TextFormatFlags.SingleLine|TextFormatFlags.VerticalCenter|TextFormatFlags.EndEllipsis);
            }
        }
        protected override void Dispose(bool disposing){
            if(disposing){pulse.Dispose();if(labelFont!=null)labelFont.Dispose();}
            base.Dispose(disposing);
        }
    }
    sealed partial class PanelWindow {
        ScanFrame lastFrame;
        ScanLabels marks;
        void ClearMarks(){
            lastFrame=null;
            if(marks!=null){if(!marks.IsDisposed)marks.Dispose();marks=null;}
            if(card!=null)card.Suspended=false;
        }
        async Task ShowMarks(Map data){
            var frame=lastFrame;
            var rows=data["rows"] as object[];
            if(isolated||closed||dialog||selectedGame!=2||frame==null||!frame.Valid(data["frame"] as string)||
              rows==null||rows.Length==0||rows.Length>24){
                Reply(new{type="toast",text="這次畫面已失效。請保持遊戲視窗大小與位置，再按一次辨識鍵。"});return;
            }
            float scale;
            using(var g=Graphics.FromHwnd(frame.Source.Handle))scale=g.DpiX/96f;
            var labelWindow=new ScanLabels(frame,rows,scale);
            if(!labelWindow.HasLabels){
                labelWindow.Dispose();
                Reply(new{type="toast",text="文字旁沒有足夠空間，請在查價器內查看辨識結果。"});return;
            }
            lastFrame=null;marks=labelWindow;
            if(card!=null)card.Suspended=true;
            labelWindow.Disposed+=delegate{if(marks==labelWindow&&card!=null)card.Suspended=false;};
            Reply(new{type="marksAccepted"});
            HidePanel();
            if(!frame.Source.Active()&&frame.Source.Available())GameTarget.SetForegroundWindow(frame.Source.Handle);
            await Task.Delay(110);
            if(closed||labelWindow.IsDisposed)return;
            if(frame.Source.Active()&&frame.Valid(frame.Id))labelWindow.Present();
            else{
                labelWindow.Dispose();
                if(!closed){ShowMain();Reply(new{type="toast",text="未能回到原本的遊戲視窗，已取消標記。"});}
            }
        }
    }
}
