// 使用建置包與全新資料夾。不得以正式資料夾執行。
using System;
using System.IO;
using System.Drawing;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;

class CloseChecks {
    const BindingFlags Flags=BindingFlags.Instance|BindingFlags.NonPublic|BindingFlags.Public;
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h,int message,IntPtr w,IntPtr l);
    static Type panel;
    static Form app;
    static string dir,profile;
    static WebView2 web;
    static object Get(string name){return panel.GetField(name,Flags).GetValue(app);}
    static void Set(string name,object value){panel.GetField(name,Flags).SetValue(app,value);}
    static void Call(string name){panel.GetMethod(name,Flags).Invoke(app,null);}
    static Task<string> Eval(string js){return web.ExecuteScriptAsync(js);}
    static void Check(bool ok,string label){
        if(!ok)throw new Exception(label);
        Console.WriteLine("通過 "+label);
    }
    static async Task Wait(string js){
        for(int i=0;i<160;i++){
            if(web.CoreWebView2!=null&&await Eval("!!("+js+")")=="true")return;
            await Task.Delay(60);
        }
        throw new Exception("逾時 "+js);
    }
    static void PressClose(string answer,string image){
        bool answered=false;
        Exception error=null;
        using(var timer=new Timer{Interval=100}){
            timer.Tick+=delegate{
                Form prompt=null;
                foreach(Form f in Application.OpenForms)if(f.GetType().Name=="CloseChoice")prompt=f;
                if(prompt==null)return;
                timer.Stop();
                try{
                    if(image!=null){
                        using(var bitmap=new Bitmap(prompt.Width,prompt.Height)){
                            prompt.DrawToBitmap(bitmap,new Rectangle(Point.Empty,prompt.Size));
                            bitmap.Save(Path.Combine(dir,image+".png"));
                        }
                    }
                    if(answer==null)throw new Exception("不應再跳出提示");
                    answered=true;
                    if(answer=="escape"){
                        var msg=Message.Create(prompt.Handle,0x100,(IntPtr)Keys.Escape,IntPtr.Zero);
                        prompt.PreProcessMessage(ref msg);
                        if(prompt.DialogResult!=DialogResult.Cancel)throw new Exception("Esc");
                    }else ((Button)prompt.Controls[answer]).PerformClick();
                }catch(Exception e){error=e;prompt.DialogResult=DialogResult.Cancel;}
            };
            timer.Start();
            SendMessage(app.Handle,0x112,(IntPtr)0xf060,IntPtr.Zero);
        }
        if(error!=null)throw error;
        if(answer!=null&&!answered)throw new Exception("未詢問 "+answer);
    }
    static async Task Run(int round){
        await Wait("document.querySelector('#input:enabled')&&document.querySelector('#closeMode:enabled')");
        await Eval("window.q=s=>document.querySelector(s);window.changeClose=v=>{q('#closeMode').value=v;q('#closeMode').dispatchEvent(new Event('change'))}");
        var path=Path.Combine(profile,"close-mode.txt");
        if(round==0){
            Check(!File.Exists(path)&&await Eval("q('#closeMode').value")=="\"ask\"","全新設定");
            await Eval("q('.examples button:nth-of-type(2)').click()");
            var text=await Eval("q('#input').value");
            PressClose("cancel","first");
            Check(app.Visible&&!File.Exists(path)&&!(bool)Get("closed"),"取消保留主窗");
            Set("closeEnglish",true);
            PressClose("escape","english");
            Set("closeEnglish",false);
            Check(app.Visible&&!File.Exists(path),"Esc 不記住選擇");
            PressClose("background",null);
            Check(!app.Visible&&!(bool)Get("closed")&&(bool)Get("inBackground"),"關窗留在後台");
            Call("ShowMain");
            await Wait("q('#closeMode').value==='background'");
            Check(app.Visible&&text==await Eval("q('#input').value")&&File.ReadAllText(path)=="background","叫回主窗保留查價與選擇");
            PressClose(null,null);
            Check(!app.Visible&&!app.IsDisposed,"再次關窗直接縮小");
            Call("ShowMain");
            Call("ExitNow");
            Check(app.IsDisposed,"指定退出略過背景偏好");
        }else if(round==1){
            Check(await Eval("q('#closeMode').value")=="\"background\"","重啟後還原背景偏好");
            await Eval("changeClose('ask')");
            for(int i=0;i<50&&(string)Get("closeMode")!="ask";i++)await Task.Delay(50);
            Check(File.ReadAllText(path)=="ask","設定改回下次詢問");
            PressClose("exit",null);
            Check(app.IsDisposed&&File.ReadAllText(path)=="exit","完全退出並記住");
        }else{
            Check(await Eval("q('#closeMode').value")=="\"exit\"","重啟後還原退出偏好");
            PressClose(null,null);
            Check(app.IsDisposed,"再次關窗直接退出");
        }
    }
    [STAThread] static void Main(string[] args){
        Console.OutputEncoding=System.Text.Encoding.UTF8;
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        dir=Path.GetFullPath(args[0]);profile=Path.Combine(dir,"test-"+Guid.NewGuid().ToString("N"));
        panel=Assembly.LoadFrom(Path.Combine(dir,"XingHeng.exe")).GetType("XingHeng.PanelWindow");
        for(int i=0;i<3;i++){
            int round=i;
            app=(Form)Activator.CreateInstance(panel,Flags,null,new object[]{profile,true},null);
            Set("exitRequested",false);
            app.Opacity=0;app.ShowInTaskbar=false;
            web=(WebView2)Get("web");
            bool done=false;
            app.Shown+=async delegate{
                try{await Run(round);done=true;}
                catch(Exception ex){Console.WriteLine(ex);if(!app.IsDisposed)Call("ExitNow");}
            };
            Application.Run(app);
            if(!done){Environment.ExitCode=1;return;}
        }
        Console.WriteLine("PASS");
    }
}
