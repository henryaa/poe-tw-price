// 離線執行 WatchModChecks.exe <候選程式>。只呼叫靜態明細轉換，不啟動應用程式。
using System;
using System.IO;
using System.Reflection;
using System.Web.Script.Serialization;
using Map=System.Collections.Generic.Dictionary<string,object>;

class WatchModChecks {
    static void Check(bool ok,string name){if(!ok)throw new Exception(name);}
    static void Main(string[] args){
        var trade=Assembly.LoadFrom(Path.GetFullPath(args[0])).GetType("XingHeng.Trade",true);
        var method=trade.GetMethod("ListingDetails",BindingFlags.Static|BindingFlags.NonPublic);
        var json=new JavaScriptSerializer();
        var raw=new {name="測試",id="SECRET-id",note="SECRET-note",account="SECRET-account",whisper="SECRET-contact",
            explicitMods=new object[]{
                "+20 [Life|最大生命]",
                new {description="<<tag>>+18 [Intelligence|智慧]",domain="fractured",hash="stat.fractured.stat_10",
                    mods=new[]{new {tier="S2",name="詞名",level=44,extra="SECRET-extra"}}},
                new {description="+10",domain="explicit",hash="explicit.stat_11|42"},
                new {description="+11",domain="explicit",hash="stat.explicit.stat_1\nSECRET"},
                new {description="+12",domain="SECRET-domain",hash="SECRET-hash"},
                new {description="+13",domain="crafted",hash="stat.explicit.stat_13"},
                new {description="+14",domain="explicit",hash="stat.explicit.stat_1234567890123"}
            }};
        var item=(Map)json.DeserializeObject(json.Serialize(raw));
        var wire=json.Serialize(method.Invoke(null,new object[]{item,false}));
        Check(!wire.Contains("SECRET")&&!wire.Contains("details")&&!wire.Contains("詞名"),"private fields");
        var mods=(object[])((Map)json.DeserializeObject(wire))["mods"];
        Func<int,string,string> field=(i,k)=>(string)((Map)mods[i])[k];
        Check(mods.Length==7&&field(0,"text")=="+20 最大生命"&&field(0,"source")==""&&field(0,"hash")=="","legacy");
        Check(field(1,"text")=="+18 智慧"&&field(1,"label")=="破裂"&&field(1,"tier")=="S2"&&
            field(1,"source")=="fractured"&&field(1,"hash")=="stat.fractured.stat_10","fractured");
        Check(field(2,"hash")=="explicit.stat_11|42"&&field(2,"source")=="explicit","option");
        for(int i=3;i<mods.Length;i++)Check(field(i,"hash")=="","invalid hash");
        Check(field(4,"source")=="","invalid domain");
        Check(json.Serialize(method.Invoke(null,new object[]{item,true})).Contains("詞名"),"scout details");
        Console.WriteLine("PASS ordinary/legacy, privacy, domain, stat IDs, options, tiers and scout details");
    }
}
