using System;
using System.Collections.Generic;
using System.Net;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

namespace XingHeng {
    sealed class SortRejected : InvalidOperationException {
        internal SortRejected():base("交易站暫時不接受最新掛單排序。"){}
    }
    sealed class TradeWait : Exception {
        internal readonly int Seconds;
        public TradeWait(int seconds,bool limited=false):base(limited?"HTTP 429 · 交易站有頻率限制。":"查詢間隔未到，請稍候。"){Seconds=seconds;}
    }
    sealed partial class Trade : IDisposable {
        const string Site = "https://pathofexile.tw/api/";
        readonly HttpClient http;
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 8000000 };
        readonly Dictionary<string, DateTime> until = new Dictionary<string, DateTime>();
        // 不同查詢的賣家索引會重用。只在記憶體內比對，用本次程式隨機金鑰隔離各次啟動。
        readonly HMACSHA256 watchHash=new HMACSHA256();
        string WatchKey(string kind,string value){
            if(string.IsNullOrWhiteSpace(value))return "";
            var bytes=watchHash.ComputeHash(Encoding.UTF8.GetBytes(kind+value));
            return Convert.ToBase64String(bytes,0,16);
        }
        bool busy;
        int extra;
        internal int ExtraWait{
            get{return extra;}
            set{extra=Math.Min(3,Math.Max(0,value));}
        }
        public Trade() {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            http = new HttpClient(new HttpClientHandler {
                AllowAutoRedirect = false, UseCookies = false,
                AutomaticDecompression = DecompressionMethods.Deflate | DecompressionMethods.GZip
            }) { Timeout = TimeSpan.FromSeconds(18), MaxResponseContentBufferSize = 8000000 };
            http.DefaultRequestHeaders.UserAgent.ParseAdd("PoETWPrice/2.1.0 (contact: https://github.com/henryaa/poe-tw-price)");
            http.DefaultRequestHeaders.Accept.ParseAdd("application/json");
        }

        static string Header(HttpResponseMessage response, string name) {
            IEnumerable<string> values;
            return response.Headers.TryGetValues(name, out values) ? string.Join(",", values) : "";
        }
        void Cooldown(string key, int seconds) {
            DateTime time=DateTime.UtcNow.AddSeconds((double)seconds+extra), old;
            if (!until.TryGetValue(key,out old) || time>old) until[key]=time;
        }
        void Limits(string key, HttpResponseMessage res) {
            foreach (var rule in Header(res, "X-Rate-Limit-Rules").Split(',')) {
                if (rule.Trim().Length == 0) continue;
                string field = "X-Rate-Limit-"+rule.Trim();
                var caps=Header(res,field).Split(',');
                var used=Header(res,field+"-State").Split(',');
                for(int i=0;i<Math.Min(caps.Length,used.Length);i++) {
                    var cap=caps[i].Split(':');
                    var cur=used[i].Split(':');
                    int limit, count, period, penalty;
                    if(cap.Length!=3 || cur.Length!=3 || !int.TryParse(cap[0],out limit)
                        || !int.TryParse(cur[0],out count) || !int.TryParse(cur[1],out period)
                        || !int.TryParse(cur[2],out penalty)) continue;
                    if(penalty>0) Cooldown(key,penalty+1);
                    if(count>=limit) Cooldown(key,period+1);
                }
            }
            if(res.Headers.RetryAfter!=null||(int)res.StatusCode==429){
                int retry=ConnectionProbe.Backoff(res);
                if(retry>0)Cooldown("*",retry);
            }
        }
        void Check(string key) {
            DateTime deadline;
            if(until.TryGetValue(key,out deadline) && DateTime.UtcNow<deadline)
                throw new TradeWait(Math.Max(1,(int)Math.Ceiling((deadline-DateTime.UtcNow).TotalSeconds)));
        }
        static string Prefix(int game) {
            if(game!=1 && game!=2) throw new ArgumentException();
            return Site+(game==2?"trade2/":"trade/");
        }
        async Task<Map> Read(int game,string key,string path,string body,bool latest=false) {
            Check("*");Check(key);
            Cooldown(key,key=="exchange"?4:key=="fetch"?1:2);
            using(var req=new HttpRequestMessage(body==null?HttpMethod.Get:HttpMethod.Post, Prefix(game)+path)) {
                if(body!=null)req.Content=new StringContent(body,Encoding.UTF8,"application/json");
                using(var res=await http.SendAsync(req)) {
                    Limits(key,res);
                    var code=(int)res.StatusCode;
                    if(code==429){
                        try{Check("*");}catch(TradeWait wait){throw new TradeWait(wait.Seconds,true);}
                        throw new TradeWait(1,true);
                    }
                    if(code==403 || code==401 || code==503) {
                        Cooldown("*",30);
                        throw new InvalidOperationException("台服暫時無法提供匿名報價。可按「交易站」至官方網頁查看或完成驗證。");
                    }
                    if(latest&&code==400)throw new SortRejected();
                    if(code==400 || code==404)throw new InvalidOperationException("HTTP "+code+" · 交易站不接受這組條件，請檢查聯盟、物品名稱與詞綴。");
                    if(!res.IsSuccessStatusCode || res.Content.Headers.ContentType==null ||
                            res.Content.Headers.ContentType.MediaType!="application/json")
                        throw new InvalidOperationException("台服交易站暫時無法回應（HTTP "+code+"），可改用官方網頁。");
                    string data=await res.Content.ReadAsStringAsync();
                    Map result;
                    try{result=json.DeserializeObject(data) as Map;}
                    catch(ArgumentException){throw InvalidReply();}
                    catch(InvalidOperationException){throw InvalidReply();}
                    if(result==null || !result.ContainsKey("result"))throw InvalidReply();
                    return result;
                }
            }
        }
        Task<List<string>> pendingSeason;
        public async Task<List<string>> Leagues(int game) {
            if(game!=2)return await ReadLeagues(game);
            // 啟動時主窗與第一筆成交可能同時需要季名，等同一個要求完成。
            var pending=pendingSeason??(pendingSeason=ReadLeagues(game));
            try{return await pending;}
            finally{if(pendingSeason==pending)pendingSeason=null;}
        }
        async Task<List<string>> ReadLeagues(int game) {
            var list=new List<string>();
            var res=await Read(game,"leagues"+game,"data/leagues",null);
            foreach(Map row in (object[])res["result"]) {
                string id=(string)row["id"];
                if(!string.IsNullOrWhiteSpace(id)&&id.Length<=60)list.Add(id);
            }
            if(game==2)RememberSeason(list);
            return list;
        }
        static string Text(Map map,string key) {
            object value;
            return map!=null && map.TryGetValue(key,out value) ? Convert.ToString(value) : "";
        }
        static string SafeId(object value) {
            string s=value as string;
            if(s==null || !Regex.IsMatch(s,@"^[A-Za-z0-9_\-]{1,4096}$")) throw new FormatException();
            return s;
        }

        // 分頁只攜帶隨機代號。查詢 ID、賣家以及未讀的掛單 ID 都留在記憶體中。
        sealed class Query {
            public string Key=Guid.NewGuid().ToString("N"),Id,Live="",League,Body;
            public int Game,Total,Offset;
            public bool Watching,MultiBase,SampleOnly,Scout;
            public int PageStart;
            public DateTime Expires=DateTime.UtcNow.AddMinutes(2);
            public List<string> Ids=new List<string>();
            public Dictionary<string,int> Sellers=new Dictionary<string,int>(StringComparer.OrdinalIgnoreCase);
            public List<object> Rows=new List<object>();
            int unknown;
            public int Seller(Map listing) {
                string account=Text(listing.ContainsKey("account")?listing["account"] as Map:null,"name");
                if(string.IsNullOrWhiteSpace(account))return --unknown;
                if(!Sellers.ContainsKey(account))Sellers[account]=Sellers.Count;
                return Sellers[account];
            }
        }
        // This switch lives only in the process. No settings, anonymous requests or browser
        // sessions include the optional self-comparison account.
        string self="";
        bool displaySellers;
        int sellerRevision;
        internal void SellerOptions(bool show,string account,int revision){
            displaySellers=show;self=ValidAccount(account)?account.Trim():"";sellerRevision=revision;
        }
        static bool ValidAccount(string account){
            return !string.IsNullOrWhiteSpace(account)&&account.Length<=80&&!Regex.IsMatch(account,@"[\p{C}<>]");
        }
        internal static object SellerLabel(string account,bool display,string mine){
            if(!ValidAccount(account))return null;
            bool own=string.Equals(account.Trim(),mine,StringComparison.OrdinalIgnoreCase);
            if(!display&&!own)return null;
            return new {name=display?account.Trim():"",own};
        }
        object Response(Query q,int id) {
            if(q.Scout)return new {type="result",id,game=2,league=q.League,total=q.Total,rows=q.Rows,
                start=q.PageStart,sample=q.Offset,remaining=q.Ids.Count-q.Offset,ticket=q.Offset<q.Ids.Count?q.Key:""};
            var badges=!q.SampleOnly&&q.Game==2&&(displaySellers||self!="")&&(id>0||id<=-1000000)
                ?q.Sellers.OrderBy(pair=>pair.Value).Select(pair=>SellerLabel(pair.Key,displaySellers,self)).ToArray():null;
            return new {type="result",id,total=q.Total,rows=q.Rows,sample=q.Offset,live=q.Live,badges,sellerRevision,
                watchIds=q.Watching?q.Ids.Select(s=>WatchKey("id:",s)).ToArray():null,
                ticket=!q.SampleOnly&&!q.Watching&&q.Offset<q.Ids.Count?q.Key:"",remaining=q.Ids.Count-q.Offset};
        }
        readonly Dictionary<string,Query> sessions=new Dictionary<string,Query>();
        public void Dispose(){http.Dispose();watchHash.Dispose();sessions.Clear();targets.Clear();verified=null;}
        public int RetryDelay(string key) {
            try { Check("*");Check(key);return 0; }
            catch(TradeWait e){return e.Seconds;}
        }
        static IEnumerable<object> List(Map m,string key) {
            object raw;
            return m!=null&&m.TryGetValue(key,out raw)&&raw is object[]?(object[])raw:new object[0];
        }
        static string Clean(string line){
            if(line==null)return "";
            var s=Regex.Replace(line,@"\[(?:[^\[\]\|]*\|)?([^\[\]]+)\]","$1");
            s=Regex.Replace(s,@"<<[^>]*>>","").Trim();
            return s.Length>400?s.Substring(0,400):s;
        }
        static string Prop(Map prop) {
            var values=List(prop,"values").OfType<object[]>().Where(pair=>pair.Length>0).Select(pair=>Clean(Convert.ToString(pair[0]))).ToArray();
            var name=Clean(Text(prop,"name"));
            if(name.Contains("{")){
                for(int i=0;i<values.Length;i++)name=name.Replace("{"+i+"}",values[i]);
                return name;
            }
            return name+(values.Length==0?"":(name==""?"":"　")+string.Join("、",values));
        }
        // 僅輸出顯示需要的欄位。省略帳號、密語、備註與任何外部圖片。
        internal static object Details(Map item) { return ListingDetails(item,false); }
        static object ListingDetails(Map item,bool includeTiers) {
            if(item==null)return null;
            var flags=new List<string>();
            var labels=new Dictionary<string,string> {
                {"corrupted","已汙染"},{"doubleCorrupted","雙重汙染"},{"fractured","破裂"},{"forgemarked","熔爐標記"},
                {"mirrored","已複製"},{"duplicated","已複製"},{"sanctified","已聖化"},{"split","已分裂"}
            };
            if(Text(item,"identified")=="False")flags.Add("未鑑定");
            foreach(var pair in labels)if(Text(item,pair.Key)=="True")flags.Add(pair.Value);
            // 交易站保留已揭露標記的歷史旗標。只在每個標記均已破裂且有詞條明細時解除待揭露狀態。
            if(includeTiers && flags.Contains("熔爐標記") && flags.Contains("破裂")){
                var marked=List(item,"explicitMods").Concat(List(item,"fracturedMods")).OfType<Map>()
                    .Where(m=>Text(Part(m,"flags"),"forgemarked")=="True").ToArray();
                if(marked.Length>0 && marked.All(m=>Text(m,"domain")=="fractured" &&
                    Text(Part(m,"flags"),"fractured")=="True" && List(m,"mods").Any() &&
                    Regex.IsMatch(Text(m,"hash"),@"^stat\.fractured\.stat_[0-9]+$")))
                    flags.Remove("熔爐標記");
            }
            var mods=new List<object>();
            var kinds=new Dictionary<string,string> {
                {"enchantMods","附魔"},{"implicitMods","固定"},{"runeMods","增幅"},{"scourgeMods","災魘"},
                {"fracturedMods","破裂"},{"explicitMods","一般"},{"desecratedMods","褻瀆"},{"craftedMods","工藝"},
                {"mutatedMods","異變"},{"utilityMods","效果"},{"veiledMods","隱匿"},{"crucibleMods","熔爐"},{"pseudoMods","合計"}
            };
            foreach(var pair in kinds){
                // 交易站舊版為字串，新版包含 description、domain 與詞綴階級。
                foreach(var raw in List(item,pair.Key).Take(30)){
                    var record=raw as Map;
                    string line=raw as string??Text(record,"description");
                    if(string.IsNullOrWhiteSpace(line))continue;
                    string type;
                    if(!kinds.TryGetValue(Text(record,"domain")+"Mods",out type))type=pair.Value;
                    var tiers=List(record,"mods").OfType<Map>().Select(m=>Text(m,"tier"))
                        .Where(t=>Regex.IsMatch(t,@"^[A-Za-z]{0,3}[0-9]{1,3}$")).Take(5).ToArray();
                    if(!includeTiers){
                        mods.Add(new {label=type,text=Clean(line),tier=string.Join("/",tiers)});
                        continue;
                    }
                    // 拾璞比對合併詞時只取來源、詞等與區間，略過交易帳號與原始聯絡資訊。
                    var details=List(record,"mods").OfType<Map>().Take(6).Select(m=>{
                        int level;
                        int.TryParse(Text(m,"level"),out level);
                        return new {tier=Clean(Text(m,"tier")),name=Clean(Text(m,"name")),level,
                            magnitudes=List(m,"magnitudes").OfType<Map>().Take(6).Select(x=>new {
                                min=Clean(Text(x,"min")),max=Clean(Text(x,"max"))
                            }).ToArray()};
                    }).ToArray();
                    mods.Add(new {label=type,text=Clean(line),tier=string.Join("/",tiers),
                        source=Clean(Text(record,"domain")),hash=Clean(Text(record,"hash")),details});
                }
            }
            return new {name=Clean(Text(item,"name")),baseType=Clean(Text(item,"typeLine")),@base=Clean(Text(item,"baseType")),ilvl=Text(item,"ilvl"),
                rarity=Text(item,"rarity"),sockets=List(item,"sockets").Count(),flags,
                properties=List(item,"properties").OfType<Map>().Select(Prop).Take(20).ToArray(),
                required=List(item,"requirements").OfType<Map>().Select(Prop).Take(10).ToArray(),mods};
        }
        static Map Part(Map input,string key) {
            object data;
            return input!=null&&input.TryGetValue(key,out data)?data as Map:null;
        }
        static InvalidOperationException InvalidReply(){
            return new InvalidOperationException("交易站回應解析失敗，請稍後再試。");
        }
        async Task LoadPage(Query q) {
            var ids=q.Ids.Skip(q.Offset).Take(10).ToArray();
            if(ids.Length==0)return;
            var data=await Read(q.Game,"fetch","fetch/"+string.Join(",",ids)+"?query="+q.Id,null);
            if(!(data["result"] is object[]))throw InvalidReply();
            var rows=new List<object>();
            var pending=q.Scout?new HashSet<string>(ids,StringComparer.Ordinal):null;
            foreach(var entry in List(data,"result").OfType<Map>()) {
                if(q.Scout&&!pending.Remove(Text(entry,"id")))continue;
                var listing=Part(entry,"listing");
                var price=Part(listing,"price");
                if(price==null||!price.ContainsKey("amount"))continue;
                var acc=Part(listing,"account");
                var online=Part(acc,"online");
                string state=listing.ContainsKey("fee")&&listing["fee"]!=null?"即時":
                    online==null?"離線":Text(online,"status")=="afk"?"暫離":"在線";
                rows.Add(new {currency=Text(price,"currency"),amount=price["amount"],units=1,locate=q.SampleOnly?null:Remember(q,entry,ids),
                    watchId=q.Watching?WatchKey("id:",Text(entry,"id")):null,
                    watchItem=q.Watching?WatchKey("item:",Text(Part(entry,"item"),"id")):null,
                    watchSeller=(q.Watching||q.MultiBase)?WatchKey("seller:",Text(acc,"name").Trim().ToUpperInvariant()):null,
                    seller=q.Seller(listing),indexed=Text(listing,"indexed"),state,item=ListingDetails(Part(entry,"item"),q.SampleOnly&&q.Game==2)});
            }
            if(q.Scout){
                q.PageStart=q.Offset;
                q.Rows.Clear();
            }
            q.Rows.AddRange(rows);
            q.Offset+=ids.Length;
        }
        void Prune(){
            foreach(var k in sessions.Where(x=>x.Value.Expires<DateTime.UtcNow).Select(x=>x.Key).ToArray())sessions.Remove(k);
            while(sessions.Count>=12)sessions.Remove(sessions.Values.OrderBy(q=>q.Expires).First().Key);
        }
        public async Task<object> More(int id,string key){
            if(busy)throw new TradeWait(2);
            Query q;
            if(!sessions.TryGetValue(key,out q)||q.Scout||q.Expires<DateTime.UtcNow)
                throw new InvalidOperationException("這次查詢已逾時，請重新查價。");
            busy=true;
            try{
                await LoadPage(q);
                if(q.Offset>=q.Ids.Count)sessions.Remove(key);
                return Response(q,id);
            }finally{busy=false;}
        }
        public Task<object> Price(int id,int game,string league,string op,string body,bool multiBase=false,bool sampleOnly=false) {
            return Search(id,game,league,op,body,multiBase,sampleOnly,false);
        }
        internal Task<object> ScoutPrice(int id,string league,string body){
            if(id<=0)throw new ArgumentException();
            return Search(id,2,league,"search",body,false,true,true);
        }
        internal async Task<object> ScoutMore(int id,string league,string key,int offset){
            if(busy)throw new TradeWait(2);
            Query q;
            if(id<=0||!sessions.TryGetValue(key,out q)||!q.Scout||q.Game!=2||q.League!=league||
                q.Expires<DateTime.UtcNow||offset<1||offset>=q.Ids.Count)
                throw new InvalidOperationException("此批搜尋已過期或聯盟已切換。已讀掛單仍可比較，請重新搜尋以更新。");
            // 前端取消等候時，已完成的那一頁仍可重取，不會跳過十件或重複向站方請求。
            if(offset==q.PageStart)return Response(q,id);
            if(offset!=q.Offset)throw new InvalidOperationException("頁次已變更，請重新搜尋。");
            busy=true;
            try{
                await LoadPage(q);
                q.Expires=DateTime.UtcNow.AddMinutes(2);
                return Response(q,id);
            }finally{busy=false;}
        }
        async Task<object> Search(int id,int game,string league,string op,string body,bool multiBase,bool sampleOnly,bool scout) {
            if(busy)throw new TradeWait(2);
            if((op!="search"&&op!="exchange")||string.IsNullOrWhiteSpace(league)||league.Length>60||
               Regex.IsMatch(league,@"[\\/?#\x00-\x1F]|^\.+$")||body.Length>32000)throw new ArgumentException();
            busy=true;
            try{
                bool bulk=op=="exchange";
                var req=(Map)json.DeserializeObject(body);
                var query=Part(req,"query");
                if(query==null)throw new ArgumentException();
                if(!bulk)Check("fetch");
                bool latest=!bulk&&id<=-1000000&&Text(Part(req,"sort"),"indexed")=="desc";
                var data=await Read(game,op,op+"/"+Uri.EscapeDataString(league),body,latest);
                if(!bulk&&game==2&&Part(Part(query,"filters"),"map_filters")!=null){
                    var ids=data["result"] as object[];
                    object count;
                    if(data.ContainsKey("error")||!Regex.IsMatch(Text(data,"id"),@"^[A-Za-z0-9_\-]{1,4096}$")||
                        ids==null||!data.TryGetValue("total",out count)||!(count is int)||(int)count<0||
                       ((int)count==0)!=(ids.Length==0)||ids.Any(x=>!(x is string)))throw InvalidReply();
                }
                var q=new Query{Game=game,Total=Convert.ToInt32(data["total"]),League=league,Body=body};
                if(bulk){
                    var have=new HashSet<string>(List(query,"have").OfType<string>());
                    var want=List(query,"want").OfType<string>().Single();
                    var matches=data["result"] as Map;
                    if(matches!=null){
                        foreach(var row in matches.Values.OfType<Map>().Take(100)){
                            q.Offset++;
                            var listing=Part(row,"listing");
                            if(listing==null)continue;
                            foreach(var offer in List(listing,"offers").OfType<Map>()){
                                var ex=Part(offer,"exchange");var item=Part(offer,"item");
                                var pay=Text(ex,"currency");
                                if(!have.Contains(pay)||pay==want||Text(item,"currency")!=want)continue;
                                q.Rows.Add(new {currency=pay,amount=ex["amount"],units=item["amount"],stock=item["stock"],
                                    seller=q.Seller(listing),indexed=Text(listing,"indexed")});
                            }
                        }
                    }else if(q.Total>0)throw new FormatException();
                }else{
                    q.Ids=List(data,"result").Take(100).Select(SafeId).ToList();
                    q.SampleOnly=sampleOnly;
                    q.Scout=scout;
                    if(scout)q.Ids=q.Ids.Distinct(StringComparer.Ordinal).ToList();
                    q.Watching=id<=-1000000;
                    q.MultiBase=multiBase&&id>0;
                    if(q.Watching)q.Live=LiveMarket.LiveLink(game,league,Text(data,"id"));
                    if(q.Ids.Count>0){
                        q.Id=SafeId(data["id"]);
                        await LoadPage(q);
                        if((q.Scout||!q.SampleOnly)&&!q.Watching&&q.Offset<q.Ids.Count){Prune();sessions.Add(q.Key,q);}
                    }
                }
                return Response(q,id);
            }finally{busy=false;}
        }
    }
}
