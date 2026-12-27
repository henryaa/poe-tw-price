// 由測試包內的 WebView2 接收局部指標事件。隔離資料夾、停用系統匣和全域熱鍵，不移動桌面滑鼠。
using System;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

class OverlayChecks {
    const BindingFlags Instance=BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Instance;
    const BindingFlags Static=BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Static;
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
    static Form app,popup;
    static WebView2 view;
    static string dir;
    static Task<string> Eval(string script){return view.ExecuteScriptAsync(script);}
    static object Invoke(object target,string name,params object[] args){
        return target.GetType().GetMethod(name,Instance).Invoke(target,args);
    }
    static void Check(bool ok,string name){
        if(!ok)throw new Exception(name);
        Console.WriteLine("通過 "+name);
    }
    static async Task Wait(string condition,string title){
        for(int i=0;i<120;i++){
            if(view.CoreWebView2!=null&&await Eval("!!("+condition+")")=="true")return;
            await Task.Delay(80);
        }
        throw new Exception("逾時 "+title);
    }
    static async Task Input(string type,int x,int y,int buttons){
        var data=Json.Serialize(new {type,x,y,button="left",buttons,clickCount=type=="mouseMoved"?0:1});
        await view.CoreWebView2.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent",data);
    }
    static async Task Drag(string selector,int dx,int dy,bool moving){
        int[] xy=Json.Deserialize<int[]>(await Eval(@"(()=>{let r=q('"+selector+@"').getBoundingClientRect();
          return [Math.floor(r.x+r.width/2),Math.floor(r.y+r.height/2)]})()"));
        var start=popup.Location;
        int x=xy[0],y=xy[1];
        await Input("mousePressed",x,y,1);
        await Input("mouseMoved",x+dx,y+dy,1);
        if(moving)await Wait("document.body.classList.contains('movingOverlay')","已按下 "+selector);
        for(int i=0;i<30&&moving&&popup.Location==start;i++)await Task.Delay(30);
        if(!moving)await Task.Delay(80);
        var moved=popup.Location;
        // 視窗已移動，放開位置換回相對於新視窗的座標。
        await Input("mouseReleased",x+dx-(moved.X-start.X),y+dy-(moved.Y-start.Y),0);
        await Wait("!document.body.classList.contains('movingOverlay')","釋放指標");
        await Task.Delay(160);
        Console.WriteLine(selector+" 位置 "+start+" → "+moved+" → "+popup.Location);
        var expected=moving?new Point(start.X+dx,start.Y+dy):start;
        Check(moved==expected&&popup.Location==expected,(moving?"移動後定位 ":"不移動 ")+selector);
    }
    static async Task ResizeEdges(){
        var baseline=popup.Bounds;
        foreach(string side in new[]{"n","s","e","w","ne","nw","se","sw"}){
            popup.Bounds=baseline;
            await Task.Delay(120);
            var pos=Json.Deserialize<int[]>(await Eval("(()=>{let r=q('[data-resize="+side+"]').getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})()"));
            int x=pos[0],y=pos[1],dx=side.Contains("e")?-33:33,dy=side.Contains("s")?-28:28;
            await Input("mousePressed",x,y,1);
            await Input("mouseMoved",x+dx,y+dy,1);
            await Wait("q('.sizingOverlay')","開始縮放 "+side);
            await Task.Delay(90);
            await Input("mouseReleased",x+dx-popup.Left+baseline.Left,y+dy-popup.Top+baseline.Top,0);
            await Wait("!q('.sizingOverlay')","結束縮放 "+side);
            await Task.Delay(100);
            var b=popup.Bounds;
            Check((side.Contains("w")?b.Left>baseline.Left:b.Left==baseline.Left)&&
                  (side.Contains("e")?b.Right<baseline.Right:b.Right==baseline.Right)&&
                  (side.Contains("n")?b.Top>baseline.Top:b.Top==baseline.Top)&&
                  (side.Contains("s")?b.Bottom<baseline.Bottom:b.Bottom==baseline.Bottom),"固定對側縮放 "+side);
        }
        popup.Bounds=baseline;
        await Task.Delay(130);
    }
    static async Task Sweep(){
        var start=popup.Location;
        // 下列座標是相對於按下時的總位移。逐段折回測試視窗座標，確認不會逐幀累加。
        int[] xy=Json.Deserialize<int[]>(await Eval("(()=>{let r=q('.brand').getBoundingClientRect();return [Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]})()"));
        int x=xy[0],y=xy[1];
        await Input("mousePressed",x,y,1);
        foreach(var delta in new[]{new Point(37,24),new Point(14,30),new Point(-36,4),new Point(18,-22),new Point(0,0),new Point(27,16)}){
            var here=popup.Location;
            await Input("mouseMoved",x+delta.X-(here.X-start.X),y+delta.Y-(here.Y-start.Y),1);
            var expected=new Point(start.X+delta.X,start.Y+delta.Y);
            for(int n=0;n<40&&popup.Location!=expected;n++)await Task.Delay(15);
            if(popup.Location!=expected)throw new Exception("拖曳途中偏移 "+popup.Location+" 預期 "+expected);
        }
        await Input("mouseReleased",x,y,0);
        await Wait("!q('.movingOverlay')","連續移動後放開");
        await Task.Delay(120);
        Check(popup.Left==start.X+27&&popup.Top==start.Y+16,"連續折返六段沒有累積誤差");
        int id=(int)popup.GetType().GetProperty("MoveSession").GetValue(popup,null);
        Invoke(popup,"Drag",id,"start",0,0);
        Invoke(popup,"Drag",id,"move",-10000,-10000);
        Invoke(popup,"Drag",id,"cancel",0,0);
        Check(Screen.FromControl(popup).WorkingArea.Contains(popup.Bounds),"取消越界拖曳後找得到完整視窗");
        popup.Location=start;
    }
    static void Geometry(Type t){
        var fit=t.GetMethod("StayVisible",Static);
        var shift=t.GetMethod("Shift",Static);
        foreach(var area in new[]{new Rectangle(-1920,0,1920,1040),new Rectangle(0,-1080,1280,1040),new Rectangle(120,80,640,480)}){
            foreach(var pos in new[]{new Point(-5555,-3030),new Point(3710,2120),new Point(-1320,222)}){
                var b=new Rectangle(pos,new Size(1000,715));
                var result=(Rectangle)fit.Invoke(null,new object[]{b,area});
                if(!area.Contains(result)||result.Width!=Math.Min(1000,area.Width)||result.Height!=Math.Min(715,area.Height))
                    throw new Exception("浮窗超出工作區");
            }
        }
        Check(true,"多螢幕負座標、小螢幕與工作區邊界");
        foreach(float scale in new[]{1f,1.25f,1.5f,2f}){
            var origin=new Rectangle(-1730,110,1000,715);
            var result=(Rectangle)shift.Invoke(null,new object[]{origin,128,-44,scale});
            if(result!=new Rectangle(-1730+(int)(128*scale),110-(int)(44*scale),1000,715))throw new Exception("縮放偏差");
        }
        Check(true,"100% 到 200% 的位移與原始尺寸");
    }
    static IntPtr Preview(){
        return (IntPtr)app.GetType().GetField("mirror",Instance).GetValue(app);
    }
    static async Task Handoff(){
        var fit=app.GetType().GetMethod("PreviewArea",Static);
        foreach(var size in new[]{new Size(550,510),new Size(1110,815),new Size(1920,1080)}){
            var rect=(Rectangle)fit.Invoke(null,new object[]{size,new Size(1000,715),36});
            Check(rect.Top>=36&&rect.Bottom<=size.Height&&rect.Left>=0&&rect.Right<=size.Width&&
                Math.Abs(rect.Height*1000d/715-rect.Width)<1.6,"主視窗等比例預覽 "+size);
        }
        Invoke(app,"ShowPanel",null,true);
        await Wait("q('.overlay')&&q('#returnMain').offsetWidth>0","回主窗按鈕");
        Check(Preview()!=IntPtr.Zero&&view.Parent==popup&&app.WindowState!=FormWindowState.Minimized,"主窗保留並建立動態預覽");
        var current=(int)popup.GetType().GetProperty("MoveSession").GetValue(popup,null);
        await Eval("window.chrome.webview.postMessage(JSON.stringify({action:'returnMain',session:"+(current-1)+"}))");
        await Task.Delay(100);
        Check(popup.Visible&&Preview()!=IntPtr.Zero,"不接受前一次回主窗操作");
        await Eval("q('#navToggle').click();q('#openBoard').click();q('#boardTry').click();q('.boardLine[data-spot=D3]').click()");
        await Wait("q('#boardPicked').innerText.includes('D3')","掃價選擇");
        await Eval("q('#boardMain').click()");
        await Wait("!q('.overlay')&&q('#board[open]')&&q('#boardPicked').innerText.includes('D3')","接續原頁");
        Check(view.Parent==app&&!popup.Visible&&Preview()==IntPtr.Zero,"接回排序與原格並解除預覽");
        await Eval("q('#boardExit').click()");
        await Wait("!q('#board').open","離開示意");
        app.WindowState=FormWindowState.Minimized;
        Invoke(app,"ShowPanel",null,true);
        await Wait("q('.overlay')&&q('#returnMain').offsetWidth>0","主窗最小化");
        Check(Preview()==IntPtr.Zero&&app.WindowState==FormWindowState.Minimized,"最小化時保留背景狀態");
        await Eval("q('#returnMain').click()");
        await Wait("!q('.overlay')","從浮窗叫回主視窗");
        Check(view.Parent==app&&!popup.Visible&&app.WindowState==FormWindowState.Normal,"主窗按需恢復");
        Invoke(app,"ShowPanel",null,true);
        await Wait("q('.overlay')","模擬誤關");
        popup.Close();
        await Wait("!q('.overlay')","誤關浮窗");
        Check(!popup.IsDisposed&&!popup.Visible&&view.Parent==app&&Preview()==IntPtr.Zero,"誤關浮窗時保留同一個瀏覽控制項");
    }
    static async Task Run(){
        await Wait("document.querySelector('#input:enabled')&&document.querySelector('#league').value","載入");
        await Eval("window.q=s=>document.querySelector(s);q('.examples button:nth-of-type(2)').click()");
        await Wait("q('#name').innerText.length>1","載入試用品");
        var item=await Eval("q('#name').innerText");
        var full=app.Size;
        app.Size=app.MinimumSize;
        await Task.Delay(250);
        Check(await Eval("innerWidth<=810&&q('#price').getBoundingClientRect().bottom<=innerHeight+1&&document.documentElement.scrollWidth<=innerWidth")=="true","主窗壓至最小仍可查價");
        app.Size=full;
        Invoke(app,"ShowPanel",null,true);
        await Wait("q('.overlay.canMoveOverlay')&&q('#overlayGrip').offsetWidth>0&&q('#pin').getAttribute('aria-pressed')==='true'","直接鎖定");
        var screen=Screen.FromControl(popup).WorkingArea;
        popup.Bounds=new Rectangle(screen.Left+64,screen.Top+55,Math.Min(1000,screen.Width-180),Math.Min(715,screen.Height-140));
        await Task.Delay(350);
        await Sweep();
        await ResizeEdges();
        var original=popup.Bounds;
        await Eval("q('#priceRarity').value='magic';q('#priceRarity').dispatchEvent(new Event('change'))");
        var corner=Json.Deserialize<int[]>(await Eval("(()=>{let r=q('#overlayResize').getBoundingClientRect();return [Math.round(r.x+12),Math.round(r.y+12)]})()"));
        await Input("mousePressed",corner[0],corner[1],1);
        await Input("mouseMoved",corner[0]-180,corner[1]-145,1);
        await Wait("q('.sizingOverlay')","浮窗縮放開始");
        await Input("mouseReleased",corner[0]-180,corner[1]-145,0);
        await Wait("!q('.sizingOverlay')","浮窗縮放放開");
        await Task.Delay(200);
        Check(popup.Location==original.Location&&popup.Width<original.Width&&popup.Height<original.Height,"拖曳浮窗右下角縮小");
        Check(await Eval("q('#priceRarity').value==='magic'&&q('#price').getBoundingClientRect().bottom<=innerHeight")=="true","縮放保留藍裝與查價按鈕");
        var preferred=popup.Size;
        var session=(int)popup.GetType().GetProperty("MoveSession").GetValue(popup,null);
        Invoke(popup,"Drag",session-1,"resize",0,0);
        Invoke(popup,"Drag",session-1,"end",200,200);
        Check(popup.Size==preferred,"忽略過期縮放訊息");
        Invoke(popup,"Drag",session,"resize",0,0);
        Invoke(popup,"Drag",session,"move",100,60);
        Check(popup.Width>preferred.Width&&popup.Height>preferred.Height,"浮窗放大");
        Invoke(popup,"Drag",session,"move",-2000,-2000);
        Invoke(popup,"Drag",session,"cancel",0,0);
        await Task.Delay(200);
        Check(await Eval("innerWidth>=389&&innerHeight>=329&&q('#price').getBoundingClientRect().bottom<=innerHeight+1")=="true","浮窗最小尺寸及查價按鈕");
        popup.Bounds=original;
        var normalBounds=popup.Bounds;
        foreach(int width in new[]{525,526,550,625,626}){
            popup.Width=width;
            await Task.Delay(120);
            Check(await Eval("q('#overlayGrip').offsetWidth>0")=="true","鎖定浮窗可見拖曳區 "+width);
            await Drag("#overlayGrip",16,8,true);
            popup.Location=normalBounds.Location;
        }
        popup.Bounds=normalBounds;
        await Task.Delay(160);
        await Drag("#overlayGrip",64,44,true);
        await Drag(".brand",-24,-20,true);
        await Drag("#compareGear",8,44,false);
        await Eval("q('#navToggle').click();q('#openBoard').click()");
        await Wait("q('#board').open&&q('#boardTitle').offsetWidth>0","整頁掃價");
        await Drag("#boardTitle",-28,15,true);
        await Eval("q('#boardExit').click()");
        await Wait("!q('#board').open","離開掃價");
        var last=popup.Bounds;
        int old=(int)popup.GetType().GetProperty("MoveSession").GetValue(popup,null);
        await Eval("q('#pin').click()");
        await Wait("q('.canMoveOverlay')&&q('#pin').getAttribute('aria-pressed')==='false'","解除鎖定");
        await Drag(".brand",22,16,true);
        last=popup.Bounds;
        Invoke(popup,"Drag",old,"start",0,0);
        Invoke(popup,"Drag",old,"end",36,16);
        Check(popup.Bounds==last,"未鎖定時忽略舊移動訊息");
        await Eval("q('#pin').click()");
        await Wait("q('#pin').getAttribute('aria-pressed')==='true'","重新鎖定");
        Invoke(popup,"Drag",old,"start",0,0);
        Invoke(popup,"Drag",old,"move",51,18);
        Check(popup.Bounds==last,"重新鎖定時不接續前次拖曳");
        await Drag("#overlayGrip",-15,10,true);
        Check(item==await Eval("q('#name').innerText"),"移動後保留物品");
        await Eval("q('#hide').click()");
        await Wait("!q('.overlay')&&!q('.canMoveOverlay')","收起");
        Check(!popup.Visible&&view.Parent==app,"收起後回到一般面板");
        Invoke(app,"ShowPanel",null,false);
        await Wait("q('.overlay.canMoveOverlay')&&q('#pin').getAttribute('aria-pressed')==='false'","快速查價模式");
        Check(Math.Abs(popup.Width-preferred.Width)<3&&Math.Abs(popup.Height-preferred.Height)<3,"再開浮窗沿用尺寸");
        popup.Bounds=new Rectangle(screen.Left+50,screen.Top+45,Math.Min(1000,screen.Width-180),Math.Min(715,screen.Height-140));
        await Task.Delay(150);
        await Drag("#overlayGrip",33,18,true);
        Check(await Eval("q('#pin').getAttribute('aria-pressed')")==Json.Serialize("false"),"快查移動後仍未鎖定");
        // 用局部指標拖動，將浮窗移到游標外，等待超過原本最長的自動收起時間。
        var grip=Json.Deserialize<int[]>(await Eval("(()=>{let r=q('#overlayGrip').getBoundingClientRect();return [Math.round(r.x+5),Math.round(r.y+6)]})()"));
        await Input("mousePressed",grip[0],grip[1],1);
        var shift=Cursor.Position.X<screen.Left+screen.Width/2?screen.Width:-screen.Width;
        await Input("mouseMoved",grip[0]+shift,grip[1]+12,1);
        await Wait("q('.movingOverlay')","快查直拖");
        await Task.Delay(3100);
        Check(popup.Visible&&await Eval("!!q('.movingOverlay')")=="true","快查持續拖曳三秒未自動收起");
        await Input("mouseReleased",grip[0],grip[1],0);
        await Wait("!q('.movingOverlay')","快查放開");
        Check(popup.Visible,"放開後不立即收起");
        // 固定在真實游標的另一側，不移動使用者滑鼠。
        // 實體游標可能同時在移動，確定在窗外且放開 Ctrl 後才計時。
        for(int n=0;n<40&&popup.Visible;n++){
            int x=Cursor.Position.X<screen.Left+screen.Width/2?screen.Right-550:screen.Left;
            popup.Bounds=new Rectangle(x,screen.Top,550,510);
            await Task.Delay(50);
        }
        Check(!popup.Visible&&view.Parent==app,"放開後移出正常收起");
        Invoke(app,"ShowPanel",null,false);
        await Wait("q('.overlay.canMoveOverlay')","再次快查");
        popup.Bounds=new Rectangle(screen.Left+50,screen.Top+45,Math.Min(1000,screen.Width-180),Math.Min(715,screen.Height-140));
        await Eval("q('#pin').click()");
        await Wait("q('#pin').getAttribute('aria-pressed')==='true'","從快速查價鎖定");
        await Task.Delay(180);
        await Drag(".brand",38,21,true);
        await Eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))");
        await Wait("!q('.overlay')&&!q('.canMoveOverlay')","Esc");
        Check(!popup.Visible,"Esc 收起浮窗");
        await Handoff();
        Check(item==await Eval("q('#name').innerText"),"切換主窗、最小化及誤關仍保留物品");
    }
    [STAThread] static void Main(string[] args){
        dir=Path.GetFullPath(args[0]);
        Console.OutputEncoding=System.Text.Encoding.UTF8;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        var program=Assembly.LoadFrom(Path.Combine(dir,"XingHeng.exe"));
        var t=program.GetType("XingHeng.PanelWindow");
        app=(Form)Activator.CreateInstance(t,Instance,null,new object[]{Path.Combine(dir,"drag-test"),true},null);
        app.Opacity=0;app.ShowInTaskbar=false;
        view=(WebView2)t.GetField("web",Instance).GetValue(app);
        popup=(Form)t.GetField("floating",Instance).GetValue(app);
        app.Shown+=async delegate{
            try{Geometry(popup.GetType());await Run();Console.WriteLine("PASS");}
            catch(Exception ex){Console.WriteLine(ex);Environment.ExitCode=1;}
            app.Close();
        };
        Application.Run(app);
    }
}
