import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { readAsStringAsync, writeAsStringAsync, cacheDirectory, EncodingType } from 'expo-file-system/legacy';
import { MARKET_TAB_LABEL } from '../constants/marketPresets';
import type { BoardCard } from './journalTypes';
import type { StickyEmbedPayload } from './journalTypes';
import { getCardEmbeds } from './stickyEmbedsUtils';
import { computeProbabilityResult, getProbabilityPreset } from '../utils/probabilityBoardFormulas';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeExportBaseName(card: BoardCard): string {
  const raw = card.title.trim() || 'sticker';
  const cleaned = raw.replace(/[^\w\u0400-\u04FF\s-]+/g, '').replace(/\s+/g, '_');
  return cleaned.slice(0, 56) || 'sticker';
}

function formatInstrumentLine(card: BoardCard): string | null {
  const ins = card.instrument;
  if (!ins) return null;
  const m = MARKET_TAB_LABEL[ins.market] ?? ins.market;
  const sym = ins.displaySymbol ?? ins.symbol;
  const name = ins.name ? `${sym} — ${ins.name}` : sym;
  return `${m}: ${name}`;
}

async function imageUriToDataUrl(uri: string): Promise<string | null> {
  try {
    const b64 = await readAsStringAsync(uri, { encoding: EncodingType.Base64 });
    const lower = uri.toLowerCase();
    const mime = lower.endsWith('.png')
      ? 'image/png'
      : lower.endsWith('.webp')
        ? 'image/webp'
        : lower.endsWith('.gif')
          ? 'image/gif'
          : 'image/jpeg';
    return `data:${mime};base64,${b64}`;
  } catch {
    return null;
  }
}

function embedSectionHtml(embed: StickyEmbedPayload): string {
  if (embed.kind === 'table' && embed.table) {
    const { headers, rows } = embed.table;
    const th = headers.map((h) => `<th style="border:1px solid #ccc;padding:6px;">${escapeHtml(h)}</th>`).join('');
    const trs = rows
      .map(
        (r) =>
          `<tr>${r.map((c) => `<td style="border:1px solid #ccc;padding:6px;">${escapeHtml(c)}</td>`).join('')}</tr>`
      )
      .join('');
    return `<table style="border-collapse:collapse;width:100%;margin:12px 0;"><thead><tr>${th}</tr></thead><tbody>${trs}</tbody></table>`;
  }
  if (embed.kind === 'chart' && embed.chart) {
    const c = embed.chart;
    const tail = c.candles.slice(-12);
    const rows = tail
      .map(
        (x) =>
          `<tr><td>${new Date(x.time).toLocaleString('ru-RU')}</td><td>${x.open.toFixed(4)}</td><td>${x.high.toFixed(4)}</td><td>${x.low.toFixed(4)}</td><td>${x.close.toFixed(4)}</td></tr>`
      )
      .join('');
    return `<p><strong>Снимок графика</strong> (${escapeHtml(c.rangeLabel)}), ${escapeHtml(
      new Date(c.capturedAt).toLocaleString('ru-RU')
    )}</p>
    <table style="border-collapse:collapse;width:100%;font-size:11px;">
      <thead><tr><th>Время</th><th>O</th><th>H</th><th>L</th><th>C</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p style="color:#666;font-size:11px;">Показаны последние ${tail.length} свечей из снимка.</p>`;
  }
  if (embed.kind === 'orderbook' && embed.orderBook) {
    const ob = embed.orderBook;
    const bidRows = ob.bids
      .slice(0, 12)
      .map((b) => `<tr><td>${b.price}</td><td>${b.qty}</td></tr>`)
      .join('');
    const askRows = ob.asks
      .slice(0, 12)
      .map((a) => `<tr><td>${a.price}</td><td>${a.qty}</td></tr>`)
      .join('');
    const note = ob.note ? `<p style="color:#666;font-size:11px;">${escapeHtml(ob.note)}</p>` : '';
    return `<p><strong>Снимок стакана</strong> (${ob.source === 'binance' ? 'Binance' : 'MOEX'})</p>
    ${note}
    <div style="display:flex;gap:16px;flex-wrap:wrap;">
      <div><h4 style="margin:8px 0;">Покупка</h4><table style="border-collapse:collapse;"><thead><tr><th>Цена</th><th>Объём</th></tr></thead><tbody>${bidRows}</tbody></table></div>
      <div><h4 style="margin:8px 0;">Продажа</h4><table style="border-collapse:collapse;"><thead><tr><th>Цена</th><th>Объём</th></tr></thead><tbody>${askRows}</tbody></table></div>
    </div>`;
  }
  if (embed.kind === 'probability' && embed.probability) {
    const snap = embed.probability;
    const preset = getProbabilityPreset(snap.presetId);
    const fnTitle = preset?.title ?? 'Калькулятор вероятностей';
    const r = computeProbabilityResult(snap.presetId, snap.fields);
    const main = r.ok ? r.main : r.error;
    const detail = r.ok && r.detail ? `<br/><span style="color:#666;font-size:11px;">${escapeHtml(r.detail)}</span>` : '';
    const formula = preset?.formulaLine ? `<p style="color:#666;font-size:11px;">${escapeHtml(preset.formulaLine)}</p>` : '';
    return `<p><strong>${escapeHtml(fnTitle)}</strong></p>${formula}<p style="font-variant-numeric:tabular-nums;">${escapeHtml(main)}${detail}</p>`;
  }
  return '';
}

async function bodyLinesHtml(card: BoardCard): Promise<string> {
  const mode = card.contentMode ?? 'text';
  if (mode === 'document') {
    const d = card.stickyDocument;
    if (!d) return '';
    const kind = d.format === 'pdf' ? 'PDF' : 'Word';
    return `<p><em>Вложение: ${escapeHtml(d.fileName)} (${kind})</em></p>`;
  }
  if (mode === 'text') {
    const desc = (card.description ?? '').trim();
    if (!desc) return '';
    const paras = desc.split(/\n\n+/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br/>')}</p>`);
    return paras.join('');
  }
  const lines = card.lines ?? [];
  if (lines.length === 0) return '';
  if (mode === 'numbered') {
    const items = lines.map((l, i) => `<li>${escapeHtml(l.text)}</li>`).join('');
    return `<ol>${items}</ol>`;
  }
  const items = lines.map((l) => `<li>${l.done ? '☑ ' : '☐ '}${escapeHtml(l.text)}</li>`).join('');
  return `<ul>${items}</ul>`;
}

async function buildStickyExportHtml(card: BoardCard): Promise<string> {
  const title = escapeHtml(card.title || 'Стикер');
  const inst = formatInstrumentLine(card);
  const instBlock = inst ? `<p style="color:#444;"><strong>Инструмент:</strong> ${escapeHtml(inst)}</p>` : '';
  const linesHtml = await bodyLinesHtml(card);
  const embedParts: string[] = [];
  let idx = 0;
  for (const it of getCardEmbeds(card)) {
    idx += 1;
    const p = it.payload;
    if (p.kind === 'image' && p.image?.uri) {
      const dataUrl = await imageUriToDataUrl(p.image.uri);
      embedParts.push(
        dataUrl
          ? `<div style="margin:12px 0;"><p style="color:#666;font-size:12px;">Вложение ${idx}</p><img src="${dataUrl}" style="max-width:100%;height:auto;" alt="" /></div>`
          : `<p><em>Вложение ${idx}: не удалось прочитать файл фото.</em></p>`
      );
    } else {
      const inner = embedSectionHtml(p);
      if (inner) {
        embedParts.push(`<div style="margin:12px 0;border-top:1px solid #eee;padding-top:12px;"><p style="color:#666;font-size:12px;">Вложение ${idx}</p>${inner}</div>`);
      }
    }
  }
  const embedHtml = embedParts.join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"/>
  <style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:20px;color:#222;} h1{font-size:20px;}</style>
  </head><body>
  <h1>${title}</h1>
  ${instBlock}
  ${linesHtml}
  ${embedHtml}
  </body></html>`;
}

export async function shareStickyAsPdf(card: BoardCard): Promise<void> {
  const html = await buildStickyExportHtml(card);
  const base = safeExportBaseName(card);
  const { uri } = await Print.printToFileAsync({ html });
  const name = `${base}.pdf`;
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) throw new Error('Обмен недоступен на этом устройстве');
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: name, UTI: 'com.adobe.pdf' });
}

export async function shareStickyAsWord(card: BoardCard): Promise<void> {
  const html = await buildStickyExportHtml(card);
  const base = safeExportBaseName(card);
  const dir = cacheDirectory;
  if (!dir) throw new Error('Кэш каталога недоступен');
  const outUri = `${dir}sticky_${base}_${Date.now()}.doc`;
  await writeAsStringAsync(outUri, html, { encoding: EncodingType.UTF8 });
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) throw new Error('Обмен недоступен на этом устройстве');
  await Sharing.shareAsync(outUri, {
    mimeType: 'application/msword',
    dialogTitle: `${base}.doc`,
    UTI: 'com.microsoft.word.doc',
  });
}
