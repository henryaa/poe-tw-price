using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Map = System.Collections.Generic.Dictionary<string, object>;

namespace XingHeng {
    sealed class Trade {
        const string Site = "https://pathofexile.tw/api/";
        readonly HttpClient http;
        readonly JavaScriptSerializer json = new JavaScriptSerializer { MaxJsonLength = 8000000 };
        readonly Dictionary<string, DateTime> until = new Dictionary<string, DateTime>();
        bool busy;
        public Trade() {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            http = new HttpClient(new HttpClientHandler {
                AllowAutoRedirect = false, UseCookies = false,
                AutomaticDecompression = DecompressionMethods.Deflate | DecompressionMethods.GZip
            }) { Timeout = TimeSpan.FromSeconds(18), MaxResponseContentBufferSize = 8000000 };
            http.DefaultRequestHeaders.UserAgent.ParseAdd("PoETWPrice/1.0.0 (contact: https://github.com/henryaa/poe-tw-price)");
            http.DefaultRequestHeaders.Accept.ParseAdd("application/json");
        }

        static string Header(HttpResponseMessage response, string name) {
            IEnumerable<string> values;
            return response.Headers.TryGetValues(name, out values) ? string.Join(",", values) : "";
        }
        void Cooldown(string key, int seconds) {
            DateTime time=DateTime.UtcNow.AddSeconds(seconds), old;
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
            int retry;
            if(int.TryParse(Header(res,"Retry-After"),out retry)) Cooldown("*",retry+1);
            else if((int)res.StatusCode==429) Cooldown("*",60);
        }
        void Check(string key) {
            DateTime deadline;
            if(until.TryGetValue(key,out deadline) && DateTime.UtcNow<deadline)
                throw new InvalidOperationException("交易站有查詢頻率限制，請等待 "+Math.Ceiling((deadline-DateTime.UtcNow).TotalSeconds)+" 秒再試。");
        }
        static string Prefix(int game) {
            if(game!=1 && game!=2) throw new ArgumentException();
            return Site+(game==2?"trade2/":"trade/");
        }
        async Task<Map> Read(int game,string key,string path,string body) {
            Check("*");Check(key);
            Cooldown(key,key=="exchange"?4:2);
            using(var req=new HttpRequestMessage(body==null?HttpMethod.Get:HttpMethod.Post, Prefix(game)+path)) {
                if(body!=null)req.Content=new StringContent(body,Encoding.UTF8,"application/json");
                using(var res=await http.SendAsync(req)) {
                    Limits(key,res);
                    var code=(int)res.StatusCode;
                    if(code==429)Check("*");
                    if(code==403 || code==401 || code==503) {
                        Cooldown("*",30);
                        throw new InvalidOperationException("台服暫時無法提供匿名報價。可按「交易站」至官方網頁查看或完成驗證。");
                    }
                    if(code==400 || code==404)throw new InvalidOperationException("交易站不接受這組條件，請檢查聯盟、物品名稱與詞綴。");
                    if(!res.IsSuccessStatusCode || res.Content.Headers.ContentType==null ||
                            res.Content.Headers.ContentType.MediaType!="application/json")
                        throw new InvalidOperationException("台服交易站暫時無法回應（HTTP "+code+"），可改用官方網頁。");
                    string data=await res.Content.ReadAsStringAsync();
                    var result=json.DeserializeObject(data) as Map;
                    if(result==null || !result.ContainsKey("result"))throw new FormatException();
                    return result;
                }
            }
        }
        public async Task<List<string>> Leagues(int game) {
            var list=new List<string>();
            var res=await Read(game,"leagues"+game,"data/leagues",null);
            foreach(Map row in (object[])res["result"]) {
                string id=(string)row["id"];
                if(!string.IsNullOrWhiteSpace(id)&&id.Length<=60)list.Add(id);
            }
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
        public async Task<object> Price(int id,int game,string league,string op,string body) {
            if(busy) throw new InvalidOperationException("上一筆查詢仍在處理，請稍後再試。");
            if((op!="search" && op!="exchange") || string.IsNullOrWhiteSpace(league) || league.Length>60 ||
               Regex.IsMatch(league,@"[\\/?#\x00-\x1F]|^\.+$") || body.Length>16000)throw new ArgumentException();
            busy=true;
            try {
                bool bulk=op=="exchange";
                var req=(Map)json.DeserializeObject(body);
                var q=(Map)req["query"];
                var pay=bulk?(string)((object[])q["have"])[0]:"";
                var want=bulk?(string)((object[])q["want"])[0]:"";
                if(!bulk) Check("fetch");
                var search=await Read(game,op,op+"/"+Uri.EscapeDataString(league),body);
                int total=Convert.ToInt32(search["total"]);
                var offers=new List<Map>();
                if(bulk) {
                    var matches=search["result"] as Map;
                    if(matches!=null)foreach(var row in matches.Values) {
                        if(offers.Count>=100) break;
                        if(row is Map)offers.Add((Map)row);
                    }
                    else if(total>0) throw new FormatException();
                } else {
                    var ids=new List<string>();
                    foreach(object resultId in (object[])search["result"]) {
                        if(ids.Count==10)break;
                        ids.Add(SafeId(resultId));
                    }
                    if(ids.Count>0) {
                        var data=await Read(game,"fetch","fetch/"+string.Join(",",ids)+"?query="+SafeId(search["id"]),null);
                        foreach(object row in (object[])data["result"])if(row is Map)offers.Add((Map)row);
                    }
                }
                // 賣家名稱只用於本次去重，不傳送到畫面。
                var sellers=new Dictionary<string,int>();
                var rows=new List<object>();
                foreach(Map row in offers) {
                    Map listing=row["listing"] as Map;
                    if(listing==null)continue;
                    int seller=sellers.Count;
                    var account=Text(listing.ContainsKey("account")?listing["account"] as Map:null,"name");
                    if(account.Length==0)seller=-(rows.Count+1);
                    else if(sellers.ContainsKey(account))seller=sellers[account];
                    else sellers.Add(account,seller);
                    string indexed=Text(listing,"indexed");
                    if(bulk) {
                        foreach(Map o in (object[])listing["offers"]) {
                            var ex=(Map)o["exchange"];var item=(Map)o["item"];
                            if(Text(ex,"currency")!=pay || Text(item,"currency")!=want)continue;
                            rows.Add(new {currency=pay, amount=ex["amount"],units=item["amount"],stock=item["stock"],seller,indexed});
                        }
                    } else {
                        var p=listing.ContainsKey("price")?listing["price"] as Map:null;
                        if(p!=null && p.ContainsKey("amount"))rows.Add(new {currency=Text(p,"currency"),amount=p["amount"],units=1,seller,indexed});
                    }
                }
                return new {type="result",id,total,rows,sample=offers.Count};
            } finally {busy=false;}
        }
    }
}
