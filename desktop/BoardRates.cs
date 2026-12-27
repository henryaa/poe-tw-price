using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

namespace XingHeng {
    sealed partial class Trade {
        // 流亡 2 編年史的台服分時圖沒有聯盟選單。只在台服名單能唯一確認
        // 當季普通聯盟時使用，標準、專家與私人聯盟皆不套用。
        const string ExchangePage="https://poe2db.tw/tw/Economy_exalted";
        static readonly TimeSpan Taiwan=TimeSpan.FromHours(8);
        string boardLeague="";
        DateTime leagueUntil, nextBoardRead;
        string lastBoardLeague="";
        DateTime marketBackoff;

        internal static string Season(string[] ids){
            var names=new HashSet<string>(ids,StringComparer.Ordinal);
            var current=names.Where(n=>!string.IsNullOrWhiteSpace(n)&&n!="標準模式"&&n!="專家模式"&&
                !n.StartsWith("專家模式 ",StringComparison.Ordinal)&&names.Contains("專家模式 "+n)).ToArray();
            return current.Length==1?current[0]:"";
        }
        void RememberSeason(List<string> ids){
            boardLeague=Season(ids.ToArray());
            leagueUntil=DateTime.UtcNow.AddHours(6);
        }

        static bool Numeric(object value,out double n){
            return double.TryParse(Convert.ToString(value,CultureInfo.InvariantCulture),NumberStyles.Float,
                CultureInfo.InvariantCulture,out n)&&n>0&&!double.IsInfinity(n);
        }
        // 僅解讀折線圖內固定欄位的 JSON，不執行遠端內容，不拿日均值充當當前報價。
        internal static object[] ParseBoardHours(string html,DateTimeOffset now){
            return ParseHours(html,now,false);
        }
        internal static object[] ParseChanceHours(string html,DateTimeOffset now){
            // 圖表標題本身沒有標明比值方向。僅在同頁雙向數量確認一顆機會石換多顆崇高石時採用。
            if(string.IsNullOrEmpty(html)||html.Length>1800000||!html.Contains("href=\"Orb_of_Chance\""))return new object[0];
            var pair=ParseExchangeDay(html,"chance",now).OfType<DayRate>().FirstOrDefault(p=>p.tag=="exalted");
            if(pair==null||pair.price>=1)return new object[0];
            return ParseHours(html,now,true);
        }
        static object[] ParseHours(string html,DateTimeOffset now,bool chance){
            if(string.IsNullOrEmpty(html)||html.Length>1800000||!html.Contains(">TW Realm Economy</a>")||
                !html.Contains(chance?"href=\"Orb_of_Chance\"":"href=\"Exalted_Orb\""))return new object[0];
            var output=new List<object>();
            var seen=new HashSet<string>();
            var decoder=new JavaScriptSerializer {MaxJsonLength=65000,RecursionLimit=18};
            var pattern=new Regex(@"\.setOption\((\{[^\r\n]{1,64000}?\})\);",RegexOptions.CultureInvariant,TimeSpan.FromMilliseconds(250));
            foreach(Match match in pattern.Matches(html)){
                Map chart;
                try {chart=decoder.DeserializeObject(match.Groups[1].Value) as Map;}
                catch(ArgumentException){continue;}
                catch(InvalidOperationException){continue;}
                string title=Text(Part(chart,"title"),"text");
                string coin=chance?(title=="機會石 <-> 崇高石 hour"?"chance":""):title=="崇高石 <-> 神聖石 hour"?"divine":title=="崇高石 <-> 混沌石 hour"?"chaos":"";
                if(coin=="")continue;
                var axes=List(chart,"xAxis").OfType<Map>().ToArray();
                var series=List(chart,"series").OfType<Map>().ToArray();
                if(axes.Length!=2||series.Length!=2||Text(series[0],"name")!="rate"||Text(series[1],"name")!="volume traded")continue;
                var labels=List(axes[0],"data").ToArray();
                var values=List(series[0],"data").ToArray();
                var volumes=List(series[1],"data").ToArray();
                if(labels.Length==0||labels.Length!=values.Length||volumes.Length!=values.Length||
                    !labels.SequenceEqual(List(axes[1],"data")))continue;
                var points=new SortedDictionary<long,double[]>();
                DateTimeOffset newest=DateTimeOffset.MinValue;
                double price=0,volume=0;
                for(int i=0;i<labels.Length;i++){
                    DateTime stamp;
                    double v,vol;
                    if(!DateTime.TryParseExact(labels[i] as string,"yyyy-MM-dd HH':00:00 GMT+8'",CultureInfo.InvariantCulture,
                        DateTimeStyles.None,out stamp)||!Numeric(values[i],out v)||!Numeric(volumes[i],out vol)||v>1e9||v<.000001)continue;
                    var hour=new DateTimeOffset(stamp,Taiwan);
                    var age=now-hour;
                    if(age<TimeSpan.FromHours(1)||age>=TimeSpan.FromHours(169)||chance&&v<=1)continue;
                    // 缺資料不插值，交易方向不明不顯示。相同時段的重複值只採一次。
                    var key=hour.ToUnixTimeMilliseconds();
                    if(points.ContainsKey(key)){
                        if(points[key][0]!=v||points[key][1]!=vol)return new object[0];
                        continue;
                    }
                    points.Add(key,new[]{v,vol});
                    if(hour<=newest||age>=TimeSpan.FromHours(3))continue;
                    newest=hour;price=v;volume=vol;
                }
                if(price==0||chance&&price<=1)continue;
                if(!seen.Add(coin))return new object[0];
                output.Add(new {coin,price,volume,time=newest.ToUnixTimeMilliseconds(),
                    history=points.Select(p=>new {time=p.Key,price=p.Value[0],volume=p.Value[1]}).ToArray()});
            }
            return output.ToArray();
        }
        sealed class DayRate {
            public string tag,unit;
            public double price,volume;
        }
        // 每筆 24 小時資料必須有完整交易對與成交量的幣別。兩側數量都讀，不能假設左邊永遠是 1。
        internal static object[] ParseExchangeDay(string html,string unit,DateTimeOffset now){
            if(unit!="divine"&&unit!="exalted"&&unit!="chance"||string.IsNullOrEmpty(html)||html.Length>1800000)return new object[0];
            string wiki=unit=="divine"?"Divine_Orb":unit=="chance"?"Orb_of_Chance":"Exalted_Orb";
            if(!html.Contains(">TW Realm Economy</a>")||!html.Contains("href=\""+wiki+"\""))return new object[0];
            // 只有同頁的分時圖確實更新到最近兩個完整小時，才接受它的日統計。
            if(!new[]{1,2}.Any(n=>html.Contains(now.ToOffset(Taiwan).AddHours(-n).ToString("yyyy-MM-dd HH':00:00 GMT+8'",CultureInfo.InvariantCulture))))return new object[0];
            int start=html.LastIndexOf("<th>24h Value</th><th>24h volume traded</th>",StringComparison.Ordinal);
            if(start<0)return new object[0];
            int end=html.IndexOf("</table>",start,StringComparison.Ordinal);
            if(end<=start)return new object[0];
            const string quantity=@"([0-9]{1,9}(?:\.[0-9]{1,10})?)\s+<a href=""Economy_([a-z0-9][a-z0-9_-]{0,109})"">(?:<img [^>]{1,1500}>)?[^<]{0,140}</a>";
            const string separator=@"\s*<i class=""fa-solid fa-left-right text-muted""></i>\s*";
            const string volume=@"</td><td><div class=""text-end"">([0-9]{1,3}(?:,[0-9]{3})*|[0-9]{1,15})\s+<a href=""Economy_([a-z0-9-]+)"">";
            var pattern=new Regex(@"<tr><td>"+quantity+separator+quantity+volume,RegexOptions.CultureInvariant,TimeSpan.FromMilliseconds(300));
            var rows=new Dictionary<string,object>();
            var seen=new HashSet<string>();
            foreach(Match match in pattern.Matches(html.Substring(start,end-start))){
                var g=match.Groups;
                string first=g[2].Value,second=g[4].Value;
                if(first==second||first!=unit&&second!=unit||g[6].Value!=unit)continue;
                double a,b,vol;
                if(!Numeric(g[1].Value,out a)||!Numeric(g[3].Value,out b)||!Numeric(g[5].Value.Replace(",",""),out vol))continue;
                string tag=first==unit?second:first;
                double price=first==unit?a/b:b/a;
                if(price<.000001||price>1e9||vol>1e15)continue;
                if(!seen.Add(tag)){rows.Remove(tag);continue;}
                rows.Add(tag,new DayRate{tag=tag,unit=unit,price=price,volume=vol});
            }
            return rows.Values.Take(1200).ToArray();
        }
        // 掃價與單件查詢共用兩份固定的公開表。請求不含物品、截圖、角色名或帳號。
        sealed class ExchangeBook {
            internal object[] Hours=new object[0],Day=new object[0];
            internal long ReadAt;
            internal Task<object[]> Chance;
        }
        ExchangeBook lastBook=new ExchangeBook();
        Task<ExchangeBook> reading;
        async Task<string> MarketPage(string url){
            if(DateTime.UtcNow<marketBackoff)return "";
            using(var req=new HttpRequestMessage(HttpMethod.Get,url)){
                req.Headers.Accept.ParseAdd("text/html");
                using(var limit=new System.Threading.CancellationTokenSource(6800))
                using(var response=await http.SendAsync(req,limit.Token)){
                    if(response.IsSuccessStatusCode&&response.Content.Headers.ContentType!=null&&
                        response.Content.Headers.ContentType.MediaType=="text/html"&&
                        response.Content.Headers.ContentLength.GetValueOrDefault()<=1800000)
                        return await response.Content.ReadAsStringAsync();
                    int retry;
                    if(int.TryParse(Header(response,"Retry-After"),out retry)&&retry>0)
                        marketBackoff=nextBoardRead=DateTime.UtcNow.AddSeconds(Math.Max(30,retry));
                    else if((int)response.StatusCode==429)marketBackoff=nextBoardRead=DateTime.UtcNow.AddMinutes(5);
                }
            }
            return "";
        }
        async Task<ExchangeBook> LoadMarket(){
            var book=new ExchangeBook();
            try{
                var raw=await MarketPage(ExchangePage);
                var now=DateTimeOffset.UtcNow;
                book.Hours=ParseBoardHours(raw,now);
                book.Day=ParseExchangeDay(raw,"exalted",now);
                book.ReadAt=now.ToUnixTimeMilliseconds();
                if(book.Day.Length>0){
                    // 有些高價通貨只有神聖石成交。第二份表失敗時保留已取得的資料。
                    var high=await MarketPage("https://poe2db.tw/tw/Economy_divine");
                    book.Day=book.Day.Concat(ParseExchangeDay(high,"divine",DateTimeOffset.UtcNow)).ToArray();
                }
            }catch(HttpRequestException){}catch(TaskCanceledException){}catch(RegexMatchTimeoutException){}
            if(book.Day.Length>0&&nextBoardRead<=DateTime.UtcNow.AddSeconds(30)){
                var now=DateTime.UtcNow;
                var nextHour=now.Date.AddHours(now.Hour+1);
                nextBoardRead=now.AddMinutes(5)<nextHour?now.AddMinutes(5):nextHour;
            }
            return book;
        }
        async Task<ExchangeBook> Market(string league){
            if(string.IsNullOrWhiteSpace(league)||league.Length>60)return new ExchangeBook();
            if(DateTime.UtcNow>=leagueUntil){
                try {await Leagues(2);}
                catch(Exception){return new ExchangeBook();}
            }
            if(league!=boardLeague)return new ExchangeBook();
            if(reading!=null){
                if(lastBoardLeague!=league)return new ExchangeBook();
                var pending=await reading;
                return league==boardLeague?pending:new ExchangeBook();
            }
            if(DateTime.UtcNow<nextBoardRead)return lastBoardLeague==league?lastBook:new ExchangeBook();
            nextBoardRead=DateTime.UtcNow.AddSeconds(30);
            lastBoardLeague=league;
            try{
                reading=LoadMarket();
                lastBook=await reading;
                if(boardLeague!=league)lastBook=new ExchangeBook();
                return lastBook;
            }finally{reading=null;}
        }
        // 只在掃價或請求機會石報價時補讀交易對。共用同一份行情快取，失敗仍保留原本兩張表。
        async Task<object[]> ChanceHours(){
            try{
                var html=await MarketPage("https://poe2db.tw/tw/Economy_chance");
                return ParseChanceHours(html,DateTimeOffset.UtcNow);
            }catch(HttpRequestException){}catch(TaskCanceledException){}catch(RegexMatchTimeoutException){}
            return new object[0];
        }
        public async Task<object> BoardRates(int id,string league){
            if(id> -500000||id<=-1000000)throw new ArgumentException();
            var data=await Market(league);
            var hours=data.Hours;
            if(data.Day.Length>0&&league==boardLeague&&league==lastBoardLeague){
                if(data.Chance==null)data.Chance=ChanceHours();
                var chance=await data.Chance;
                if(league!=boardLeague||league!=lastBoardLeague)return new {type="result",id,hourly=new object[0]};
                hours=hours.Concat(chance).ToArray();
            }
            return new {type="result",id,hourly=hours,day=data.Day,readAt=data.ReadAt};
        }
        public async Task<object> ExchangeWithChance(int id,string league){
            if(id<1)throw new ArgumentException();
            var data=await Market(league);
            if(data.Day.Length==0||league!=boardLeague||league!=lastBoardLeague)
                return new {type="exchangeValue",id,league,hourly=data.Hours,day=data.Day,readAt=data.ReadAt};
            if(data.Chance==null)data.Chance=ChanceHours();
            var chance=await data.Chance;
            if(league!=boardLeague||league!=lastBoardLeague)return new {type="exchangeValue",id,league};
            return new {type="exchangeValue",id,league,hourly=data.Hours.Concat(chance).ToArray(),day=data.Day,readAt=data.ReadAt};
        }
        public async Task<object> ExchangeValue(int id,string league){
            if(id<1)throw new ArgumentException();
            var data=await Market(league);
            return new {type="exchangeValue",id,league,hourly=data.Hours,day=data.Day,readAt=data.ReadAt};
        }
    }
}
