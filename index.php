<!doctype html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <link rel="icon" type="image/svg+xml" href="public/favicon.svg" />
  <title>SuyumGüvende — Manisa Akıllı Su Yönetim ve Tasarruf Platformu</title>
  <meta name="description" content="Manisa'nın su kaynaklarını, kayıp ve kaçakları haritada izleyin; hane tüketimini analiz edin, yağmur suyu hasadını ve tasarruf senaryolarını keşfedin." />
  <meta name="theme-color" content="#f3f5f8" />
  <script>
    (function () {
      try {
        var t = localStorage.getItem("suyum.theme");
        if (t !== "light" && t !== "dark") {
          t = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        }
        document.documentElement.setAttribute("data-theme", t);
      } catch (e) {}
    })();
  </script>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <script src="https://cdn.tailwindcss.com"></script>
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.3/dist/chart.umd.min.js"></script>
  <script src="https://unpkg.com/lucide@0.468.0/dist/umd/lucide.min.js"></script>
  <link rel="stylesheet" href="assets/css/style.css" />
</head>
<body class="bg-canvas text-ink">
  <div id="app-root"></div>

  <script src="assets/js/api.js"></script>
  <script src="assets/js/auth.js"></script>
  <script src="assets/js/watermap.js"></script>
  <script src="assets/js/aquaguard.js"></script>
  <script src="assets/js/aquacity.js"></script>
  <script src="assets/js/rainsave.js"></script>
  <script src="assets/js/admin.js"></script>
  <script src="assets/js/app.js"></script>
</body>
</html>
