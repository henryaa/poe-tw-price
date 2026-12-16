using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace XingHeng {
    // 只有浮窗裡的 WebView 處理輸入和查詢。主窗交給桌面合成器即時顯示同一份內容。
    sealed partial class PanelWindow {
        [StructLayout(LayoutKind.Sequential)]
        struct MirrorRect { public int Left,Top,Right,Bottom; }
        [StructLayout(LayoutKind.Sequential)]
        struct MirrorProperties {
            public uint Flags;
            public MirrorRect Destination,Source;
            public byte Opacity;
            public int Visible,ClientOnly;
        }
        [DllImport("dwmapi.dll")] static extern int DwmRegisterThumbnail(IntPtr destination,IntPtr source,out IntPtr preview);
        [DllImport("dwmapi.dll")] static extern int DwmUpdateThumbnailProperties(IntPtr preview,ref MirrorProperties properties);
        [DllImport("dwmapi.dll")] static extern int DwmUnregisterThumbnail(IntPtr preview);
        const uint DestinationRect=1,ShowPreview=8,ClientOnly=16;
        IntPtr mirror;
        bool changingPanel;
        int MirrorBar {get{return Math.Max(36,Font.Height+18);}}
        internal static Rectangle PreviewArea(Size client,Size source,int bar){
            int height=client.Height-bar;
            if(height<=0||client.Width<=0||source.Width<=0||source.Height<=0)return Rectangle.Empty;
            double ratio=Math.Min(client.Width/(double)source.Width,height/(double)source.Height);
            int w=(int)Math.Round(source.Width*ratio),h=(int)Math.Round(source.Height*ratio);
            return new Rectangle((client.Width-w)/2,bar+(height-h)/2,w,h);
        }
        void DetachMirror(){
            if(mirror!=IntPtr.Zero){DwmUnregisterThumbnail(mirror);mirror=IntPtr.Zero;}
            Invalidate();
        }
        void LayoutMirror(){
            if(closed||changingPanel||!floating.Visible||!IsHandleCreated)return;
            var rect=PreviewArea(ClientSize,floating.ClientSize,MirrorBar);
            if(WindowState==FormWindowState.Minimized||rect.IsEmpty){DetachMirror();return;}
            try{
                if(mirror==IntPtr.Zero){
                    IntPtr id;
                    if(DwmRegisterThumbnail(Handle,floating.Handle,out id)!=0){Invalidate();return;}
                    mirror=id;
                }
                var props=new MirrorProperties {
                    Flags=DestinationRect|ShowPreview|ClientOnly,Visible=1,ClientOnly=1,
                    Destination=new MirrorRect {Left=rect.Left,Top=rect.Top,Right=rect.Right,Bottom=rect.Bottom}
                };
                if(DwmUpdateThumbnailProperties(mirror,ref props)!=0)DetachMirror();
            }catch(DllNotFoundException){mirror=IntPtr.Zero;}
             catch(EntryPointNotFoundException){mirror=IntPtr.Zero;}
            Invalidate();
        }
        void ConnectMirror(){
            Resize+=delegate{LayoutMirror();};
            floating.ClientSizeChanged+=delegate{LayoutMirror();};
            HandleDestroyed+=delegate{DetachMirror();};
            Activated+=delegate{
                if(closed||changingPanel||!floating.Visible||dialog)return;
                // 等到視窗切換完成才接回原控制項，避免把啟用視窗的點擊誤送到掛單。
                BeginInvoke((Action)delegate{
                    if(!closed&&ActiveForm==this&&WindowState!=FormWindowState.Minimized)TakePanel();
                });
            };
            MouseDown+=delegate(object sender,MouseEventArgs e){if(e.Button==MouseButtons.Left)TakePanel();};
        }
        void TakePanel(){
            if(closed||changingPanel||dialog||!floating.Visible)return;
            HideFloating(false);
            web.Focus();
        }
        protected override void OnPaint(PaintEventArgs e){
            base.OnPaint(e);
            if(floating==null||!floating.Visible||closed||changingPanel)return;
            var strip=new Rectangle(0,0,ClientSize.Width,MirrorBar);
            var fg=Color.FromArgb(238,208,151);
            using(var bg=new SolidBrush(Color.FromArgb(34,30,24)))e.Graphics.FillRectangle(bg,strip);
            using(var pen=new Pen(Color.FromArgb(99,79,48)))e.Graphics.DrawLine(pen,0,strip.Bottom-1,strip.Right,strip.Bottom-1);
            const TextFormatFlags style=TextFormatFlags.HorizontalCenter|TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.EndEllipsis;
            string label=mirror!=IntPtr.Zero?"◆  浮窗同步中　｜　點一下，回主視窗繼續操作":"浮窗使用中　｜　點一下，回主視窗繼續操作";
            using(var type=new Font("Microsoft JhengHei UI",10f,FontStyle.Bold)){
                TextRenderer.DrawText(e.Graphics,label,type,strip,fg,style);
                if(mirror==IntPtr.Zero)TextRenderer.DrawText(e.Graphics,"目前無法預覽。點此接回原畫面，保留查價進度。",type,ClientRectangle,fg,style);
            }
        }
    }
}
