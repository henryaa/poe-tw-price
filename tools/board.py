"""本機建立圖示特徵索引。輸出亮度與色差向量，不含原始圖片、售價、帳號或玩家截圖。"""
import base64
import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from board_icons import images, asset, ROOT


def signature(path):
    with Image.open(path) as icon:
        if icon.width>640 or icon.height>640:
            raise ValueError('縮圖尺寸異常')
        art = icon.convert('RGBA')
        # 以深色格底估算透明處，整體亮度與色彩在比對時獨立正規化。
        bg = Image.new('RGBA',art.size,(10,10,38,255))
        bg.alpha_composite(art)
        im = np.array(bg.convert('RGB').resize((12,12),Image.Resampling.BOX),dtype=np.float32)
    lum = im @ [.39,.53,.08]
    if lum.std()<3:
        return None
    delta = (lum-lum.mean())/lum.std()
    coarse = im.reshape(6,2,6,2,3).mean(axis=(1,3))
    r,g,b = np.moveaxis(coarse,-1,0)
    chroma = np.r_[((r-b)*.5).flatten(),(g-(r+b)*.5).flatten()]
    data = np.r_[delta.flatten()*32,chroma]
    return base64.b64encode(np.rint(data).clip(-127,127).astype(np.int8).tobytes()).decode()


def build(path,partial):
    rows=images()
    missing=[row['names'][0] for row in rows if not asset(row).exists()]
    if missing and not partial:
        raise ValueError('尚有 %d 張外觀未完成，請先用 board_icons.py 取得來源'%len(missing))
    unique={}
    for row in rows:
        f=asset(row)
        if not f.exists():
            continue
        vector=signature(f)
        if not vector:
            continue
        key=(row['w'],row['h'],vector)
        names=unique.setdefault(key,[])
        for n in row['names']:
            if n not in names and '[DNT]' not in n:
                names.append(n)
    output=[[w,h,ns,v] for (w,h,v),ns in unique.items() if ns]
    payload={'v':1,'game':2,'rows':output}
    with path.open('w',encoding='utf-8',newline='\n') as out:
        out.write(json.dumps(payload,ensure_ascii=False,separators=(',',':'))+'\n')
    print(len(output),'組外觀，',sum(len(row[2]) for row in output),'筆名稱，',sum(len(row[2])>1 for row in output),'組需要核對，',len(missing),'張未取得。')


if __name__=='__main__':
    partial='--test' in sys.argv
    dest=Path(sys.argv[sys.argv.index('--test')+1]) if partial else ROOT/'docs/data/board.json'
    build(dest,partial)
