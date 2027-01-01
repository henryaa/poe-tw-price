using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Windows.Foundation;
using Point = System.Drawing.Point;
using Windows.Media.Ocr;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace XingHeng {
    // 來源只有手動選取的本機圖片，或一次熱鍵觸發所取得的遊戲客戶區。
    static class Recognition {
        // 系統的分離 WinMD 與 .NET Framework 聯集 WinMD 的識別不同，直接使用原生 IAsyncOperation。
        static async Task<T> Complete<T>(IAsyncOperation<T> operation){
            var info=(IAsyncInfo)operation;
            try{
                while(info.Status==AsyncStatus.Started)await Task.Delay(15);
                return operation.GetResults();
            }finally{info.Close();}
        }
        static async Task<InMemoryRandomAccessStream> Memory(byte[] data){
            var stream=new InMemoryRandomAccessStream();
            try{
                using(var writer=new DataWriter(stream)){
                    writer.WriteBytes(data);
                    await Complete(writer.StoreAsync());
                    writer.DetachStream();
                }
                stream.Seek(0);
                return stream;
            }catch{stream.Dispose();throw;}
        }
        internal static async Task<Bitmap> LoadFile(string file){
            var info=new FileInfo(file);
            if(info.Length>32000000)throw new InvalidOperationException("圖片太大，請選用 32 MB 以內的截圖。");
            using(var input=await Memory(File.ReadAllBytes(file))){
                var reader=await Complete(BitmapDecoder.CreateAsync(input));
                if(reader.PixelWidth>9600||reader.PixelHeight>9600||reader.PixelWidth*reader.PixelHeight>36000000)
                    throw new InvalidOperationException("圖片尺寸過大，請先裁切成遊戲選項區。");
                var pixels=await Complete(reader.GetPixelDataAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Ignore,
                    new BitmapTransform(),ExifOrientationMode.IgnoreExifOrientation,ColorManagementMode.DoNotColorManage));
                var bytes=pixels.DetachPixelData();
                var image=new Bitmap((int)reader.PixelWidth,(int)reader.PixelHeight,PixelFormat.Format32bppArgb);
                var bits=image.LockBits(new Rectangle(Point.Empty,image.Size),ImageLockMode.WriteOnly,PixelFormat.Format32bppArgb);
                try{
                    for(int i=3;i<bytes.Length;i+=4)bytes[i]=255;
                    System.Runtime.InteropServices.Marshal.Copy(bytes,0,bits.Scan0,bytes.Length);
                }finally{image.UnlockBits(bits);}
                return image;
            }
        }
        internal sealed class Line {
            public string text;
            public double x,y,w,h;
        }
        // 標題和底材必須保持原圖座標，不能套用符文清單的右半邊裁切。
        internal static async Task<List<Line>> ReadUnique(Bitmap image){
            if(image==null||image.Width<32||image.Height<24)
                throw new InvalidOperationException("請選取包含傳奇名稱與底材的清晰圖片。");
            if(image.Width>9600||image.Height>9600||(long)image.Width*image.Height>36000000)
                throw new InvalidOperationException("圖片尺寸過大，請先裁切成傳奇名稱與底材。");
            var lines=await Pass(image,2);
            if(lines.Count==0)lines=await Pass(image,1);
            if(lines.Count==0)throw new InvalidOperationException("未讀到文字，請重新框選傳奇名稱與底材。");
            return lines;
        }
        internal static async Task<List<Line>> Read(Bitmap image){
            var lines=await Pass(image,1.9);
            // 缺數字的行只用同一張圖片原尺寸交叉核對。兩邊文字與位置皆須相符。
            if(lines.Any(l=>Regex.IsMatch(l.text,@"[+＋]\s*[^\d\s]"))){
                var other=await Pass(image,1);
                foreach(var line in lines){
                    if(!Regex.IsMatch(line.text,@"[+＋]\s*[^\d\s]"))continue;
                    var recovered=other.FirstOrDefault(o=>Math.Abs(line.y-o.y)<Math.Max(o.h,12)&&
                        Math.Abs((line.x+line.w/2)-(o.x+o.w/2))<o.h*2&&
                        Regex.IsMatch(o.text,@"[+＋]\s*\d")&&Core(line.text)==Core(o.text));
                    if(recovered!=null)line.text=recovered.text;
                }
            }
            // 符文塑形的圖示格有時會讓直排偵測把整張表讀反，分離右側文字再按命中列數挑選。
            if(image.Width>=220 && !lines.Any(l=>l.text.Replace(" ","").Contains("魂之井"))){
                int left=image.Width*45/100;
                using(var right=image.Clone(new Rectangle(left,0,image.Width-left,image.Height),PixelFormat.Format32bppArgb)){
                    var alternatives=await Pass(right,1.9);
                    if(RuneScore(alternatives)>RuneScore(lines)&&RuneScore(alternatives)>=2){
                        foreach(var row in alternatives)row.x+=left;
                        return alternatives;
                    }
                }
            }
            return lines;
        }
        static int RuneScore(List<Line> lines){
            return lines.Count(l=>Regex.IsMatch(l.text.Replace(" ",""),@"^(?:技能|輔助|[1-9lI]+[xX×])"));
        }
        static string Core(string line){
            return Regex.Replace(line.Replace('頀','護'),@"[\d\s+＋.,]","");
        }
        static async Task<List<Line>> Pass(Bitmap image,double factor){
            var lang=OcrEngine.AvailableRecognizerLanguages.FirstOrDefault(l=>l.LanguageTag.StartsWith("zh-Hant",StringComparison.OrdinalIgnoreCase)||l.LanguageTag.Equals("zh-TW",StringComparison.OrdinalIgnoreCase));
            if(lang==null)throw new InvalidOperationException("Windows 缺少繁體中文的光學字元辨識套件，請由系統語言選項安裝或改用貼上文字。");
            var engine=OcrEngine.TryCreateFromLanguage(lang);
            if(engine==null)throw new InvalidOperationException("無法啟用繁中辨識，請改用貼上文字。");
            int max=(int)Math.Min(3800u,OcrEngine.MaxImageDimension);
            double scale=Math.Min(factor,(double)max/Math.Max(image.Width,image.Height));
            int w=Math.Max(1,(int)(image.Width*scale)),h=Math.Max(1,(int)(image.Height*scale));
            using(var scaled=new Bitmap(w,h,PixelFormat.Format32bppArgb))
            using(var memory=new MemoryStream()){
                using(var g=Graphics.FromImage(scaled)){
                    g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    g.DrawImage(image,0,0,w,h);
                }
                scaled.Save(memory,ImageFormat.Bmp);
                memory.Position=0;
                using(var stream=await Memory(memory.ToArray())){
                    var decoder=await Complete(BitmapDecoder.CreateAsync(stream));
                    using(var software=await Complete(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Ignore))){
                        var result=await Complete(engine.RecognizeAsync(software));
                        var hits=new List<Line>();
                        foreach(var line in result.Lines.Take(500)){
                            if(line.Words.Count==0||line.Text.Length>500)continue;
                            var rects=line.Words.Select(word=>word.BoundingRect).ToArray();
                            double x=rects.Min(r=>r.X),y=rects.Min(r=>r.Y);
                            // Remap to the input image, accounting for independent width/height rounding.
                            hits.Add(new Line{text=line.Text,x=x*image.Width/w,y=y*image.Height/h,
                                w=(rects.Max(r=>r.X+r.Width)-x)*image.Width/w,
                                h=(rects.Max(r=>r.Y+r.Height)-y)*image.Height/h});
                        }
                        return hits;
                    }
                }
            }
        }
    }

    // 在截取的靜態畫面上框選。取消或框選太小時不執行辨識。
    sealed class RegionPicker : Form {
        readonly Bitmap source;
        readonly string prompt;
        Point anchor;
        bool dragging;
        public Rectangle Selected;
        public RegionPicker(Bitmap source,Rectangle area,string prompt=null){
            this.source=source;
            this.prompt=prompt??"星衡　拖曳框選三組詞綴或獎勵清單　·　Esc 取消";
            StartPosition=FormStartPosition.Manual;
            FormBorderStyle=FormBorderStyle.None;
            Bounds=area;ShowInTaskbar=false;TopMost=true;DoubleBuffered=true;
            Cursor=Cursors.Cross;KeyPreview=true;
            Text="星衡 · 選取辨識範圍";
        }
        protected override void OnKeyDown(KeyEventArgs e){
            if(e.KeyCode==Keys.Escape)DialogResult=DialogResult.Cancel;
            base.OnKeyDown(e);
        }
        protected override void OnMouseDown(MouseEventArgs e){
            if(e.Button==MouseButtons.Right){DialogResult=DialogResult.Cancel;return;}
            anchor=e.Location;dragging=true;Capture=true;
        }
        protected override void OnMouseMove(MouseEventArgs e){
            if(!dragging)return;
            var r=Rectangle.FromLTRB(Math.Min(e.X,anchor.X),Math.Min(e.Y,anchor.Y),Math.Max(e.X,anchor.X),Math.Max(e.Y,anchor.Y));
            Selected=Rectangle.Intersect(ClientRectangle,r);
            Invalidate();
        }
        protected override void OnMouseUp(MouseEventArgs e){
            if(!dragging)return;
            OnMouseMove(e);dragging=false;Capture=false;
            if(Selected.Width>32&&Selected.Height>24)DialogResult=DialogResult.OK;
        }
        protected override void OnPaint(PaintEventArgs e){
            var g=e.Graphics;
            g.DrawImageUnscaled(source,0,0);
            using(var veil=new SolidBrush(Color.FromArgb(130,3,9,17)))g.FillRectangle(veil,ClientRectangle);
            if(!Selected.IsEmpty){
                g.DrawImage(source,Selected,Selected,GraphicsUnit.Pixel);
                using(var pen=new Pen(Color.FromArgb(110,230,196),2))g.DrawRectangle(pen,Selected);
            }
            using(var font=new Font("Microsoft JhengHei UI",14))
                g.DrawString(prompt,font,Brushes.Wheat,18,16);
        }
    }
}
