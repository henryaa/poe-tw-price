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
        internal static async Task<Bitmap> LoadFile(string file,bool uniqueIcon=false){
            var info=new FileInfo(file);
            if(info.Length>32000000)throw new InvalidOperationException("圖片太大，請選用 32 MB 以內的截圖。");
            using(var input=await Memory(File.ReadAllBytes(file))){
                var reader=await Complete(BitmapDecoder.CreateAsync(input));
                if(reader.PixelWidth>9600||reader.PixelHeight>9600||reader.PixelWidth*reader.PixelHeight>36000000)
                    throw new InvalidOperationException(uniqueIcon?"圖片尺寸過大，請先裁切成一件裝備圖示。":"圖片尺寸過大，請先裁切成遊戲選項區。");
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
        internal const int MinIconSide=16;
        // 只重新編碼所選像素，避免附帶原檔路徑、EXIF 或縮圖。預留訊息欄位的空間。
        internal static string EncodeUniqueIcon(Bitmap source,out string mime){
            const int maxSide=1600,maxBytes=2024800;
            if(source==null||source.Width<MinIconSide||source.Height<MinIconSide)
                throw new InvalidOperationException("圖片至少需要 16 × 16 像素，請框選一件完整的裝備圖示。");
            if(source.Width>9600||source.Height>9600||(long)source.Width*source.Height>36000000)
                throw new InvalidOperationException("圖片尺寸過大，請先裁切成一件裝備圖示。");
            double scale=Math.Min(1d,(double)maxSide/Math.Max(source.Width,source.Height));
            int w=(int)Math.Round(source.Width*scale),h=(int)Math.Round(source.Height*scale);
            using(var frame=new Bitmap(Math.Max(MinIconSide,w),Math.Max(MinIconSide,h),PixelFormat.Format24bppRgb))
            using(var bytes=new MemoryStream()){
                using(var g=Graphics.FromImage(frame)){
                    g.Clear(Color.Black);
                    // 圖片的 DPI 可能與螢幕不同。來源和目的都指定像素，避免按實體尺寸放大而裁掉裝備。
                    if(scale==1)g.DrawImage(source,new Rectangle(0,0,w,h),0,0,w,h,GraphicsUnit.Pixel);
                    else using(var attrs=new ImageAttributes()){
                        attrs.SetWrapMode(System.Drawing.Drawing2D.WrapMode.TileFlipXY);
                        g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                        g.PixelOffsetMode=System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                        var area=new Rectangle((frame.Width-w)/2,(frame.Height-h)/2,w,h);
                        g.DrawImage(source,area,0,0,source.Width,source.Height,GraphicsUnit.Pixel,attrs);
                    }
                }
                mime="image/png";
                frame.Save(bytes,ImageFormat.Png);
                if(bytes.Length<=maxBytes)return Convert.ToBase64String(bytes.GetBuffer(),0,(int)bytes.Length);
                mime="image/jpeg";
                var codec=ImageCodecInfo.GetImageEncoders().First(c=>c.FormatID==ImageFormat.Jpeg.Guid);
                foreach(long quality in new long[]{96,90,85,80,72,60}){
                    bytes.SetLength(0);
                    using(var parameters=new EncoderParameters(1)){
                        parameters.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,quality);
                        frame.Save(bytes,codec,parameters);
                    }
                    if(bytes.Length<=maxBytes)return Convert.ToBase64String(bytes.GetBuffer(),0,(int)bytes.Length);
                }
            }
            throw new InvalidOperationException("截圖內容太多，請縮小範圍，只框選一件裝備圖示。");
        }
        internal sealed class Line {
            public string text;
            public double x,y,w,h;
        }
        // 標題和底材必須保持原圖座標，不能套用符文清單的右半邊裁切。
        static void CheckUnique(Bitmap image){
            if(image==null||image.Width<32||image.Height<24)
                throw new InvalidOperationException("請選取包含傳奇名稱與底材的清晰圖片。");
            if(image.Width>9600||image.Height>9600||(long)image.Width*image.Height>36000000)
                throw new InvalidOperationException("圖片尺寸過大，請先裁切成傳奇名稱與底材。");
        }
        internal static async Task<List<Line>> ReadUnique(Bitmap image){
            CheckUnique(image);
            var lines=await Pass(image,2);
            if(lines.Count==0)lines=await Pass(image,1);
            if(lines.Count==0)throw new InvalidOperationException("未讀到文字，請重新框選傳奇名稱與底材。");
            return lines;
        }
        // 各輪維持獨立，不能把不同位置或不同辨識結果的字串接成一件物品。
        internal static async Task<List<List<Line>>> ReadUniquePasses(Bitmap image){
            CheckUnique(image);
            return await Task.Run(async ()=>{
                var engine=CreateEngine();
                var groups=new List<List<Line>>();
                var full=new Rectangle(Point.Empty,image.Size);
                // 逐輪處理，限制 BMP、解碼及 WinRT 影像副本的大小。首輪保留原色與原比例。
                double pixels=(long)image.Width*image.Height;
                double limit=Math.Min(Math.Sqrt(3200000.0/pixels),
                    (double)Math.Min(3800u,OcrEngine.MaxImageDimension)/Math.Max(image.Width,image.Height));
                groups.Add(await Pass(image,Math.Min(1,Math.Sqrt(4200000.0/pixels)),engine));
                if(limit>1.05)groups.Add(await Pass(image,Math.Min(2,limit),engine));
                groups.Add(await Pass(image,Math.Min(3,limit),engine,true));
                var header=OrangeHeader(image);
                if(header.IsEmpty)header=full;
                double zoom=Math.Min(4,Math.Sqrt(2000000.0/((long)header.Width*header.Height)));
                groups.Add(await Pass(image,zoom,engine,true,header));
                if(groups.All(g=>g.Count==0))throw new InvalidOperationException("未讀到文字，請重新框選傳奇名稱與底材。");
                return groups;
            });
        }
        // 先從縮圖尋找連續橘字行。略過單色邊框，沒找到時仍做全圖的淺字增強。
        static Rectangle OrangeHeader(Bitmap image){
            double ratio=Math.Min(1,1800.0/Math.Max(image.Width,image.Height));
            int w=Math.Max(1,(int)(image.Width*ratio)),h=Math.Max(1,(int)(image.Height*ratio));
            var bands=new List<Rectangle>();
            using(var thumb=new Bitmap(w,h,PixelFormat.Format32bppArgb)){
                using(var g=Graphics.FromImage(thumb))g.DrawImage(image,0,0,w,h);
                var data=thumb.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
                try{
                    var row=new byte[w*4];
                    for(int y=0;y<h;y++){
                        System.Runtime.InteropServices.Marshal.Copy(IntPtr.Add(data.Scan0,y*data.Stride),row,0,row.Length);
                        int first=w,last=-1,count=0;
                        for(int x=0;x<w;x++){
                            int i=x*4,r=row[i+2],g=row[i+1],b=row[i];
                            if(r<85||r-g<22||g-b<9||r-b<45)continue;
                            first=Math.Min(x,first);last=x;count++;
                        }
                        if(count<4||count>=last-first||count>w*3/4)continue;
                        var band=new Rectangle(first,y,last-first+1,1);
                        int n=bands.Count-1;
                        if(n>=0&&y<=bands[n].Bottom+1)bands[n]=Rectangle.Union(bands[n],band);
                        else bands.Add(band);
                    }
                }finally{thumb.UnlockBits(data);}
            }
            var rows=bands.Where(b=>b.Height>=5&&b.Width>=b.Height).ToList();
            for(int i=0;i+1<rows.Count;i++){
                var a=rows[i];var b=rows[i+1];
                int size=Math.Max(a.Height,b.Height);
                if(Math.Min(a.Height,b.Height)*2<size||b.Top-a.Bottom>size*2||
                   Math.Abs((a.Left+a.Right)-(b.Left+b.Right))>size*3)continue;
                var both=Rectangle.Union(a,b);
                both.Inflate(size,size/2);
                return Rectangle.Intersect(new Rectangle(Point.Empty,image.Size),Rectangle.FromLTRB(
                    (int)Math.Floor((double)both.Left*image.Width/w),(int)Math.Floor((double)both.Top*image.Height/h),
                    (int)Math.Ceiling((double)both.Right*image.Width/w),(int)Math.Ceiling((double)both.Bottom*image.Height/h)));
            }
            return Rectangle.Empty;
        }
        // 橘字的紅色通道通常比亮度更容易與深色底圖區分。用分位數排除少量高光。
        static void Enhance(Bitmap source,bool red){
            int w=source.Width,h=source.Height;
            var bits=source.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadWrite,PixelFormat.Format32bppArgb);
            try{
                var histogram=new int[256];
                var row=new byte[w*4];
                for(int y=0;y<h;y++){
                    System.Runtime.InteropServices.Marshal.Copy(IntPtr.Add(bits.Scan0,y*bits.Stride),row,0,row.Length);
                    for(int i=0;i<row.Length;i+=4)histogram[red?row[i+2]:(row[i]+2*row[i+1]+row[i+2])/4]++;
                }
                int low=0,high=255,tail=w*h/200;
                while(low<255&&tail>=histogram[low])tail-=histogram[low++];
                tail=w*h/200;
                while(high>0&&tail>=histogram[high])tail-=histogram[high--];
                int range=Math.Max(12,high-low);
                var map=new byte[256];
                for(int n=0;n<256;n++)map[n]=(byte)(255-Math.Max(0,Math.Min(255,(n-low)*255/range)));
                for(int y=0;y<h;y++){
                    var ptr=IntPtr.Add(bits.Scan0,y*bits.Stride);
                    System.Runtime.InteropServices.Marshal.Copy(ptr,row,0,row.Length);
                    for(int i=0;i<row.Length;i+=4){
                        int n=red?row[i+2]:(row[i]+2*row[i+1]+row[i+2])/4;
                        row[i]=row[i+1]=row[i+2]=map[n];
                    }
                    System.Runtime.InteropServices.Marshal.Copy(row,0,ptr,row.Length);
                }
            }finally{source.UnlockBits(bits);}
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
        static OcrEngine CreateEngine(){
            var lang=OcrEngine.AvailableRecognizerLanguages.FirstOrDefault(l=>l.LanguageTag.StartsWith("zh-Hant",StringComparison.OrdinalIgnoreCase)||l.LanguageTag.Equals("zh-TW",StringComparison.OrdinalIgnoreCase));
            if(lang==null)throw new InvalidOperationException("Windows 缺少繁體中文的光學字元辨識套件，請由系統語言選項安裝或改用貼上文字。");
            var engine=OcrEngine.TryCreateFromLanguage(lang);
            if(engine==null)throw new InvalidOperationException("無法啟用繁中辨識，請改用貼上文字。");
            return engine;
        }
        static async Task<List<Line>> Pass(Bitmap image,double factor,OcrEngine engine=null,bool enhance=false,Rectangle? crop=null){
            if(engine==null)engine=CreateEngine();
            var area=crop??new Rectangle(Point.Empty,image.Size);
            int max=(int)Math.Min(3800u,OcrEngine.MaxImageDimension);
            double scale=Math.Min(factor,(double)max/Math.Max(area.Width,area.Height));
            int w=Math.Max(1,(int)(area.Width*scale)),h=Math.Max(1,(int)(area.Height*scale));
            using(var scaled=new Bitmap(w,h,PixelFormat.Format32bppArgb))
            using(var memory=new MemoryStream()){
                using(var g=Graphics.FromImage(scaled)){
                    g.InterpolationMode=System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                    if(crop.HasValue)g.DrawImage(image,new Rectangle(0,0,w,h),area,GraphicsUnit.Pixel);
                    else g.DrawImage(image,0,0,w,h);
                }
                if(enhance)Enhance(scaled,crop.HasValue);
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
                            hits.Add(new Line{text=line.Text,x=area.X+x*area.Width/w,y=area.Y+y*area.Height/h,
                                w=(rects.Max(r=>r.X+r.Width)-x)*area.Width/w,
                                h=(rects.Max(r=>r.Y+r.Height)-y)*area.Height/h});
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
        bool dragging,tooSmall;
        const int MinWidth=33,MinHeight=25;
        readonly bool icon;
        internal static Rectangle Selection(Point start,Point end,System.Drawing.Size bounds){
            var rect=Rectangle.FromLTRB(Math.Min(start.X,end.X),Math.Min(start.Y,end.Y),
                Math.Max(start.X,end.X),Math.Max(start.Y,end.Y));
            return Rectangle.Intersect(new Rectangle(Point.Empty,bounds),rect);
        }
        internal static bool LargeEnough(Rectangle rect){
            return rect.Width>=MinWidth&&rect.Height>=MinHeight;
        }
        public Rectangle Selected;
        public RegionPicker(Bitmap source,Rectangle area,string prompt=null,bool icon=false){
            this.source=source;
            this.icon=icon;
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
            anchor=e.Location;dragging=true;tooSmall=false;Selected=Rectangle.Empty;Capture=true;
            Invalidate();
        }
        protected override void OnMouseMove(MouseEventArgs e){
            if(!dragging)return;
            Selected=Selection(anchor,e.Location,source.Size);
            Invalidate();
        }
        protected override void OnMouseUp(MouseEventArgs e){
            if(!dragging)return;
            Selected=Selection(anchor,e.Location,source.Size);
            dragging=false;Capture=false;
            tooSmall=icon?(Selected.Width<Recognition.MinIconSide||Selected.Height<Recognition.MinIconSide):!LargeEnough(Selected);
            if(!tooSmall)DialogResult=DialogResult.OK;
            else Invalidate();
        }
        protected override void OnPaint(PaintEventArgs e){
            var g=e.Graphics;
            g.DrawImage(source,new Rectangle(Point.Empty,source.Size),0,0,source.Width,source.Height,GraphicsUnit.Pixel);
            using(var veil=new SolidBrush(Color.FromArgb(130,3,9,17)))g.FillRectangle(veil,ClientRectangle);
            if(Selected.Width>0&&Selected.Height>0){
                g.DrawImage(source,Selected,Selected,GraphicsUnit.Pixel);
                using(var pen=new Pen(Color.FromArgb(110,230,196),2))g.DrawRectangle(pen,Selected);
            }
            using(var font=new Font("Microsoft JhengHei UI",14)){
                string message=tooSmall?String.Format("選區太小，至少 {0} × {1} 像素，請重新拖曳。Esc 取消",
                    icon?Recognition.MinIconSide:MinWidth,icon?Recognition.MinIconSide:MinHeight):prompt;
                if(tooSmall){
                    int width=Math.Max(1,ClientSize.Width-36);
                    var size=g.MeasureString(message,font,width);
                    g.FillRectangle(Brushes.Black,10,8,size.Width+16,size.Height+16);
                    g.DrawString(message,font,Brushes.Wheat,new RectangleF(18,16,width,size.Height+2));
                }else g.DrawString(message,font,Brushes.Wheat,18,16);
            }
        }
    }
}
