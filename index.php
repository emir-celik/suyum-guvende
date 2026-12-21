<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/svg+xml" href="public/favicon.svg" />
  <title>SuyumGüvende — Manisa Su Rehberi ve Tasarruf Platformu</title>
  <meta name="description" content="Manisa'da mahallendeki su kaçağını bildir, evindeki gizli sızıntıyı fatura gelmeden fark et, yağmur suyu hasadıyla tasarruf et." />
  <meta name="theme-color" content="#f5f2eb" />
  <script>
    (function () {
      try {
        var t = localStorage.getItem("suyum.theme");
        if (t !== "light" && t !== "dark") {
          t = "light";
        }
        document.documentElement.setAttribute("data-theme", t);
      } catch (e) {}
    })();
  </script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,500;9..144,600;9..144,700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js"></script>
  <script src="https://unpkg.com/lucide@0.468.0/dist/umd/lucide.min.js"></script>
  <link rel="stylesheet" href="assets/css/style.css?v=7" />
</head>
<body class="bg-canvas text-ink">
  <div id="app-root"></div>

  <script src="assets/js/api.js?v=8"></script>
  <script src="assets/js/auth.js?v=8"></script>
  <script src="assets/js/watermap.js?v=8"></script>
  <script src="assets/js/aquaguard.js?v=9"></script>
  <script src="assets/js/aquacity.js?v=8"></script>
  <script src="assets/js/rainsave.js?v=8"></script>
  <script src="assets/js/cost.js?v=8"></script>
  <script src="assets/js/admin.js?v=8"></script>
  <script src="assets/js/app.js?v=8"></script>
</body>
</html>
