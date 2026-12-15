-- 只載入已核對的本機版本。物品與角色資料均透過普通字串傳入。
arg = {}
package.path = "./lua/?.lua;./lua/?/init.lua;./?.lua"
package.cpath = "./?.dll"
local function disabled() return nil end
os.execute, io.popen, io.read = disabled, disabled, disabled
os.remove, os.rename = disabled, disabled
print = disabled
local open = io.open
io.open = function(path, mode)
  if type(path) ~= 'string' or path:find("..",1,true) or path:find(":",1,true) or path:match("^[/\\]") then return nil end
  if mode and mode:find("[wa+]") then return nil end
  return open(path, mode)
end
dofile('HeadlessWrapper.lua')
local json = require("dkjson")
local fields = {"Life","Mana","Armour","EnergyShield","Evasion","Ward","FireResist","ColdResist","LightningResist","ChaosResist","TotalDPS","CombinedDPS","AverageDamage","Speed","CritChance","HitChance","TotalEHP","PhysicalMaximumHitTaken","FireMaximumHitTaken","ColdMaximumHitTaken","LightningMaximumHitTaken","ChaosMaximumHitTaken","Str","Dex","Int","Spirit","BlockChance","SpellBlockChance"}
local function run(xml)
  if GlobalCache and GlobalCache.cachedData and wipeGlobalCache then wipeGlobalCache() end
  loadBuildFromXML(xml,"XingHeng")
  runCallback('OnFrame')
  local result = {}
  local stats = build.calcsTab.mainOutput
  for _,k in ipairs(fields) do
    local n = stats[k]
    if type(n) == "number" and n == n and math.abs(n) < 1e14 then result[k] = n end
  end
  local skill = build.calcsTab.mainEnv.player.mainSkill
  result.skill = skill and skill.activeEffect and skill.activeEffect.grantedEffect and skill.activeEffect.grantedEffect.name or ""
  result.count = 0
  for _ in pairs(build.spec.allocNodes) do result.count = result.count + 1 end
  result.gearCount = 0
  result.unknown = 0
  result.unhandled = {}
  result.items = {}
  for k,v in pairs(build.itemsTab.slots) do
    if v.selItemId and v.selItemId > 0 then
      result.gearCount = result.gearCount + 1
      local item=build.itemsTab.items[v.selItemId]
      if item then
        local w=item.weaponData and item.weaponData[1] or {}
        local a=item.armourData or {}
        local missed=0
        for _,kind in ipairs({"implicitModLines","explicitModLines","runeModLines","enchantModLines"}) do
          for _,line in pairs(item[kind] or {}) do
            if line.extra and line.extra ~= "" then
              missed=missed+1
              if #result.unhandled < 60 then
                local msg = tostring(line.line or line.extra)
                if #msg<=300 then table.insert(result.unhandled,{slot=k,text=msg}) end
              end
            end
          end
        end
        result.unknown=result.unknown+missed
        result.items[k]={dps=w.TotalDPS,es=a.EnergyShield,armour=a.Armour,evasion=a.Evasion,unknown=missed}
      end
    end
  end
  return result
end
local before = run(xhOld)
local after = run(xhNew)
return json.encode({before=before,after=after})
