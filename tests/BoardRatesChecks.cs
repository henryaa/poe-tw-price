using System;
using System.IO;
using System.Reflection;
using System.Web.Script.Serialization;

class BoardRatesChecks {
    static void Check(bool pass,string title){
        if(!pass)throw new Exception("驗收失敗 "+title);
        Console.WriteLine("OK "+title);
    }
    static void Main(string[] args) {
        Console.OutputEncoding=System.Text.Encoding.UTF8;
        var program=Assembly.LoadFrom(Path.GetFullPath(args[0]));
        Type trade=program.GetType("XingHeng.Trade");
        var flags=BindingFlags.NonPublic|BindingFlags.Static;
        var season=trade.GetMethod("Season",flags);
        Func<string[],string> current=ids=>(string)season.Invoke(null,new object[]{ids});
        Check(current(new[]{"標準模式","專家模式","某聯盟","專家模式 某聯盟"})=="某聯盟","當季普通聯盟");
        Check(current(new[]{"標準模式","專家模式","私人聯盟"})=="","缺少配對時不套用兌價");
        Check(current(new[]{"甲","專家模式 甲","乙","專家模式 乙"})=="","多組聯盟時不猜測");
        var method=trade.GetMethod("ParseBoardHours",flags);
        var json=new JavaScriptSerializer();
        Func<string,DateTimeOffset,string> read=(h,t)=>json.Serialize(method.Invoke(null,new object[]{h,t}));
        string header="<a>TW Realm Economy</a><a href=\"Exalted_Orb\">Wiki</a>";
        var now=new DateTimeOffset(2026,12,16,17,31,0,TimeSpan.FromHours(8));
        var hours=new[]{"2026-12-16 12:00:00 GMT+8","2026-12-16 16:00:00 GMT+8","2026-12-16 17:00:00 GMT+8"};
        Func<string,double,string> chart=(coin,n)=>".setOption("+json.Serialize(new{
            title=new {text="崇高石 <-> "+coin+" hour"},xAxis=new[]{new {data=hours},new {data=hours}},
            series=new object[]{new {name="rate",data=new[]{8,n,18}},new {name="volume traded",data=new[]{"1","10","100"}}}
        })+");";
        var s=header+chart("神聖石",152)+chart("混沌石",.75);
        string both=read(s,now.ToUniversalTime());
        Check(both.Contains("\"price\":152")&&both.Contains("\"price\":0.75")&&both.Contains("\"time\":1797408000000"),"最近完整台灣時段和小數兌價");
        Check(read(s.Replace(" hour"," day"),now)=="[]","拒絕日均價");
        Check(read(s.Replace("TW Realm","Global"),now)=="[]","拒絕其他地區");
        Check(read(s.Replace("GMT+8","GMT+0"),now)=="[]","拒絕不明時區");
        Check(read(s.Replace("\"10\"","\"0\""),now)=="[]","拒絕無量或未完結時段");
        Check(read(s,now.AddHours(5))=="[]","拒絕過期數據");
        Check(read(s+chart("混沌石",1),now)=="[]","遇到重複來源不覆蓋");
        Check(read(header+".setOption({bad});",now)=="[]","拒絕損壞的圖表");
        if(args.Length>1){
            var data=read(File.ReadAllText(args[1]),args.Length==3?DateTimeOffset.Parse(args[2]):DateTimeOffset.UtcNow);
            Console.WriteLine(data);
            Check(data.Contains("\"coin\":\"divine\"")&&data.Contains("\"coin\":\"chaos\""),"實際分時圖可讀取");
        }
    }
}
