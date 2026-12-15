using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Map = System.Collections.Generic.Dictionary<string, object>;

namespace XingHeng {
    sealed partial class Trade {
        // 公開掛單的賣家只用於同站篩選。介面只得到一次查價期間有效的隨機代號。
        sealed class Target {
            internal string Id,ItemId,Account,League,Body,Currency,Base;
            internal decimal Amount;
            internal string[] Affixes;
            internal int Game,Level;
            internal DateTime Expires=DateTime.UtcNow.AddMinutes(15);
        }
        sealed class Verified {
            internal string Key=Guid.NewGuid().ToString("N"),Url;
            internal DateTime Expires=DateTime.UtcNow.AddSeconds(30);
        }
        readonly Dictionary<string,Target> targets=new Dictionary<string,Target>();
        Verified verified;
        const string Lost="未找到原掛單。可能已售出、改價或不再符合條件，請重新查價。";
        static decimal Amount(Map price){
            object raw;
            decimal n;
            if(price==null||!price.TryGetValue("amount",out raw)||
                !decimal.TryParse(Convert.ToString(raw,CultureInfo.InvariantCulture),NumberStyles.Float,CultureInfo.InvariantCulture,out n))return 0;
            return n;
        }
        string Remember(Query q,Map entry,string[] batch){
            var listing=Part(entry,"listing");
            var price=Part(listing,"price");
            var item=Part(entry,"item");
            var target=new Target{
                Game=q.Game,League=q.League,Body=q.Body,Id=Text(entry,"id"),ItemId=Text(item,"id"),
                Account=Text(Part(listing,"account"),"name"),Base=Text(item,"baseType"),
                Currency=Text(price,"currency"),Amount=Amount(price),Affixes=ListingAffixes(item)
            };
            if(item==null||!batch.Contains(target.Id,StringComparer.Ordinal)||
                !Regex.IsMatch(target.Id,@"\A[A-Za-z0-9_\-]{1,128}\z")||
                !Regex.IsMatch(target.Currency,@"\A[A-Za-z0-9_\-]{1,80}\z")||
                target.Amount<=0||!Regex.IsMatch(target.Account,@"\A[^\x00-\x1F]{1,100}\z"))return "";
            int.TryParse(Text(item,"ilvl"),out target.Level);
            foreach(var old in targets.Where(x=>x.Value.Expires<=DateTime.UtcNow).Select(x=>x.Key).ToArray())targets.Remove(old);
            if(targets.Count>=1200)targets.Remove(targets.OrderBy(x=>x.Value.Expires).First().Key);
            var key=Guid.NewGuid().ToString("N");
            targets[key]=target;
            return key;
        }
        static Map Section(Map parent,string name){
            var section=Part(parent,name);
            if(section==null){section=new Map();parent[name]=section;}
            return section;
        }
        internal static void Narrow(Map body,int game,string account,string currency,decimal amount,string baseType,int level){
            var query=Section(body,"query");
            var filters=Section(query,"filters");
            var trade=Section(filters,"trade_filters");
            trade.Remove("disabled");
            var options=Section(trade,"filters");
            options.Remove("collapse");
            options["account"]=new {input=account};
            options["price"]=new {option=currency,min=amount,max=amount};
            if(level>=1&&level<=100){
                var section=Section(filters,game==2?"type_filters":"misc_filters");
                section.Remove("disabled");
                Section(section,"filters")["ilvl"]=new {min=level,max=level};
            }
            if(!query.ContainsKey("type")&&baseType.Length>0&&baseType.Length<=150)query["type"]=baseType;
        }
        // 同一賣家可能同價賣出數件同物等底材。只使用交易站回傳的明確詞綴代號。
        internal static string[] ListingAffixes(Map item){
            var rarity=Text(item,"rarity");
            if(rarity!="Rare"&&rarity!="Magic")return new string[0];
            var ids=new List<string>();
            foreach(var row in List(item,"explicitMods").OfType<Map>()){
                if(Text(row,"domain")!="explicit"||!Regex.IsMatch(Clean(Text(row,"description")),@"[0-9]"))continue;
                var match=Regex.Match(Text(row,"hash"),@"\A(?:stat\.)?(explicit\.stat_[0-9]{1,12})\z");
                if(match.Success&&!ids.Contains(match.Groups[1].Value))ids.Add(match.Groups[1].Value);
                if(ids.Count==6)break;
            }
            return ids.ToArray();
        }
        internal static void WithAffixes(Map body,string[] ids){
            if(ids.Length==0)return;
            var q=Section(body,"query");
            var groups=List(q,"stats").OfType<Map>().ToList();
            var and=groups.FirstOrDefault(m=>Text(m,"type")=="and"&&Text(m,"disabled")!="True");
            int room=30-groups.Sum(m=>List(m,"filters").Count());
            if(room<=0)return;
            if(and==null){and=new Map{{"type","and"}};groups.Add(and);}
            var terms=List(and,"filters").ToList();
            var existing=new HashSet<string>(terms.OfType<Map>().Select(m=>Text(m,"id")));
            foreach(var hash in ids.Where(id=>existing.Add(id)).Take(room))terms.Add(new {id=hash,value=new Map()});
            and["filters"]=terms.ToArray();
            q["stats"]=groups.ToArray();
        }
        internal static bool SameListing(Map entry,string id,string itemId,string account,string currency,decimal amount){
            var listing=Part(entry,"listing");
            var price=Part(listing,"price");
            var item=Part(entry,"item");
            return item!=null&&id!=""&&Text(entry,"id")==id&&(itemId==""||Text(item,"id")==itemId)&&
                Text(Part(listing,"account"),"name")==account&&Text(price,"currency")==currency&&Amount(price)==amount;
        }
        public async Task<object> Locate(int id,string ticket){
            if(busy)throw new TradeWait(2);
            Target target;
            if(ticket==null||ticket.Length!=32||!targets.TryGetValue(ticket,out target)||target.Expires<=DateTime.UtcNow)
                throw new InvalidOperationException("這筆掛單的定位資料已過期，請重新查價。");
            busy=true;
            verified=null;
            try{
                Check("fetch");
                var body=(Map)json.DeserializeObject(target.Body);
                Narrow(body,target.Game,target.Account,target.Currency,target.Amount,target.Base,target.Level);
                WithAffixes(body,target.Affixes);
                var data=await Read(target.Game,"search","search/"+Uri.EscapeDataString(target.League),json.Serialize(body));
                var ids=List(data,"result").Take(100).Select(SafeId).ToList();
                int position=ids.IndexOf(target.Id)+1;
                if(position==0)throw new InvalidOperationException(Lost);
                var queryId=SafeId(data["id"]);
                var url=LiveMarket.SearchLink(target.Game,target.League,queryId);
                if(string.IsNullOrEmpty(url))throw new FormatException();
                // 用原掛單與物品識別碼再核價，不以同名、樣本排名或最近的一筆取代。
                var fresh=await Read(target.Game,"fetch","fetch/"+target.Id+"?query="+queryId,null);
                var exact=List(fresh,"result").OfType<Map>().Any(e=>SameListing(e,target.Id,target.ItemId,target.Account,target.Currency,target.Amount));
                if(!exact)throw new InvalidOperationException(Lost);
                var total=Math.Max(ids.Count,Convert.ToInt32(data["total"]));
                verified=new Verified{Url=url};
                return new {type="located",id,receipt=verified.Key,position,total};
            }finally{busy=false;}
        }
        public string Redeem(string receipt){
            var value=verified;
            if(value==null||value.Key!=receipt||value.Expires<=DateTime.UtcNow)return null;
            verified=null;
            return value.Url;
        }
    }
}
