/**
 * HTML для WebView: рендер PDF через PDF.js (CDN). Нужен доступ в сеть при первом открытии.
 * Прямой file:// / content:// в WebView на Android обычно не показывает PDF.
 */
export function buildStickyPdfViewerHtml(base64: string, mode: 'firstPage' | 'allPages'): string {
  const b64json = JSON.stringify(base64);
  const allPages = mode === 'allPages';
  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes"/>
<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
<style>
body{margin:0;background:#525659;}
#pages{display:flex;flex-direction:column;align-items:center;gap:10px;padding:10px 12px;}
canvas{max-width:100%;height:auto;box-shadow:0 2px 8px rgba(0,0,0,.35);background:#fff;}
#err{color:#eee;padding:24px 16px;font-family:system-ui,sans-serif;text-align:center;font-size:15px;line-height:1.45;}
</style></head><body>
<div id="pages"></div>
<div id="err" style="display:none;"></div>
<script>
(function(){
  var b64 = ${b64json};
  var allPages = ${allPages ? 'true' : 'false'};
  var errEl = document.getElementById('err');
  var pagesEl = document.getElementById('pages');
  function showErr(t){ errEl.textContent=t; errEl.style.display='block'; }
  try {
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    var bin = atob(b64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i=0;i<len;i++) bytes[i] = bin.charCodeAt(i);
    var loadingTask = pdfjsLib.getDocument({ data: bytes });
    loadingTask.promise.then(function(pdf) {
      var max = allPages ? pdf.numPages : 1;
      var chain = Promise.resolve();
      for (var pnum = 1; pnum <= max; pnum++) {
        (function(n) {
          chain = chain.then(function() {
            return pdf.getPage(n).then(function(page) {
              var cw = Math.max(window.innerWidth || 400, 200);
              var vp1 = page.getViewport({ scale: 1 });
              var scale = (cw - (allPages ? 24 : 12)) / vp1.width;
              if (!allPages && scale > 2.2) scale = 2.2;
              var vp = page.getViewport({ scale: scale });
              var canvas = document.createElement('canvas');
              var ctx = canvas.getContext('2d');
              canvas.width = vp.width;
              canvas.height = vp.height;
              return page.render({ canvasContext: ctx, viewport: vp }).promise.then(function() {
                pagesEl.appendChild(canvas);
              });
            });
          });
        })(pnum);
      }
      return chain;
    }).catch(function() { showErr('Не удалось открыть PDF'); });
  } catch (e) { showErr('Ошибка загрузки'); }
})();
</script>
</body></html>`;
}
