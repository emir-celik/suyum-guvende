// CSS'i yeniden üretmek için (proje kökünde, yalnızca sınıf eklenip çıkarıldığında gerekir):
//   npx tailwindcss@3.4.17 -c tools/tailwind.config.js -i tools/tailwind.css -o assets/css/tailwind.min.css --minify
module.exports = {
  // Dokunmatik ekranda hover biçimleri dokunduktan sonra takılı kalmasın
  future: { hoverOnlyWhenSupported: true },
  content: ['./assets/js/*.js', './index.php', './includes/pages.php'],
  theme: {
    extend: {
      borderRadius: { xl: '0.625rem', '2xl': '0.875rem', '3xl': '1.125rem' },
      fontFamily: { sans: ['Public Sans', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'sans-serif'] },
    },
  },
};
