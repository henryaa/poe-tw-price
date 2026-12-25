using System;
using System.Reflection;
using System.Collections.Generic;

// 只讀候選程式的綁定與訊息比對，不註冊鍵盤、不讀桌面或剪貼簿。
class MarketHotkeyChecks {
    static MethodInfo matches;
    static void Check(string chord,int vk,int modifiers,bool expected){
        var raw=new IntPtr((vk<<16)|modifiers);
        if((bool)matches.Invoke(null,new object[]{chord,raw})!=expected)
            throw new Exception(chord+" vk="+vk+" mods="+modifiers);
    }
    public static void Main(string[] args){
        var assembly=Assembly.LoadFrom(args[0]);
        matches=assembly.GetType("XingHeng.GameKeys").GetMethod("Matches",BindingFlags.NonPublic|BindingFlags.Static);
        var t=assembly.GetType("XingHeng.Options");
        var settings=t.GetMethod("Read").Invoke(null,new object[]{new Dictionary<string,object>{
            {"quick","Alt+C"},{"locked","Ctrl+Alt+C"},{"board","Alt+C"}}});
        var keys=(string[])t.GetField("Keys").GetValue(settings);
        foreach(string chord in keys){
            if(chord.EndsWith("+C"))throw new Exception("不可占用 C");
            Check(chord,67,1,false);
            Check(chord,67,3,false);
        }
        Check("Alt+C",67,1,false);
        Check("Ctrl+D",68,2,true);
        Check("Ctrl+Alt+D",68,3,true);
        Check("Ctrl+Alt+D",68,1,false);
        Check("Ctrl+Shift+G",71,6,true);
        Check("Ctrl+Shift+G",71,0x4006,true);
        Check("Ctrl+Shift+G",82,6,false);
        Check("Shift+Space",32,4,true);
        Check("",32,4,false);
        var complete=assembly.GetType("XingHeng.GameTarget").GetMethod("CompleteItem",BindingFlags.NonPublic|BindingFlags.Static);
        Func<string,bool> item=s=>(bool)complete.Invoke(null,new object[]{s});
        const string tw="物品種類: 可堆疊通貨\r\n稀有度: 通貨\r\n神聖石\r\n--------\r\n堆疊數量: 1/10";
        const string en="Item Class: Boots\nRarity: Rare\nStorm Step\nGold Boots\n--------\nItem Level: 82";
        if(!item(tw)||!item(en))throw new Exception("完整物品未通過");
        foreach(string invalid in new[]{"", "一般文字", "稀有度: 稀有\n物品", tw+tw, tw+"\n"+en,
            en.Replace("Rare","Test"),en.Replace("--------","---"),en.Replace("Item Level: 82",""),
            en.Replace("Gold Boots",""),tw.Replace("稀有度","Rarity"),"其他文字\n"+tw,en+new string('a',16000)})
            if(item(invalid))throw new Exception("不完整或多筆物品不應通過");
        Console.WriteLine("通過　Alt+C、Ctrl+Alt+C、組合鍵、過期訊息與整頁掃價預設鍵");
    }
}
