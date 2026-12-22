// Masa sayfalarının kendi verisi (2026-11-10) — kararlar, iğneler, içerik
// takvimi, haftalık istatistik, kanallar, tempo, YZ ayarı, ilk gün rehberi.
//
// İş kayıtları (IsKayitlari) burada DEĞİŞMEZ; işin durumu Süleyman'dadır.
// Tek istisna masa YZ'sinin "yeni iş geldi" kartı: işi modüle vermek ya da
// iade etmek Süleyman'ın kayitDuzenle'siyle yapılır (geçmişe yazılır).
//
// Koleksiyonlar (hepsi yalnızca backend'den, suppressAuth):
//   MasaKararlari       masa | katman | baslik | aciklama | durum (oneri, gecerli,
//                       reddedildi, arsiv) | kaynakIs | oneren | onaylayanlar[] |
//                       gerekenOnay | tarih | kararTarihi | oncekiKarar | redNotu
//   Igneler             sayfa | metin | kaynak | hedef (karar, fikir, pano) | kimEkledi | bagliKayit | tarih
//   Icerikler           baslik | tarih (YYYY-MM-DD, fikirde boş) | saat | kanal | durum (fikir,
//                       planlandi, yayinda) | not | etiket | sorumlu
//   HaftalikIstatistik  hafta (Pazartesi) | yayin | yayinPlan | kaydetme | dm | anket | linkedinAnket | kn | giren
//   Kanallar            kanal | rol | durum (guncel, bekliyor, kontrol) | not | sira | sinif
//   HapAyarlari         _id 'yz' (etkin, aylikSinirTL), 'tempo' (esik, hedef, birim, kaynak,
//                       elleDeger), 'rehber-<sayfa>' (tamam[])
//   YzKullanim          ay | istek | girdiToken | ciktiToken | tahminiTL
//
// Kurallar (taslak ve kararlardan):
//   - Kararlar silinmez; değişen karar yeni sürümle arşive geçer, reddedilen
//     gerekçesiyle kalır (anayasa 1).
//   - Masa kararı için 1 onay (masa yönetimi), Yönetim kararı için 2 (Fatoş ve
//     Tuna, Ruh ve Bellek → onay işleyişi).
//   - Yayını insan yapar: "Yayında" işaretini insan koyar.

import wixData from 'wix-data';
import { gunTR, gunEkle, gunArasi, kayitDuzenle, mevcutDurum } from './suleyman';
import { kapanisZamani } from './masaSayfasi';
import { profilKurallari } from './profil';

const SA = { suppressAuth: true };
const KARAR = 'MasaKararlari';
const IGNE = 'Igneler';
const ICERIK = 'Icerikler';
const ISTAT = 'HaftalikIstatistik';
const KANAL = 'Kanallar';
const AYAR = 'HapAyarlari';
// Aylık elle giriş (000035, 16 Kasım): ay ('YYYY-MM') | seans | gelir (net TL) | not | kim | guncelleme
const AYLIK = 'AylikKayitlar';
const KULLANIM = 'YzKullanim';
const IS = 'IsKayitlari';

export const KARAR_DURUMLARI = { oneri: 'Onay bekliyor', gecerli: 'Geçerli', reddedildi: 'Reddedildi', arsiv: 'Arşivde' };
export const GEREKEN_ONAY = { masa: 1, yonetim: 2 };
export const IGNE_HEDEFLERI = { karar: 'Karar önerisi', fikir: 'Fikir havuzu', pano: 'Mantar pano' };
export const ICERIK_DURUMLARI = { fikir: 'Fikir', planlandi: 'Planlandı', yayinda: 'Yayında' };
export const KANAL_ADLARI = ['Instagram', 'LinkedIn', 'Facebook', 'Diğer'];
export const KANAL_DURUMLARI = { guncel: 'Güncel', bekliyor: 'Düzeltme bekliyor', kontrol: 'Kontrol edilmedi' };
// Pazarlama hanesi: masa + modülleri (iğneler ve kararlar burada toplanır).
export const HANE = { pazarlama: ['pazarlama', 'icerik', 'gorunurluk'], icerik: ['icerik'], gorunurluk: ['gorunurluk'], yonetim: ['yonetim'] };
export const KARAR_MASASI = { pazarlama: 'pazarlama', icerik: 'pazarlama', gorunurluk: 'pazarlama', yonetim: 'yonetim' };

const UZUN = 4000;
const KISA = 300;

// --- yardımcılar ---

export function metin(deger, enFazla, ad, zorunlu = false) {
  const s = String(deger ?? '').trim();
  if (!s && zorunlu) throw new Error(`${ad} boş olamaz.`);
  if (s.length > enFazla) throw new Error(`${ad} en fazla ${enFazla} karakter olabilir.`);
  return s;
}

function sayi(deger, ad) {
  if (deger === '' || deger === null || deger === undefined) return null;
  const n = Number(deger);
  if (!Number.isFinite(n) || n < 0 || n > 100000 || Math.floor(n) !== n) throw new Error(`${ad}: 0 ya da pozitif tam sayı girin.`);
  return n;
}

// TL tutarı: 0 ya da pozitif tam sayı (kuruş yok), en fazla 100 milyon.
function tutar(deger, ad) {
  if (deger === '' || deger === null || deger === undefined) return null;
  const n = Number(String(deger).replace(/[.\s]/g, '').replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > 100000000) throw new Error(`${ad}: 0 ya da pozitif bir tutar girin.`);
  return Math.round(n);
}

function ymdKontrol(deger, ad) {
  const s = String(deger ?? '').trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) throw new Error(`${ad} geçersiz (YYYY-AA-GG).`);
  return s;
}

function saatKontrol(deger) {
  const s = String(deger ?? '').trim();
  if (!s) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw new Error('Saat SS:DD biçiminde olmalı (ör. 12:30).');
  return s;
}

function tarihISO(d) {
  if (!d) return null;
  const t = d instanceof Date ? d : new Date(d.$date || d);
  return isNaN(t) ? null : t.toISOString();
}

// Pazartesi ('YYYY-MM-DD') — haftalar Pazartesi başlar.
export function haftaBasi(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const gun = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 Pazar
  return gunEkle(ymd, gun === 0 ? -6 : 1 - gun);
}

function kim(aktor) {
  return String((aktor && aktor.kim) || 'HAP Ekibi').slice(0, 120);
}

export async function ayarGetir(id) {
  try { return await wixData.get(AYAR, id, SA); } catch (e) { return null; }
}

async function ayarYaz(id, alanlar, aktor) {
  const eski = await ayarGetir(id);
  const yeni = { ...(eski || { _id: id, title: id }), ...alanlar, degistiren: kim(aktor), degisimTarihi: new Date() };
  return eski ? wixData.update(AYAR, yeni, SA) : wixData.insert(AYAR, yeni, SA);
}

// --- YZ ayarı ve kullanım ---

// Aylık YZ sınırı (Tuna, 30 Kas): varsayılan olarak sabit 100 TL; psikolog
// değiştiremez (pilotta maliyeti biz ödüyoruz). Yalnızca HapAyarlari 'yz'
// kaydında sinirSerbest = true olan sitede (tuna:D, test) sınır Ayarlar'dan
// değişir. Alan kalıpta yok; kalıptan açılan kopyalar böylece sabit başlar.
// Alanı yalnızca biz CMS'ten yazarız, hiçbir arka uç işlemi yazmaz.
export const YZ_VARSAYILAN_SINIR_TL = 100;
// Kişi başı günlük soru sınırı (12-13 Kasım, Tuna ile): bir kişi, kötüye
// kullanımla ya da takılan bir döngüyle aylık sınırı herkes için bitiremesin.
// Günün ilk notu sayılmaz (kullanıcı istemiyor, sayfa açılınca geliyor).
export const YZ_GUNLUK_KISI_VARSAYILAN = 40;

export function ayKodu(simdi = new Date()) {
  return gunTR(simdi).slice(0, 7);
}

export async function yzKullanimi(simdi = new Date()) {
  const ay = ayKodu(simdi);
  const s = await wixData.query(KULLANIM).eq('ay', ay).limit(1).find(SA);
  const k = s.items[0];
  return { ay, istek: k ? Number(k.istek) || 0 : 0, tahminiTL: k ? Number(k.tahminiTL) || 0 : 0, kayit: k || null };
}

function gunlukSayi(kayit, kisi, simdi) {
  const g = kayit && kayit.gunluk;
  if (!kisi || !g || g.gun !== gunTR(simdi) || !g.kisiler) return 0;
  return Number(g.kisiler[kisi]) || 0;
}

export async function yzDurumu(simdi = new Date(), kisi = null) {
  const a = await ayarGetir('yz');
  const k = await yzKullanimi(simdi);
  const serbest = !!(a && a.sinirSerbest);
  const sinir = serbest && Number(a.aylikSinirTL) > 0 ? Number(a.aylikSinirTL) : YZ_VARSAYILAN_SINIR_TL;
  const gunlukSinir = a && Number(a.gunlukKisiSiniri) > 0 ? Number(a.gunlukKisiSiniri) : YZ_GUNLUK_KISI_VARSAYILAN;
  const bugunKisi = gunlukSayi(k.kayit, kisi, simdi);
  const girdiToplam = k.kayit ? Number(k.kayit.girdiToken) || 0 : 0;
  return {
    gunlukSinir,
    bugunKisi,
    gunlukDoldu: !!kisi && bugunKisi >= gunlukSinir,
    // Bağlam büyümesi izi: istek başına ortalama ve en büyük girdi (token).
    ortGirdiToken: k.istek ? Math.round(girdiToplam / k.istek) : 0,
    enBuyukGirdi: k.kayit ? Number(k.kayit.enBuyukGirdi) || 0 : 0,
    etkin: !!(a && a.etkin),
    aylikSinirTL: sinir,
    sinirSabit: !serbest,
    buAyTL: Math.round(k.tahminiTL * 100) / 100,
    buAyIstek: k.istek,
    sinirDoldu: k.tahminiTL >= sinir,
    etkinlestiren: a && a.etkin ? a.degistiren || null : null
  };
}

export async function yzEtkinlestir(etkin, aktor) {
  await ayarYaz('yz', { etkin: !!etkin }, aktor);
  return yzDurumu();
}

export async function yzGunlukSiniriAyarla(n, aktor) {
  const v = Number(n);
  if (!Number.isFinite(v) || v < 5 || v > 500) throw new Error('Günlük kişi sınırı 5 ile 500 soru arasında olmalı.');
  await ayarYaz('yz', { gunlukKisiSiniri: Math.round(v) }, aktor);
  return yzDurumu();
}

// Sınır sabitse (yukarıda) hiçbir şey yazmaz ve hata vermez: eski gömülü
// sayfa hâlâ çağırabilir, ardından gelen ayarlar yine kaydedilsin.
export async function yzSiniriAyarla(tl, aktor) {
  const a = await ayarGetir('yz');
  if (!(a && a.sinirSerbest)) return yzDurumu();
  const n = Number(tl);
  if (!Number.isFinite(n) || n < 10 || n > 500) throw new Error('Aylık sınır 10 ile 500 TL arasında olmalı.');
  await ayarYaz('yz', { aylikSinirTL: Math.round(n) }, aktor);
  return yzDurumu();
}

// Kullanım kaydı: istek sayısı istek anında, token ve TL yanıt gelince.
export async function yzKullanimEkle({ istek = 0, girdiToken = 0, ciktiToken = 0, tl = 0, kisi = null }, simdi = new Date()) {
  const k = await yzKullanimi(simdi);
  const satir = k.kayit || { ay: k.ay, istek: 0, girdiToken: 0, ciktiToken: 0, tahminiTL: 0 };
  if (istek && kisi) {
    const gun = gunTR(simdi);
    const g = satir.gunluk && satir.gunluk.gun === gun ? satir.gunluk : { gun, kisiler: {} };
    g.kisiler = { ...(g.kisiler || {}), [kisi]: (Number((g.kisiler || {})[kisi]) || 0) + istek };
    satir.gunluk = g;
  }
  if (girdiToken > (Number(satir.enBuyukGirdi) || 0)) satir.enBuyukGirdi = girdiToken;
  satir.istek = (Number(satir.istek) || 0) + istek;
  satir.girdiToken = (Number(satir.girdiToken) || 0) + girdiToken;
  satir.ciktiToken = (Number(satir.ciktiToken) || 0) + ciktiToken;
  satir.tahminiTL = Math.round(((Number(satir.tahminiTL) || 0) + tl) * 10000) / 10000;
  return k.kayit ? wixData.update(KULLANIM, satir, SA) : wixData.insert(KULLANIM, satir, SA);
}

// --- Tempo ---
//
// tuna:D: bu ay Kurulum durağına giren A işi sayısı (satış oldu). Eşik / Hedef
// Yönetim'in kararı (HapAyarlari 'tempo'; varsayılan 4 / 7 kurulum ≈ 100.000 /
// 200.000 TL). Psikolog HAP'ında kaynak 'elle' olur (uydu yok; değer elle girilir).
//   Sakin   : bu ay Eşik'e ulaşıldı ya da ayın geçen kısmına göre yolunda
//   Uyarı   : yolunun yarısından fazlası
//   Kırmızı : daha azı (müşterisiz işletme kırmızı alarmdadır)

// Uyarı biçimi (Fatoş, 10 Kasım): Kırmızı Alarm panik değil, gömülü çalışır:
// ekranda alarm yazmaz, YZ işleri önerir ve sıraya koyar.
export const TEMPO_ETIKETLERI = { sakin: 'Yolunda', uyari: 'Dikkat', kirmizi: 'Öncelik: müşteri akışı', hazirlik: 'Hazırlık evresi' };

// Evre (Fatoş, 10 Kasım; Yönetim kararı, acil yolla):
//   hazirlik  HAP bitene kadar. Öncelik müşteri bulmak değil HAP'ı bitirmek:
//             tempo alarm vermez, kurulum sayısı yalnızca bilgi olarak görünür;
//             ölçü strateji hedefleridir (anket, KN).
//   olcum     Eşik / Hedef ile tempo. Eşik atlanınca Hedef'e (Eşik + 4) hemen
//             geçilmez: 3 ay üst üste her ay Eşik aşılırsa Hedef evresi başlar.
export const EVRELER = { hazirlik: 'Hazırlık', olcum: 'Ölçüm' };
// Pazarlama stratejisi Kasım–Ocak (Fatoş, 27 Ekim): Aralık'a kadar 30 anket,
// Ocak'a kadar 10 KN formu. Dönem başı 1 Kasım.
export const STRATEJI = { baslangic: '2026-11-01', anketHedef: 30, anketSon: 'Aralık', knHedef: 10, knSon: 'Ocak' };

function ayGunSayisi(ay) {
  const [y, m] = ay.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function oncekiAy(ay) {
  const [y, m] = ay.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

// --- İş penceresi (12-13 Kasım, Tuna ile) ---
//
// Sayfalar ve YZ eskiden tüm işleri tek sorguda okuyordu (en çok 1000 satır,
// tempoda sırasız). İş sayısı 1000'i geçince sayılar sessizce bozulurdu.
// Artık yalnızca gereken dilim okunur:
//   - açık işler (tamamlanmamış, iptal edilmemiş), yaşı ne olursa olsun;
//   - son pencerede güncellenmiş işler (kapanış, durak geçişi güncellemedir).
// Pencere, tempo için bakılan en eski ayın (bu ay + önceki 3 ay) başıdır;
// bu, "son 30 günde kapanan" listesini de kapsar. Kayıtlar silinmez ya da
// gizlenmez: iş listesi ve iş no ile arama tüm kayıtları okumaya devam eder.
// Pencere dışında düzeltilen eski bir iş _updatedDate'i ilerlediği için okunur
// ama tempoya etkisi olmaz: tempo Kurulum'a giriş gününe göre sayar.
export function isPenceresiBasi(simdi = new Date()) {
  let ay = ayKodu(simdi);
  for (let i = 0; i < 3; i++) ay = oncekiAy(ay);
  return new Date(`${ay}-01T00:00:00+03:00`);
}

export async function isleriGetir(simdi = new Date(), { yalnizAcik = false } = {}) {
  const acikQ = wixData.query(IS).isNotEmpty('asama').ne('status', 'tamamlandi').ne('status', 'iptal')
    .descending('isId').limit(1000).find(SA);
  const guncelQ = yalnizAcik ? null : wixData.query(IS).isNotEmpty('asama').ge('_updatedDate', isPenceresiBasi(simdi))
    .descending('_updatedDate').limit(1000).find(SA);
  const [acik, guncel] = await Promise.all([acikQ, guncelQ]);
  const gorulen = new Set();
  const hepsi = [];
  for (const k of [...acik.items, ...(guncel ? guncel.items : [])]) {
    if (k.silindi === true) continue; // silinen iş (000055): tempo, masa, istatistik ve YZ görmez
    const anahtar = k._id || k.isId;
    if (gorulen.has(anahtar)) continue;
    gorulen.add(anahtar);
    hepsi.push(k);
  }
  return hepsi.sort((a, b) => String(b.isId || '').localeCompare(String(a.isId || '')));
}

// İşin Kurulum'a girdiği gün ('YYYY-MM-DD') ya da null.
export function kurulumaGirisGunu(k) {
  const gecmis = Array.isArray(k.gecmis) ? k.gecmis : [];
  for (const g of gecmis) {
    if (g && g.yeni && g.yeni.asama === 'kurulum' && !(g.onceki && g.onceki.asama === 'kurulum') && g.tarih) {
      return gunTR(new Date(g.tarih));
    }
  }
  return null;
}

export function tempoDurumu(sayi, esik, gecenOran) {
  if (sayi >= esik) return 'sakin';
  const beklenen = esik * gecenOran;
  // Ayın ilk günlerinde beklenen 1'in altındayken sıfır "geride" sayılmaz.
  if (beklenen < 1) return 'sakin';
  if (sayi > 0 && sayi >= beklenen) return 'sakin';
  if (sayi > 0 && sayi >= beklenen / 2) return 'uyari';
  return 'kirmizi';
}

export async function tempoHesapla(simdi = new Date(), kayitlar = null) {
  const a = (await ayarGetir('tempo')) || {};
  const evre = EVRELER[a.evre] ? a.evre : 'olcum';
  const esik = Number(a.esik) > 0 ? Number(a.esik) : 4;
  const hedef = Number(a.hedef) > 0 ? Number(a.hedef) : 7;
  // Kaynak profilin izin verdikleri arasından (27 Kas): psikologda kurulum sayımı yok, kayıt
  // boşsa da 'elle' geçerli. Yoksa psikolog sitesi iş kayıtlarını "seans" diye sayıyordu (0).
  const kural = await profilKurallari();
  const izinli = kural.tempo.kaynaklar.map((k) => k[0]);
  const kaynak = izinli.includes(a.kaynak) ? a.kaynak : (izinli.includes('kurulum') ? 'kurulum' : izinli[0]);
  const birim = kaynak === 'elle' ? 'seans' : 'kurulum';
  const ay = ayKodu(simdi);
  const gecen = oncekiAy(ay);
  // Son 3 tamamlanmış ay (Hedef'e geçiş kuralı için).
  const uc = [oncekiAy(ay), oncekiAy(oncekiAy(ay)), oncekiAy(oncekiAy(oncekiAy(ay)))];
  const aylik = { [ay]: 0, [uc[0]]: 0, [uc[1]]: 0, [uc[2]]: 0 };
  const isler = kayitlar || (await isleriGetir(simdi));
  let elle = null;
  let girildi = { buAy: true, gecenAy: true };
  if (kaynak === 'elle') {
    const kayit = await aylikKayitlar([ay, ...uc]);
    for (const m of Object.keys(aylik)) aylik[m] = kayit[m] ? kayit[m].seans : 0;
    elle = { buAy: kayit[ay] || null, gecmis: uc.map((m) => kayit[m] || { ay: m, seans: null, gelir: null, not: '' }) };
    // Girilmemiş ay 0 değil, bilinmiyor (Haiku testi 26 Kas: YZ "0 seans" diyordu).
    girildi = { buAy: Boolean(kayit[ay] && kayit[ay].seans !== null && kayit[ay].seans !== undefined), gecenAy: Boolean(kayit[gecen] && kayit[gecen].seans !== null && kayit[gecen].seans !== undefined) };
  } else {
    for (const k of isler) {
      // Net sayım (Yönetim kararı, 13 Kasım): iade edilen kurulum hiç sayılmaz,
      // girdiği ayın sayısından da düşer.
      if (k.sonuc === 'iade_edildi') continue;
      const g = kurulumaGirisGunu(k);
      if (g && aylik[g.slice(0, 7)] !== undefined) aylik[g.slice(0, 7)]++;
    }
  }
  const buAy = aylik[ay];
  const gecenAy = aylik[gecen];
  const esikAsilanAy = uc.filter((m) => aylik[m] >= esik).length;
  const hedefEvresi = evre === 'olcum' && esikAsilanAy === 3;
  const gun = Number(gunTR(simdi).slice(8, 10));
  const oran = gun / ayGunSayisi(ay);
  // Hazırlık evresinde alarm yok; ölçüm evresinde hedef evresine geçildiyse Hedef'e göre bakılır.
  const olcut = hedefEvresi ? hedef : esik;
  const durum = evre === 'hazirlik' ? 'hazirlik' : tempoDurumu(buAy, olcut, oran);
  const sonuc = {
    durum, etiket: (kural.tempo.etiketler || TEMPO_ETIKETLERI)[durum], evre, buAy, gecenAy, esik, hedef, birim, kaynak,
    esikAsilanAy, hedefEvresi, olcut, buAyGirildi: girildi.buAy, gecenAyGirildi: girildi.gecenAy,
    // Bugüne kadar beklenen (gösterge çentiği için).
    beklenen: Math.round(olcut * oran * 10) / 10,
    yon: buAy > gecenAy ? '↑' : buAy < gecenAy ? '↓' : '→'
  };
  if (elle) {
    const esikTL = Number(a.esikTL) > 0 ? Number(a.esikTL) : null;
    const hedefTL = Number(a.hedefTL) > 0 ? Number(a.hedefTL) : null;
    const gecenKayit = elle.gecmis[0];
    sonuc.elle = elle;
    sonuc.gelir = {
      esikTL, hedefTL,
      buAy: elle.buAy && elle.buAy.gelir !== null ? elle.buAy.gelir : null,
      // T'nin örneği (16 Kasım): geçen ay seans Eşik'i tuttu ama net gelir TL Eşik'in altında kaldı.
      gecenAyUyumsuz: Boolean(esikTL && gecenKayit.seans !== null && gecenKayit.gelir !== null &&
        gecenKayit.seans >= esik && gecenKayit.gelir < esikTL)
    };
  }
  // Strateji ölçüsü (anket, KN) yalnızca tuna:D'de; psikologda açılış hazırlığı sakin kutudur.
  if (evre === 'hazirlik' && kural.kn) sonuc.strateji = await stratejiOlcusu(isler);
  return sonuc;
}

// Strateji ölçüsü: dönem başından beri anket cevabı (haftalık istatistikten)
// ve gelen KN formu (Webhook işleri).
export async function stratejiOlcusu(isler) {
  const s = await wixData.query(ISTAT).ge('hafta', STRATEJI.baslangic).limit(100).find(SA);
  const anket = s.items.reduce((t, x) => t + (Number(x.anket) || 0), 0);
  const kn = isler.filter((k) => k.source === 'Webhook' && (tarihISO(k.tarih || k._createdDate) || '').slice(0, 10) >= STRATEJI.baslangic).length;
  return { ...STRATEJI, anket, kn };
}

export async function tempoAyarla(alanlar, aktor) {
  const esik = sayi(alanlar.esik, 'Eşik');
  const hedef = sayi(alanlar.hedef, 'Hedef');
  if (!esik || !hedef || hedef < esik) throw new Error('Eşik ve Hedef pozitif olmalı; Hedef Eşik\'ten küçük olamaz.');
  const yeni = { esik, hedef };
  if (EVRELER[alanlar.evre]) yeni.evre = alanlar.evre;
  const izinliKaynak = (await profilKurallari()).tempo.kaynaklar.map((k) => k[0]); // psikologda yalnızca 'elle'
  if (izinliKaynak.includes(alanlar.kaynak)) yeni.kaynak = alanlar.kaynak;
  if (alanlar.esikTL !== undefined || alanlar.hedefTL !== undefined) {
    const esikTL = tutar(alanlar.esikTL, 'Eşik (TL)');
    const hedefTL = tutar(alanlar.hedefTL, 'Hedef (TL)');
    if (esikTL && hedefTL && hedefTL < esikTL) throw new Error('Hedef (TL) Eşik (TL)\'den küçük olamaz.');
    yeni.esikTL = esikTL || null;
    yeni.hedefTL = hedefTL || null;
  }
  await ayarYaz('tempo', yeni, aktor);
  return tempoHesapla();
}

// --- Haftalık içerik ritmi (T paketi, 26 Kas) ---
//
// İçerik şeridindeki "x / n içerik günü dolu" sayacının n'i. Psikolog kendi ritmini
// seçer (1–7 gün); kayıt yoksa profilin varsayılanı (tuna:D 3, psikolog belirlenmedi).
// Boş değer kaydı siler: ritim yeniden "belirlenmedi" olur.

export async function haftalikRitim(kural = null) {
  const a = await ayarGetir('ritim');
  const n = Number(a && a.haftalik);
  if (Number.isInteger(n) && n >= 1 && n <= 7) return n;
  return (kural || await profilKurallari()).ritim || null;
}

export async function ritimAyarla(deger, aktor) {
  const bos = deger === '' || deger === null || deger === undefined;
  const n = bos ? null : Number(deger);
  if (!bos && !(Number.isInteger(n) && n >= 1 && n <= 7)) throw new Error('Haftalık ritim 1 ile 7 gün arasında olmalı.');
  await ayarYaz('ritim', { title: 'Haftalık içerik ritmi', haftalik: n }, aktor);
  return haftalikRitim();
}

// --- Aylık elle giriş (000035, 16 Kasım; Fatoş + Tuna) ---
//
// Psikoloğun HAP'ında tempo seans sayısıyla ölçülür; seans verisi HAP'a girmez,
// psikolog ayın toplamını kendisi yazar. İsteğe bağlı net gelir (iade düşülmüş)
// ve kısa not. Her ay tek satır; istenildiği kadar güncellenir (üstüne yazar).
// Seans seans kayıt tutulmaz: o, danışan bazında cari olur ve psikologda kalır.

function aylikSatiri(k) {
  return {
    ay: k.ay,
    seans: Number.isFinite(Number(k.seans)) && k.seans !== null ? Number(k.seans) : null,
    gelir: Number.isFinite(Number(k.gelir)) && k.gelir !== null && k.gelir !== undefined ? Number(k.gelir) : null,
    not: k.not || '',
    kim: k.kim || '',
    guncelleme: tarihISO(k.guncelleme || k._updatedDate)
  };
}

export async function aylikKayitlar(aylar) {
  const r = await wixData.query(AYLIK).hasSome('ay', aylar).limit(50).find(SA);
  const sonuc = {};
  for (const k of r.items) sonuc[k.ay] = aylikSatiri(k);
  return sonuc;
}

export async function aylikKayitYaz(veri, aktor, simdi = new Date()) {
  const buAy = ayKodu(simdi);
  // Bu ay ve geçmiş iki ay düzeltilebilir (geç gelen iade, unutulan ay sonu).
  const izinli = [buAy, oncekiAy(buAy), oncekiAy(oncekiAy(buAy))];
  const ay = veri.ay ? String(veri.ay) : buAy;
  if (!izinli.includes(ay)) throw new Error('Yalnızca bu ay ve önceki iki ay güncellenebilir.');
  const seans = sayi(veri.seans, 'Seans sayısı');
  if (seans === null) throw new Error('Seans sayısını yaz (yoksa 0).');
  const gelir = tutar(veri.gelir, 'Gelir');
  const not = metin(veri.not, 200, 'Not') || '';
  if (/@/.test(not) || /\d{7,}/.test(not.replace(/[\s-]/g, ''))) {
    throw new Error('Nota iletişim bilgisi yazma lütfen; kısa bir açıklama yeter ("1 iade" gibi).');
  }
  const eski = (await wixData.query(AYLIK).eq('ay', ay).limit(1).find(SA)).items[0];
  const satir = { ...(eski || { title: ay }), ay, seans, gelir, not, kim: kim(aktor), guncelleme: new Date() };
  const kayit = eski ? await wixData.update(AYLIK, satir, SA) : await wixData.insert(AYLIK, satir, SA);
  return aylikSatiri(kayit);
}

// --- Kararlar ---

function kararSatiri(k) {
  return {
    id: k._id,
    baslik: k.baslik,
    aciklama: k.aciklama || '',
    masa: k.masa,
    durum: k.durum,
    durumEtiketi: k.tur === 'kaldirma' && k.durum === 'arsiv' ? 'Kaldırma onaylandı' : (KARAR_DURUMLARI[k.durum] || k.durum),
    kaynakIs: k.kaynakIs || null,
    oneren: k.oneren || null,
    onaylayanlar: Array.isArray(k.onaylayanlar) ? k.onaylayanlar : [],
    gerekenOnay: Number(k.gerekenOnay) || 1,
    tarih: tarihISO(k.tarih || k._createdDate),
    kararTarihi: tarihISO(k.kararTarihi),
    oncekiKarar: k.oncekiKarar || null,
    tur: k.tur || 'karar',
    redNotu: k.redNotu || null,
    bakis: k.bakis || null,              // 000058: "ne zaman bakarız" (YYYY-AA-GG, isteğe bağlı)
    geriAlinan: k.geriAlinan || null     // 000058: arşivden geri alınan kararın kimliği
  };
}

export async function kararlariGetir(masa) {
  const s = await wixData.query(KARAR).eq('masa', masa).limit(500).find(SA);
  const hepsi = s.items.map(kararSatiri);
  const sirala = (alan) => (a, b) => String(b[alan] || b.tarih || '').localeCompare(String(a[alan] || a.tarih || ''));
  return {
    gecerli: hepsi.filter((k) => k.durum === 'gecerli').sort(sirala('kararTarihi')),
    oneriler: hepsi.filter((k) => k.durum === 'oneri').sort(sirala('tarih')),
    arsiv: hepsi.filter((k) => k.durum === 'arsiv' || k.durum === 'reddedildi').sort(sirala('tarih'))
  };
}

async function kararBul(id) {
  const k = await wixData.get(KARAR, String(id || ''), SA);
  if (!k) throw new Error('Karar bulunamadı.');
  return k;
}

export async function kararOner(veri, aktor) {
  const masa = String(veri.masa || '').trim();
  if (!GEREKEN_ONAY[masa === 'yonetim' ? 'yonetim' : 'masa'] || !['pazarlama', 'yonetim'].includes(masa)) throw new Error('Masa geçersiz.');
  const baslik = metin(veri.baslik, KISA, 'Karar', true);
  const aciklama = metin(veri.aciklama, UZUN, 'Açıklama') || '';
  const kaynakIs = metin(veri.kaynakIs, 20, 'Kaynak iş') || null;
  const bakis = ymdKontrol(veri.bakis, 'Bakış tarihi');
  const onceki = veri.oncekiKarar ? await kararBul(veri.oncekiKarar) : null;
  const oncekiKarar = onceki ? onceki._id : null;
  // Kaldırma önerisi (12-13 Kasım): yerine yeni karar gelmeden biten karar.
  // Onaylanınca eski karar arşive geçer; önerinin kendisi de arşivde kalır,
  // YZ'ye "geçerli karar" olarak gitmez.
  const tur = veri.tur === 'kaldirma' ? 'kaldirma' : 'karar';
  if (onceki && onceki.durum !== 'gecerli') throw new Error('Yalnızca geçerli bir karar değiştirilebilir ya da kaldırılabilir.');
  if (tur === 'kaldirma' && !onceki) throw new Error('Kaldırılacak karar seçilmedi.');
  const katman = masa === 'yonetim' ? 'yonetim' : 'masa';
  const kayit = await wixData.insert(KARAR, {
    masa, katman, baslik, aciklama, kaynakIs, oncekiKarar, tur, bakis,
    durum: 'oneri',
    oneren: metin(veri.oneren, 120, 'Öneren') || kim(aktor),
    onaylayanlar: [],
    gerekenOnay: GEREKEN_ONAY[katman],
    tarih: new Date()
  }, SA);
  return kararSatiri(kayit);
}

export async function kararOnayla(id, aktor) {
  const k = await kararBul(id);
  if (k.durum !== 'oneri') throw new Error('Bu öneri zaten sonuçlanmış.');
  const ad = kim(aktor);
  const onaylayanlar = Array.isArray(k.onaylayanlar) ? [...k.onaylayanlar] : [];
  if (onaylayanlar.includes(ad)) throw new Error('Bu öneriyi zaten onayladınız; diğer onay bekleniyor.');
  onaylayanlar.push(ad);
  const tamam = onaylayanlar.length >= (Number(k.gerekenOnay) || 1);
  const yeni = { ...k, onaylayanlar };
  if (tamam) { yeni.durum = k.tur === 'kaldirma' ? 'arsiv' : 'gecerli'; yeni.kararTarihi = new Date(); }
  await wixData.update(KARAR, yeni, SA);
  if (tamam && k.oncekiKarar) {
    try {
      const eski = await wixData.get(KARAR, k.oncekiKarar, SA);
      if (eski && eski.durum === 'gecerli') await wixData.update(KARAR, { ...eski, durum: 'arsiv' }, SA);
    } catch (e) { console.error('Önceki karar arşive alınamadı:', e); }
  }
  return kararSatiri(yeni);
}

export async function kararReddet(id, not, aktor) {
  const k = await kararBul(id);
  if (k.durum !== 'oneri') throw new Error('Bu öneri zaten sonuçlanmış.');
  const redNotu = metin(not, 1000, 'Ret gerekçesi', true);
  const yeni = { ...k, durum: 'reddedildi', redNotu: `${redNotu} (${kim(aktor)})` };
  await wixData.update(KARAR, yeni, SA);
  return kararSatiri(yeni);
}

// Arşivden geri alma (000058, 9 Ara). Arşivdeki karar silinmez; aynısı yeni bir
// öneri olarak onaya düşer, onaylanınca yeniden geçerli olur. Arşivdeki kayıt olduğu
// gibi kalır, geçmiş bozulmaz. Karar sonradan değiştirildiyse geri alma, onun yerini
// alan geçerli kararı arşive gönderen bir değişiklik olur (iki benzer karar yan yana kalmasın).
// Kaldırma önerileri ve reddedilenler geri alınmaz; reddedilen fikir "Karar öner"le yeniden yazılır.
export async function kararGeriAl(id, aktor) {
  const k = await kararBul(id);
  if (k.durum !== 'arsiv' || k.tur === 'kaldirma') throw new Error('Yalnızca arşivdeki bir karar geri alınabilir.');
  const bekleyen = await wixData.query(KARAR).eq('geriAlinan', k._id).eq('durum', 'oneri').limit(1).find(SA);
  if (bekleyen.items.length) throw new Error('Bu kararı geri alma önerisi zaten onay bekliyor.');
  const yerine = (await wixData.query(KARAR).eq('oncekiKarar', k._id).eq('durum', 'gecerli').limit(1).find(SA)).items[0];
  const katman = k.katman || (k.masa === 'yonetim' ? 'yonetim' : 'masa');
  const kayit = await wixData.insert(KARAR, {
    masa: k.masa, katman, baslik: k.baslik, aciklama: k.aciklama || '', kaynakIs: k.kaynakIs || null,
    oncekiKarar: yerine ? yerine._id : null, tur: 'karar', geriAlinan: k._id, bakis: null,
    durum: 'oneri',
    oneren: kim(aktor),
    onaylayanlar: [],
    gerekenOnay: GEREKEN_ONAY[katman] || 1,
    tarih: new Date()
  }, SA);
  return kararSatiri(kayit);
}

// --- İğneler ---

function igneSatiri(i) {
  return {
    id: i._id, metin: i.metin, sayfa: i.sayfa, kaynak: i.kaynak || null,
    hedef: i.hedef, hedefEtiketi: IGNE_HEDEFLERI[i.hedef] || i.hedef,
    kimEkledi: i.kimEkledi || null, tarih: tarihISO(i.tarih || i._createdDate)
  };
}

// Mantar pano bütçesi (14 Ara, Fatoş + Tuna): pano notları her YZ sorusuna eklenir.
// En yeni notlar bütçe dolana kadar tam gider; sığmayan eski notlar kısa ve işaretli gider,
// PANO_ADET'ten sonrakiler hiç gitmez. Aynı hesap ekranda da gösterilir (yz: tam | kisa | yok).
export const PANO_BUTCE = 4000;
const PANO_KISA = 160;
const PANO_ADET = 8;
export const PANO_KISA_ISARET = '… (devamı panoda)';
export function panoButcesi(igneler) {
  let kalan = PANO_BUTCE;
  return (igneler || []).map((i, n) => {
    const tam = String(i.metin || '').replace(/\s+/g, ' ').trim();
    if (n >= PANO_ADET) return { ...i, yz: 'yok', yzMetin: null };
    if (tam.length <= kalan) { kalan -= tam.length; return { ...i, yz: 'tam', yzMetin: tam }; }
    kalan = Math.max(0, kalan - PANO_KISA);
    return { ...i, yz: 'kisa', yzMetin: tam.slice(0, PANO_KISA) + PANO_KISA_ISARET };
  });
}

export async function igneleriGetir(sayfa) {
  const hane = HANE[sayfa] || [sayfa];
  const s = await wixData.query(IGNE).hasSome('sayfa', hane).limit(200).find(SA);
  return s.items.map(igneSatiri).sort((a, b) => String(b.tarih).localeCompare(String(a.tarih)));
}

// İğne nereye düşerse düşsün panoda da görünür (taslak: "Panoda da görünüyor").
export async function igneEkle(veri, aktor) {
  const sayfa = String(veri.sayfa || '').trim();
  if (!HANE[sayfa]) throw new Error('Sayfa geçersiz.');
  const icerik = metin(veri.metin, UZUN, 'İğnelenecek metin', true);
  const hedef = IGNE_HEDEFLERI[veri.hedef] ? veri.hedef : 'pano';
  const kaynak = metin(veri.kaynak, 120, 'Kaynak') || kim(aktor);
  let bagliKayit = null;
  if (hedef === 'karar') {
    const ozet = icerik.length > KISA ? icerik.slice(0, KISA - 1) + '…' : icerik;
    const k = await kararOner({ masa: KARAR_MASASI[sayfa], baslik: ozet, aciklama: icerik.length > KISA ? icerik : '', oneren: kaynak }, aktor);
    bagliKayit = `karar:${k.id}`;
  } else if (hedef === 'fikir') {
    const ozet = icerik.split('\n')[0].slice(0, 120);
    const f = await icerikKaydet({ baslik: ozet, not: icerik, durum: 'fikir', kanal: 'Diğer' }, aktor);
    bagliKayit = `icerik:${f.id}`;
  }
  const i = await wixData.insert(IGNE, { sayfa, metin: icerik, kaynak, hedef, kimEkledi: kim(aktor), bagliKayit, tarih: new Date() }, SA);
  return igneSatiri(i);
}

// İğne kaldırılınca ona bağlı fikir kartı da gider (Fatoş, 10 Kas kararı; 11 Ara'da yapıldı).
// Yalnızca kart hâlâ "fikir"se: takvime alınmış ya da yayında olan karta dokunulmaz.
// Karar önerisine bağlı iğnede karar kalır (kararlar silinmez).
export async function igneKaldir(id) {
  const igne = await wixData.get(IGNE, String(id || ''), SA);
  if (!igne) return { kaldirildi: true };
  let fikirSilindi = false;
  const bag = String(igne.bagliKayit || '');
  if (bag.startsWith('icerik:')) {
    try {
      const c = await wixData.get(ICERIK, bag.slice(7), SA);
      if (c && (c.durum || 'fikir') === 'fikir') { await wixData.remove(ICERIK, c._id, SA); fikirSilindi = true; }
    } catch (e) { console.error('Bağlı fikir kartı silinemedi:', e); }
  }
  await wixData.remove(IGNE, igne._id, SA);
  return { kaldirildi: true, fikirSilindi };
}

// --- İçerikler ---

function icerikSatiri(c) {
  return {
    id: c._id, baslik: c.baslik, tarih: c.tarih || null, saat: c.saat || null, kanal: c.kanal || 'Diğer',
    durum: c.durum || 'fikir', durumEtiketi: ICERIK_DURUMLARI[c.durum] || c.durum,
    not: c.not || '', etiket: c.etiket || null, sorumlu: c.sorumlu || null
  };
}

export async function icerikleriGetir(hafta) {
  const bas = hafta;
  const son = gunEkle(hafta, 6);
  const [haftaS, fikirS] = await Promise.all([
    wixData.query(ICERIK).ge('tarih', bas).le('tarih', son).limit(200).find(SA),
    wixData.query(ICERIK).eq('durum', 'fikir').limit(200).find(SA)
  ]);
  const haftaninlar = haftaS.items.map(icerikSatiri).sort((a, b) => `${a.tarih} ${a.saat || ''}`.localeCompare(`${b.tarih} ${b.saat || ''}`));
  const fikirler = fikirS.items.filter((c) => !c.tarih).map(icerikSatiri);
  return { hafta: bas, gunler: Array.from({ length: 7 }, (_, i) => gunEkle(bas, i)), icerikler: haftaninlar, fikirler };
}

// Gönderi türü (000045, 27 Kas): içerik kartındaki eski serbest "Etiket" alanı artık
// listeden seçilir. Alan adı (etiket) aynı kaldı; değer listedeki adın kendisidir.
// Listede olmayan eski bir değer, kart düzenlenirken değiştirilmezse korunur.
export const GONDERI_TURLERI = ['Gönderi', 'Kaydırmalı (karusel)', 'Hikâye', 'Reels', 'Video', 'Metin', 'Belge (PDF)', 'Anket', 'Diğer'];

export async function icerikKaydet(veri, aktor) {
  const durum = ICERIK_DURUMLARI[veri.durum] ? veri.durum : 'fikir';
  const tarih = ymdKontrol(veri.tarih, 'Tarih');
  if (durum !== 'fikir' && !tarih) throw new Error('Planlanan içeriğin tarihi olmalı.');
  // Kanal: sabit liste ya da Kanallar tablosundaki bir kanal (26 Kas); başka ad 'Diğer'.
  const istenen = String(veri.kanal || '').trim();
  const tablo = KANAL_ADLARI.includes(istenen) || !istenen ? [] : (await kanallariGetir()).map((k) => k.kanal);
  const kanal = KANAL_ADLARI.includes(istenen) || tablo.includes(istenen) ? istenen : 'Diğer';
  const alanlar = {
    baslik: metin(veri.baslik, KISA, 'Başlık', true),
    tarih, saat: saatKontrol(veri.saat), kanal, durum,
    not: metin(veri.not, 8000, 'Not'),
    etiket: metin(veri.etiket, 60, 'Gönderi türü') || null,
    sorumlu: metin(veri.sorumlu, 120, 'Sorumlu') || kim(aktor)
  };
  const eski = veri.id ? await wixData.get(ICERIK, String(veri.id), SA) : null;
  if (veri.id && !eski) throw new Error('İçerik bulunamadı.');
  if (alanlar.etiket && !GONDERI_TURLERI.includes(alanlar.etiket) && !(eski && eski.etiket === alanlar.etiket)) {
    throw new Error('Gönderi türü listeden seçilmeli.');
  }
  if (eski) return icerikSatiri(await wixData.update(ICERIK, { ...eski, ...alanlar }, SA));
  return icerikSatiri(await wixData.insert(ICERIK, alanlar, SA));
}

export async function icerikDurumu(id, durum) {
  if (!ICERIK_DURUMLARI[durum]) throw new Error('Durum geçersiz.');
  const eski = await wixData.get(ICERIK, String(id || ''), SA);
  if (!eski) throw new Error('İçerik bulunamadı.');
  if (durum !== 'fikir' && !eski.tarih) throw new Error('Önce bir tarih verin (Düzenle).');
  return icerikSatiri(await wixData.update(ICERIK, { ...eski, durum }, SA));
}

export async function icerikSil(id) {
  await wixData.remove(ICERIK, String(id || ''), SA);
  return { silindi: true };
}

// --- Haftalık istatistik ---

function istatSatiri(s) {
  return {
    id: s._id, hafta: s.hafta, yayin: s.yayin ?? null, yayinPlan: s.yayinPlan ?? null,
    kaydetme: s.kaydetme ?? null, dm: s.dm ?? null, anket: s.anket ?? null, linkedinAnket: s.linkedinAnket ?? null, kn: s.kn ?? null,
    gorusme: s.gorusme ?? null, giren: s.giren || null
  };
}

export async function istatistikleriGetir(adet = 6) {
  const s = await wixData.query(ISTAT).descending('hafta').limit(adet).find(SA);
  return s.items.map(istatSatiri);
}

export async function istatistikKaydet(veri, aktor) {
  const hafta = haftaBasi(ymdKontrol(veri.hafta, 'Hafta') || haftaBasi(gunTR()));
  // Yalnızca bu HAP'ın profilindeki alanlar yazılır (000053); öteki alanlara dokunulmaz.
  const alanlar = { hafta, giren: kim(aktor) };
  for (const a of (await profilKurallari()).istatistik) alanlar[a.alan] = sayi(veri[a.alan], a.etiket);
  const var_ = await wixData.query(ISTAT).eq('hafta', hafta).limit(1).find(SA);
  const k = var_.items[0];
  return istatSatiri(k ? await wixData.update(ISTAT, { ...k, ...alanlar }, SA) : await wixData.insert(ISTAT, alanlar, SA));
}

// --- Kanallar ---

function kanalSatiri(k) {
  return {
    id: k._id, kanal: k.kanal, rol: k.rol || '', durum: k.durum || 'kontrol',
    durumEtiketi: KANAL_DURUMLARI[k.durum] || KANAL_DURUMLARI.kontrol, not: k.not || '', sinif: k.sinif || '',
    kontrolTarihi: k.kontrolTarihi || null, sira: Number(k.sira) || 99
  };
}

export async function kanallariGetir() {
  const s = await wixData.query(KANAL).limit(50).find(SA);
  return s.items.map(kanalSatiri).sort((a, b) => a.sira - b.sira);
}

export async function kanalGuncelle(veri) {
  const k = await wixData.get(KANAL, String(veri.id || ''), SA);
  if (!k) throw new Error('Kanal bulunamadı.');
  const durum = KANAL_DURUMLARI[veri.durum] ? veri.durum : k.durum;
  const yeni = { ...k, durum, rol: metin(veri.rol ?? k.rol, KISA, 'Rol'), not: metin(veri.not ?? k.not, 1000, 'Not'), kontrolTarihi: gunTR() };
  return kanalSatiri(await wixData.update(KANAL, yeni, SA));
}

// Yeni kanal (000069, 26 Kas): boş bir HAP'ta kanal listesi elle kurulur. Ad zorunlu;
// sıra listenin sonu. Aynı adla ikinci kanal açılmaz (büyük/küçük harf fark etmez).
export async function kanalEkle(veri) {
  const ad = metin(veri.kanal, 60, 'Kanal adı');
  if (!ad) throw new Error('Kanal adı gerekli.');
  const mevcut = await kanallariGetir();
  if (mevcut.length >= 50) throw new Error('En fazla 50 kanal eklenebilir.');
  if (mevcut.some((k) => String(k.kanal || '').toLocaleLowerCase('tr-TR') === ad.toLocaleLowerCase('tr-TR'))) throw new Error('Bu adla bir kanal zaten var.');
  const sira = mevcut.reduce((m, k) => Math.max(m, k.sira === 99 ? 0 : k.sira), 0) + 1;
  const durum = KANAL_DURUMLARI[veri.durum] ? veri.durum : 'kontrol';
  return kanalSatiri(await wixData.insert(KANAL, {
    kanal: ad, rol: metin(veri.rol || '', KISA, 'Rol'), not: metin(veri.not || '', 1000, 'Not'), durum, sira, kontrolTarihi: gunTR()
  }, SA));
}

// Kanal silme (Fatoş, 11 Ara): yanlış ya da artık kullanılmayan kanal satırı kaldırılır.
// Kanal bir kurulum ayarıdır, iş kaydı değil; geçmişi tutulmaz (içerik kartı silme gibi).
export async function kanalSil(id) {
  const k = await wixData.get(KANAL, String(id || ''), SA);
  if (!k) throw new Error('Kanal bulunamadı.');
  await wixData.remove(KANAL, k._id, SA);
  return { silindi: true };
}

// Aydınlatma metni HAP'ın içinde (Fatoş, 11 Ara): her sitenin kendi kullanıcısına verilen
// (kabul ettiği) sürüm HapAyarlari 'aydinlatma' satırında durur: baslik | surum | metin (Markdown).
// Metin yalnızca okunur; değişikliği biz yaparız, kabul edilmiş sürüm geriye dönük değişmez.
export async function aydinlatmaGetir() {
  const a = await ayarGetir('aydinlatma');
  if (!a || !a.metin) return null;
  return { baslik: a.baslik || 'Aydınlatma Metni', surum: a.surum || '', metin: String(a.metin) };
}

// --- İlk gün rehberi ---

export async function rehberDurumu(sayfa) {
  const a = await ayarGetir(`rehber-${sayfa}`);
  return Array.isArray(a && a.tamam) ? a.tamam.map(String) : [];
}

export async function rehberAdimi(sayfa, adim, tamam, aktor) {
  if (!HANE[sayfa]) throw new Error('Sayfa geçersiz.');
  const no = String(Number(adim));
  const liste = new Set(await rehberDurumu(sayfa));
  if (tamam) liste.add(no); else liste.delete(no);
  await ayarYaz(`rehber-${sayfa}`, { title: `İlk gün rehberi: ${sayfa}`, tamam: [...liste] }, aktor);
  return [...liste];
}

// --- Masaya yeni gelen iş (Masa YZ'sinin yönlendirme kartı) ---
//
// Modülü seçilmemiş, henüz yönlendirilmemiş açık B işi masaya "yeni geldi".
// Masa YZ'si (ya da insan) işi modüle verir, masada tutar ya da iade eder.

export const YENI_IS_GUN = 14;

export function yeniGelenMi(k, simdi = new Date()) {
  if (k.kategori !== 'B' || k.modul || k.masaYonlendirme) return false;
  const yer = mevcutDurum(k);
  if (yer.durum === 'tamamlandi' || yer.durum === 'iptal') return false;
  const t = k.tarih || k._createdDate;
  const gun = t ? gunArasi(gunTR(new Date(t.$date || t)), gunTR(simdi)) : 0;
  return gun <= YENI_IS_GUN;
}

export const YONLENDIRMELER = {
  icerik: 'İçerik\'e verildi',
  gorunurluk: 'Görünürlük\'e verildi',
  masa: 'Masa yönetiminde kaldı',
  iade: 'Masa iade etti: bu iş Pazarlama\'nın değil'
};

export async function isYonlendir(isId, hedef, aktor) {
  if (!YONLENDIRMELER[hedef]) throw new Error('Yönlendirme geçersiz.');
  const alanlar = { masaYonlendirme: hedef };
  if (hedef === 'icerik' || hedef === 'gorunurluk') alanlar.modul = hedef;
  // İade: iş Bugün'e düşer, Kontrol Paneli'nde kategorisi düzeltilir.
  if (hedef === 'iade') alanlar.termin = gunTR();
  await kayitDuzenle(String(isId), alanlar, aktor, `Pazarlama masası: ${YONLENDIRMELER[hedef]}`);
  return { isId: String(isId), hedef, mesaj: YONLENDIRMELER[hedef] };
}

// --- İş özeti (şeritteki yığın ve 6 haftalık mini çubuk) ---
//
// r: kontrolPaneli.satir çıktıları (hanenin işleri, açık + kapalı); kayitlar: ham kayıtlar.
export function isOzeti(satirlar, kayitlar, simdi = new Date()) {
  const bugun = gunTR(simdi);
  const ay = bugun.slice(0, 7);
  const ozet = { bitti: 0, zamaninda: 0, yaklasiyor: 0, gecikti: 0 };
  const kayitHarita = new Map(kayitlar.map((k) => [String(k.isId), k]));
  for (const r of satirlar) {
    if (r.acik) {
      if (r.termin && r.termin < bugun) ozet.gecikti++;
      else if (r.termin && gunArasi(bugun, r.termin) <= 7) ozet.yaklasiyor++;
      else ozet.zamaninda++;
    } else if (r.durum === 'tamamlandi') {
      const k = kayitHarita.get(String(r.isId));
      const t = k ? kapanisZamani(k) : null;
      if (t && gunTR(new Date(t)).startsWith(ay)) ozet.bitti++;
    }
  }
  // Son 6 hafta (Pazartesi başlangıçlı), en eski önce.
  const buHafta = haftaBasi(bugun);
  const haftalar = Array.from({ length: 6 }, (_, i) => gunEkle(buHafta, -7 * (5 - i)));
  const kapanan = haftalar.map(() => 0);
  for (const r of satirlar) {
    if (r.durum !== 'tamamlandi') continue;
    const k = kayitHarita.get(String(r.isId));
    const t = k ? kapanisZamani(k) : null;
    if (!t) continue;
    const hb = haftaBasi(gunTR(new Date(t)));
    const i = haftalar.indexOf(hb);
    if (i >= 0) kapanan[i]++;
  }
  return { ay, ...ozet, haftalar, kapanan };
}

// --- Geri bildirim (Fatoş, 10 Kasım: "kullanım sırasında geri bildirim ekleme kutumuz") ---
//
// Sayfadaki "Geri bildirim" kutusundan yazılır; hangi sayfada yazıldığı kendiliğinden
// eklenir. GeriBildirimler koleksiyonunda durur (yeni / ele alındı); CMS'ten okunur.
export async function geriBildirimEkle(veri, aktor) {
  const icerik = metin(veri.metin, 4000, 'Geri bildirim', true);
  const sayfa = metin(veri.sayfa, 40, 'Sayfa') || null;
  const k = await wixData.insert('GeriBildirimler', { metin: icerik, sayfa, kim: kim(aktor), durum: 'yeni', tarih: new Date() }, SA);
  return { id: k._id };
}
