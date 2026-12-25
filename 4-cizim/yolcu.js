// yolcu.js: aktar.js'in işçisi.  Kareyi ağ soketinden sürücüye yollar, dizisini geri verir, sürücünün cevabını iletir.  Kare = 4 bayt kare numarası + ham veri.
let soket, acik;
onmessage = async ({ data }) => {
  if (data.adres) {
    soket = new WebSocket(data.adres);
    soket.binaryType = 'arraybuffer';
    acik = new Promise(coz => {
      soket.onopen = coz;
    });
    soket.onmessage = e => postMessage({ cevap: JSON.parse(e.data) });
    soket.onclose = e => postMessage({ kopuk: `sürücüyle bağlantı kapandı (${e.code} ${e.reason})` });
    return;
  }
  await acik;
  soket.send(data.dizi);
  postMessage({ dizi: data.dizi }, [data.dizi.buffer]);
};
