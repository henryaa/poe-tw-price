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
    [STAThread] static void Main(){
        Console.OutputEncoding=System.Text.Encoding.UTF8;
        Keys();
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
    }
}
