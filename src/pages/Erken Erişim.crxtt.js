// Erken Erişim sayfası.
// İngilizce sayfada:
//  - başvuru formu gizlenir: gizlilik metnimiz henüz yalnız Türkiye'yi kapsıyor.
//  - HTML kutusundaki WhatsApp düğmesi buraya haber verir, WhatsApp'ı sayfa açar.
//    (Kutunun içinden açılınca ERR_BLOCKED_BY_RESPONSE veriyor.)
// Türkçe sayfada hiçbir şey değişmez.
import wixWindowFrontend from 'wix-window-frontend';
import wixLocationFrontend from 'wix-location-frontend';

const FORM = '#form2';  // Editördeki form kutusunun kimliği
const KUTU = '#html1';  // Editördeki HTML kutusunun kimliği
const WHATSAPP = 'https://wa.me/905078969974?text=Hi%2C%20I%20saw%20your%20page%20about%20HAP%20and%20I%27d%20like%20to%20talk.';

$w.onReady(function () {
    if (wixWindowFrontend.multilingual.currentLanguage !== 'en') return;
    $w(FORM).hide();
    $w(KUTU).onMessage((event) => {
        if (event.data === 'whatsapp') wixLocationFrontend.to(WHATSAPP);
    });
});
