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
        object[] lastHours=new object[0];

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
            if(string.IsNullOrEmpty(html)||html.Length>1800000||!html.Contains(">TW Realm Economy</a>")||
                !html.Contains("href=\"Exalted_Orb\""))return new object[0];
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
                string coin=title=="崇高石 <-> 神聖石 hour"?"divine":title=="崇高石 <-> 混沌石 hour"?"chaos":"";
                if(coin=="")continue;
                var axes=List(chart,"xAxis").OfType<Map>().ToArray();
                var series=List(chart,"series").OfType<Map>().ToArray();
                if(axes.Length!=2||series.Length!=2||Text(series[0],"name")!="rate"||Text(series[1],"name")!="volume traded")continue;
                var labels=List(axes[0],"data").ToArray();
                var values=List(series[0],"data").ToArray();
                var volumes=List(series[1],"data").ToArray();
                if(labels.Length==0||labels.Length!=values.Length||volumes.Length!=values.Length||
                    !labels.SequenceEqual(List(axes[1],"data")))continue;
                DateTimeOffset newest=DateTimeOffset.MinValue;
                double price=0,volume=0;
                for(int i=0;i<labels.Length;i++){
                    DateTime stamp;
                    double v,vol;
                    if(!DateTime.TryParseExact(labels[i] as string,"yyyy-MM-dd HH':00:00 GMT+8'",CultureInfo.InvariantCulture,
                        DateTimeStyles.None,out stamp)||!Numeric(values[i],out v)||!Numeric(volumes[i],out vol)||v>1e9||v<.000001)continue;
                    var hour=new DateTimeOffset(stamp,Taiwan);
                    if(hour<=newest||now-hour<TimeSpan.FromHours(1)||now-hour>=TimeSpan.FromHours(3))continue;
                    newest=hour;price=v;volume=vol;
                }
                if(price==0)continue;
                if(!seen.Add(coin))return new object[0];
                output.Add(new {coin,price,volume,time=newest.ToUnixTimeMilliseconds()});
            }
            return output.ToArray();
        }
        public async Task<object> BoardRates(int id,string league){
            if(id> -500000||id<=-1000000||string.IsNullOrWhiteSpace(league)||league.Length>60)throw new ArgumentException();
            var now=DateTime.UtcNow;
            if(now>=leagueUntil){
                try {await Leagues(2);}
                catch(Exception){return new {type="result",id,hourly=new object[0]};}
            }
            if(league!=boardLeague)return new {type="result",id,hourly=new object[0]};
            if(now<nextBoardRead)return new {type="result",id,hourly=lastBoardLeague==league?lastHours:new object[0]};
            nextBoardRead=now.AddSeconds(30);
            object[] hours=new object[0];
            try {
                using(var req=new HttpRequestMessage(HttpMethod.Get,ExchangePage)){
                    req.Headers.Accept.ParseAdd("text/html");
                    using(var limit=new System.Threading.CancellationTokenSource(8500))
                    using(var response=await http.SendAsync(req,limit.Token)){
                        if(response.IsSuccessStatusCode&&response.Content.Headers.ContentType!=null&&
                            response.Content.Headers.ContentType.MediaType=="text/html"&&
                            response.Content.Headers.ContentLength.GetValueOrDefault()<=1800000){
                            string html=await response.Content.ReadAsStringAsync();
                            hours=ParseBoardHours(html,DateTimeOffset.UtcNow);
                        }else{
                            int retry;
                            if(int.TryParse(Header(response,"Retry-After"),out retry)&&retry>0)
                                nextBoardRead=now.AddSeconds(Math.Max(30,retry));
                            else if((int)response.StatusCode==429)nextBoardRead=now.AddMinutes(5);
                        }
                    }
                }
            }catch(HttpRequestException){}catch(TaskCanceledException){}catch(RegexMatchTimeoutException){}
            lastHours=hours;lastBoardLeague=league;
            return new {type="result",id,hourly=hours};
        }
    }
}
