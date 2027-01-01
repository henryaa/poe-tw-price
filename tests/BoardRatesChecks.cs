using System;
using System.IO;
using System.Linq;
using System.Globalization;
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
        var currency=trade.GetMethod("ParseCurrencyHours",flags);
        var known=trade.GetMethod("KnownCurrency",flags);
        Func<string,string,int,object[]> book=(tag,price,count)=>(object[])day.Invoke(null,new object[]{
            title+pair("1",tag,price,"exalted").Replace("1,234 ",count+" ")+"</table>","exalted",now});
        var labels=Enumerable.Range(0,26).Select(n=>now.AddHours(n-25).ToString("yyyy-MM-dd HH':00:00 GMT+8'",CultureInfo.InvariantCulture)).ToArray();
        Func<double,string,int,string> page=(rate,price,count)=>
            "<title>Economy_aug - TW</title><h5 class=\"card-header\">增幅石 /2 </h5><a>TW Realm Economy</a>"+
            ".setOption("+json.Serialize(new{
                title=new {text="增幅石 <-> 崇高石 hour"},xAxis=new[]{new {data=labels},new {data=labels}},
                series=new object[]{new {name="rate",data=labels.Select((l,i)=>i==25?99:rate).ToArray()},
                    new {name="volume traded",data=labels.Select(l=>4).ToArray()}}
            })+");<table><th>24h Value</th><th>24h volume traded</th>"+
            pair(price,"exalted","1","aug").Replace("1,234 <a href=\"Economy_exalted",count+" <a href=\"Economy_aug")+"</table>";
        Func<string,object[],string> parse=(h,b)=>json.Serialize(currency.Invoke(null,new object[]{h,"aug",b,now}));
        var direct=page(2,"2",96);
        var basis=book("aug","2",192);
        string output=parse(direct,basis);
        Check(output.Contains("\"coin\":\"aug\"")&&output.Contains("\"unit\":\"exalted\"")&&
            output.Contains("\"volumeUnit\":\"aug\"")&&output.Contains("\"price\":2,")&&
            !output.Contains("\"price\":99")&&output.Split(new[]{"\"time\":"},StringSplitOptions.None).Length==27,
            "單件正向匯率、品項成交量與完整歷史，不含當前小時");
        Check(parse(page(4,"0.25",92),book("aug","0.25",23)).Contains("\"price\":0.25,"),
            "反向換算與符合 23 個完整時段的日表");
        var highPage=direct.Replace("崇高石","神聖石").Replace("Economy_exalted","Economy_divine");
        var highBook=(object[])day.Invoke(null,new object[]{(title+pair("1","aug","2","exalted").Replace("1,234 ","192 ")+"</table>")
            .Replace("Exalted_Orb","Divine_Orb").Replace("Economy_exalted","Economy_divine"),"divine",now});
        Check(parse(highPage,highBook).Contains("\"unit\":\"divine\""),"允許神聖石計價");
        var sparse=page(2,"2",100).Replace(labels[1],labels[0]).Replace("[4,4,4,","[4,4,12,");
        var combined=sparse.Substring(0,sparse.IndexOf("<table>",StringComparison.Ordinal))+
            highPage.Replace("</table>",sparse.Substring(sparse.IndexOf("<tr>",StringComparison.Ordinal)));
        Check(parse(combined,book("aug","2",200).Concat(highBook).ToArray()).Contains("\"unit\":\"divine\""),
            "同一品項兩個交易對優先使用近一天有更多時段的分時圖");
        Check(parse(page(1,"1",96),book("aug","1",96))=="[]"&&parse(page(3,"2",96),basis)=="[]",
            "雙向皆吻合或皆不吻合時不推定方向");
        Check(parse(page(2,"2",94),book("aug","2",188))=="[]"&&parse(direct,book("aug","2",180))=="[]"&&
            parse(page(2,"1",96),basis)=="[]","拒絕分時累計量、兩側成交量或日表匯率矛盾");
        Check(parse(direct.Replace("TW Realm","Global"),basis)=="[]"&&parse(direct.Replace("Economy_aug -","Economy_regal -"),basis)=="[]"&&
            parse(direct.Replace("增幅石 /","其他 /"),basis)=="[]"&&parse(direct+direct,basis)=="[]","拒絕異服、錯頁、標題不符及重複圖表");
        Check(parse(direct.Replace("GMT+8","GMT+0"),basis)=="[]"&&
            json.Serialize(currency.Invoke(null,new object[]{direct,"aug",basis,now.AddHours(5)}))=="[]","拒絕時區不明或過期分時");
        Check(new[]{"","../aug","aug?x","aug\n","Aug","regal","chaos","divine","exalted","chance"}.All(tag=>
            !(bool)known.Invoke(null,new object[]{tag,basis}))&&!(bool)known.Invoke(null,new object[]{"chaos",book("chaos","2",192)})&&
            (bool)known.Invoke(null,new object[]{"aug",basis}),"只允許日表已驗證品項，不增加核心通貨查詢");
        if(args.Length>=4){
            var live=chance(File.ReadAllText(args[3]),DateTimeOffset.Parse(args[2]));
            Console.WriteLine(live);
            Check(live.Contains("\"coin\":\"chance\""),"台服實際機會石分時圖可讀取");
        }
        if(args.Length==5){
            var at=DateTimeOffset.Parse(args[2]);
            var raw=day.Invoke(null,new object[]{File.ReadAllText(args[1]),"exalted",at});
            var live=currency.Invoke(null,new object[]{File.ReadAllText(args[4]),"aug",raw,at});
            Check(json.Serialize(live).Contains("\"coin\":\"aug\""),"台服實際增幅石雙側成交量與分時可核對");
        }
        if(args.Length>1){
            var data=read(File.ReadAllText(args[1]),args.Length>=3?DateTimeOffset.Parse(args[2]):DateTimeOffset.UtcNow);
            Console.WriteLine(data);
            Check(data.Contains("\"coin\":\"divine\"")&&data.Contains("\"coin\":\"chaos\""),"實際分時圖可讀取");
        }
    }
}
