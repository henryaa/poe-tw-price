"""以官方公開封存檔產生二代底材與詞綴對照。只讀取文字，不執行 Lua。"""
import argparse
import hashlib
import json
from pathlib import Path
import re
from urllib.request import urlopen
import shutil
import zipfile

ROOT = Path(__file__).resolve().parents[1]
REV = '2c6bd1ee600d420138133f2da322830abd97687a'
POE = 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/releases/download/v0.26.0/PathOfBuildingCommunity-PoE2-Portable.zip'
SHA = '4dfb354faa4be433d7de7b48478b406c591117d24daab57d10a6db9d0ff96358'
APP = 'https://codeload.github.com/Hsiung-Shao/exile-appraiser/zip/'+REV
APPSHA = 'f3c3d58ca108d4fdfcbeb6803a61035785df6de3ba65b7dab6d02c6642a1a003'


def archive(path,url,sha):
    if not path.exists():
        path.parent.mkdir(parents=True,exist_ok=True)
        with urlopen(url,timeout=180) as response, path.open('wb') as out:
            shutil.copyfileobj(response,out)
    with path.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=sha:
            raise ValueError('封存檔雜湊不符 '+path.name)
    return zipfile.ZipFile(path)


def build(pob,app):
    names={}
    entries={}
    mods={}
    with archive(app,APP,APPSHA) as z:
        prefix='exile-appraiser-'+REV+'/data/poe2/cmn-Hant/'
        def read(key):
            return [json.loads(s) for s in z.read(prefix+key+'.ndjson').splitlines() if s.strip()]
        for x in read('items'):
            if x.get('refName') and x.get('name') and x['namespace'] in ('UNIQUE','ITEM','GEM'):
                names[x['refName']]=x['name']
        for x in read('stats'):
            en=x.get('ref','')
            if not en or '\n' in en:
                continue
            for m in x.get('matchers',[]):
                zh=m.get('string','')
                if m.get('negate') or not zh or '\n' in zh or zh.count('#')!=en.count('#') or zh.count('#')>4:
                    continue
                mods.setdefault(zh,set()).add(en)
    trees={}
    with archive(pob,POE,SHA) as z:
        for path in sorted(z.namelist()):
            tree=re.fullmatch(r'TreeData/(\d+_\d+)/tree\.lua',path)
            if tree:
                raw=z.read(path).decode('utf-8').replace('\r','')
                sockets,variants=[],{}
                for node,info in re.findall(r'^\t\t\[(\d+)\]=\{\n(.*?)^\t\t\},',raw,re.S|re.M):
                    if '\n\t\t\tskill='+node+',' not in info:
                        continue
                    if 'isJewelSocket=true' in info:
                        sockets.append(node)
                    if 'isMultipleChoiceVariant=true' in info:
                        pairs=re.findall(r'effectId=(\d+),\s*icon="([^"]+)"',info)
                        if pairs:
                            variants[node]={icon:effect for effect,icon in pairs}
                trees[tree[1]]={'sockets':sockets,'variants':variants}
                print(tree[1],len(sockets),'sockets',len(variants),'variants')
            if not re.fullmatch(r'Data/Bases/[a-z]+\.lua',path):
                continue
            lua=z.read(path).decode('utf-8').replace('\r','')
            for block in re.split(r'^itemBases\[',lua,flags=re.M)[1:]:
                name=re.search(r'\bname = "([^"]+)"',block)
                kind=re.search(r'\btype = "([^"]+)"',block)
                if not name or not kind:
                    continue
                data={'type':kind[1]}
                for which in re.findall(r'\n\s*(?:weapon|armour) = \{([^}]+)\}',block):
                    for key,v in re.findall(r'(\w+) = ([0-9.]+)',which):
                        if key in ('PhysicalMin','PhysicalMax','CritChanceBase','AttackRateBase','Armour','Evasion','EnergyShield','BlockChance','Ward','ReloadTimeBase','Spirit'):
                            data[key]=float(v) if '.' in v else int(v)
                if name[1] in entries and entries[name[1]]!=data:
                    # 同名異版避免使用不確定的基底數字。
                    data={'type':kind[1],'ambiguous':True}
                entries[name[1]]=data
    table={'version':'0.26.0','names':names,'bases':entries,'trees':trees,'mods':{k:next(iter(v)) for k,v in mods.items() if len(v)==1}}
    out=ROOT/'docs'/'data'/'equipment.json'
    out.write_bytes(json.dumps(table,sort_keys=True,ensure_ascii=False,separators=(',',':')).encode('utf-8')+b'\n')
    print(len(entries),'bases',len(names),'names',len(table['mods']),'mods',out.stat().st_size,'bytes')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--pob',type=Path,default=ROOT/'build/ref/pob2-0.26.0.zip')
    parser.add_argument('--app',type=Path,default=ROOT/'build/engine/v069.zip')
    args=parser.parse_args()
    build(args.pob,args.app)
