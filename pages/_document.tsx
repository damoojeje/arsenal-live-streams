import { Html, Head, Main, NextScript } from 'next/document';

/**
 * Sets the saved theme on <html> before paint to avoid a flash. Default is the
 * cream "light" Highbury Heritage theme; "dark" is the night-stadium variant.
 */
const themeScript = `
(function(){try{
  var t = localStorage.getItem('lolli-theme');
  if(t!=='dark' && t!=='light'){ t='light'; }
  document.documentElement.setAttribute('data-theme', t);
}catch(e){ document.documentElement.setAttribute('data-theme','light'); }})();
`;

export default function Document() {
  return (
    <Html lang="en" data-theme="light">
      <Head />
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}
