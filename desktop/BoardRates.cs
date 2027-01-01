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
        static IEnumerable<Map> ExchangeCharts(string html){
            var decoder=new JavaScriptSerializer {MaxJsonLength=65000,RecursionLimit=18};
            var pattern=new Regex(@"\.setOption\((\{[^\r\n]{1,64000}?\})\);",RegexOptions.CultureInvariant,TimeSpan.FromMilliseconds(250));
            foreach(Match match in pattern.Matches(html)){
                Map chart;
                try {chart=decoder.DeserializeObject(match.Groups[1].Value) as Map;}
                catch(ArgumentException){continue;}
                catch(InvalidOperationException){continue;}
                if(chart!=null)yield return chart;
            }
        }
        static object[] ParseHours(string html,DateTimeOffset now,bool chance){
            if(string.IsNullOrEmpty(html)||html.Length>1800000||!html.Contains(">TW Realm Economy</a>")||
                !html.Contains(chance?"href=\"Orb_of_Chance\"":"href=\"Exalted_Orb\""))return new object[0];
            var output=new List<object>();
            var seen=new HashSet<string>();
            foreach(var chart in ExchangeCharts(html)){
                string title=Text(Part(chart,"title"),"text");
                string coin=chance?(title=="機會石 <-> 崇高石 hour"?"chance":""):title=="崇高石 <-> 神聖石 hour"?"divine":title=="崇高石 <-> 混沌石 hour"?"chaos":"";
                if(coin=="")continue;
                var points=ExchangePoints(chart,now,chance);
                if(points==null)return new object[0];
                if(points.Count==0)continue;
                var last=points.Last();
                if(!seen.Add(coin))return new object[0];
                output.Add(new {coin,price=last.Value[0],volume=last.Value[1],time=last.Key,
                    history=points.Select(p=>new {time=p.Key,price=p.Value[0],volume=p.Value[1]}).ToArray()});
            }
            return output.ToArray();
        }
        static SortedDictionary<long,double[]> ExchangePoints(Map chart,DateTimeOffset now,bool chance){
            var points=new SortedDictionary<long,double[]>();
            var axes=List(chart,"xAxis").OfType<Map>().ToArray();
            var series=List(chart,"series").OfType<Map>().ToArray();
            if(axes.Length!=2||series.Length!=2||Text(series[0],"name")!="rate"||Text(series[1],"name")!="volume traded")return points;
            var labels=List(axes[0],"data").ToArray();
            var values=List(series[0],"data").ToArray();
            var volumes=List(series[1],"data").ToArray();
            if(labels.Length==0||labels.Length!=values.Length||volumes.Length!=values.Length||
                !labels.SequenceEqual(List(axes[1],"data")))return points;
            for(int i=0;i<labels.Length;i++){
                DateTime stamp;
                double v,vol;
                if(!DateTime.TryParseExact(labels[i] as string,"yyyy-MM-dd HH':00:00 GMT+8'",CultureInfo.InvariantCulture,
                    DateTimeStyles.None,out stamp)||!Numeric(values[i],out v)||!Numeric(volumes[i],out vol)||v>1e9||v<.000001)continue;
                var hour=new DateTimeOffset(stamp,Taiwan);
                var age=now-hour;
                if(age<TimeSpan.FromHours(1)||age>=TimeSpan.FromHours(169)||chance&&v<=1)continue;
                var key=hour.ToUnixTimeMilliseconds();
                if(points.ContainsKey(key)){
                    if(points[key][0]!=v||points[key][1]!=vol)return null;
                    continue;
                }
                points.Add(key,new[]{v,vol});
            }
            if(points.Count>0&&points.Last().Key<=now.AddHours(-3).ToUnixTimeMilliseconds())points.Clear();
            return points;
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
            return DayTable(html,unit,now);
        }
        static object[] DayTable(string html,string unit,DateTimeOffset now){
            // 只有同頁的分時圖確實更新到最近兩個完整小時，才接受它的日統計。
            if(!new[]{1,2}.Any(n=>html.Contains(now.ToOffset(Taiwan).AddHours(-n).ToString("yyyy-MM-dd HH':00:00 GMT+8'",CultureInfo.InvariantCulture))))return new object[0];
            int start=html.LastIndexOf("<th>24h Value</th><th>24h volume traded</th>",StringComparison.Ordinal);
            if(start<0)return new object[0];
            int end=html.IndexOf("</table>",start,StringComparison.Ordinal);
            if(end<=start)return new object[0];
            const string quantity=@"([0-9]{1,9}(?:\.[0-9]{1,10})?)\s+<a href=""Economy_([a-z0-9][a-z0-9_-]{0,109})"">(?:<img [^>]{1,1500}>)?[^<]{0,140}</a>";
            const string separator=@"\s*<i class=""fa-solid fa-left-right text-muted""></i>\s*";
            const string volume=@"</td><td><div class=""text-end"">([0-9]{1,3}(?:,[0-9]{3})*|[0-9]{1,15})\s+<a href=""Economy_([a-z0-9][a-z0-9_-]{0,109})"">";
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
        static bool KnownCurrency(string tag,object[] day){
            return !string.IsNullOrEmpty(tag)&&tag.Length<=110&&tag!="divine"&&tag!="exalted"&&tag!="chance"&&tag!="chaos"&&
                Regex.IsMatch(tag,@"\A[a-z0-9][a-z0-9_-]*\z",RegexOptions.CultureInvariant)&&
                day!=null&&day.OfType<DayRate>().Any(p=>p.tag==tag&&(p.unit=="exalted"||p.unit=="divine"));
        }
        // 圖表未標示分子。兩頁的成交量必須對應同一時窗，且正反推算只能有一個方向符合。
        // 編年史顯示約三位有效數，保留 0.51% 供捨入，不能靠比值大小推斷方向。
        static bool MatchesRatio(double actual,double expected){
            return Math.Abs(actual/expected-1)<=.0051;
        }
        static int RateDirection(SortedDictionary<long,double[]> points,DayRate item,DayRate basis,DateTimeOffset now){
            var rate=basis.volume/item.volume;
            if(!MatchesRatio(rate,basis.price)||!MatchesRatio(1/rate,item.price))return 0;
            long cut=now.ToUnixTimeMilliseconds()/3600000*3600000;
            // 來源標為 24h，實際總量有時只涵蓋最近 23 個整點。只用相符的時段驗算，歷史本身不裁短。
            foreach(int n in new[]{24,23}){
                var window=points.Where(p=>p.Key>=cut-n*3600000L).Select(p=>p.Value).ToArray();
                if(window.Sum(p=>p[1])!=item.volume)continue;
                bool direct=MatchesRatio(window.Sum(p=>p[1]*p[0]),basis.volume);
                bool inverse=MatchesRatio(window.Sum(p=>p[1]/p[0]),basis.volume);
                return direct==inverse?0:direct?1:-1;
            }
            return 0;
        }
        internal static object[] ParseCurrencyHours(string html,string tag,object[] day,DateTimeOffset now){
            var none=new object[0];
            if(!KnownCurrency(tag,day)||string.IsNullOrEmpty(html)||html.Length>1800000||
                !html.Contains(">TW Realm Economy</a>")||!html.Contains("<title>Economy_"+tag+" - "))return none;
            var header=Regex.Match(html,@"<h5 class=""card-header"">([^<\r\n]{1,140}) /[0-9]+ </h5>",
                RegexOptions.CultureInvariant,TimeSpan.FromMilliseconds(150));
            if(!header.Success)return none;
            var prefix=System.Net.WebUtility.HtmlDecode(header.Groups[1].Value)+" <-> ";
            var itemRows=DayTable(html,tag,now).OfType<DayRate>().ToArray();
            var charts=ExchangeCharts(html).ToArray();
            // 近一天先取有成交的完整時段較多者，同數再以該品項成交量決定，不拼接計價幣。
            int bestCount=0;
            object[] best=none;
            long start=now.ToUnixTimeMilliseconds()/3600000*3600000-24L*3600000;
            foreach(var item in itemRows.Where(i=>i.tag=="exalted"||i.tag=="divine").OrderByDescending(i=>i.volume)){
                string unit=item.tag;
                var basis=day.OfType<DayRate>().Where(p=>p.tag==tag&&p.unit==unit).ToArray();
                if(basis.Length!=1)continue;
                string title=prefix+(unit=="exalted"?"崇高石":"神聖石")+" hour";
                var pairs=charts.Where(c=>Text(Part(c,"title"),"text")==title).ToArray();
                if(pairs.Length!=1)continue;
                var points=ExchangePoints(pairs[0],now,false);
                if(points==null||points.Count==0||points.Values.Any(p=>p[1]>1e15||p[1]!=Math.Truncate(p[1])))continue;
                int count=points.Keys.Count(t=>t>=start);
                if(count<=bestCount)continue;
                int direction=RateDirection(points,item,basis[0],now);
                if(direction==0)continue;
                var history=points.Select(p=>new {time=p.Key,price=direction==1?p.Value[0]:1/p.Value[0],volume=p.Value[1]}).ToArray();
                if(history.Any(p=>p.price<.000001||p.price>1e9))continue;
                var last=history.Last();
                bestCount=count;
                best=new object[]{new {coin=tag,unit,last.price,last.volume,volumeUnit=tag,last.time,history}};
                if(count==24)break;
            }
            return best;
        }
        // 掃價共用兩張公開表。單件通貨只按需補讀該通貨的公開頁。
        sealed class ExchangeBook {
            internal object[] Hours=new object[0],Day=new object[0];
            internal long ReadAt;
            internal Task<object[]> Chance;
            internal readonly Dictionary<string,Task<object[]>> Currencies=new Dictionary<string,Task<object[]>>();
        }
        DateTime nextCurrencyRead;
        bool currencyBusy;
        async Task<object[]> CurrencyHours(string tag,ExchangeBook book){
            currencyBusy=true;
            try{
                var html=await MarketPage("https://poe2db.tw/tw/Economy_"+tag);
                return ParseCurrencyHours(html,tag,book.Day,DateTimeOffset.UtcNow);
            }catch(HttpRequestException){}catch(TaskCanceledException){}catch(RegexMatchTimeoutException){}
            finally{currencyBusy=false;}
            return new object[0];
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
        // 舊驗收器按方法名反射呼叫，保留唯一的雙參數入口。
        public Task<object> ExchangeValue(int id,string league){
            return ExchangeCurrencyValue(id,league,null);
        }
        public async Task<object> ExchangeCurrencyValue(int id,string league,string currencyTag){
            if(id<1)throw new ArgumentException();
            if(currencyTag=="chance")return await ExchangeWithChance(id,league);
            var data=await Market(league);
            var hours=data.Hours;
            if(league==boardLeague&&league==lastBoardLeague&&KnownCurrency(currencyTag,data.Day)){
                Task<object[]> pending;
                var now=DateTime.UtcNow;
                // 同一份日表共用完成或進行中的查詢。不同通貨不排隊掃站，節流期間保留日表。
                if(!data.Currencies.TryGetValue(currencyTag,out pending)&&!currencyBusy&&now>=nextCurrencyRead&&
                    now>=marketBackoff&&data.Currencies.Count<32){
                    nextCurrencyRead=now.AddSeconds(2);
                    data.Currencies[currencyTag]=pending=CurrencyHours(currencyTag,data);
                }
                if(pending!=null){
                    var extra=await pending;
                    if(league!=boardLeague||league!=lastBoardLeague)return new {type="exchangeValue",id,league};
                    if(data==lastBook)hours=hours.Concat(extra).ToArray();
                }
            }
            return new {type="exchangeValue",id,league,hourly=hours,day=data.Day,readAt=data.ReadAt};
        }
    }
}
