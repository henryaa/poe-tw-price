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
            title=new {text=coin=="機會石"?"機會石 <-> 崇高石 hour":"崇高石 <-> "+coin+" hour"},xAxis=new[]{new {data=hours},new {data=hours}},
            series=new object[]{new {name="rate",data=new[]{8,n,18}},new {name="volume traded",data=new[]{"1","10","100"}}}
        })+");";
        var s=header+chart("神聖石",152)+chart("混沌石",.75);
        string both=read(s,now.ToUniversalTime());
        Check(both.Contains("\"price\":152")&&both.Contains("\"price\":0.75")&&both.Contains("\"time\":1797408000000"),"最近完整台灣時段和小數兌價");
        Check(both.Contains("\"history\":[")&&both.Contains("\"price\":8,")&&!both.Contains("\"price\":18,"),"分時歷史保留舊時段，排除本小時");
        Check(read(s.Replace(" hour"," day"),now)=="[]","拒絕日均價");
        Check(read(s.Replace("TW Realm","Global"),now)=="[]","拒絕其他地區");
        Check(read(s.Replace("GMT+8","GMT+0"),now)=="[]","拒絕不明時區");
        Check(read(s.Replace("\"10\"","\"0\""),now)=="[]","拒絕無量或未完結時段");
        Check(read(s,now.AddHours(5))=="[]","拒絕過期數據");
        Check(read(s+chart("混沌石",1),now)=="[]","遇到重複來源不覆蓋");
        Check(read(header+".setOption({bad});",now)=="[]","拒絕損壞的圖表");
        var day=trade.GetMethod("ParseExchangeDay",flags);
        Func<string,string> quotes=h=>json.Serialize(day.Invoke(null,new object[]{h,"exalted",now}));
        string title=header+hours[1]+"<table><th>24h Value</th><th>24h volume traded</th>";
        Func<string,string,string,string,string> pair=(p,left,q,right)=>"<tr><td>"+p+" <a href=\"Economy_"+left+"\">通貨</a>"+
            " <i class=\"fa-solid fa-left-right text-muted\"></i> "+q+" <a href=\"Economy_"+right+"\">通貨</a></td>"+
            "<td><div class=\"text-end\">1,234 <a href=\"Economy_exalted\"></a></div></td></tr>";
        string one=pair("1","omen-of-sinistral-exaltation","17.2","exalted"),many=pair("10","aug","1","exalted");
        string source=title+one+many+"</table>";
        var decoded=quotes(source);
        Check(decoded.Contains("\"price\":17.2")&&decoded.Contains("\"price\":0.1")&&decoded.Contains("\"volume\":1234"),"成交兩側數量及千分位");
        Check(quotes(title+pair("1","exalted","5","aug")+"</table>").Contains("\"price\":0.2"),"反向交易對");
        Check(quotes(source.Replace("TW Realm","US Realm"))=="[]"&&quotes(source.Replace(hours[1],hours[0]))=="[]","略過異服及過期表格");
        Check(quotes(title+one+one+"</table>")=="[]"&&quotes(source.Replace("1,234 ","0 "))=="[]","重複或無量不猜測");
        Check(quotes(title+pair("1","divine","2","chaos")+"</table>")=="[]","沒有指定計價幣不套用成交價");
        var chanceMethod=trade.GetMethod("ParseChanceHours",flags);
        Func<string,DateTimeOffset,string> chance=(html,clock)=>json.Serialize(chanceMethod.Invoke(null,new object[]{html,clock}));
        var ch=header.Replace("Exalted_Orb","Orb_of_Chance")+chart("機會石",24.7)+
            "<table><th>24h Value</th><th>24h volume traded</th>"+pair("36.9","exalted","1","chance").Replace("1,234 <a href=\"Economy_exalted","1,234 <a href=\"Economy_chance")+"</table>";
        Check(chance(ch,now).Contains("\"price\":24.7"),"機會石讀取獨立的完整分時成交");
        Check(chance(ch.Replace("36.9","0.2"),now)=="[]"&&chance(ch.Replace("TW Realm","Global"),now)=="[]","拒絕無法核對方向或異服機會石成交");
        Check(chance(ch,now.AddHours(4))=="[]"&&chance(ch.Replace("\"10\"","\"0\""),now)=="[]","拒絕過期或零成交機會石");
        if(args.Length==4){
            var live=chance(File.ReadAllText(args[3]),DateTimeOffset.Parse(args[2]));
            Console.WriteLine(live);
            Check(live.Contains("\"coin\":\"chance\""),"台服實際機會石分時圖可讀取");
        }
        if(args.Length>1){
            var data=read(File.ReadAllText(args[1]),args.Length>=3?DateTimeOffset.Parse(args[2]):DateTimeOffset.UtcNow);
            Console.WriteLine(data);
            Check(data.Contains("\"coin\":\"divine\"")&&data.Contains("\"coin\":\"chaos\""),"實際分時圖可讀取");
        }
    }
}
