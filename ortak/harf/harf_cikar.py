# harf_cikar.py: yazı tipinin dış çizgilerini harf.js'in okuyacağı küçük json'a çıkarır.   py -3 ortak/harf/harf_cikar.py ../fonts/Anton.ttf ortak/harf/anton.json
import json, sys
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.boundsPen import BoundsPen
kaynak, hedef = sys.argv[1:3]
F = TTFont(kaynak); S = F.getGlyphSet(); C = F.getBestCmap(); H = {}
for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZÇĞİÖŞÜÂÎÛ0123456789 .,:;!?%/()-+&\'"·…':
    if ord(c) not in C: print('yok:', c); continue
    g = S[C[ord(c)]]; p = SVGPathPen(S, ntos=lambda v: format(round(v, 1), 'g')); g.draw(p); H[c] = [g.width, p.getCommands()]
b = BoundsPen(S); S[C[ord('H')]].draw(b)
json.dump({'yazi': F['name'].getBestFullName(), 'birim': F['head'].unitsPerEm, 'buyuk': b.bounds[3], 'harf': H}, open(hedef, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(F['name'].getBestFullName(), F['head'].unitsPerEm, 'büyük harf boyu', b.bounds[3], len(H), 'harf')
