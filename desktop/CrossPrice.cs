using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Map = System.Collections.Generic.Dictionary<string,object>;

namespace XingHeng {
    sealed partial class Trade {
        // 對服報價獨立回傳單一價格，不加入掛單、追價、賣家或定位快取。
        internal sealed class Floor {
            public string state, currency;
            public double amount, divine;
            public long readAt;
            public Floor(string status){state=status;}
            public Floor(double price,string unit,double rate=0){
                state="ok";amount=price;currency=unit;divine=rate;
                readAt=DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            }
        }
        readonly Dictionary<string,Floor> floorCache=new Dictionary<string,Floor>();
        DateTime scoutUntil;
        string scoutLeague;
        Task<Dictionary<string,Floor>> scoutRequest;
        DateTime nextScout,nextWatch;

        static string Pair(string name,string basis){return name+"\n"+basis;}
        static double Positive(Map row,string field){
            object raw;double n;
            return row!=null&&row.TryGetValue(field,out raw)&&Numeric(raw,out n)&&n<=1e12?n:0;
        }
        static bool ValidFloorText(string s){
            return !String.IsNullOrWhiteSpace(s)&&s.Length<=120&&!Regex.IsMatch(s,@"[\p{C}<>]");
        }
        async Task<object[]> PublicRows(string url){
            using(var response=await http.GetAsync(url)){
                if(response.StatusCode==(HttpStatusCode)429){
                    var seconds=60;
                    if(response.Headers.RetryAfter!=null&&response.Headers.RetryAfter.Delta.HasValue)
                        seconds=Math.Max(seconds,(int)response.Headers.RetryAfter.Delta.Value.TotalSeconds);
                    if(url.StartsWith("https://api.poe.watch/"))nextWatch=DateTime.UtcNow.AddSeconds(seconds);
                    else nextScout=DateTime.UtcNow.AddSeconds(seconds);
                    throw new TradeWait(seconds);
                }
                if(!response.IsSuccessStatusCode||response.Content.Headers.ContentType==null||
                   response.Content.Headers.ContentType.MediaType!="application/json")throw new FormatException();
                var rows=json.DeserializeObject(await response.Content.ReadAsStringAsync()) as object[];
                if(rows==null)throw new FormatException();
                return rows;
            }
        }
        // Scout 的 Items 以聯盟基準通貨計價。先從同一份快照確認 Ex 為 1，再計算 D 參考值。
        internal static Dictionary<string,Floor> ScoutFloors(object[] rows){
            var items=rows.OfType<Map>().ToArray();
            var result=new Dictionary<string,Floor>(StringComparer.Ordinal);
            if(!items.Any(item=>Text(item,"ApiId")=="exalted"&&Positive(item,"CurrentPrice")==1))throw new FormatException();
            var rate=Positive(items.FirstOrDefault(item=>Text(item,"ApiId")=="divine"),"CurrentPrice");
            foreach(var row in items){
                var name=Text(row,"Name");var basis=Text(row,"Type");
                if(!ValidFloorText(name)||!ValidFloorText(basis))continue;
                var key=Pair(name,basis);
                double price=Positive(row,"CurrentPrice");
                if(result.ContainsKey(key))result[key]=new Floor("ambiguous");
                else if(price>0)result[key]=new Floor(price,"exalted",rate);
            }
            return result;
        }
        async Task<Dictionary<string,Floor>> LoadScout(string league){
            var data=await PublicRows("https://api.poe2scout.com/poe2/Leagues/"+Uri.EscapeDataString(league)+"/Items");
            return ScoutFloors(data);
        }
        async Task<Floor> Scout(string league,string name,string basis){
            if(scoutLeague!=league||scoutRequest==null||scoutRequest.IsFaulted||scoutRequest.IsCanceled||
                (scoutRequest.IsCompleted&&DateTime.UtcNow>=scoutUntil)){
                if(DateTime.UtcNow<nextScout)throw new TradeWait(2);
                nextScout=DateTime.UtcNow.AddSeconds(2);
                scoutUntil=DateTime.UtcNow.AddMinutes(2);
                scoutLeague=league;
                scoutRequest=LoadScout(league);
            }
            var prices=await scoutRequest;
            Floor floor;
            return prices.TryGetValue(Pair(name,basis),out floor)?floor:new Floor("missing");
        }

        // poe.watch 的 min 是混沌石等值。僅採用同名唯一底材，不能把多底材或未定價項當作最低價。
        internal static Floor WatchFloor(object[] rows,string name){
            double low=Double.PositiveInfinity;
            foreach(var row in rows.OfType<Map>()){
                if(Text(row,"name")!=name||Text(row,"frame")!="3")continue;
                var p=Positive(row,"min");
                if(p>0&&Positive(row,"daily")>0)low=Math.Min(low,p);
            }
            return Double.IsInfinity(low)?new Floor("missing"):new Floor(low,"chaos");
        }
        async Task<Floor> WatchMinimum(string league,string name){
            if(DateTime.UtcNow<nextWatch)throw new TradeWait(2);
            nextWatch=DateTime.UtcNow.AddSeconds(2);
            var rows=await PublicRows("https://api.poe.watch/search?league="+Uri.EscapeDataString(league)+"&q="+Uri.EscapeDataString(name));
            return WatchFloor(rows,name);
        }
        internal static Floor TaiwanFloor(string[] ids,Map fetched,string name,string basis){
            // 依交易站跨通貨排序的 ID 逐一核對，不能拿不同通貨的數字直接取最小。
            var rows=List(fetched,"result").OfType<Map>().ToList();
            foreach(string id in ids){
                var entry=rows.FirstOrDefault(r=>Text(r,"id")==id);
                var item=Part(entry,"item");
                if(item==null||Clean(Text(item,"name"))!=name||Text(item,"identified")=="False")continue;
                string baseName=Text(item,"baseType");
                if(Clean(baseName==""?Text(item,"typeLine"):baseName)!=basis)continue;
                var price=Part(Part(entry,"listing"),"price");
                var unit=Text(price,"currency");double n=Positive(price,"amount");
                if(n>0&&Regex.IsMatch(unit,@"^[a-z0-9-]{1,60}$"))return new Floor(n,unit);
            }
            return new Floor("missing");
        }
        async Task<Floor> TaiwanMinimum(int game,string league,string name,string basis){
            if(busy)throw new TradeWait(2);
            busy=true;
            try{
                Check("fetch");
                var query=new {name,@type=basis,status=new {option="available"},
                    stats=new[]{new {type="and",filters=new object[0]}},
                    filters=new {type_filters=new {filters=new {rarity=new {option="unique"}}}}};
                var body=json.Serialize(new {query,sort=new {price="asc"}});
                var data=await Read(game,"search","search/"+Uri.EscapeDataString(league),body);
                var ids=List(data,"result").Take(10).Select(SafeId).ToArray();
                if(ids.Length==0)return new Floor("missing");
                var fetched=await Read(game,"fetch","fetch/"+String.Join(",",ids)+"?query="+SafeId(data["id"]),null);
                return TaiwanFloor(ids,fetched,name,basis);
            }finally{busy=false;}
        }
        public async Task<Floor> CrossPrice(bool fromIntl,int game,string league,string name,string basis){
            if((game!=1&&game!=2)||!ValidFloorText(name)||!ValidFloorText(basis)||!ValidFloorText(league)||
                league.Length>60||Regex.IsMatch(league,@"[/\\?#]|^\.+$"))return new Floor("unsupported");
            var key=game+"\n"+fromIntl+"\n"+league+"\n"+Pair(name,basis);
            Floor saved;
            if(floorCache.TryGetValue(key,out saved)&&DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()-saved.readAt<30000)return saved;
            try{
                Floor quote;
                if(fromIntl)quote=await TaiwanMinimum(game,league,name,basis);
                else if(game==2)quote=await Scout(league,name,basis);
                else quote=await WatchMinimum(league,name);
                if(quote.state=="ok"){
                    if(floorCache.Count>=80)floorCache.Clear();
                    floorCache[key]=quote;
                }
                return quote;
            }catch(TradeWait){return new Floor("wait");}
            catch(Exception){return new Floor("offline");}
        }
    }
}
