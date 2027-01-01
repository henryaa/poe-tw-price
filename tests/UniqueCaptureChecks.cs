// 與 Game.cs、Recognition.cs 同編譯。只使用記憶體合成圖，不啟動視窗、註冊熱鍵或接觸剪貼簿。
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Linq;
using System.Web.Script.Serialization;
using XingHeng;

class UniqueCaptureChecks {
    static void Require(bool ok,string message){
        if(!ok)throw new Exception(message);
    }
    static void Keys(){
        var defaults=new Options();
        Require(GameKeys.CanUseUnique(2,defaults),"PoE 2");
        foreach(int game in new[]{-1,0,1})Require(!GameKeys.CanUseUnique(game,defaults),"只允許二代");
        Require(GameTarget.Detect("PathOfExile2Steam","Path of Exile 2")==2,"二代視窗");
        Require(GameTarget.Detect("Notepad","Path of Exile 2")==-1,"僅視窗標題相似不可觸發");
        var custom=Options.Read(new Dictionary<string,object>{{"journey","Ctrl+Shift+U"}});
        Require(!GameKeys.CanUseUnique(2,custom)&&custom.Keys[6]=="Ctrl+Shift+U","保留玩家自訂鍵");
        foreach(int modifiers in new[]{0,1,2,4,6,7,0x4006}){
            var raw=new IntPtr(('U'<<16)|modifiers);
            Require(GameKeys.Matches(GameKeys.UniqueChord,raw)==(modifiers==6||modifiers==0x4006),"修飾鍵");
        }
        Require(!GameKeys.Matches(GameKeys.UniqueChord,new IntPtr(('R'<<16)|6)),"不混用靈魂之井快捷鍵");
        Console.WriteLine("PASS game and chord guards");
    }
    static void ExpectError(Bitmap image,string expected){
        try{Recognition.ReadUnique(image).GetAwaiter().GetResult();}
        catch(InvalidOperationException e){Require(e.Message.Contains(expected),e.Message);return;}
        throw new Exception("應拒絕無效圖片");
    }
    static Bitmap Sample(int size,Color ink,Color paper,bool clutter){
        var image=new Bitmap(clutter?640:292,clutter?360:100);
        int x=clutter?284:85,y=clutter?132:10;
        using(var g=Graphics.FromImage(image))
        using(var brush=new SolidBrush(ink))
        using(var font=new Font("Microsoft JhengHei",size,FontStyle.Bold,GraphicsUnit.Pixel))
        using(var other=new Font("Microsoft JhengHei",20,FontStyle.Regular,GraphicsUnit.Pixel)){
            g.Clear(paper);
            g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
            if(clutter){
                g.DrawString("物品等級 82    需求等級 65",other,Brushes.White,18,28);
                g.DrawString("增加 30% 移動速度",other,Brushes.White,244,242);
                g.DrawString("能量護盾 215",other,Brushes.LightBlue,240,280);
                g.DrawString("增加 10% 最大生命",other,Brushes.Silver,46,310);
                using(var border=new Pen(Color.FromArgb(181,103,47),1)){
                    g.DrawRectangle(border,190,117,254,92);
                }
            }
            g.DrawString("時空之物",font,brush,x,y);
            g.DrawString("絲質之袍",font,brush,x,y+size+9);
        }
        return image;
    }
    static bool Pair(List<Recognition.Line> pass,int size,bool clutter){
        var title=pass.FirstOrDefault(l=>l.text.Replace(" ","").Contains("時空之物"));
        var basis=pass.FirstOrDefault(l=>l.text.Replace(" ","").Contains("絲質之袍"));
        if(title==null||basis==null)return false;
        int x=clutter?284:85,y=clutter?132:10;
        Require(title.y<basis.y&&Math.Abs(title.x-x)<size&&Math.Abs(basis.x-x)<size&&
            Math.Abs(title.y-y)<size&&Math.Abs(basis.y-y-size-9)<size,"標題座標未還原");
        return true;
    }
    static void CheckSample(int size,Color ink,Color paper,bool clutter){
        using(var image=Sample(size,ink,paper,clutter)){
            var watch=System.Diagnostics.Stopwatch.StartNew();
            var passes=Recognition.ReadUniquePasses(image).GetAwaiter().GetResult();
            watch.Stop();
            Require(passes.Count==4,"原圖與三組增強圖");
            foreach(var l in passes.SelectMany(p=>p))
                Require(l.w>0&&l.h>0&&l.x>=0&&l.y>=0&&l.x+l.w<=image.Width+1&&l.y+l.h<=image.Height+1,"座標超出原圖");
            var hits=passes.Select(pass=>Pair(pass,size,clutter)).ToArray();
            Console.WriteLine("{0}px {1} clutter={2} {3}ms pair={4}",size,ink.Name,clutter,watch.ElapsedMilliseconds,String.Join(",",hits));
            Require(hits.Any(hit=>hit),"單輪須同時辨識標題與底材");
            if(clutter)Require(passes[0].Count>0,"原圖應包含其他詞綴");
        }
    }
    static void Drag(){
        var bounds=new Size(640,360);
        var expected=new Rectangle(80,40,210,96);
        foreach(var a in new[]{new Point(80,40),new Point(290,40),new Point(80,136),new Point(290,136)})
            Require(RegionPicker.Selection(a,new Point(370-a.X,176-a.Y),bounds)==expected,"反向拖曳");
        Require(RegionPicker.Selection(new Point(500,117),new Point(-30,400),bounds)==new Rectangle(0,117,500,243),"框選須裁至圖片內");
        Require(!RegionPicker.LargeEnough(new Rectangle(0,0,32,50))&&!RegionPicker.LargeEnough(new Rectangle(0,0,40,24))&&
            RegionPicker.LargeEnough(new Rectangle(0,0,33,25)),"最小選區");
        Console.WriteLine("PASS reverse drag, clipping and minimum selection");
    }
    static void ExpectPassError(Bitmap image,string expected){
        try{Recognition.ReadUniquePasses(image).GetAwaiter().GetResult();}
        catch(InvalidOperationException e){Require(e.Message.Contains(expected),e.Message);return;}
        throw new Exception("多輪辨識應拒絕無效圖片");
    }
    [STAThread] static void Main(){
        Console.OutputEncoding=System.Text.Encoding.UTF8;
        Keys();
        Drag();
        ExpectPassError(null,"清晰");
        using(var big=new Bitmap(9601,30))ExpectPassError(big,"尺寸");
        using(var blank=new Bitmap(120,60))ExpectPassError(blank,"未讀到文字");
        using(var tiny=new Bitmap(20,18))ExpectError(tiny,"清晰");
        using(var big=new Bitmap(9601,30))ExpectError(big,"尺寸");
        using(var image=new Bitmap(520,154)){
            using(var g=Graphics.FromImage(image)){
                g.Clear(Color.FromArgb(22,16,12));
            }
            ExpectError(image,"未讀到文字");
            using(var g=Graphics.FromImage(image))
            using(var brush=new SolidBrush(Color.FromArgb(219,131,61)))
            using(var font=new Font("Microsoft JhengHei",38,FontStyle.Bold,GraphicsUnit.Pixel)){
                g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
                g.DrawString("時空之物",font,brush,168,14);
                g.DrawString("絲質之袍",font,brush,168,80);
            }
            var lines=Recognition.ReadUnique(image).GetAwaiter().GetResult();
            var json=new JavaScriptSerializer().Serialize(new{type="uniqueOcr",lines});
            Console.WriteLine(json);
            foreach(var l in lines)Require(l.w>0&&l.h>0&&l.x>=0&&l.y>=0&&l.x+l.w<=image.Width+1&&l.y+l.h<=image.Height+1,"座標超出原圖");
            var name=lines.FirstOrDefault(l=>l.text.Replace(" ","").Contains("時空之物"));
            var basis=lines.FirstOrDefault(l=>l.text.Replace(" ","").Contains("絲質之袍"));
            Require(name!=null&&basis!=null&&name.y<basis.y&&Math.Abs(name.x-170)<10&&Math.Abs(basis.x-170)<10,"繁中標題與底材辨識");
            Console.WriteLine("PASS zh-Hant OCR, line order, source coordinates and invalid images");
        }
        var orange=Color.FromArgb(219,131,61);
        var dark=Color.FromArgb(22,16,12);
        CheckSample(12,orange,dark,false);
        CheckSample(16,Color.FromArgb(93,84,79),Color.FromArgb(67,62,61),false);
        CheckSample(14,orange,dark,true);
        CheckSample(18,Color.FromArgb(120,76,45),Color.FromArgb(47,38,35),true);
        Console.WriteLine("PASS small, pale, orange and cluttered titles");
    }
}
