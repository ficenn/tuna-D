// Erken Erişim sayfası.
// İngilizce sayfada başvuru formu gizlenir: gizlilik metnimiz henüz yalnız Türkiye'yi kapsıyor.
// Türkçe sayfada hiçbir şey değişmez.
import wixWindowFrontend from 'wix-window-frontend';

const FORM = '#form2'; // Editördeki form kutusunun kimliği (Properties & Events)

$w.onReady(function () {
    if (wixWindowFrontend.multilingual.currentLanguage === 'en') {
        $w(FORM).hide();
    }
});
