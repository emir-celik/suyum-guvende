<?php
declare(strict_types=1);

/** Bilgi sayfaları, 404, robots.txt ve sitemap.xml. */

const INFO_PAGES = [
    'sss' => 'Sık Sorulan Sorular',
    'metodoloji' => 'Veri Kaynakları ve Metodoloji',
    'hakkinda' => 'Hakkında ve İletişim',
    'kvkk' => 'KVKK Aydınlatma Metni',
    'gizlilik' => 'Gizlilik ve Yerel Depolama',
    'kosullar' => 'Kullanım Koşulları',
];

/** Metinler değiştiğinde bu tarihi de güncelleyin. */
const INFO_UPDATED = '22 Aralık 2026';

const PAGE_DESCRIPTIONS = [
    'sss' => 'Üyelik, su kaçağı bildirimi, dört aşama, harita, gece ölçümü ve kişisel veriler: SuyumGüvende hakkında sık sorulan sorular ve yanıtları.',
    'metodoloji' => 'SuyumGüvende’deki kayıp oranı, sızıntı tespiti, yağmur hasadı, fatura ve tasarruf hesaplarının kaynakları, formülleri ve pilot veri sınırları.',
    'hakkinda' => 'SuyumGüvende nedir, kimler içindir, MASKİ ile ilişkisi nedir? Resmi su işlemleri ve acil durum hatları.',
    'kvkk' => 'SuyumGüvende’de hangi kişisel verilerin, hangi amaçla işlendiği ve 6698 sayılı Kanun kapsamındaki haklarınız.',
    'gizlilik' => 'SuyumGüvende’nin kullandığı çerez, tarayıcı depolaması, dış harita servisleri ve kişisel veri içermeyen kullanım sayaçları.',
    'kosullar' => 'SuyumGüvende pilot projesinin kullanım koşulları, verilerin niteliği ve resmi başvuru kanalları.',
];

/** Sayfa başlığının altındaki kısa giriş ve simge. */
const PAGE_INTROS = [
    'sss' => ['help', 'Üyelikten bildirim takibine, haritadan kişisel verilere kadar en çok merak edilenler.'],
    'metodoloji' => ['chart', 'Ekranda gördüğünüz sayıların nereden geldiği, nasıl hesaplandığı ve ne kadar güvenilir olduğu.'],
    'hakkinda' => ['info', 'Projenin amacı, neler yapabileceğiniz ve resmi işlemler için doğru adresler.'],
    'kvkk' => ['shield', 'Hangi bilginizi neden kaydettiğimiz, kimlerin görebildiği ve haklarınızı nasıl kullanacağınız.'],
    'gizlilik' => ['lock', 'Tarayıcınızda ne saklandığı, hangi dış servislere bağlanıldığı ve hesabınızın nasıl korunduğu.'],
    'kosullar' => ['file', 'Siteyi kullanırken uymanız gerekenler ve sitenin size neyi sağlamadığı.'],
];

/** Yanıtlar düz metindir; arama motorlarına giden FAQPage kaydında da kullanılır. */
const FAQ_GROUPS = [
    ['genel', 'Genel ve üyelik', 'user', [
        ['SuyumGüvende MASKİ’nin resmi sitesi mi?', 'Hayır. SuyumGüvende bir pilot projedir ve MASKİ’nin canlı sistemlerine bağlı değildir. Resmi arıza bildirimi için ALO 185’i arayın; fatura ve abonelik işlemleri için MASKİ’nin sitesini veya e-Devlet’i kullanın.'],
        ['Siteyi kullanmak için üye olmam gerekir mi?', 'Evet. Harita, bildirim ve hesaplama ekranları yalnızca giriş yapan üyelere açıktır. Üyelik ücretsizdir. Bu bilgi sayfalarını üye olmadan okuyabilirsiniz.'],
        ['Nasıl üye olurum?', 'Ad soyad, e-posta ve bir şifre girip KVKK aydınlatma metnini okuduğunuzu işaretleyin. Şifreniz en az 8 karakter olmalı, en az bir harf ve bir rakam içermelidir. Ardından 6 haneli doğrulama kodunu girin.'],
        ['Doğrulama kodum gelmedi, ne yapmalıyım?', 'Önce gereksiz e-posta klasörüne bakın. Kod 10 dakika geçerlidir; süresi dolduysa veya üst üste yanlış girdiyseniz aynı ekrandan yeni kod isteyin. Kısa sürede çok fazla kod isterseniz sistem sizi bir süre bekletir.'],
        ['Şifremi unuttum, hesabıma nasıl girerim?', 'Giriş ekranında şifre sıfırlamayı seçip e-posta adresinizi yazın. Size gönderilen 6 haneli kodla yeni şifrenizi belirleyebilirsiniz.'],
    ]],
    ['bildirim', 'Bildirim ve takip', 'droplet', [
        ['Su kaçağını nasıl bildiririm?', 'Su haritasında ihbar ekleme düğmesine basın. Konumu haritadan veya telefonunuzun konumuyla seçin, arıza türünü ve önem derecesini belirleyin, gördüğünüzü kısaca yazın. İsterseniz en fazla 3 fotoğraf ekleyebilirsiniz.'],
        ['Bildirimin dört aşaması nedir?', '1) İhbar alındı: konum ve açıklama kontrol edilir. 2) Ekip yönlendirildi: ekip yerinde sızıntının noktasını bulur. 3) Onarım sürüyor: hasarlı bölüm onarılır. 4) Arıza giderildi: son kontroller yapılır ve ihbar kapatılır.'],
        ['Hedef süreler kesin mi?', 'Hayır. İhbar kontrolü için 15 dakika, yönlendirme için 45 dakika, onarım için 3 saat ve son kontrol için 30 dakika yalnızca pilot hedefidir. Taahhüt değildir; gerçek süre arızaya göre değişir.'],
        ['Bildirimimin durumunu nereden izlerim?', '“İhbarlarım” sekmesinde bulunduğu aşamayı, geçen süreyi, ekip notunu ve varsa onarım sonrası fotoğrafı görürsünüz. Sitede e-posta gönderimi açıksa aşama değiştiğinde e-posta da alırsınız.'],
        ['Yanlış bildirim gönderdim, iptal edebilir miyim?', 'Evet. Arıza giderilene kadar kendi bildiriminizi “İhbarlarım” sekmesinden iptal edebilirsiniz. İptal edilen bildirim fotoğraflarıyla birlikte silinir ve geri getirilemez.'],
        ['Aynı arızayı başkası da bildirdiyse ne olur?', 'Belediye ekibi aynı arızaya ait bildirimleri birleştirebilir. Böylece tek bir iş üzerinden ilerlenir.'],
        ['Acil bir durumda ne yapmalıyım?', 'Bu siteyi beklemeyin. Su arızaları için ALO 185’i, can ve mal güvenliğini tehdit eden durumlar için 112’yi arayın.'],
    ]],
    ['harita', 'Harita ve veriler', 'map', [
        ['Haritadaki kayıtlar gerçek mi?', '“Örnek kayıt” veya “örnek veri” yazan ihbar, kesinti, depo ve çeşmeler tanıtım amaçlıdır. Kullanıcıların gönderdiği bildirimlerde bu etiket bulunmaz.'],
        ['Konum tuşu neden “Manisa dışındasınız” diyor?', 'Harita ve bildirimler yalnızca Manisa içindir. Telefonunuz sizi il sınırının dışında gösteriyorsa konum haritaya işlenmez. Manisa’daki bir yer için noktayı haritadan elle seçebilirsiniz.'],
        ['Sitedeki kesinti listesi güncel mi?', 'Liste MASKİ’nin canlı kesinti duyurularından otomatik alınmaz. Mahallenizdeki güncel kesinti için MASKİ’nin sitesine bakın veya ALO 185’i arayın.'],
        ['98 mahalle ne demek, benim mahallem neden yok?', 'Pilot çalışmaya 17 ilçeden 98 mahalle alındı. Listede olmayan mahalleler için ayrıntılı veri gösterilmez.'],
    ]],
    ['ev', 'Evim, yaşlı bakım ve yağmur suyu', 'home', [
        ['Gece minimum akış (MNF) nedir?', 'Evde kimsenin su kullanmadığı saatlerde ölçülen en düşük akıştır. Sistem 02:00–05:00 arasındaki ölçümlere bakar; hepsinde kesintisiz akış varsa rezervuar, musluk veya tesisat sızıntısı olabileceğini bildirir.'],
        ['Site evimdeki sayaca bağlanıyor mu?', 'Hayır. Ekrandaki ev ve sayaç profilleri örnektir. Kendi sayacınızı gece okuyup değerleri elle girerek sızıntı kontrolünü deneyebilirsiniz.'],
        ['Yaşlı Bakım takibinde kamera veya mikrofon var mı?', 'Hayır. Yalnızca su sayacındaki kullanım düzenine bakılır. Ekrandaki kişi ve ölçümler örnektir. Bildirim gönderebilmek için açık rıza vermeniz gerekir ve rızanızı aynı ekrandan istediğiniz zaman geri çekebilirsiniz.'],
        ['Yaşlı Bakım bildirimi yakınıma gerçekten gidiyor mu?', 'Yalnızca e-posta, o da sitede e-posta gönderimi açıksa gider. SMS, telefon bildirimi ve sesli arama pilotta simülasyondur; ekranda gösterilir ama gönderilmez. Bu bölüme acil durum için güvenmeyin.'],
        ['Yağmur suyu toplamak zorunlu mu?', 'Zorunluluklar parsel büyüklüğüne, yapı türüne ve imar planına göre değişir. Güncel gereklilik için ilçe belediyenizin imar müdürlüğüne danışın. Buradaki araç yalnızca tahmini bir hesap yapar.'],
    ]],
    ['veri', 'Kişisel veriler', 'shield', [
        ['Bildirimimi kimler görebilir?', 'Bildirimin yerini, türünü, açıklamasını ve aşamasını giriş yapan herkes görebilir. Adınız diğer üyelere gösterilmez. Eklediğiniz fotoğrafı yalnızca siz ve belediye ekibi görebilir.'],
        ['Konumum sürekli izleniyor mu?', 'Hayır. Konumunuz yalnızca konum düğmesine bastığınızda ve tarayıcınızda izin verdiğinizde alınır. Bildirim gönderirseniz seçtiğiniz nokta bildirimle birlikte kaydedilir.'],
        ['Hesabımı nasıl sildirebilirim?', 'Hesabı kendiniz silebileceğiniz bir düğme henüz yok; silme işlemini site yöneticisi yapar. Başvuru adresi, site yayına alınmadan önce Hakkında ve İletişim sayfasına eklenecektir.'],
    ]],
];

/** Çizgi simgeler; bilgi sayfalarında betik yüklenmediği için doğrudan yazılır. */
function infoIcon(string $name): string
{
    $paths = [
        'help' => '<circle cx="12" cy="12" r="9"/><path d="M9.2 9.2a2.9 2.9 0 0 1 5.6 1c0 1.9-2.8 2.4-2.8 4"/><path d="M12 17.4h.01"/>',
        'chart' => '<path d="M4 4v16h16"/><path d="M8.5 16v-4M13 16V8M17.500 16v-6"/>',
        'info' => '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.500M12 7.600h.01"/>',
        'shield' => '<path d="M12 3l7.500 2.800v5.700c0 4.600-3.100 7.800-7.500 9.500-4.400-1.700-7.500-4.900-7.500-9.500V5.800z"/><path d="M8.800 12l2.300 2.300 4.200-4.500"/>',
        'lock' => '<rect x="5" y="11" width="14" height="9.500" rx="2"/><path d="M8 11V7.500a4 4 0 0 1 8 0V11"/>',
        'file' => '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
        'user' => '<circle cx="12" cy="8" r="4"/><path d="M4.500 20.500c.8-4 3.800-6 7.500-6s6.700 2 7.500 6"/>',
        'droplet' => '<path d="M12 3s6.500 6.700 6.500 11.200a6.500 6.500 0 0 1-13 0C5.500 9.700 12 3 12 3z"/>',
        'map' => '<path d="M12 21s7-6.300 7-11.500a7 7 0 0 0-14 0C5 14.700 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
        'home' => '<path d="M4 11l8-7 8 7v8.500a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M9.500 20.500v-6h5v6"/>',
        'phone' => '<path d="M6.500 3.500h3l1.500 4-2 1.500a12 12 0 0 0 6 6l1.500-2 4 1.500v3a2 2 0 0 1-2.200 2C11 18.900 5.100 13 4.500 5.700a2 2 0 0 1 2-2.200z"/>',
        'link' => '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
        'rain' => '<path d="M7 15a4 4 0 0 1-.5-8A5.500 5.500 0 0 1 17 7.500a3.800 3.800 0 0 1 0 7.500"/><path d="M8.500 18l-1 2.500M12.500 17l-1.500 4M16.500 18l-1 2.500"/>',
        'eye' => '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
        'clock' => '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.300l3.300 2"/>',
        'alert' => '<path d="M12 4L2.800 20h18.400z"/><path d="M12 10v4.500M12 17.300h.01"/>',
        'mail' => '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.500 7l8.500 6 8.500-6"/>',
    ];
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' . ($paths[$name] ?? '') . '</svg>';
}

/** Sayfanın başındaki kısa özet kutuları: [simge, başlık, açıklama]. */
function infoCards(array $cards): void
{
    echo '<ul class="ip-cards">';
    foreach ($cards as [$icon, $title, $text]) {
        echo '<li><span class="ip-ic">' . infoIcon($icon) . '</span><div><strong>' . e($title) . '</strong><p>' . e($text) . '</p></div></li>';
    }
    echo '</ul>';
}

/** Formül kutusu; $html yalnızca bu dosyadaki sabit metinlerden gelir. */
function infoFormula(string $html): void
{
    echo '<div class="ip-formula" role="math">' . $html . '</div>';
}

function pageBody(string $slug): void
{
    $b = e(basePath());
    switch ($slug) {
        case 'sss':
            foreach (FAQ_GROUPS as [$id, $title, $icon, $items]) {
                echo '<h2 id="' . e($id) . '">' . e($title) . '</h2><div class="ip-faq">';
                foreach ($items as [$q, $a]) {
                    echo '<details><summary>' . e($q) . '</summary><p>' . e($a) . '</p></details>';
                }
                echo '</div>';
            } ?>
<div class="ip-callout"><span class="ip-ic"><?= infoIcon('phone') ?></span><div><strong>Yanıtı bulamadınız mı?</strong><p>Resmi su işlemleri için <a href="tel:185">ALO 185</a>’i arayın. Site hakkında daha fazla bilgi <a href="<?= $b ?>/hakkinda">Hakkında ve İletişim</a> sayfasında.</p></div></div>
<?php       break;

        case 'metodoloji':
            infoCards([
                ['info', 'Canlı MASKİ verisi yok', 'Su dengesi, basınç ve debi değerleri pilot senaryodan veya simülasyondan gelir.'],
                ['droplet', 'Bildirimler gerçek', '“Örnek kayıt” etiketi taşımayan ihbarları üyeler gönderir.'],
                ['chart', 'Sonuçlar tahmindir', 'Fatura, tasarruf ve sızıntı sonuçları resmi belge yerine geçmez.'],
            ]); ?>
<h2 id="kaynaklar">Hangi bilgi nereden geliyor?</h2>
<div class="table-wrap" tabindex="0" role="region" aria-label="Veri kaynakları tablosu"><table>
<thead><tr><th>Bilgi</th><th>Kaynak</th><th>Niteliği</th></tr></thead>
<tbody>
<tr><td>Üyelerin bildirimleri</td><td>Bildirimi gönderen kişi</td><td><span class="ip-tag ok">Gerçek kayıt</span></td></tr>
<tr><td>7 günlük yağış tahmini</td><td>Open-Meteo, en fazla bir saatte bir yenilenir</td><td><span class="ip-tag ok">Canlı tahmin</span></td></tr>
<tr><td>Harita altlığı</td><td>OpenStreetMap verisi; OpenFreeMap ve VersaTiles üzerinden</td><td><span class="ip-tag ok">Açık veri</span></td></tr>
<tr><td>Aylık yağış ortalamaları</td><td>Manisa uzun dönem ortalamaları</td><td><span class="ip-tag info">İklim ortalaması</span></td></tr>
<tr><td>Su tarifesi</td><td>Yönetim ekranından girilen fiyat, vergi ve kademe değerleri</td><td><span class="ip-tag info">Elle güncellenir</span></td></tr>
<tr><td>İlçe su dengesi ve kayıp oranları</td><td>Uygulamaya yüklenen pilot değerler (17 ilçe, 98 mahalle)</td><td><span class="ip-tag warn">Senaryo verisi</span></td></tr>
<tr><td>Hat basıncı, terfi debisi, gece akışı göstergesi</td><td>Uygulama içinde üretilir</td><td><span class="ip-tag warn">Simülasyon</span></td></tr>
<tr><td>Kurulumla gelen kesinti, depo, çeşme ve ihbarlar</td><td>Tanıtım kayıtları</td><td><span class="ip-tag warn">Örnek veri</span></td></tr>
<tr><td>Ev, sayaç ve Yaşlı Bakım profilleri</td><td>Tanıtım kayıtları ve sizin girdiğiniz ölçümler</td><td><span class="ip-tag warn">Örnek veri</span></td></tr>
</tbody></table></div>
<p>Open-Meteo’ya ulaşılamazsa ekranda örnek bir tahmin gösterilir ve bunun örnek olduğu belirtilir.</p>

<h2 id="kayip">Kayıp oranı</h2>
<p>Şebekeye verilen suyun ne kadarının sayaçlarda ölçülmediğini gösterir.</p>
<?php infoFormula('Kayıp oranı = (verilen su − ölçülen su) ÷ verilen su × 100'); ?>
<ul class="ip-levels">
<li class="ok"><strong>%25 ve altı</strong><span>Düşük risk</span></li>
<li class="warn"><strong>%25 – %30</strong><span>Orta risk</span></li>
<li class="bad"><strong>%30’un üstü</strong><span>Yüksek risk</span></li>
</ul>
<p>Eşikler, su kayıpları yönetmeliğindeki büyükşehir hedefleri esas alınarak seçildi: 2023 için %30, 2028 için %25.</p>
<p class="ip-example"><strong>Örnek:</strong> 1.000 m³ su verilip 730 m³ ölçüldüyse kayıp 270 m³, oran %27’dir; orta risk olarak gösterilir.</p>

<h2 id="sizinti">Evdeki gizli sızıntı</h2>
<p>02:00–05:00 arasındaki ölçümler incelenir. En az iki ölçüm varsa ve hepsi saatte 5 litrenin üstündeyse sızıntı şüphesi bildirilir. Bir ölçüm bile bu sınırın altındaysa akış normal sayılır; tek ölçümle sonuç üretilmez.</p>
<p>Bu bir ön uyarıdır. Gece çalışan çamaşır makinesi veya bahçe sulaması da benzer sonuç verebilir. Kesin tespit için tesisatçı kontrolü gerekir.</p>

<h2 id="yagmur">Yağmur hasadı</h2>
<?php infoFormula('Toplanabilecek su (litre) = çatı alanı (m²) × yağış (mm) × akış katsayısı'); ?>
<p>Akış katsayısı, çatıya düşen yağmurun ne kadarının depoya ulaştığını gösterir. İlk kirli suyu ayıran filtreyi seçerseniz sonuç %5 azaltılır. Depolanan su, deponuzun hacmini aşamaz.</p>
<div class="table-wrap" tabindex="0" role="region" aria-label="Çatı türüne göre akış katsayısı"><table class="narrow">
<thead><tr><th>Çatı türü</th><th>Akış katsayısı</th></tr></thead>
<tbody>
<tr><td>Metal, sac</td><td>0,95</td></tr>
<tr><td>Kiremit, beton (varsayılan)</td><td>0,90</td></tr>
<tr><td>Çakıl, teras</td><td>0,75</td></tr>
<tr><td>Yeşil çatı</td><td>0,50</td></tr>
</tbody></table></div>
<p class="ip-example"><strong>Örnek:</strong> 100 m² kiremit çatıya 50 mm yağmur düşerse yaklaşık 100 × 50 × 0,90 = 4.500 litre su toplanabilir.</p>

<h2 id="fatura">Tahmini su faturası</h2>
<p>Tüketiminiz kademelere bölünür ve her bölüm kendi fiyatıyla çarpılır. Okuma dönemi 30 günü aşarsa kademe sınırları gün sayısına göre genişletilir. Üzerine atıksu bedeli, çevre temizlik vergisi ve KDV eklenir.</p>
<p>Fiyatlar yönetim ekranından elle güncellendiği için son zammı içermeyebilir. Kesin tutar için faturanıza bakın.</p>

<h2 id="enerji">Enerji ve karbon</h2>
<p>Boşa akmayan her metreküp su, o suyu çıkarmak ve basmak için harcanan elektriği de azaltır. Hesapta şu değerler kullanılır:</p>
<dl class="ip-facts">
<div><dt>Enerji</dt><dd>1,05 kWh/m³</dd></div>
<div><dt>Elektrik bedeli</dt><dd>4,81 TL/kWh</dd></div>
<div><dt>Karbon katsayısı</dt><dd>0,442 kg CO₂/kWh</dd></div>
</dl>
<p>Enerji değeri 250 metre basma yüksekliği ve %65 pompa verimi varsayımına dayanır. Aylık kazanç, günlük kaybın %15’inin önlendiği varsayımıyla 30 gün için hesaplanır.</p>

<h2 id="basinc">Basınç senaryosu</h2>
<p>Gece basıncı düşürülürse çatlaklardan sızan su da azalır. Bu etki, su kayıpları alanında kullanılan FAVAD yaklaşımıyla hesaplanır:</p>
<?php infoFormula('Q₁ ÷ Q₀ = (P₁ ÷ P₀)<sup>1,1</sup>'); ?>
<p>Q kaçak miktarını, P basıncı gösterir. Başlangıç basıncı 4 bar, yıllık toplam kayıp 23,5 milyon m³ kabul edilir. Basınç en fazla 1,5 bar düşürülebilir ve 2,5 barın altına indirilmez.</p>

<h2 id="sinirlar">Sonuçları kullanırken</h2>
<ul>
<li>Senaryo sonuçları ilçeleri ve seçenekleri karşılaştırmak içindir; yatırım kararı için tek başına yeterli değildir.</li>
<li>Pilot değerler, MASKİ’nin yayımladığı resmi istatistik değildir.</li>
<li>Hesaplara gerçek ölçümler bağlandığında sonuçlar değişecektir.</li>
</ul>
<?php       break;

        case 'hakkinda':
            infoCards([
                ['map', '17 ilçe, 98 mahalle', 'Pilot çalışmanın kapsadığı alan.'],
                ['droplet', 'Tek yerden takip', 'Bildirim, dört aşama boyunca aynı ekranda izlenir.'],
                ['info', 'Pilot proje', 'MASKİ’nin resmi sitesi değildir.'],
            ]); ?>
<h2 id="proje">SuyumGüvende nedir?</h2>
<p>SuyumGüvende, Manisa’da vatandaşlarla belediye su ekiplerini aynı bildirim ve bilgilendirme kanalında buluşturmayı deneyen bir <strong>pilot projedir</strong>. Sokaktaki bir su kaçağının haritadan bildirilmesini, ekibin işi adım adım yürütmesini ve bildirimi yapan kişinin sonucu görmesini hedefler.</p>
<p>Site MASKİ’nin canlı sistemlerine bağlı değildir. Hangi bilginin gerçek, hangisinin örnek olduğunu <a href="<?= $b ?>/metodoloji">Veri Kaynakları ve Metodoloji</a> sayfasında açıklıyoruz.</p>

<h2 id="neler">Neler yapabilirsiniz?</h2>
<ul class="ip-links">
<li><a href="<?= $b ?>/?tab=watermap"><span class="ip-ic"><?= infoIcon('map') ?></span><span><strong>Su haritası</strong>Kesintileri, bildirimleri ve su noktalarını görün; yeni kaçak bildirin.</span></a></li>
<li><a href="<?= $b ?>/?tab=myreports"><span class="ip-ic"><?= infoIcon('clock') ?></span><span><strong>İhbarlarım</strong>Gönderdiğiniz bildirimin aşamasını ve ekip notunu izleyin.</span></a></li>
<li><a href="<?= $b ?>/?tab=aquaguard"><span class="ip-ic"><?= infoIcon('home') ?></span><span><strong>Evim ve Sayaç</strong>Gece ölçümüyle gizli sızıntı kontrolünü ve Yaşlı Bakım örneklerini deneyin.</span></a></li>
<li><a href="<?= $b ?>/?tab=aquacity"><span class="ip-ic"><?= infoIcon('chart') ?></span><span><strong>İlçe karşılaştırması</strong>17 ilçenin pilot su dengesini ve tasarruf senaryolarını inceleyin.</span></a></li>
<li><a href="<?= $b ?>/?tab=rainsave"><span class="ip-ic"><?= infoIcon('rain') ?></span><span><strong>Yağmur hasadı</strong>Çatınızdan ne kadar su toplanabileceğini hesaplayın.</span></a></li>
</ul>
<p>Bu bölümleri kullanmak için ücretsiz üye olup giriş yapmanız gerekir.</p>

<h2 id="isleyis">Bir bildirim nasıl ilerler?</h2>
<ol class="ip-steps">
<li><strong>İhbar alındı</strong><p>Konum, açıklama ve varsa fotoğraf kontrol edilir.</p></li>
<li><strong>Ekip yönlendirildi</strong><p>Uygun ekip seçilir ve sızıntının yeri sahada belirlenir.</p></li>
<li><strong>Onarım sürüyor</strong><p>Hasarlı bölüm onarılır veya değiştirilir.</p></li>
<li><strong>Arıza giderildi</strong><p>Son kontroller yapılır, not ve fotoğraf eklenerek ihbar kapatılır.</p></li>
</ol>

<h2 id="resmi">Acil durum ve resmi işlemler</h2>
<ul class="ip-links">
<li><a href="tel:185"><span class="ip-ic"><?= infoIcon('phone') ?></span><span><strong>ALO 185</strong>Su ve kanalizasyon arızaları</span></a></li>
<li><a href="tel:112"><span class="ip-ic"><?= infoIcon('alert') ?></span><span><strong>112</strong>Can ve mal güvenliğini tehdit eden durumlar</span></a></li>
<li><a href="https://www.manisasu.gov.tr/" target="_blank" rel="noopener"><span class="ip-ic"><?= infoIcon('link') ?></span><span><strong>MASKİ resmi sitesi</strong>Kesinti duyuruları, şubeler ve iletişim bilgileri</span></a></li>
<li><a href="https://www.turkiye.gov.tr/manisa-su-ve-kanalizasyon-idaresi-genel-mudurlugu" target="_blank" rel="noopener"><span class="ip-ic"><?= infoIcon('link') ?></span><span><strong>e-Devlet’te MASKİ</strong>MASKİ’nin e-Devlet’teki hizmetleri</span></a></li>
</ul>

<h2 id="iletisim">Proje ekibine ulaşın</h2>
<div class="ip-callout warn"><span class="ip-ic"><?= infoIcon('mail') ?></span><div><strong>İletişim adresi henüz eklenmedi</strong><p>Proje ekibinin iletişim adresi, site yayına alınmadan önce buraya yazılacaktır. Su arızası için bu adresi beklemeyin, <a href="tel:185">ALO 185</a>’i arayın.</p></div></div>

<h2 id="tesekkur">Kullanılan açık kaynaklar</h2>
<ul>
<li>Harita verisi: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap katkıcıları</a>; karolar OpenFreeMap ve VersaTiles</li>
<li>Hava tahmini: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></li>
<li>Yazılım: MapLibre GL, Chart.js, Lucide simgeleri ve Public Sans yazı tipi</li>
</ul>
<?php       break;

        case 'kvkk':
            draftNotice();
            infoCards([
                ['user', 'Gerekli bilgi alınır', 'Üyelik için ad soyad, e-posta ve şifre yeterlidir. T.C. kimlik numarası istenmez.'],
                ['eye', 'Fotoğraf herkese açık değil', 'Bildirim fotoğrafını yalnızca siz ve belediye ekibi görür.'],
                ['shield', 'Rıza geri alınabilir', 'Yaşlı Bakım için verdiğiniz açık rızayı istediğiniz an geri çekebilirsiniz.'],
            ]); ?>
<p>Bu metin, 6698 sayılı Kişisel Verilerin Korunması Kanunu’nun (KVKK) 10. maddesi uyarınca, SuyumGüvende’yi kullanırken işlenen kişisel verileriniz hakkında sizi bilgilendirmek için hazırlanmıştır.</p>

<h2 id="sorumlu">Veri sorumlusu</h2>
<div class="ip-callout warn"><span class="ip-ic"><?= infoIcon('alert') ?></span><div><strong>Bu bölüm tamamlanacak</strong><p>Veri sorumlusunun unvanı, adresi ve başvuru kanalı, site yayına alınmadan önce buraya yazılacaktır.</p></div></div>

<h2 id="veriler">Hangi veriler, neden işlenir?</h2>
<div class="table-wrap" tabindex="0" role="region" aria-label="İşlenen kişisel veriler tablosu"><table class="wide">
<thead><tr><th>İşlem</th><th>Veri</th><th>Amaç</th><th>Öngörülen hukuki sebep</th></tr></thead>
<tbody>
<tr><td>Üyelik ve giriş</td><td>Ad soyad, e-posta, şifrenin özeti, doğrulama kodunun özeti</td><td>Hesap açma, giriş, şifre yenileme</td><td>Sözleşmenin kurulması ve yürütülmesi <span class="ip-nw">(m. 5/2-c)</span></td></tr>
<tr><td>Kaçak veya arıza bildirimi</td><td>Seçtiğiniz konum, adres tarifi, açıklama, fotoğraf, hesabınız</td><td>Bildirimi değerlendirme ve size durumunu gösterme</td><td>Sözleşmenin yürütülmesi <span class="ip-nw">(m. 5/2-c)</span></td></tr>
<tr><td>Durum e-postası</td><td>Ad soyad, e-posta, bildirimin aşaması ve ekip notu</td><td>Aşama değişikliğini haber verme</td><td>Sözleşmenin yürütülmesi <span class="ip-nw">(m. 5/2-c)</span></td></tr>
<tr><td>Gece ölçümü</td><td>Girdiğiniz saat ve litre değeri</td><td>Sızıntı ön uyarısı</td><td>Sözleşmenin yürütülmesi <span class="ip-nw">(m. 5/2-c)</span></td></tr>
<tr><td>Yaşlı Bakım bildirimi</td><td>Yakının adı, yakınlığı, telefonu, varsa e-postası, mesaj ve yanıt</td><td>Bildirimi iletme ve yanıtı gösterme</td><td>Açık rıza</td></tr>
<tr><td>Rıza ve bilgilendirme kaydı</td><td>Hangi metin için, ne zaman onay verdiğiniz veya geri çektiğiniz</td><td>Bilgilendirme ve rızayı gösterebilme</td><td>Hukuki yükümlülük <span class="ip-nw">(m. 5/2-ç)</span></td></tr>
<tr><td>Güvenlik sınırı</td><td>IP adresinin anahtarlı özeti</td><td>Art arda deneme ve kötüye kullanımı sınırlama</td><td>Meşru menfaat <span class="ip-nw">(m. 5/2-f)</span></td></tr>
<tr><td>Yetkili işlem kaydı</td><td>Belediye ve yönetici hesaplarının adı, rolü, yaptığı işlem ve zamanı</td><td>Yetkili işlemlerini denetleyebilme</td><td>Meşru menfaat <span class="ip-nw">(m. 5/2-f)</span></td></tr>
</tbody></table></div>
<p>Hukuki sebepler taslaktır; kesin hâlini hukukçu incelemesi belirleyecektir.</p>
<p>Fotoğraflar cihazınızda küçültülür ve yeniden kaydedilir. Çekerken insanların yüzünün ve araç plakalarının görünmemesine dikkat edin.</p>

<h2 id="toplama">Veriler nasıl toplanır?</h2>
<p>Verileriniz elektronik ortamda, sitedeki formları doldurduğunuzda ve siteyi kullandığınızda toplanır. Konumunuz yalnızca konum düğmesine bastığınızda ve tarayıcınızın sorusuna izin verdiğinizde alınır; konum izni vermeden de haritadan nokta seçebilirsiniz.</p>

<h2 id="aktarim">Kimler görebilir, nereye aktarılır?</h2>
<div class="table-wrap" tabindex="0" role="region" aria-label="Verileri görebilenler tablosu"><table>
<thead><tr><th>Bilgi</th><th>Diğer üyeler</th><th>Belediye ekibi</th></tr></thead>
<tbody>
<tr><td>Bildirimin yeri, türü, açıklaması, aşaması</td><td>Görür</td><td>Görür</td></tr>
<tr><td>Ekip notu ve onarım sonrası fotoğraf</td><td>Görür</td><td>Görür</td></tr>
<tr><td>Sizin eklediğiniz fotoğraf</td><td>Görmez</td><td>Görür</td></tr>
<tr><td>Yaşlı Bakım bildirimleriniz</td><td>Görmez</td><td>Görür</td></tr>
</tbody></table></div>
<p>Açıklama ve adres alanları diğer üyelere göründüğü için buralara ad, telefon gibi kişisel bilgiler yazmayın.</p>
<ul>
<li><strong>E-posta sağlayıcısı:</strong> E-posta gönderimi açıksa iletiler, ayarlanan e-posta sağlayıcısı üzerinden gider. Bu sağlayıcı yurt dışında olabilir.</li>
<li><strong>Harita servisleri:</strong> Haritayı açtığınızda tarayıcınız harita sunucularına bağlanır; bu sunucular IP adresinizi görebilir. Ayrıntılar <a href="<?= $b ?>/gizlilik#servisler">Gizlilik</a> sayfasında.</li>
</ul>
<p>Yurt dışına aktarımın Kanun’un 9. maddesine uygunluğu yayın öncesinde ayrıca değerlendirilecektir.</p>

<h2 id="riza">Açık rıza gerektiren işlem</h2>
<p>Yaşlı Bakım bildirimi yalnızca açık rızanızla çalışır. Su kullanım düzeninden kişinin durumu hakkında sonuç çıkarılabildiği için bu veriler özel nitelikli sayılabilir.</p>
<ul>
<li>Rızanızı <a href="<?= $b ?>/?tab=aquaguard">Evim ve Sayaç</a> ekranındaki Yaşlı Bakım bölümünden geri çekebilirsiniz.</li>
<li>Geri çektiğinizde yeni bildirim gönderilemez. Önceki kayıtlar kendiliğinden silinmez; silinmesini ayrıca isteyebilirsiniz.</li>
<li>Takip edilen kişinin ve bilgilerini gireceğiniz yakınınızın da onayını önceden almanız gerekir.</li>
</ul>

<h2 id="saklama">Ne kadar süre saklanır?</h2>
<ul>
<li>Doğrulama kodları 10 dakika sonra geçersiz olur.</li>
<li>Güvenlik sınırı için tutulan IP özetlerinden bir günden eski olanlar düzenli olarak silinir.</li>
<li>İptal ettiğiniz bildirim, fotoğraflarıyla birlikte silinir.</li>
<li>Diğer kayıtlar pilot süresince saklanır. Kesin saklama süreleri yayın öncesinde belirlenip buraya yazılacaktır.</li>
</ul>
<p>Hesabınızın silinmesi, gönderdiğiniz bildirimleri ve ölçümleri kendiliğinden silmez. Bunların da silinmesini istiyorsanız başvurunuzda belirtin.</p>

<h2 id="haklar">Haklarınız</h2>
<p>Kanun’un 11. maddesine göre veri sorumlusuna başvurarak:</p>
<ul>
<li>verilerinizin işlenip işlenmediğini öğrenebilir ve bilgi isteyebilirsiniz,</li>
<li>işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenebilirsiniz,</li>
<li>yurt içinde veya yurt dışında kimlere aktarıldığını öğrenebilirsiniz,</li>
<li>eksik veya yanlış verinin düzeltilmesini isteyebilirsiniz,</li>
<li>şartları oluştuğunda verilerin silinmesini veya yok edilmesini isteyebilirsiniz,</li>
<li>düzeltme ve silmenin, verinin aktarıldığı kişilere bildirilmesini isteyebilirsiniz,</li>
<li>yalnızca otomatik analizle aleyhinize çıkan bir sonuca itiraz edebilirsiniz,</li>
<li>hukuka aykırı işleme yüzünden uğradığınız zararın giderilmesini isteyebilirsiniz.</li>
</ul>
<h2 id="basvuru">Nasıl başvurursunuz?</h2>
<p>Başvuru adresi, veri sorumlusu bilgisiyle birlikte bu sayfaya eklenecektir. Kanun’a göre başvurular en geç 30 gün içinde sonuçlandırılır. Başvurunuz reddedilirse, yanıtı yetersiz bulursanız veya süresinde yanıt alamazsanız <a href="https://www.kvkk.gov.tr/" target="_blank" rel="noopener">Kişisel Verileri Koruma Kurulu</a>’na şikâyette bulunabilirsiniz.</p>
<?php       break;

        case 'gizlilik':
            draftNotice();
            infoCards([
                ['lock', 'Tek zorunlu çerez', 'Yalnızca oturumunuzu açık tutar.'],
                ['eye', 'Reklam ve izleme yok', 'Reklam ağı veya dış analiz aracı kullanılmaz.'],
                ['chart', 'Kimliksiz sayaç', 'Kullanım sayıları kişiyle eşleştirilmez.'],
            ]); ?>
<h2 id="cerez">Çerez ve tarayıcı depolaması</h2>
<div class="table-wrap" tabindex="0" role="region" aria-label="Çerez ve depolama tablosu"><table>
<thead><tr><th>Ad</th><th>Ne işe yarar?</th><th>Ne kadar kalır?</th></tr></thead>
<tbody>
<tr><td><code>suyum_oturum</code><br>Zorunlu çerez</td><td>Giriş yaptığınızı hatırlar. Sayfadaki betikler okuyamaz.</td><td>Tarayıcı kapanınca silinir; oturum en fazla 24 saat geçerlidir</td></tr>
<tr><td><code>suyum.theme</code><br>Yerel depolama</td><td>Açık veya koyu görünüm seçiminizi hatırlar. Sunucuya gönderilmez.</td><td>Siz silene kadar</td></tr>
</tbody></table></div>
<p>İkisini de tarayıcınızın ayarlarından silebilirsiniz. Oturum çerezi silinirse yeniden giriş yapmanız gerekir.</p>

<h2 id="servisler">Bağlanılan dış servisler</h2>
<div class="table-wrap" tabindex="0" role="region" aria-label="Dış servisler tablosu"><table>
<thead><tr><th>Servis</th><th>Ne zaman?</th><th>Neyi görebilir?</th></tr></thead>
<tbody>
<tr><td>OpenFreeMap, VersaTiles</td><td>Haritayı açtığınızda</td><td>IP adresiniz ve baktığınız harita bölgesi</td></tr>
<tr><td>OpenStreetMap</td><td>Diğer harita servisleri çalışmazsa</td><td>IP adresiniz ve baktığınız harita bölgesi</td></tr>
<tr><td>Open-Meteo</td><td>Yağış tahmini yenilenirken</td><td>Yalnızca sunucumuzun isteği; sizin bilginiz gönderilmez</td></tr>
<tr><td>E-posta sağlayıcısı</td><td>E-posta gönderimi açıksa</td><td>Alıcının adı, e-posta adresi ve iletinin metni</td></tr>
</tbody></table></div>
<p>Yazı tipleri ve kütüphaneler başka bir siteden değil, bu siteden yüklenir. MASKİ veya e-Devlet gibi dış bağlantılara tıkladığınızda o sitelerin kendi kuralları geçerlidir.</p>

<h2 id="konum">Konum izni</h2>
<p>Site konumunuzu kendiliğinden istemez. Haritadaki konum tuşuna veya bildirim formundaki konum düğmesine bastığınızda tarayıcınız izin sorar. Konumunuz arka planda izlenmez. Verdiğiniz izni tarayıcınızın site ayarlarından geri alabilirsiniz.</p>

<h2 id="sayac">Kullanım sayaçları</h2>
<p>Hangi özelliğin kaç kez kullanıldığını günlük toplamlar hâlinde sayarız; örneğin “bugün 12 bildirim gönderildi”. Bu kayıtta ad, e-posta, IP adresi veya cihaz kimliği bulunmaz.</p>

<h2 id="guvenlik">Hesabınız nasıl korunur?</h2>
<ul>
<li>Şifreniz açık hâliyle saklanmaz; geri çevrilemeyen bir özeti tutulur.</li>
<li>Doğrulama kodları 10 dakika geçerlidir ve en fazla 5 kez denenebilir.</li>
<li>Art arda yapılan giriş, kod ve bildirim istekleri sınırlandırılır.</li>
<li>Belediye ve yönetici hesaplarının işlemleri kayda alınır.</li>
</ul>
<p>Siz de başka sitelerde kullanmadığınız bir şifre seçin ve ortak bilgisayarlarda işiniz bitince çıkış yapın.</p>

<h2 id="daha">Kişisel verileriniz</h2>
<p>Hangi verinin neden işlendiği, kimlerin görebildiği ve haklarınız <a href="<?= $b ?>/kvkk">KVKK Aydınlatma Metni</a>’nde açıklanır.</p>
<?php       break;

        case 'kosullar':
            draftNotice();
            infoCards([
                ['phone', 'Resmi başvuru değildir', 'Resmi arıza bildirimi için ALO 185’i arayın.'],
                ['alert', 'Acil çağrı hizmeti değildir', 'Tehlike varsa beklemeden 112’yi arayın.'],
                ['chart', 'Sonuçlar tahmindir', 'Hesaplar resmi belge veya teknik rapor yerine geçmez.'],
            ]); ?>
<h2 id="kapsam">Hizmetin niteliği</h2>
<p>SuyumGüvende ücretsiz bir pilot projedir. Siteyi kullanarak bu koşulları kabul etmiş olursunuz. Buradan gönderilen bildirim, MASKİ’ye yapılmış resmi başvuru yerine geçmez ve belirli bir sürede onarım yapılacağı anlamına gelmez.</p>

<h2 id="hesap">Üyelik ve hesap güvenliği</h2>
<ul>
<li>Üye olurken doğru ad soyad ve size ait bir e-posta adresi kullanın.</li>
<li>Şifrenizi başkasıyla paylaşmayın. Hesabınızla yapılan işlemlerden siz sorumlusunuz.</li>
<li>Hesabınızın başkası tarafından kullanıldığını düşünüyorsanız şifrenizi hemen yenileyin.</li>
</ul>

<h2 id="bildirim">Bildirim gönderirken</h2>
<ul>
<li>Yalnızca Manisa il sınırları içindeki, gerçekten gördüğünüz arızaları bildirin.</li>
<li>Konumu olabildiğince doğru seçin ve açıklamayı kısa, anlaşılır yazın.</li>
<li>Başkalarının adını, telefonunu, yüzünü veya araç plakasını izinsiz paylaşmayın.</li>
<li>Fotoğraf çekmek için kendinizi tehlikeye atmayın; çöken yola, elektrik hattına veya akan suya yaklaşmayın.</li>
<li>Belediye ekibi asılsız bildirimleri silebilir, aynı arızaya ait olanları birleştirebilir.</li>
</ul>

<h2 id="yasak">İzin verilmeyen kullanımlar</h2>
<ul>
<li>Bilerek yanlış veya aynı içerikte çok sayıda bildirim göndermek</li>
<li>Hakaret, tehdit, reklam veya hukuka aykırı içerik paylaşmak</li>
<li>Başkasının hesabına girmeye çalışmak veya sitenin çalışmasını bozmak</li>
<li>Kişisel verileri siteden toplayıp başka amaçla kullanmak</li>
</ul>
<p>Bu kurallara uymayan hesaplar pasifleştirilebilir.</p>

<h2 id="veriler">Hesaplar ve örnek veriler</h2>
<p>Kayıp oranı, fatura, tasarruf ve sızıntı sonuçları tahmindir. Resmi belge, teknik rapor veya fatura itirazında kanıt olarak kullanılamaz. Sitede örnek ve simülasyon verileri bulunur; hangileri olduğu <a href="<?= $b ?>/metodoloji#kaynaklar">Veri Kaynakları ve Metodoloji</a> sayfasında listelenir.</p>

<h2 id="yasli">Yaşlı Bakım bölümü</h2>
<p>Bu bölüm tıbbi cihaz, güvenlik alarmı veya acil çağrı sistemi değildir. SMS, telefon bildirimi ve sesli arama pilotta gerçekten gönderilmez. Yakınınızın iyi olup olmadığından endişe ediyorsanız doğrudan arayın, gerekirse 112’ye haber verin.</p>

<h2 id="degisiklik">Kesinti ve değişiklikler</h2>
<ul>
<li>Pilot süresince site geçici olarak kapanabilir, özellikler değişebilir veya kayıtlar sıfırlanabilir.</li>
<li>Bu koşullar güncellenebilir. Son güncelleme tarihi sayfanın başında yazar.</li>
</ul>
<p>Kişisel verileriniz için <a href="<?= $b ?>/kvkk">KVKK Aydınlatma Metni</a>’ne ve <a href="<?= $b ?>/gizlilik">Gizlilik</a> sayfasına bakın.</p>
<?php       break;
    }
}

function draftNotice(): void
{
    echo '<div class="ip-callout warn" role="note"><span class="ip-ic">' . infoIcon('alert') . '</span><div><strong>Taslak metin</strong><p>Bu metin pilot aşama için hazırlanmıştır. Yayına alınmadan önce KVKK alanında uzman bir hukukçunun onayı gerekir.</p></div></div>';
}

function renderInfoPage(string $slug): void
{
    $found = isset(INFO_PAGES[$slug]);
    $title = $found ? INFO_PAGES[$slug] : 'Aradığınız sayfa bulunamadı';
    if (!$found) {
        http_response_code(404);
    }
    $url = siteOrigin() . '/' . $slug;
    $jsonLd = null;
    if ($slug === 'sss') {
        $jsonLd = [
            '@context' => 'https://schema.org',
            '@type' => 'FAQPage',
            'inLanguage' => 'tr',
            'mainEntity' => array_map(static fn ($f) => [
                '@type' => 'Question', 'name' => $f[0], 'acceptedAnswer' => ['@type' => 'Answer', 'text' => $f[1]],
            ], array_merge(...array_column(FAQ_GROUPS, 3))),
        ];
    }
    $b = e(basePath());

    // İçindekiler listesi metindeki <h2 id="…"> başlıklarından çıkar; ayrıca tutulmaz
    $body = '';
    $toc = [];
    if ($found) {
        ob_start();
        pageBody($slug);
        $body = labelTableCells((string) ob_get_clean());
        preg_match_all('#<h2 id="([^"]+)">(.*?)</h2>#u', $body, $toc, PREG_SET_ORDER);
    }
    [$icon, $lead] = PAGE_INTROS[$slug] ?? ['help', 'Adres yanlış yazılmış veya sayfa taşınmış olabilir.'];
    ?>
<!doctype html>
<html lang="tr">
<head>
<?php renderHead([
    'title' => $title . ' | ' . SITE_NAME,
    'description' => $found ? PAGE_DESCRIPTIONS[$slug] : 'Aradığınız sayfa bulunamadı.',
    'canonical' => $found ? $url : siteOrigin() . '/',
    'noindex' => !$found,
    'jsonLd' => $jsonLd ?? [],
]); ?>
</head>
<body class="bg-canvas text-ink">
  <a href="#icerik" class="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:top-2 focus:left-2 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-surface">İçeriğe geç</a>
  <header class="bg-surface border-b border-line">
    <div class="ip-wrap ip-top">
      <a href="<?= $b ?>/" class="ip-brand font-display"><span class="civic-brand-mark"><?= infoIcon('droplet') ?></span>SuyumGüvende</a>
      <a href="<?= $b ?>/" class="wm-btn">Siteye dön</a>
    </div>
  </header>
  <div class="civic-hero ip-hero">
    <div class="ip-wrap">
      <span class="ip-hero-ic"><?= infoIcon($icon) ?></span>
      <div>
        <h1 class="font-display"><?= e($title) ?></h1>
        <p><?= e($lead) ?></p>
<?php if ($found): ?>
        <p class="ip-date">Son güncelleme: <?= e(INFO_UPDATED) ?></p>
<?php endif; ?>
      </div>
    </div>
  </div>
  <nav class="ip-tabs" aria-label="Bilgi sayfaları">
    <ul class="ip-wrap">
<?php foreach (INFO_PAGES as $s => $t): ?>
      <li><a href="<?= $b . '/' . $s ?>"<?= $s === $slug ? ' aria-current="page"' : '' ?>><?= e($t) ?></a></li>
<?php endforeach; ?>
    </ul>
  </nav>
  <div class="ip-wrap ip-grid">
<?php if (count($toc) > 1): ?>
    <nav class="ip-toc" aria-label="Bu sayfada">
      <strong>Bu sayfada</strong>
      <ul>
<?php foreach ($toc as [, $id, $heading]): ?>
        <li><a href="#<?= $id ?>"><?= $heading ?></a></li>
<?php endforeach; ?>
      </ul>
    </nav>
<?php endif; ?>
    <main id="icerik" class="info-page">
<?php if ($found): echo $body; else: ?>
      <p>Yukarıdaki sayfalardan birini seçebilir veya <a href="<?= $b ?>/">ana sayfaya dönebilirsiniz</a>.</p>
<?php endif; ?>
    </main>
  </div>
  <footer class="civic-footer">
    <div class="ip-wrap ip-foot">
      <p>Pilot proje. Resmi arıza bildirimi için <a href="tel:185"><strong>ALO 185</strong></a>’i, can ve mal güvenliği tehlikedeyse <a href="tel:112"><strong>112</strong></a>’yi arayın.</p>
    </div>
  </footer>
</body>
</html>
<?php
}

/** Dar ekranda satırlar karta döner; her hücre sütun başlığını data-label ile taşır (style.css: .tbl-stack). */
function labelTableCells(string $html): string
{
    return (string) preg_replace_callback('#<table( class="wide")?>.*?</table>#su', static function (array $m): string {
        preg_match_all('#<th[^>]*>(.*?)</th>#su', $m[0], $heads);
        $rows = preg_replace_callback('#<tr>(.*?)</tr>#su', static function (array $row) use ($heads): string {
            $i = 0;
            return '<tr role="row">' . preg_replace_callback('#<td>#u', static function () use (&$i, $heads): string {
                return '<td role="cell" data-label="' . e(html_entity_decode(strip_tags($heads[1][$i++] ?? ''), ENT_QUOTES)) . '">';
            }, $row[1]) . '</tr>';
        }, $m[0]);
        return preg_replace('#^<table( class="wide")?>#', '<table role="table" class="tbl-stack' . (($m[1] ?? '') !== '' ? ' wide' : '') . '">', (string) $rows);
    }, $html);
}

function renderRobots(): void
{
    header('Content-Type: text/plain; charset=utf-8');
    $b = basePath();
    echo "User-agent: *\nDisallow: {$b}/api/\nDisallow: {$b}/?tab=admin\nDisallow: {$b}/?tab=cost\n\nSitemap: " . siteOrigin() . "/sitemap.xml\n";
}

function renderSitemap(): void
{
    header('Content-Type: application/xml; charset=utf-8');
    $urls = ['/'];
    foreach (array_keys(INFO_PAGES) as $slug) {
        $urls[] = '/' . $slug;
    }
    echo '<?xml version="1.0" encoding="UTF-8"?>' . "\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n";
    foreach ($urls as $u) {
        echo '  <url><loc>' . e(siteOrigin() . $u) . "</loc></url>\n";
    }
    echo "</urlset>\n";
}
