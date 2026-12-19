using System;
using System.IO;
using System.Reflection;
using System.Collections;
using System.Web.Script.Serialization;
class CrossPriceChecks {
  static void Check(bool ok,string message){
    if(!ok)throw new Exception(message);
    Console.WriteLine("OK "+message);
  }
  static void Main(string[] args){
    var type=Assembly.LoadFrom(Path.GetFullPath(args[0])).GetType("XingHeng.Trade");
    var j=new JavaScriptSerializer();
    var flags=BindingFlags.Static|BindingFlags.NonPublic;
    var scout=type.GetMethod("ScoutFloors",flags);
    var rows=j.DeserializeObject(@"[{""ApiId"":""exalted"",""CurrentPrice"":1},{""ApiId"":""divine"",""CurrentPrice"":100},
      {""Name"":""Headhunter"",""Type"":""Heavy Belt"",""CurrentPrice"":200},
      {""Name"":""Headhunter"",""Type"":""Unknown"",""CurrentPrice"":0},
      {""Name"":""Test"",""Type"":""Other"",""CurrentPrice"":10},
      {""Name"":""Test"",""Type"":""Other"",""CurrentPrice"":5}]");
    var dict=(IDictionary)scout.Invoke(null,new object[]{rows});
    Check(j.Serialize(dict["Headhunter\nHeavy Belt"]).Contains("\"amount\":200")&&!dict.Contains("Headhunter\nUnknown"),"同名不同底材、零報價隔離");
    Check(j.Serialize(dict["Test\nOther"]).Contains("ambiguous"),"同名同底材重複資料不猜價");
    var watch=type.GetMethod("WatchFloor",flags);
    var data=j.DeserializeObject(@"[{""name"":""X"",""frame"":3,""daily"":1,""min"":17,""mean"":32},
       {""name"":""XY"",""frame"":3,""daily"":5,""min"":1},
       {""name"":""X"",""frame"":2,""daily"":5,""min"":2},
       {""name"":""X"",""frame"":3,""daily"":0,""min"":4}]");
    Check(j.Serialize(watch.Invoke(null,new object[]{data,"X"})).Contains("\"amount\":17"),"使用傳奇的最低價，排除相似名稱、無樣本與其他稀有度");
    var tw=type.GetMethod("TaiwanFloor",flags);
    var fetched=j.DeserializeObject(@"{""result"":[
      {""id"":""b"",""item"":{""name"":""獵首"",""baseType"":""重革腰帶""},""listing"":{""price"":{""amount"":40,""currency"":""chaos""}}},
      {""id"":""a"",""item"":{""name"":""獵首"",""baseType"":""重革腰帶""},""listing"":{""price"":{""amount"":100,""currency"":""exalted""}}},
      {""id"":""c"",""item"":{""name"":""獵首"",""baseType"":""皮革腰帶""},""listing"":{""price"":{""amount"":2,""currency"":""divine""}}}]}");
    Check(j.Serialize(tw.Invoke(null,new object[]{new[]{"none","c","a","b"},fetched,"獵首","重革腰帶"})).Contains("\"amount\":100"),"台服依查詢排序，跳過消失或底材不符的掛單");
    Check(j.Serialize(tw.Invoke(null,new object[]{new[]{"none","c"},fetched,"獵首","重革腰帶"})).Contains("missing"),"不以其他底材補價");
  }
}
