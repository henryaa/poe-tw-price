"""重建 MIT 解析核心與繁中查詢測試資料，Python 3.12+。不執行 npm 安裝腳本。"""
import argparse
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import shutil
import subprocess
import tarfile
from urllib.request import urlopen
import zipfile

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT/'build'/'engine'
DEPS = BUILD/'node_modules'
OUT = ROOT/'docs'/'engine'
REV = '2c6bd1ee600d420138133f2da322830abd97687a'
SHA = 'f3c3d58ca108d4fdfcbeb6803a61035785df6de3ba65b7dab6d02c6642a1a003'
PACKAGES = ['@sindresorhus/fnv1a','dot-prop','fflate','luxon','neverthrow','object-hash']


def download(url, file):
    if not file.exists():
        with urlopen(url, timeout=120) as response:
            file.write_bytes(response.read())
    return file.read_bytes()


def source(archive):
    payload=archive.read_bytes() if archive else download('https://codeload.github.com/Hsiung-Shao/exile-appraiser/zip/'+REV, BUILD/'v069.zip')
    if hashlib.sha256(payload).hexdigest()!=SHA:
        raise RuntimeError('v0.6.9 原始碼封存檔 SHA-256 不符')
    base=BUILD/('exile-appraiser-'+REV)
    with zipfile.ZipFile(io.BytesIO(payload)) as z:
        for p in z.namelist():
            rel=p.split('/',1)[-1]
            if rel.startswith(('core/','poe1/','poe2/','data/poe1/','data/poe2/','LICENSES/','regex/src/')) or rel in ('package-lock.json','LICENSE'):
                if not rel.endswith(('.png','.webp','.ico','.jpg','.mp3','.ogg','.wav','.woff','.ttf')):
                    z.extract(p, BUILD)
    return base


def dependencies(base):
    lock=json.loads((base/'package-lock.json').read_bytes())['packages']
    target={'Windows':'win32','Linux':'linux','Darwin':'darwin'}[platform.system()]
    arch={'amd64':'x64','x86_64':'x64','arm64':'arm64','aarch64':'arm64'}[platform.machine().lower()]
    compiler='@esbuild/'+target+'-'+arch
    license_text=[]
    for name in [*PACKAGES,compiler]:
        item=lock['node_modules/'+name]
        url=item['resolved']
        if not url.startswith('https://registry.npmjs.org/') or item['license']!='MIT':
            raise ValueError(name)
        data=download(url,BUILD/(name.replace('/','-')+'-'+item['version']+'.tgz'))
        if 'sha512-'+base64.b64encode(hashlib.sha512(data).digest()).decode()!=item['integrity']:
            raise ValueError('npm 套件雜湊不符 '+name)
        dest=DEPS/name
        with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as tgz:
            for entry in tgz:
                if not entry.isfile() or not entry.name.startswith('package/'):
                    continue
                entry.name=entry.name[8:]
                tgz.extract(entry,dest,filter='data')
        if name!=compiler:
            notice=next(p for p in dest.iterdir() if p.name.lower().startswith('license'))
            license_text.append(name+' '+item['version']+'\n'+notice.read_text('utf-8').strip())
    (ROOT/'licenses'/'parser-dependencies.txt').write_text('\n\n'.join(license_text)+'\n',encoding='utf-8',newline='\n')
    for name in ['path-of-building','poenavi']:
        shutil.copyfile(base/'LICENSES'/(name+'.MIT'),ROOT/'licenses'/(name+'.MIT'))
    return DEPS/compiler/('esbuild.exe' if target=='win32' else 'bin/esbuild')


def bundle(base, compiler, g, english=False):
    game='poe'+str(g)
    asset=game+('-en' if english else '')
    data=base/'data'/game
    paths={'@/*':[str(base/game/'src'/'*')], 'client/*':[str(data/'*')], 'src/*':[str(base/'*')]}
    exports=json.loads((base/'core/package.json').read_bytes())['exports']
    for sub,path in exports.items():
        paths['@exile-appraiser/core'+sub[1:]]=[str(base/'core'/path)]
    config=BUILD/'tsconfig.json'
    config.write_text(json.dumps(dict(compilerOptions=dict(baseUrl=str(BUILD),paths=paths))),encoding='utf-8')
    entry=BUILD/'entry.ts'
    extra=('''export { makeIdentifiedUnique } from "@/parser"
export { dustAt } from "src/core/src/dust/formula"
export function dustItems(){
  return [...ITEMS_ITERATOR('"disenchantValue"')].filter(b=>b.namespace==="UNIQUE"&&b.unique?.disenchantValue>0)
    .map(b=>({name:b.name,base:ITEM_BY_REF("ITEM",b.unique.base)?.[0]?.name||"",value:b.unique.disenchantValue}))
}''' if g==1 else '''
export { setHostOptions } from "@/index"
export { matchReveal, desecrationData, matchLine } from "@/desecration"
export { matchRunesRows } from "@/runeshape/match"
''')
    if english:
        extra+='\nexport { tradeWebUrl } from "@exile-appraiser/core/realm"\n'
    entry.write_text('''
import { poeGAMEAdapter as adapter, createPresets, createTradeRequest, apiToSatisfySearch } from "@/index"
import { ITEMS_ITERATOR, ITEM_BY_REF } from "@/assets/data"
import en from "client/en/client_strings.js"
import zh from "client/cmn-Hant/client_strings.js"
import { unzipSync } from "fflate"
export { rangeRegex } from "src/regex/src/numeric"
export { mechanismOptions, mechanismMode, selectMechanism } from "@/web/price-check/filters/mechanism-toggle"
export { createPresets, createTradeRequest, apiToSatisfySearch }
export function parse(text) { return adapter.parseClipboard(text) }
export function candidates(item){
  const found=new Map()
  if(item.isUnidentified && !item.info.unique) {
    for(const b of ITEMS_ITERATOR(JSON.stringify(item.info.refName))){
      if(b.namespace==="UNIQUE" && b.unique?.base===item.info.refName && !found.has(b.refName))found.set(b.refName,b)
    }
  }
  return [...found.values()]
}
export async function start(bytes) {
  const pack=unzipSync(bytes), decoder=new TextDecoder()
  const read=rel=>{ if(!pack[rel]) throw new Error("Missing "+rel); return pack[rel] }
  await adapter.loadData({
    async text(rel){return decoder.decode(read(rel))},
    async binary(rel){return read(rel).slice().buffer},
    async module(rel){return rel.startsWith("en/")?en:zh}
  },"LANG")
}
'''.replace('poeGAMEAdapter',game+'Adapter').replace('LANG','en' if english else 'cmn-Hant')+extra,encoding='utf-8')
    args=[compiler,entry,'--bundle','--format=esm','--platform=browser','--target=es2022',
          '--tsconfig='+str(config),'--charset=utf8','--legal-comments=inline','--minify',
          '--banner:js=/* ExileAppraiser v0.6.9 · MIT · see NOTICE.md and licenses/ */',
          '--outfile='+str(OUT/(asset+'.mjs')),'--metafile='+str(BUILD/(asset+'.meta.json'))]
    subprocess.run(args,check=True,env={**os.environ,'NODE_PATH':str(DEPS)},cwd=BUILD)
    # 地圖詞綴原文在換行之前有一個空白，顯式跳脫以保留比對鍵。
    js=OUT/(asset+'.mjs')
    js.write_bytes(js.read_bytes().replace(b' \n# use remaining',b'\\x20\n# use remaining'))
    files=['item-drop.json','cmn-Hant/items.ndjson','cmn-Hant/stats.ndjson']
    files+=['cmn-Hant/'+n+'.index.bin' for n in ('items-ref','items-name','stats-matcher','stats-ref')]
    if g==2:
        files+=['desecration/tiers.json','desecration/base_profiles.json','runeshape/recipes.json','trade/intl/stats.json','trade/intl/items.json']
    if english:
        files=[p.replace('cmn-Hant/','en/') for p in files]
    with zipfile.ZipFile(OUT/(asset+'.pack'),'w') as z:
        for name in files:
            z.writestr(zipfile.ZipInfo(name), (data/name).read_bytes(),compress_type=zipfile.ZIP_DEFLATED,compresslevel=9)
    print(game,'pack', (OUT/(asset+'.pack')).stat().st_size)
    if english:
        # 同名歧義不依清單順序猜測。交易名稱以該代資料的 refName 配對。
        names,unique_bases={},{}
        for line in (data/'cmn-Hant/items.ndjson').read_text('utf-8').splitlines():
            if not line.strip():continue
            item=json.loads(line)
            if item['namespace'] not in ('GEM','ITEM','UNIQUE','DIVINATION_CARD'):continue
            zh,en=item.get('name'),item.get('refName')
            if zh and en:names.setdefault(zh,set()).add(en)
            base_ref=(item.get('unique') or {}).get('base')
            if en and base_ref:unique_bases.setdefault(en,set()).add(base_ref)
        mapping={k:sorted(v) for k,v in names.items()}
        stats={}
        for line in (data/'en/stats.ndjson').read_text('utf-8').splitlines():
            if not line.strip():continue
            item=json.loads(line)
            if not item.get('ref'):continue
            for ids in ((item.get('trade') or {}).get('ids') or {}).values():
                for key in ids:stats.setdefault(key,item['ref'])
        if g==2:
            for group in json.loads((data/'trade/intl/stats.json').read_bytes())['result']:
                for row in group['entries']:
                    if row.get('text'):stats.setdefault(row['id'],row['text'])
                    for opt in (row.get('option') or {}).get('options',[]):
                        if opt.get('text'):stats.setdefault(row['id']+'|'+str(opt['id']),opt['text'])
        mapping=dict(names=mapping,stats=stats,bases={k:sorted(v) for k,v in unique_bases.items()})
        (ROOT/'docs/data'/(asset+'.json')).write_text(json.dumps(mapping,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
        return
    fixtures=[]
    folder=base/game/'test'
    for clip in sorted((folder/('fixtures' if g==1 else 'zhTW/fixtures')/'cmn-Hant').glob('*.txt')):
        expected=clip.with_suffix('.query.tw.json') if g==1 else folder/'golden-query'/(clip.stem+'.tw.json')
        if expected.exists():
            fixtures.append(dict(name=clip.stem,text=clip.read_text('utf-8'),expected=json.loads(expected.read_bytes())))
    if len(fixtures)!=(12 if g==1 else 17):
        raise ValueError('測試資料不完整')
    if g==2:
        ocr={}
        for fixture in sorted(folder.rglob('*.ocr.json')):
            if not fixture.name.startswith(('well-of-souls-','runeshape-')):
                continue
            data=json.loads(fixture.read_bytes())
            if data.get('lang')=='zh-Hant-TW':
                ocr[fixture.name.split('.')[0]]=[{key:line[key] for key in ('text','x','y','w','h')} for line in data['lines']]
        (ROOT/'tests'/'fixtures'/'ocr.json').write_text(json.dumps(ocr,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
    (ROOT/'tests'/'fixtures'/(game+'.json')).write_text(json.dumps(fixtures,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--archive',type=Path)
    args=parser.parse_args()
    for folder in [BUILD,OUT,ROOT/'tests'/'fixtures']:
        folder.mkdir(parents=True,exist_ok=True)
    base=source(args.archive)
    compiler=dependencies(base)
    for g in [1,2]:
        bundle(base,compiler,g)
        bundle(base,compiler,g,True)
    from recognition import update
    update()
