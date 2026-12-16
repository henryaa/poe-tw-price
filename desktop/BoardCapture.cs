using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Threading.Tasks;

namespace XingHeng {
    sealed partial class PanelWindow {
        // 一次手動熱鍵只取一次畫面。縮小和編碼都在同一張記憶體內的快照進行。
        internal static string BoardImage(Bitmap source){
            double scale=Math.Min(1d,Math.Min(2880d/source.Width,1440d/source.Height));
            int w=Math.Max(1,(int)Math.Round(source.Width*scale)),h=Math.Max(1,(int)Math.Round(source.Height*scale));
            using(var frame=new Bitmap(w,h,PixelFormat.Format24bppRgb)){
                using(var g=Graphics.FromImage(frame)){
                    g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                    g.DrawImage(source,new Rectangle(0,0,w,h),0,0,source.Width,source.Height,GraphicsUnit.Pixel);
                }
                var codec=ImageCodecInfo.GetImageEncoders().First(c=>c.FormatID==ImageFormat.Jpeg.Guid);
                foreach(long quality in new long[]{95L,85L,72L}){
                    using(var bytes=new MemoryStream())
                    using(var parameters=new EncoderParameters(1)){
                        parameters.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,quality);
                        frame.Save(bytes,codec,parameters);
                        if(bytes.Length<=2050000)return Convert.ToBase64String(bytes.GetBuffer(),0,(int)bytes.Length);
                    }
                }
            }
            throw new InvalidOperationException("畫面太大，請改用整頁掃價中的「選擇截圖」。");
        }
        async Task CaptureBoard(GameTarget target,bool needClear){
            if(card!=null)card.Suspended=true;
            if(needClear)await Task.Delay(100);
            if(closed||!target.Active())return;
            Rectangle area;
            using(var image=target.Grab(out area)){
                string data=await Task.Run(()=>BoardImage(image));
                if(closed||!target.Active()||target.Area()!=area)return;
                ShowPanel(target,true);
                Reply(new {type="boardImage",game=2,data,width=area.Width,height=area.Height});
            }
        }
    }
}
