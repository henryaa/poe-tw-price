"""產生資料索引。讀取資料快照，不執行遠端程式、不複製圖像或遊戲檔。
python -m pip install opencc-python-reimplemented
python tools/codex.py scratch
預先置入鎖定版本的 server-drop_sources.json、server-affinity_data.json、
statsTW.json、affTW.html、affEN.html 與 tree.lua，來源見下方 sources。
"""
import sys,json,html,re,hashlib
from pathlib import Path
from opencc import OpenCC
base=Path(__file__).resolve().parents[1]
inp=Path(sys.argv[1])
cc=OpenCC('s2tw')
def read(file):return (inp/file).read_text(encoding='utf-8')
def data(file):return json.loads(read(file+'.json'))
d=data('server-drop_sources')
a=data('server-affinity_data')
names=json.loads((base/'docs/data/equipment.json').read_text(encoding='utf8'))['names']
revision='72ae4bfc88c12362631994485cbe2c645de84b2b'
links=['https://github.com/a1006542588/poe2lab/blob/'+revision+'/server/'+n+'.json' for n in ['drop_sources','affinity_data']]+['https://pathofexile.tw/api/trade2/data/stats','https://poe2db.tw/tw/Pale_Sovereigns_Demand','https://poe2db.tw/us/Pale_Sovereigns_Demand','https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/blob/v0.26.0/src/TreeData/1_0/tree.lua']
meta=dict(revision=revision,updated=d['updated_at'],affinityVersion=a['version'],tree='1_0',pob='0.26.0',sources=links,checked='2026-12-22')
labels=['塞拉斯之主．瑟薇拉','征服者城堡','神聖仲裁者','灰燼仲裁者','紅刃女王．阿茲里','澤洛克與絲克瑪試煉','試煉大師與混沌試煉','裂痕與薛斯特','譫妄與幻象異界','探險與維里西姆','祭祀與博達赫','深淵與淨化地圖','其他限定機制']
expected='sevira conqueror_castles arbiter_divinity arbiter_ash atziri zarokh trialmaster xesht raven_trickster aberration bodach kulemak other_restricted'.split()
assert [b['id'] for b in d['bosses']]==expected
replace={'扎羅克':'澤洛克','暗金':'傳奇','絲克瑪':'絲克瑪','紅皇后':'紅刃女王','賽薇拉':'瑟薇拉','迷霧幻象':'幻象異界','迷霧':'譫妄','儀式':'祭祀','阿茲莫里精魂':'阿茲莫里精魂','瓦爾克拉斯':'瓦爾克拉斯','裂隙':'裂痕','澤什特':'薛斯特','深淵al':'Abyssal','靈核':'靈魂核心','僅限':'限定'}
def local(s):
 s=cc.convert(s)
 for k,v in replace.items():s=s.replace(k,v)
 return s
bosses=[dict(key=b['id'],en=b['en'],tw=label,entry=local(b['entry'])) for label,b in zip(labels,d['bosses'])]
def source(o):
 s=re.sub('（掉率.*','',o['source_cn'])
 if o['en']=='Bloodvial of Sevira':return '瑟薇拉聖物室限定'
 if o['boss_id']=='world':return ''
 if 'outside of the cl' in s:return '稀有深淵怪物限定詞綴，來源條件記載不完整'
 if len(s)>=180:return local(s[:145])+'…（上游條件可能不完整）'
 return local(s).replace('特殊限定掉落條件（待社區驗證）','限定條件待查證').replace('限定 限定','限定').replace('掉落自 ','').strip()
items=[]
for o in d['items']:
 r=o['rate']
 mode='unknown';rate=None
 if r:
  rate=float(re.search(r'[\d.]+',r)[0])
  if rate==100:mode='guarantee'
  elif '必出池' in r:mode='pool'
  elif '星光矿' in r:mode='ore'
  elif '额外' in r:mode='extra'
  else:mode='estimate'
 elif '保底' in o['source_cn']:mode='guarantee'
 en=o['en'];tw=names.get(en)
 fallback={'Gold':'金幣','Bronze Key':'銅鑰匙','Silver Key':'銀鑰匙','Gold Key':'金鑰匙',"Cartographer's Chisel":'製圖釘'}
 title=tw or fallback.get(en) or (local(o['cn']) if o['cn']!=en else en)
 base_en=o['base_en'] or ''
 items.append(dict(en=en,tw=title,matched=bool(tw),category=o['cat'],base=names.get(base_en,base_en),baseEn=base_en,group=o['boss_id'],min=o['drop_level'] or None,max=o['drop_level_max'] or None,source=source(o),mode=mode,rate=rate))
assert len(items)==d['count'] and all(o['restricted']==(o['boss_id']!='world') for o in d['items'])
official={i['id']:i['text'] for g in data('statsTW')['result'] for i in g['entries']}
def cells(lang):
 s=read('aff'+lang+'.html')
 found={}
 for name,v in re.findall(r'<div class="flex-grow-1 ms-2">([^<]+ Affinity)(.*?)</div></div></div></div>',s,re.S):
  tag=re.search(r'Tag:</span>\s*([^<]+)',v)[1].strip()
  stats=[]
  for line in re.split(r'</span>\s*<span class="explicitMod">',v)[1:]:
   effect=html.unescape(re.sub('<[^>]*>','',line.split('</div>')[0])).strip()
   effect=re.sub(r'\[[^|\]]+\|([^\]]+)\]',r'\1',effect)
   effect=effect.replace('Hits Ignore enemy Fire Resistance','擊中無視火焰抗性') if lang=='TW' else effect
   stat=re.fullmatch(r'(增加|減少)([\d.]+%)(.+)',effect)
   enstat=re.fullmatch(r'([\d.]+%) (increased|reduced) (.+)',effect)
   if stat:effect=stat[3]+' '+stat[1]+stat[2]
   if enstat:effect=enstat[3]+' · '+enstat[1]+' '+enstat[2]
   stats.append(effect)
  found[name]=(tag,stats)
 return found
tw,en=cells('TW'),cells('EN')
affinities=[]
assert len(tw)==len(en)==a['count']==len(a['entries'])
for e in a['entries']:
 name=e['en'];key=e['stat_id']
 assert official[key]=='賦予'+name
 tag,steps=tw[name];tagEn,stepsEn=en[name]
 assert len(steps)==len(stepsEn)==len(e['steps'])
 nums=lambda x:sorted(re.findall(r'\d+(?:\.\d+)?',x))
 differences=[i for i,(s,t) in enumerate(zip(e['steps'],steps)) if nums(s)!=nums(t)]
 affinities.append(dict(id=key,name=name,alias=local(e['cn']),tier=e['tier'],tag=tag,tagEn=tagEn,steps=steps,stepsEn=stepsEn,revised=differences))
assert len(set(x['id'] for x in affinities))==len(affinities)
# 只收錄可安全拆成固定比例與明確條件的傷害詞綴，排除承受、每層、暴擊及防禦。
raw=read('tree.lua')
assert hashlib.sha256((inp/'tree.lua').read_bytes()).hexdigest()=='95be1a7d40147d3c8fab7ebed05458d4340882ba8b81c246952d1b03e603b135'
types={'Damage':'all','Physical Damage':'physical','Fire Damage':'fire','Cold Damage':'cold','Lightning Damage':'lightning','Elemental Damage':'elemental','Chaos Damage':'chaos'}
extra={'Attack Damage':'attack','Spell Damage':'spell','Projectile Damage':'projectile','Melee Damage':'melee','Attack Area Damage':'attack area','Spell Area Damage':'spell area','Area Damage':'area','Elemental Damage with Attacks':'attack','Physical Damage with Bows':'bow','Damage with Bows':'bow','Damage with Spears':'spear','Damage with Swords':'sword','Damage with Axes':'axe','Damage with Maces':'mace','Damage with One Handed Weapons':'one','Damage with Two Handed Weapons':'two','Damage against Heavy Stunned Enemies':'stunned','Damage against Rare and Unique enemies':'rare','Damage against Heavy Stunned Enemies with Maces':'mace stunned','Damage while Surrounded':'surrounded','Damage with Hits against Rare and Unique Enemies':'hit rare','Damage while Shapeshifted':'shape','Attack Damage while moving':'attack moving','Damage with Hits against Shocked Enemies':'hit shocked','Damage with Hits against Burning Enemies':'hit burning','Damage with Hits against Frozen Enemies':'hit frozen','Attack Damage against Bleeding Enemies':'attack bleed','Damage while a single Rare or Unique enemy is in your Presence':'single'}
talents={}
for node,info in re.findall(r'^\t\t\[(\d+)\]=\{\n(.*?)^\t\t\},',raw,re.S|re.M):
 if '\n\t\t\tskill='+node+',' not in info or 'isMultipleChoiceVariant=true' in info:continue
 name=re.search(r'\n\t\t\tname="([^"]+)"',info)
 if not name:continue
 stats=[]
 for line in re.findall(r'^\t\t\t\t\[\d+\]="([^"]+)"',info,re.M):
  m=re.fullmatch(r'(\d+)% (increased|reduced|more|less) (.+)',line)
  if not m or m[3] not in types and m[3] not in extra:continue
  scope=types.get(m[3].split(' with ')[0],'all')
  stats.append([scope,extra.get(m[3],'').split(),m[2],int(m[1])])
 if stats:talents[node]=[name[1],stats]
(base/'docs/data/codex.json').write_text(json.dumps(dict(meta=meta,groups=bosses,items=items,affinities=affinities,talents=talents),ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf8')
print(len(items),len(affinities),len(talents))
