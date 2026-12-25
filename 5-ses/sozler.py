# sozler.py: seslendirilmiş sözleri satır satır keser ve kelime zamanlarını çıkarır.   node motor.mjs soz <ad>  bunu kendisi çalıştırır;  elle: python -I 5-ses/sozler.py <film klasörü>
#   Okur:   vo/lines.json ve vo/takes/<id>_t<N>.mp3 (wav, m4a, ogg, flac da olur)        N: o seslendirmenin "take" alanı, yoksa 1
#           Bir kayıt ya tek kişidir { id, who, tts, lines } ya karşılıklı konuşma { id, konusma: [{ who, tts, lines }, ...] }.  "atla" yazılan satır o kayıttan alınmaz: daha iyisi başka kayıttadır.
#   Yazar:  vo/lines/<n>.wav, data/lips.json ve data/timing.json (5-ses/soz.mjs okur), vo/rapor.json, vo/rapor.md
#   Sözün yeri: karşılıklı kayıtta, sesle birlikte gelmişse harf zamanlarından (<kayıt>.json, tools/seslendir.mjs yazar); yoksa bilgisayarında çalışan faster-whisper'ın duyduğundan (hesap istemez).
#   Senaryonun kelimeleri bunlarla eşlenir; kesik, iki sözün arasındaki en uzun sessizliğin ortasına düşer ve her sözün başında 0,12 sn pay kalır.
#   SOZ_DINLE=sonra: bellek darken zamanları hazır kayıtları dinlemeden keser; rapor 'dinlenmedi' der, bellek açılınca `soz` bir kez daha çalıştırılır.
#   Kesilen her söz ayrıca dinlenir, duyulan senaryoyla karşılaştırılır.  Duyulanlar ses dosyasının özetiyle vo/_duyulan/ altında saklanır: değişmeyen ses yeniden dinlenmez.
import sys, io, os, re, json, wave, time, hashlib, subprocess, difflib
import numpy as np
sys.stdout.reconfigure(encoding='utf-8')

kok = sys.argv[1]; vo = os.path.join(kok, 'vo')
if not os.path.exists(os.path.join(kok, 'film.js')): raise SystemExit(f'HATA: {kok} bir film klasörü değil (film.js yok)')
yol = lambda *a: os.path.join(vo, *a)
oku = lambda f: json.load(io.open(f, encoding='utf-8'))
for k in ('lines', '_duyulan'): os.makedirs(yol(k), exist_ok=True)
MODEL = os.environ.get('SOZ_MODEL', 'medium')      # yalnız deneme için küçültülür
SONRA = os.environ.get('SOZ_DINLE') == 'sonra'
IPUCU = os.environ.get('SOZ_IPUCU', '')      # filmde geçen özel adlar, okunduğu gibi: dinleyen onları tanısın
TR = str.maketrans('ÇĞİIÖŞÜÂ', 'çğiıöşüâ')
OKUNUS = [tuple(x.split('=')) for x in os.environ.get('SOZ_OKUNUS', '').split() if '=' in x]      # duyulan=yazılan çiftleri: "vayfay=wifi"
DIL = os.environ.get('SOZ_DIL', 'tr')
UNLU = {'a': 'A', 'â': 'A', 'e': 'E', 'ı': 'I', 'i': 'I', 'î': 'I', 'o': 'O', 'ö': 'O', 'u': 'U', 'ü': 'U', 'û': 'U'}
def sade(w):
    w = w.translate(TR).lower()
    for a, b in OKUNUS: w = w.replace(a, b)
    return re.sub(r"[^a-zçğıöşüâ0-9]", '', w)
def kelimeler(t): return [x for x in t.split() if sade(x)]
def unluler(w): return [UNLU[c] for c in w.translate(TR).lower() if c in UNLU]

model = None
def dinle(a, sr):      # a: float32 mono -> [(kelime, başı, sonu)]
    global model
    anahtar = hashlib.sha1(a.tobytes() + (MODEL + IPUCU).encode()).hexdigest()[:20]; f = yol('_duyulan', anahtar + '.json')
    if os.path.exists(f): return oku(f)
    idx = np.linspace(0, len(a) - 1, max(1, int(len(a) * 16000 / sr))).astype(int)
    for deneme in range(12):      # bellek o an doluysa (kartta çekim varken olur) beklenir
        try:
            if model is None:
                from faster_whisper import WhisperModel
                model = WhisperModel(MODEL, device='cpu', compute_type='int8')
            segs, _ = model.transcribe(a[idx], language=DIL, word_timestamps=True, vad_filter=False, initial_prompt=IPUCU or None)
            L = [(x.word.strip(), round(float(x.start), 3), round(float(x.end), 3)) for s in segs for x in s.words if x.word.strip()]; break
        except (RuntimeError, MemoryError) as e:
            print(f'bellek bekleniyor ({str(e)[:60]})', flush=True); model = None; time.sleep(15)
    else: raise SystemExit('HATA: bellek açılmadı, sözler dinlenemedi')
    json.dump(L, io.open(f, 'w', encoding='utf-8'), ensure_ascii=False); return L
def wavOku(f):
    with wave.open(f) as w: sr, ch = w.getframerate(), w.getnchannels(); a = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768
    return (a.reshape(-1, ch).mean(1) if ch > 1 else a), sr
def ffmpeg(*a):      # bellek o an doluysa (kartta çekim varken olur) beklenir
    for deneme in range(12):
        try: return subprocess.run(['ffmpeg', '-v', 'error', '-y', *a], check=True, capture_output=True)
        except (OSError, subprocess.CalledProcessError) as e:
            ne = f"{e} {(getattr(e, 'stderr', None) or b'').decode('utf-8', 'replace')}"
            if not re.search(r'1455|memory|allocat', ne, re.I): raise SystemExit('HATA: ses kesilemedi: ' + ne[-400:])
            print('bellek bekleniyor (ffmpeg)', flush=True); time.sleep(15)
    raise SystemExit('HATA: bellek açılmadı, sözler kesilemedi')
def yukseklik(a, sr): h = int(sr * 0.01); n = len(a) // h; return np.sqrt((a[:n * h].reshape(n, h) ** 2).mean(1))      # 10 ms'de bir
def acik(e): return e > max(e.max() * 0.06, 1e-4) if len(e) else np.zeros(0, bool)      # ses var mı
def sesli(a, sr):      # sesin gerçekten başladığı ve bittiği an
    ix = np.where(acik(yukseklik(a, sr)))[0]
    return (float(ix[0] * 0.01), float((ix[-1] + 1) * 0.01)) if len(ix) else (0.0, len(a) / sr)
def sinir(z, x0, x1):      # iki sözün arası: en uzun sessizliğin ortası; hiç susulmadıysa en kısık an
    i0 = int(x0 * 100); e = z[i0:max(i0 + 1, int(x1 * 100))]
    if not len(e): return x0
    en = (0, int(e.argmin()), int(e.argmin()) + 1); bas = None
    for i, ses in enumerate([*acik(e), True]):
        if not ses: bas = i if bas is None else bas
        elif bas is not None: en = max(en, (i - bas, bas, i)); bas = None
    return (i0 + (en[1] + en[2]) / 2) / 100

def yerlestir(metin, duyulan, sure, aralik):      # senaryonun kelimeleri, sırayla: eşleşenin zamanı duyulandan, eşleşmeyenin zamanı komşularının arasından (ünlü sayısına göre)
    want = kelimeler(metin); sm = difflib.SequenceMatcher(a=[sade(x) for x in want], b=[sade(h[0]) for h in duyulan], autojunk=False); t = [None] * len(want)
    for b in sm.get_matching_blocks():
        for k in range(b.size): t[b.a + k] = (duyulan[b.b + k][1], duyulan[b.b + k][2])
    pay = [max(1, len(unluler(x))) for x in want]; out = [None] * len(want); i = 0
    while i < len(want):
        if t[i]: out[i] = t[i]; i += 1; continue
        j = i
        while j < len(want) and not t[j]: j += 1
        lo = out[i - 1][1] if i > 0 else aralik[0]; hi = t[j][0] if j < len(want) else aralik[1]
        if hi < lo: hi = lo + 0.05 * (j - i)
        if not any(t): lo, hi = aralik
        c = lo; top = sum(pay[i:j])
        for k in range(i, j): d = (hi - lo) * pay[k] / top; out[k] = (c, c + d); c += d
        i = j
    out = [list(x) for x in out]
    for k in range(len(out)):      # ilk kelime çoğu kayıtta 0,0'da başlıyor sanılıyor: her kelime sesin içinde, sırada, en az 30 ms
        if out[k][0] < aralik[0]: out[k][0] = aralik[0]
        if k and out[k][0] < out[k - 1][1]: out[k][0] = out[k - 1][1]
        if out[k][1] < out[k][0] + 0.03: out[k][1] = out[k][0] + 0.03
    kis = lambda v: round(max(0.0, min(sure, v)), 3)
    return [dict(word=want[k], start=kis(out[k][0]), end=kis(max(out[k])), v=unluler(want[k]), stt=bool(t[k])) for k in range(len(want))]

def kayitKelimeleri(kaynak, z):      # karşılıklı kaydın kelimeleri: [kelime, başı, sonu, kaçıncı konuşma]; [köşeli] etiketler söz değildir.  Zaman dosyası yoksa None, kayıt dinlenir
    f = os.path.splitext(kaynak)[0] + '.json'
    if not os.path.exists(f): return None
    k = oku(f); A = k['alignment']; L = []
    for s in k['voice_segments']:
        w = None; etiket = False
        for i in range(s['character_start_index'], s['character_end_index']):
            c = A['characters'][i]; etiket = etiket or c == '['
            if etiket or c.isspace(): w = None
            elif w: w[0] += c; w[2] = A['character_end_times_seconds'][i]
            else: w = [c, A['character_start_times_seconds'][i], A['character_end_times_seconds'][i], s['dialogue_input_index']]; L.append(w)
            if c == ']': etiket = False
    for w in L:      # son harfin süresi arkasındaki sessizliği de sayıyor: kelime, sesin bittiği yerde biter
        i0 = int(w[1] * 100); ix = np.where(acik(z[i0:int(w[2] * 100)]))[0]
        if len(ix): w[2] = (i0 + int(ix[-1]) + 1) / 100
    return [w for w in L if sade(w[0])]

def benzesen(A, B):      # iki kelime dizisinde, sırayı bozmadan en çok benzeyen çiftler ("bakalım" - "bakayım")
    T = [[(0.0, ())] * (len(B) + 1) for _ in range(len(A) + 1)]
    for x in range(1, len(A) + 1):
        for y in range(1, len(B) + 1):
            en = max(T[x - 1][y], T[x][y - 1], key=lambda t: t[0]); r = difflib.SequenceMatcher(a=A[x - 1], b=B[y - 1], autojunk=False).ratio(); c = T[x - 1][y - 1]
            T[x][y] = (c[0] + r, c[1] + ((x - 1, y - 1),)) if r >= 0.6 and c[0] + r > en[0] else en
    return T[-1][-1][1]

def dagit(S, D):      # duyulan her kelime hangi sözün: aynı kelimeler sırayla eşlenir, sonra benzeyenler; kalanlar ("Dimi" -> "Değil mi") iki yanındaki sözlerin arasında en belirgin duraklardan ayrılır
    want = [(i, sade(w)) for i, s in enumerate(S) for w in kelimeler(s['metin'])]; sahip = [None] * len(D); es = [0] * len(S); durak = lambda x, y: D[y][1] - D[x][2] + (1.0 if re.search(r'[.?!…]$', D[x][0]) else 0.0)
    A, B = [w for _, w in want], [sade(h[0]) for h in D]; x0 = y0 = 0
    for b in difflib.SequenceMatcher(a=A, b=B, autojunk=False).get_matching_blocks():
        for x, y in benzesen(A[x0:b.a], B[y0:b.b]): sahip[y0 + y] = want[x0 + x][0]
        for k in range(b.size): i = want[b.a + k][0]; sahip[b.b + k] = i; es[i] += 1
        x0, y0 = b.a + b.size, b.b + b.size
    j = 0
    while j < len(D):
        if sahip[j] is not None: j += 1; continue
        k = j
        while k < len(D) and sahip[k] is None: k += 1
        sol = [sahip[j - 1]] if j else []; sag = [sahip[k]] if k < len(D) else []; ara = list(range(sol[0] + 1 if sol else 0, sag[0] if sag else len(S)))
        aday = sol + ara + sag if len(ara) <= k - j else sol + sag      # bulunamayan söz, kelimeden çoksa hangisinin hangisi olduğu bilinmez
        if sol and sol == sag: aday = sol
        zincir = list(range(j - len(sol), k + len(sag))); kes = sorted(sorted(range(len(zincir) - 1), key=lambda x: -durak(zincir[x], zincir[x + 1]))[:max(0, len(aday) - 1)])
        for x, y in enumerate(zincir):
            if j <= y < k and aday: sahip[y] = aday[sum(q < x for q in kes)]
        j = k
    return sahip, es

dudak, rapor, bagiran = {}, [], {}
for T in oku(yol('lines.json')):
    P = T.get('konusma') or [T]
    S = [dict(n=str(l.get('n', '')), metin=l.get('script') or '', kim=p['who'], parca=i, loud=bool(l.get('loud')), alinir=not l.get('atla') and bool(kelimeler(l.get('script') or ''))) for i, p in enumerate(P) for l in p.get('lines', [])]      # yazısı olmayan ses (gülme, iç çekiş) söz değildir ama yerini tutar
    if not any(s['alinir'] for s in S): continue
    kaynak = next((f for f in (yol('takes', f"{T['id']}_t{T.get('take', 1)}.{u}") for u in ('mp3', 'wav', 'm4a', 'ogg', 'flac')) if os.path.exists(f)), ''); tum = yol('_duyulan', T['id'] + '.wav')
    ffmpeg('-i', kaynak, '-ac', '1', '-ar', '44100', tum)
    a, sr = wavOku(tum); toplam = len(a) / sr; z = yukseklik(a, sr); hazir = kayitKelimeleri(kaynak, z); D = hazir or dinle(a, sr); print(f"{T['id']}: {toplam:.1f} sn, {len(D)} kelime{' (zamanları kayıtla geldi)' if hazir else ' duyuldu'}", flush=True)
    kelime = [[] for _ in S]; es = [0] * len(S)
    for p in range(len(P)) if hazir else [None]:      # karşılıklı kayıtta herkesin sözü yalnız kendi konuşmasında aranır: iki kişi aynı kelimeyi söylese de karışmaz
        si = [i for i, s in enumerate(S) if p is None or s['parca'] == p]; di = [h for h in D if p is None or h[3] == p]; sahip, e = dagit([S[i] for i in si], di)
        for q, i in enumerate(si): kelime[i] = [h for h, x in zip(di, sahip) if x == q]; es[i] = e[q]
    for i, s in enumerate(S):
        if not s['alinir']: continue
        nw = len(kelimeler(s['metin'])); r = dict(n=s['n'], kim=s['kim'], metin=s['metin'], beklenen=nw, eslesen=es[i]); rapor.append(r); hedef = yol('lines', s['n'] + '.wav')
        if not kelime[i]: r['duyulan'] = ''; r['sorun'] = 'seste bulunamadı'; continue
        orta = lambda h: (h[1] + h[2]) / 2; ilk, son = kelime[i][0], kelime[i][-1]; once = next((kelime[j][-1] for j in range(i - 1, -1, -1) if kelime[j]), None); sonra = next((kelime[j][0] for j in range(i + 1, len(S)) if kelime[j]), None)
        c0 = max(sinir(z, orta(once), orta(ilk)) if once else 0.0, ilk[1] - 0.35); c1 = min(sinir(z, orta(son), orta(sonra)) if sonra else toplam, son[2] + 0.45)
        v0, v1 = sesli(a[int(c0 * sr):int(c1 * sr)], sr); c0, c1 = max(c0, c0 + v0 - 0.12), min(c1, c0 + v1 + 0.3)
        ffmpeg('-ss', f'{c0:.3f}', '-to', f'{c1:.3f}', '-i', tum, '-af', 'afade=t=in:d=0.012,areverse,afade=t=in:d=0.02,areverse', hedef)
        k, ksr = wavOku(hedef); sure = len(k) / ksr; ks = [] if hazir and SONRA else dinle(k, ksr); vs = sesli(k, ksr); r['duyulan'] = ' '.join(x[0] for x in ks)
        an = [[h[0], max(0.0, h[1] - c0), h[2] - c0] for h in kelime[i]] if hazir else ks      # kelimelerin anı: kayıtla geldiyse oradan, yoksa kesiği dinleyerek
        if hazir: an[0][1] = min(an[0][1], vs[0])      # ağız, ses başlarken açılır
        if s['loud']: bagiran[s['n']] = dict(who=s['kim'], loud=1)
        dudak[s['n']] = dict(who=s['kim'], dur=round(sure, 3), voiced=[round(vs[0], 2), round(vs[1], 2)], text=s['metin'], words=yerlestir(s['metin'], an, sure, vs))
        if hazir and SONRA: r['sorun'] = 'dinlenmedi'
        elif [sade(x[0]) for x in ks if sade(x[0])] != [sade(x) for x in kelimeler(s['metin'])]: r['sorun'] = 'duyulan metinden farklı'
os.makedirs(os.path.join(kok, 'data'), exist_ok=True)
json.dump(dict(lines=dudak), io.open(os.path.join(kok, 'data', 'lips.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
json.dump(dict(lines=bagiran), io.open(os.path.join(kok, 'data', 'timing.json'), 'w', encoding='utf-8'), ensure_ascii=False)      # bağıran satırlar: ağız daha çok açılır
json.dump(rapor, io.open(yol('rapor.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
io.open(yol('rapor.md'), 'w', encoding='utf-8').write('\n'.join(['# Sözler: senaryo ile duyulan', '', '| # | kim | senaryo | duyulan | eşleşen | |', '|---|---|---|---|---|---|'] + [f"| {r['n']} | {r['kim']} | {r['metin']} | {r['duyulan']} | {r['eslesen']}/{r['beklenen']} | {('**' + r['sorun'] + '**') if r.get('sorun') else ''} |" for r in rapor]) + '\n')
