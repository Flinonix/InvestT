import { Ionicons } from '@expo/vector-icons';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { startActivityAsync } from 'expo-intent-launcher';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { WebView } from 'react-native-webview';
import { useTheme } from '../context/ThemeContext';
import type { RootStackParamList } from '../navigation/RootNavigator';
import {
  extractBodyInnerFromJournalWordHtml,
  probeJournalWordFile,
  wrapBodyAsJournalWordFile,
} from '../journal/journalWordDocument';
import { cardBase, raisedRow } from '../theme/viewStyles';

type Props = NativeStackScreenProps<RootStackParamList, 'WordDocumentEditor'>;

/** Фрагменты для Яндекс.Спеллера (до ~9k символов на запрос). */
const SPELL_CHUNK = 9000;

const TABLE_PICK_MAX = 8;

type DocStatsPayload = {
  words: number;
  charsWithSpaces: number;
  charsNoSpaces: number;
  paragraphs: number;
  lines: number;
  tables: number;
  approxPages: number;
};

type YandexSpellItem = { word: string; s: string[]; pos: number; len: number };

type CmdFormatState = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikeThrough: boolean;
  unorderedList: boolean;
  orderedList: boolean;
  justifyLeft: boolean;
  justifyCenter: boolean;
  justifyRight: boolean;
  justifyFull: boolean;
};

const defaultFormatState = (): CmdFormatState => ({
  bold: false,
  italic: false,
  underline: false,
  strikeThrough: false,
  unorderedList: false,
  orderedList: false,
  justifyLeft: true,
  justifyCenter: false,
  justifyRight: false,
  justifyFull: false,
});

const PRESET_TEXT_COLORS = [
  '#1a1a1a',
  '#c0392b',
  '#e67e22',
  '#f39c12',
  '#27ae60',
  '#2980b9',
  '#8e44ad',
  '#ffffff',
];

const PRESET_HILITE_COLORS = ['#fff59d', '#a5d6a7', '#ffccbc', '#90caf9', '#e1bee7', '#eeeeee'];

const DOC_FONT_OPTIONS = [
  { label: 'Системный', value: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif' },
  { label: 'Serif', value: 'Georgia, "Times New Roman", Times, serif' },
  { label: 'Sans', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Моно', value: '"Courier New", Courier, monospace' },
  { label: 'Segoe UI', value: '"Segoe UI", Roboto, sans-serif' },
] as const;

async function fetchYandexSpellRu(fullText: string): Promise<YandexSpellItem[]> {
  const t = fullText.replace(/\r\n/g, '\n').trim();
  if (!t) return [];
  const chunks: string[] = [];
  for (let i = 0; i < t.length; i += SPELL_CHUNK) {
    chunks.push(t.slice(i, i + SPELL_CHUNK));
  }
  const all: YandexSpellItem[] = [];
  let offset = 0;
  for (const chunk of chunks) {
    const res = await fetch('https://speller.yandex.net/services/spellservice.json/checkText', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: `text=${encodeURIComponent(chunk)}&lang=ru`,
    });
    if (!res.ok) throw new Error(`speller ${res.status}`);
    const part = (await res.json()) as YandexSpellItem[];
    for (const it of part) {
      all.push({ ...it, pos: it.pos + offset });
    }
    offset += chunk.length;
  }
  return all;
}

function buildWordEditorPageHtml(initialBodyInner: string, isDark: boolean): string {
  const bg = isDark ? '#1c1c1e' : '#e8e8ed';
  const page = isDark ? '#2c2c2e' : '#ffffff';
  const text = isDark ? '#f2f2f7' : '#1a1a1a';
  const initial = JSON.stringify(initialBodyInner);
  return `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>
<meta http-equiv="content-language" content="ru"/>
<style>
  html,body{margin:0;padding:0;height:100%;background:${bg};-webkit-tap-highlight-color:transparent;}
  #wrap{min-height:100%;box-sizing:border-box;padding:10px 8px 32px;}
  #page{background:${page};color:${text};min-height:calc(100vh - 20px);box-sizing:border-box;
  padding:24px 20px 40px;border-radius:2px;font-family:"Segoe UI",Roboto,system-ui,sans-serif;font-size:17px;line-height:1.55;
  outline:none;box-shadow:0 0.5px 2px rgba(0,0,0,.12);}
  #page:focus{outline:none;}
  ::spelling-error{text-decoration:underline wavy #e53935;text-decoration-skip-ink:none;-webkit-text-decoration-line:underline;-webkit-text-decoration-style:wavy;}
  ::grammar-error{text-decoration:underline wavy #fb8c00;text-decoration-skip-ink:none;}
  #page .journal-table-wrap{margin:14px 0;width:100%;position:relative;box-sizing:border-box;}
  #page .journal-table-wrap table{border-collapse:collapse;width:100%;margin:0;font-size:15px;}
  #page .journal-table-wrap th,#page .journal-table-wrap td{border:1px solid ${isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.12)'};padding:8px 6px;vertical-align:top;}
  #page .journal-table-wrap th{background:${isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)'};font-weight:600;}
  #page .journal-table-wrap .tc{
    position:absolute;z-index:10;-webkit-user-select:none;user-select:none;
    background:${page};border:1px solid ${isDark ? 'rgba(255,255,255,0.28)' : 'rgba(0,0,0,0.14)'};
    border-radius:10px;box-shadow:0 2px 8px rgba(0,0,0,.14);
    color:${text};font-weight:700;
  }
  #page .journal-table-wrap .tc-move{left:4px;top:4px;display:flex;flex-direction:column;overflow:hidden;}
  #page .journal-table-wrap .tc-move span{padding:8px 12px;line-height:1;font-size:14px;}
  #page .journal-table-wrap .tc-move span:active{opacity:0.65;}
  #page .journal-table-wrap .tc-del{right:4px;top:4px;}
  #page .journal-table-wrap .tc-del span{display:block;padding:6px 12px;font-size:22px;line-height:1;font-weight:400;}
  #page .journal-table-wrap .tc-del span:active{opacity:0.65;}
  #page .journal-table-wrap .tc-bar{
    display:none;flex-wrap:wrap;gap:8px;justify-content:center;align-items:center;
    margin-top:10px;padding:10px;box-sizing:border-box;
    background:${isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.05)'};
    border-radius:12px;border:1px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.08)'};
  }
  #page .journal-table-wrap.tc-active .tc-bar{display:flex;}
  #page .journal-table-wrap .tc-bar .tc-ico{
    display:flex;align-items:center;justify-content:center;
    width:46px;height:46px;padding:0;border-radius:12px;
    background:${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.07)'};
    color:${text};
  }
  #page .journal-table-wrap .tc-bar .tc-ico svg{display:block;}
  #page .journal-table-wrap .tc-bar .tc-ico:active{opacity:0.65;}
  #page .journal-table-wrap:not(.tc-active) .tc{display:none;}
</style></head><body><div id="wrap"><div id="page" contenteditable="true" spellcheck="true" lang="ru"></div></div>
<script>
(function(){
  var el = document.getElementById('page');
  var initial = ${initial};
  el.innerHTML = initial;
  window.__editorTheme = {
    border: ${JSON.stringify(isDark ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.12)')},
    headerBg: ${JSON.stringify(isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.04)')}
  };
  try { document.execCommand('styleWithCSS', false, true); } catch(e) {}
  function selectionInsideEditor(){
    var a = document.activeElement;
    return a === el || (a && el.contains(a));
  }
  function postCmdState(){
    try {
      post({
        type: 'cmdState',
        bold: !!document.queryCommandState('bold'),
        italic: !!document.queryCommandState('italic'),
        underline: !!document.queryCommandState('underline'),
        strikeThrough: !!document.queryCommandState('strikeThrough'),
        unorderedList: !!document.queryCommandState('insertUnorderedList'),
        orderedList: !!document.queryCommandState('insertOrderedList'),
        justifyLeft: !!document.queryCommandState('justifyLeft'),
        justifyCenter: !!document.queryCommandState('justifyCenter'),
        justifyRight: !!document.queryCommandState('justifyRight'),
        justifyFull: !!document.queryCommandState('justifyFull')
      });
    } catch(e2) {
      post({ type:'cmdState', bold:false, italic:false, underline:false, strikeThrough:false, unorderedList:false, orderedList:false, justifyLeft:false, justifyCenter:false, justifyRight:false, justifyFull:false });
    }
  }
  document.addEventListener('selectionchange', function(){
    if (selectionInsideEditor()) postCmdState();
  });
  el.addEventListener('keyup', postCmdState);
  el.addEventListener('mouseup', postCmdState);
  el.addEventListener('touchend', postCmdState, {passive:true});
  el.addEventListener('focus', postCmdState);
  el.addEventListener('blur', postCmdState);
  window.__postCmdState = postCmdState;
  var longPressTimer = null;
  var longPressTable = null;
  function post(obj){
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(obj));
  }
  function touchDirty(){
    post({ type:'dirty', words: quickWordCount() });
    postCmdState();
  }
  function findTable(node){
    while (node && node !== el) {
      if (node.tagName === 'TABLE') return node;
      node = node.parentElement;
    }
    return null;
  }
  function clearLongPress(){
    if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
    longPressTable = null;
  }
  function buildChrome(wrap){
    var table = wrap.querySelector('table');
    if (!table || wrap.querySelector('.tc-move')) return;
    var mv = document.createElement('div');
    mv.className = 'tc tc-move';
    mv.setAttribute('contenteditable','false');
    mv.innerHTML = '<span data-act="mv-up">&#9650;</span><span data-act="mv-dn">&#9660;</span>';
    var del = document.createElement('div');
    del.className = 'tc tc-del';
    del.setAttribute('contenteditable','false');
    del.innerHTML = '<span data-act="del">×</span>';
    var bar = document.createElement('div');
    bar.className = 'tc-bar';
    bar.setAttribute('contenteditable','false');
    var sRowP = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 8h18" opacity=".4"/><path d="M3 12h18"/><path d="M3 16h18" opacity=".4"/><path d="M12 8v8"/><path d="M8 12h8"/></svg>';
    var sRowM = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 8h18" opacity=".4"/><path d="M3 12h18"/><path d="M3 16h18" opacity=".4"/><path d="M8 12h8"/></svg>';
    var sColP = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 4v16" opacity=".4"/><path d="M12 4v16"/><path d="M15 4v16" opacity=".4"/><path d="M8 12h8"/><path d="M12 8v8"/></svg>';
    var sColM = '<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 4v16" opacity=".4"/><path d="M12 4v16"/><path d="M15 4v16" opacity=".4"/><path d="M8 12h8"/></svg>';
    bar.innerHTML = '<span data-act="r+" class="tc-ico" title="Добавить строку">'+sRowP+'</span><span data-act="r-" class="tc-ico" title="Удалить строку">'+sRowM+'</span><span data-act="c+" class="tc-ico" title="Добавить столбец">'+sColP+'</span><span data-act="c-" class="tc-ico" title="Удалить столбец">'+sColM+'</span>';
    wrap.insertBefore(mv, table);
    wrap.insertBefore(del, table);
    wrap.appendChild(bar);
  }
  function ensureWrap(table){
    var w = table.closest && table.closest('.journal-table-wrap');
    if (w) { if (!w.querySelector('.tc-move')) buildChrome(w); return w; }
    var p = table.parentNode;
    var wrap = document.createElement('div');
    wrap.className = 'journal-table-wrap';
    p.insertBefore(wrap, table);
    wrap.appendChild(table);
    buildChrome(wrap);
    return wrap;
  }
  function normalizeTables(){
    var list = el.querySelectorAll('table');
    for (var i = 0; i < list.length; i++) {
      ensureWrap(list[i]);
    }
  }
  function tableMoveUp(wrap){
    var prev = wrap.previousElementSibling;
    if (prev && el.contains(prev)) wrap.parentNode.insertBefore(wrap, prev);
  }
  function tableMoveDown(wrap){
    var next = wrap.nextElementSibling;
    if (next && el.contains(next)) wrap.parentNode.insertBefore(next, wrap);
  }
  function tableAddRow(wrap){
    var tbl = wrap.querySelector('table');
    if (!tbl.rows.length) return;
    var tmpl = tbl.rows[tbl.rows.length - 1];
    var n = tmpl.cells.length;
    var tr = tbl.insertRow(-1);
    for (var j = 0; j < n; j++) {
      var cell = tr.insertCell(-1);
      var ref = tmpl.cells[j];
      if (ref && ref.getAttribute('style')) cell.setAttribute('style', ref.getAttribute('style'));
      cell.innerHTML = '&#8203;';
    }
  }
  function tableRemoveRow(wrap){
    var tbl = wrap.querySelector('table');
    if (tbl.rows.length <= 1) return;
    tbl.deleteRow(-1);
  }
  function tableAddCol(wrap){
    var tbl = wrap.querySelector('table');
    for (var i = 0; i < tbl.rows.length; i++) {
      var r = tbl.rows[i];
      var ref = r.cells.length ? r.cells[r.cells.length - 1] : null;
      var cell = r.insertCell(-1);
      if (ref && ref.getAttribute('style')) cell.setAttribute('style', ref.getAttribute('style'));
      cell.innerHTML = '&#8203;';
    }
  }
  function tableRemoveCol(wrap){
    var tbl = wrap.querySelector('table');
    var n = tbl.rows[0] ? tbl.rows[0].cells.length : 0;
    if (n <= 1) return;
    for (var i = 0; i < tbl.rows.length; i++) {
      tbl.rows[i].deleteCell(-1);
    }
  }
  function activateTableChrome(tbl){
    var wrap = ensureWrap(tbl);
    var all = el.querySelectorAll('.journal-table-wrap.tc-active');
    for (var i = 0; i < all.length; i++) all[i].classList.remove('tc-active');
    wrap.classList.add('tc-active');
  }
  el.addEventListener('click', function(e){
    var btn = e.target.closest('[data-act]');
    if (btn) {
      var wrap = btn.closest('.journal-table-wrap');
      if (wrap && el.contains(wrap)) {
        e.preventDefault();
        e.stopPropagation();
        var act = btn.getAttribute('data-act');
        if (act === 'del') { wrap.remove(); touchDirty(); return; }
        if (act === 'mv-up') { tableMoveUp(wrap); touchDirty(); return; }
        if (act === 'mv-dn') { tableMoveDown(wrap); touchDirty(); return; }
        if (act === 'r+') { tableAddRow(wrap); touchDirty(); return; }
        if (act === 'r-') { tableRemoveRow(wrap); touchDirty(); return; }
        if (act === 'c+') { tableAddCol(wrap); touchDirty(); return; }
        if (act === 'c-') { tableRemoveCol(wrap); touchDirty(); return; }
      }
    }
    if (!e.target.closest('.journal-table-wrap')) {
      var actv = el.querySelectorAll('.journal-table-wrap.tc-active');
      for (var k = 0; k < actv.length; k++) actv[k].classList.remove('tc-active');
    }
  }, true);
  el.addEventListener('touchstart', function(e){
    clearLongPress();
    var tbl = findTable(e.target);
    if (!tbl) return;
    longPressTable = tbl;
    longPressTimer = setTimeout(function(){
      longPressTimer = null;
      if (longPressTable) activateTableChrome(longPressTable);
      longPressTable = null;
    }, 520);
  }, {passive:true});
  el.addEventListener('touchmove', function(){ clearLongPress(); }, {passive:true});
  el.addEventListener('touchend', function(){ clearLongPress(); }, {passive:true});
  el.addEventListener('touchcancel', function(){ clearLongPress(); }, {passive:true});
  el.addEventListener('contextmenu', function(e){
    var tbl = findTable(e.target);
    if (!tbl) return;
    e.preventDefault();
    activateTableChrome(tbl);
  });
  function plainText(){
    var nl = String.fromCharCode(10);
    return (el.innerText || '').replace(/\\u00a0/g, ' ').replace(/\\r\\n|\\r/g, nl);
  }
  function quickWordCount(){
    var t = plainText().trim();
    if (!t) return 0;
    return t.split(/[\\s\\u200b\\u00a0]+/).filter(function(w){ return w.length > 0; }).length;
  }
  function countParagraphs(t){
    var n = el.querySelectorAll('p').length;
    if (n > 0) return n;
    if (!t.trim()) return 0;
    var nl = String.fromCharCode(10);
    var lines = t.split(nl).filter(function(x){ return x.trim().length > 0; });
    return lines.length || 1;
  }
  function computeDocStats(){
    var t = plainText();
    var nl = String.fromCharCode(10);
    var cw = t.length;
    var cns = t.replace(/\\s/g, '').length;
    var words = quickWordCount();
    var paragraphs = countParagraphs(t);
    var lines = t.length === 0 ? 0 : t.split(nl).length;
    var tables = el.querySelectorAll('table').length;
    var approxPages = cns === 0 ? 0 : Math.max(1, Math.round(cns / 1800));
    return { words:words, charsWithSpaces:cw, charsNoSpaces:cns, paragraphs:paragraphs, lines:lines, tables:tables, approxPages:approxPages };
  }
  el.addEventListener('input', function(){
    post({ type:'dirty', words: quickWordCount() });
    postCmdState();
  });
  window.requestDocStats = function(){
    var s = computeDocStats();
    s.type = 'docStats';
    post(s);
  };
  setTimeout(function(){ try { normalizeTables(); el.focus(); post({ type:'dirty', words: quickWordCount() }); postCmdState(); } catch(e){} }, 80);
  window.execCmd = function(cmd, val){
    try {
      if (cmd === 'foreColor' || cmd === 'hiliteColor' || cmd === 'backColor') {
        try { document.execCommand('styleWithCSS', false, true); } catch(e3) {}
      }
      document.execCommand(cmd, false, val !== undefined && val !== null ? val : null);
    } catch(e) {}
    postCmdState();
  };
  window.execHilite = function(hex){
    try {
      try { document.execCommand('styleWithCSS', false, true); } catch(e4) {}
      if (!document.execCommand('hiliteColor', false, hex)) {
        document.execCommand('backColor', false, hex);
      }
    } catch(e) {}
    postCmdState();
  };
  window.insertTable = function(rows, cols){
    var th = window.__editorTheme || {};
    rows = Math.max(1, Math.min(20, parseInt(rows, 10) || 3));
    cols = Math.max(1, Math.min(12, parseInt(cols, 10) || 3));
    var brd = th.border || 'rgba(0,0,0,0.12)';
    var hg = th.headerBg || 'rgba(0,0,0,0.04)';
    var wrap = document.createElement('div');
    wrap.className = 'journal-table-wrap';
    var tbl = document.createElement('table');
    tbl.setAttribute('style', 'border-collapse:collapse;width:100%;font-size:15px');
    for (var r = 0; r < rows; r++) {
      var tr = tbl.insertRow(-1);
      for (var c = 0; c < cols; c++) {
        var isHead = r === 0;
        var cell = document.createElement(isHead ? 'th' : 'td');
        var st = 'border:1px solid ' + brd + ';padding:8px 6px;vertical-align:top;';
        if (isHead) st += 'background:' + hg + ';font-weight:600;';
        cell.setAttribute('style', st);
        cell.innerHTML = '&#8203;';
        tr.appendChild(cell);
      }
    }
    wrap.appendChild(tbl);
    buildChrome(wrap);
    try { document.execCommand('insertHTML', false, wrap.outerHTML); } catch(err) {}
    normalizeTables();
    var all = el.querySelectorAll('.journal-table-wrap');
    if (all.length) {
      var prevA = el.querySelectorAll('.journal-table-wrap.tc-active');
      for (var i = 0; i < prevA.length; i++) prevA[i].classList.remove('tc-active');
      all[all.length - 1].classList.add('tc-active');
    }
    touchDirty();
  };
  window.getEditorHtml = function(){ return el.innerHTML; };
})();
</script></body></html>`;
}

export function WordDocumentEditorScreen({ navigation, route }: Props) {
  const { uri: routeUri, fileName: routeFileName } = route.params;
  const { colors, isDark, modalBackdrop, tokens, softUi } = useTheme();
  const [docUri, setDocUri] = useState(routeUri);
  const [docTitle, setDocTitle] = useState(routeFileName);
  const insets = useSafeAreaInsets();
  const webRef = useRef<WebView>(null);
  const afterSaveRef = useRef<(() => void) | null>(null);
  const skipNextUriLoadRef = useRef(false);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'unsupported' | 'error'>('loading');
  const [unsupportedKind, setUnsupportedKind] = useState<'docx' | 'binary' | 'read-error'>('docx');
  const [editorHtml, setEditorHtml] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [docMenuOpen, setDocMenuOpen] = useState(false);
  const [statsModalOpen, setStatsModalOpen] = useState(false);
  const [docStats, setDocStats] = useState<DocStatsPayload | null>(null);
  const [liveWordCount, setLiveWordCount] = useState<number | null>(null);
  const [spellModalOpen, setSpellModalOpen] = useState(false);
  const [spellLoading, setSpellLoading] = useState(false);
  const [spellItems, setSpellItems] = useState<YandexSpellItem[] | null>(null);
  const [spellError, setSpellError] = useState<string | null>(null);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [extrasMenuOpen, setExtrasMenuOpen] = useState(false);
  const [formatSheetOpen, setFormatSheetOpen] = useState(false);
  const [formatState, setFormatState] = useState<CmdFormatState>(defaultFormatState);
  const [tableSheetOpen, setTableSheetOpen] = useState(false);
  const [tableHover, setTableHover] = useState({ r: -1, c: -1 });

  const headerCardStyle = useMemo(() => cardBase(colors, isDark, tokens, softUi), [colors, isDark, tokens, softUi]);
  const chipStyle = useMemo(() => raisedRow(colors, isDark, tokens, softUi), [colors, isDark, tokens, softUi]);

  useEffect(() => {
    setDocUri(routeUri);
    setDocTitle(routeFileName);
  }, [routeUri, routeFileName]);

  const openExternally = useCallback(async () => {
    const lower = docTitle.toLowerCase();
    const mime = lower.endsWith('.docx')
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'application/msword';
    try {
      if (Platform.OS === 'android') {
        const content = await FileSystem.getContentUriAsync(docUri);
        await startActivityAsync('android.intent.action.VIEW', {
          data: content,
          type: mime,
          flags: 1,
        });
      } else {
        const can = await Sharing.isAvailableAsync();
        if (!can) {
          Alert.alert('Недоступно', 'Обмен файлами на этом устройстве недоступен.');
          return;
        }
        await Sharing.shareAsync(docUri, {
          mimeType: mime,
          dialogTitle: docTitle,
          UTI: 'org.openxmlformats.wordprocessingml.document',
        });
      }
    } catch {
      Alert.alert('Не удалось открыть', 'Выберите приложение вручную или проверьте доступ к файлу.');
    }
  }, [docUri, docTitle]);

  const shareFile = useCallback(async () => {
    try {
      const can = await Sharing.isAvailableAsync();
      if (!can) {
        Alert.alert('Недоступно', 'Поделиться файлом на этом устройстве нельзя.');
        return;
      }
      await Sharing.shareAsync(docUri, {
        mimeType: 'application/msword',
        dialogTitle: docTitle,
      });
    } catch {
      Alert.alert('Ошибка', 'Не удалось открыть меню «Поделиться».');
    }
  }, [docUri, docTitle]);

  useEffect(() => {
    if (skipNextUriLoadRef.current) {
      skipNextUriLoadRef.current = false;
      return;
    }
    let cancelled = false;
    (async () => {
      setPhase('loading');
      setEditorHtml(null);
      try {
        const probe = await probeJournalWordFile(docUri);
        if (cancelled) return;
        if (probe === 'docx') {
          setUnsupportedKind('docx');
          setPhase('unsupported');
          return;
        }
        if (probe === 'binary-doc' || probe === 'read-error') {
          setUnsupportedKind(probe === 'read-error' ? 'read-error' : 'binary');
          setPhase('unsupported');
          return;
        }
        const raw = await FileSystem.readAsStringAsync(docUri, { encoding: 'utf8' });
        if (cancelled) return;
        const inner = extractBodyInnerFromJournalWordHtml(raw);
        setEditorHtml(buildWordEditorPageHtml(inner, isDark));
        setDirty(false);
        setPhase('ready');
      } catch {
        if (!cancelled) {
          setUnsupportedKind('read-error');
          setPhase('unsupported');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [docUri, isDark]);

  const persistBodyHtml = useCallback(
    async (bodyInner: string) => {
      const wrapped = wrapBodyAsJournalWordFile(bodyInner);
      await FileSystem.writeAsStringAsync(docUri, wrapped, { encoding: 'utf8' });
      setDirty(false);
      const done = afterSaveRef.current;
      afterSaveRef.current = null;
      done?.();
    },
    [docUri]
  );

  const sanitizeDocFileName = useCallback((raw: string): string => {
    const t = raw.trim().replace(/[/\\?%*:|"<>]/g, '_').replace(/\s+/g, ' ');
    if (!t) return 'document.doc';
    const lower = t.toLowerCase();
    return lower.endsWith('.doc') ? t : `${t}.doc`;
  }, []);

  const confirmRenameDocument = useCallback(async () => {
    const name = sanitizeDocFileName(renameDraft);
    if (!name) return;
    const slash = docUri.lastIndexOf('/');
    if (slash < 0) {
      Alert.alert('Ошибка', 'Некорректный путь к файлу.');
      return;
    }
    const dir = docUri.slice(0, slash);
    const newUri = `${dir}/${name}`;
    if (newUri === docUri) {
      setRenameOpen(false);
      return;
    }
    try {
      const info = await FileSystem.getInfoAsync(newUri);
      if (info.exists) {
        Alert.alert('Уже существует', 'Файл с таким именем есть в этой папке.');
        return;
      }
      await FileSystem.moveAsync({ from: docUri, to: newUri });
      skipNextUriLoadRef.current = true;
      setDocUri(newUri);
      setDocTitle(name);
      navigation.setParams({ uri: newUri, fileName: name });
      setRenameOpen(false);
      setDirty(true);
    } catch {
      Alert.alert('Ошибка', 'Не удалось переименовать файл.');
    }
  }, [renameDraft, docUri, sanitizeDocFileName, navigation]);

  const saveFromWeb = useCallback(() => {
    webRef.current?.injectJavaScript(`
      (function(){
        var h = window.getEditorHtml && window.getEditorHtml();
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'savePayload', html: h || '' }));
      })();
      true;
    `);
  }, []);

  const requestDocStats = useCallback(() => {
    webRef.current?.injectJavaScript(
      'try { window.requestDocStats && window.requestDocStats(); } catch(e){} true;'
    );
  }, []);

  const requestPlainTextForSpell = useCallback(() => {
    setSpellLoading(true);
    setSpellError(null);
    setSpellItems(null);
    webRef.current?.injectJavaScript(`
      (function(){
        var el = document.getElementById('page');
        var t = (el && el.innerText) ? el.innerText : '';
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'spellPlain', text: t.slice(0, 50000) }));
      })();
      true;
    `);
  }, []);

  const runSpellCheckFromPlain = useCallback(async (text: string) => {
    try {
      const items = await fetchYandexSpellRu(text);
      setSpellItems(items);
      if (items.length === 0) setSpellError(null);
    } catch {
      setSpellError('Не удалось проверить текст. Нужен интернет и доступ к сервису Яндекса.');
      setSpellItems([]);
    } finally {
      setSpellLoading(false);
    }
  }, []);

  const onMessage = useCallback(
    (e: { nativeEvent: { data: string } }) => {
      try {
        const msg = JSON.parse(e.nativeEvent.data) as {
          type?: string;
          html?: string;
          words?: number;
        } & Partial<DocStatsPayload>;
        if (msg.type === 'dirty') {
          setDirty(true);
          if (typeof msg.words === 'number') setLiveWordCount(msg.words);
        }
        if (msg.type === 'cmdState') {
          const m = msg as CmdFormatState & { type?: string };
          setFormatState({
            bold: !!m.bold,
            italic: !!m.italic,
            underline: !!m.underline,
            strikeThrough: !!m.strikeThrough,
            unorderedList: !!m.unorderedList,
            orderedList: !!m.orderedList,
            justifyLeft: !!m.justifyLeft,
            justifyCenter: !!m.justifyCenter,
            justifyRight: !!m.justifyRight,
            justifyFull: !!m.justifyFull,
          });
        }
        if (msg.type === 'docStats') {
          setDocStats({
            words: msg.words ?? 0,
            charsWithSpaces: msg.charsWithSpaces ?? 0,
            charsNoSpaces: msg.charsNoSpaces ?? 0,
            paragraphs: msg.paragraphs ?? 0,
            lines: msg.lines ?? 0,
            tables: msg.tables ?? 0,
            approxPages: msg.approxPages ?? 0,
          });
        }
        if (msg.type === 'spellPlain' && typeof (msg as { text?: string }).text === 'string') {
          void runSpellCheckFromPlain((msg as { text: string }).text);
        }
        if (msg.type === 'savePayload' && typeof msg.html === 'string') {
          void (async () => {
            setSaving(true);
            try {
              await persistBodyHtml(msg.html!);
            } catch {
              afterSaveRef.current = null;
              Alert.alert('Ошибка', 'Не удалось сохранить документ.');
            } finally {
              setSaving(false);
            }
          })();
        }
      } catch {
        // ignore
      }
    },
    [persistBodyHtml, runSpellCheckFromPlain]
  );

  useEffect(() => {
    const sub = navigation.addListener('beforeRemove', (e) => {
      if (!dirty) return;
      e.preventDefault();
      Alert.alert('Несохранённые изменения', 'Сохранить документ перед выходом?', [
        { text: 'Не сохранять', style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
        {
          text: 'Сохранить',
          onPress: () => {
            void new Promise<void>((resolve) => {
              afterSaveRef.current = () => resolve();
              saveFromWeb();
            }).then(() => navigation.dispatch(e.data.action));
          },
        },
        { text: 'Отмена', style: 'cancel' },
      ]);
    });
    return sub;
  }, [navigation, dirty, saveFromWeb]);

  const exec = useCallback((cmd: string, val?: string) => {
    const v = val != null ? JSON.stringify(val) : 'null';
    webRef.current?.injectJavaScript(`try { window.execCmd(${JSON.stringify(cmd)}, ${v}); } catch(e){} true;`);
  }, []);

  const execHilite = useCallback((hex: string) => {
    webRef.current?.injectJavaScript(
      `try { window.execHilite && window.execHilite(${JSON.stringify(hex)}); } catch(e){} true;`
    );
  }, []);

  const insertTable = useCallback((rows: number, cols: number) => {
    webRef.current?.injectJavaScript(
      `try { window.insertTable && window.insertTable(${rows},${cols}); } catch(e){} true;`
    );
  }, []);

  const refreshCmdState = useCallback(() => {
    webRef.current?.injectJavaScript('try { window.__postCmdState && window.__postCmdState(); } catch(e){} true;');
  }, []);

  const ribActiveStyle = (active: boolean) =>
    active
      ? { backgroundColor: `${colors.blue}30`, borderColor: colors.blue, borderWidth: 2 }
      : { backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth };

  const ribbonIcon = (
    icon: keyof typeof Ionicons.glyphMap,
    cmd: string,
    val?: string,
    active?: boolean,
    a11y?: string
  ) => (
    <Pressable
      key={cmd + (val ?? '') + String(active)}
      onPress={() => exec(cmd, val)}
      style={[styles.ribBtn, ribActiveStyle(!!active)]}
      hitSlop={6}
      accessibilityLabel={a11y}
      accessibilityState={{ selected: !!active }}
    >
      <Ionicons name={icon} size={22} color={active ? colors.blue : colors.text} />
    </Pressable>
  );

  const ribbonLabel = (
    label: string,
    cmd: string,
    val?: string,
    textStyle?: object,
    active?: boolean,
    a11y?: string
  ) => (
    <Pressable
      key={cmd + (val ?? '') + label + String(active)}
      onPress={() => exec(cmd, val)}
      style={[styles.ribBtn, ribActiveStyle(!!active)]}
      hitSlop={6}
      accessibilityLabel={a11y}
      accessibilityState={{ selected: !!active }}
    >
      <Text
        style={[
          { fontSize: 16, fontWeight: '800', color: active ? colors.blue : colors.text },
          textStyle,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );

  if (phase === 'loading') {
    return (
      <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
        <View style={[styles.toolbar, { borderBottomColor: colors.border }]}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.toolBtn}>
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {routeFileName}
          </Text>
          <View style={{ width: 42 }} />
        </View>
        <View style={styles.centerFill}>
          <ActivityIndicator color={colors.blue} />
          <Text style={{ color: colors.muted, marginTop: 12 }}>Загрузка…</Text>
        </View>
      </View>
    );
  }

  if (phase === 'unsupported' || phase === 'error') {
    const msg =
      unsupportedKind === 'docx'
        ? 'Файлы .docx (Word) — бинарный формат. Встроенный редактор работает с документами .doc в виде HTML, созданными в приложении. Откройте файл во внешнем редакторе.'
        : unsupportedKind === 'binary'
          ? 'Этот .doc в бинарном формате Word. Редактирование в приложении доступно для HTML-документов .doc. Откройте файл снаружи или создайте новый документ здесь.'
          : 'Не удалось прочитать файл.';
    return (
      <View style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }]}>
        <View style={[styles.toolbar, { borderBottomColor: colors.border }]}>
          <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.toolBtn}>
            <Ionicons name="chevron-back" size={26} color={colors.text} />
          </Pressable>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {routeFileName}
          </Text>
          <Pressable onPress={() => void openExternally()} hitSlop={12} style={styles.toolBtn}>
            <Ionicons name="open-outline" size={22} color={colors.blue} />
          </Pressable>
        </View>
        <View style={[styles.unsupWrap, { paddingBottom: insets.bottom + 24 }]}>
          <Ionicons name="document-text-outline" size={56} color={colors.muted} style={{ alignSelf: 'center' }} />
          <Text style={[styles.unsupText, { color: colors.text }]}>{msg}</Text>
          <Pressable
            onPress={() => void openExternally()}
            style={[styles.ctaWide, { backgroundColor: colors.blue }]}
          >
            <Text style={styles.ctaText}>Открыть во внешнем приложении</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const alignLeftActive =
    formatState.justifyLeft ||
    (!formatState.justifyCenter && !formatState.justifyRight && !formatState.justifyFull);

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.bg, paddingTop: insets.top }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={insets.top}
    >
      <View style={[styles.toolbar, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => navigation.goBack()} hitSlop={12} style={styles.toolBtn} accessibilityLabel="Назад">
          <Ionicons name="chevron-back" size={26} color={colors.text} />
        </Pressable>
        <Pressable
          style={[styles.title, { minWidth: 0 }]}
          delayLongPress={480}
          onLongPress={() => {
            setRenameDraft(docTitle.replace(/\.doc$/i, ''));
            setRenameOpen(true);
          }}
          accessibilityLabel="Название документа"
          accessibilityHint="Удерживайте, чтобы переименовать"
        >
          <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }} numberOfLines={1}>
            {docTitle}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => {
            if (saving) return;
            saveFromWeb();
          }}
          hitSlop={12}
          style={styles.toolBtn}
          accessibilityLabel="Сохранить"
        >
          {saving ? (
            <ActivityIndicator color={colors.blue} size="small" />
          ) : (
            <Ionicons name="checkmark-circle" size={28} color={colors.blue} />
          )}
        </Pressable>
        <Pressable
          onPress={() => setDocMenuOpen(true)}
          hitSlop={12}
          style={styles.toolBtn}
          accessibilityLabel="Меню документа"
        >
          <Ionicons name="ellipsis-horizontal" size={24} color={colors.text} />
        </Pressable>
      </View>

      {editorHtml ? (
        <WebView
          ref={webRef}
          source={{ html: editorHtml, baseUrl: 'https://localhost/' }}
          style={styles.web}
          originWhitelist={['*']}
          hideKeyboardAccessoryView
          onMessage={onMessage}
          onLoadEnd={refreshCmdState}
          keyboardDisplayRequiresUserAction={false}
        />
      ) : null}

      <View
        style={[
          styles.bottomRibbonWrap,
          {
            borderTopColor: colors.border,
            backgroundColor: colors.surfaceElevated,
            paddingBottom: Math.max(insets.bottom, 10),
          },
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.ribbon}
        >
          {ribbonIcon('arrow-undo', 'undo')}
          {ribbonIcon('arrow-redo', 'redo')}
          <View style={[styles.ribSep, { backgroundColor: colors.border }]} />
          {ribbonIcon('brush-outline', 'removeFormat', undefined, false, 'Сбросить формат')}
          <View style={[styles.ribSep, { backgroundColor: colors.border }]} />
          {ribbonLabel('B', 'bold', undefined, { fontWeight: '900' }, formatState.bold, 'Жирный')}
          {ribbonLabel('I', 'italic', undefined, { fontStyle: 'italic', fontWeight: '700' }, formatState.italic, 'Курсив')}
          {ribbonLabel(
            'U',
            'underline',
            undefined,
            { textDecorationLine: 'underline' },
            formatState.underline,
            'Подчёркнутый'
          )}
          <View style={[styles.ribSep, { backgroundColor: colors.border }]} />
          <Pressable
            onPress={() => setFormatSheetOpen(true)}
            style={[styles.ribBtn, ribActiveStyle(false)]}
            hitSlop={6}
            accessibilityLabel="Оформление текста: цвета, шрифт"
          >
            <Ionicons name="color-palette-outline" size={22} color={colors.text} />
          </Pressable>
          <View style={[styles.ribSep, { backgroundColor: colors.border }]} />
          {ribbonIcon(
            'list-outline',
            'insertUnorderedList',
            undefined,
            formatState.unorderedList,
            'Маркированный список'
          )}
          {ribbonIcon('list', 'insertOrderedList', undefined, formatState.orderedList, 'Нумерованный список')}
          <View style={[styles.ribSep, { backgroundColor: colors.border }]} />
          {ribbonLabel('L', 'justifyLeft', undefined, undefined, alignLeftActive, 'По левому краю')}
          {ribbonLabel('C', 'justifyCenter', undefined, undefined, formatState.justifyCenter, 'По центру')}
          {ribbonLabel('R', 'justifyRight', undefined, undefined, formatState.justifyRight, 'По правому краю')}
          <View style={[styles.ribSep, { backgroundColor: colors.border }]} />
          <Pressable
            onPress={() => {
              setTableHover({ r: -1, c: -1 });
              setTableSheetOpen(true);
            }}
            style={[styles.ribBtn, ribActiveStyle(false)]}
            hitSlop={6}
            accessibilityLabel="Вставить таблицу"
          >
            <Ionicons name="grid-outline" size={22} color={colors.text} />
          </Pressable>
          <View style={[styles.ribSep, { backgroundColor: colors.border }]} />
          <Pressable
            onPress={() => {
              setStatsModalOpen(true);
              requestDocStats();
            }}
            style={[styles.ribBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
            hitSlop={6}
            accessibilityLabel="Статистика документа"
          >
            <Ionicons name="stats-chart-outline" size={22} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => {
              setSpellModalOpen(true);
              requestPlainTextForSpell();
            }}
            style={[styles.ribBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
            hitSlop={6}
            accessibilityLabel="Проверка орфографии"
          >
            <Ionicons name="text-outline" size={22} color={colors.text} />
          </Pressable>
          {liveWordCount != null ? (
            <Text style={[styles.ribbonWordCount, { color: colors.muted }]} numberOfLines={1}>
              {liveWordCount} сл.
            </Text>
          ) : null}
        </ScrollView>
      </View>

      <Modal
        visible={docMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDocMenuOpen(false)}
      >
        <Pressable
          style={[styles.menuBackdrop, { backgroundColor: modalBackdrop }]}
          onPress={() => setDocMenuOpen(false)}
        >
          <Pressable style={[styles.menuSheet, headerCardStyle]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.menuHeader}>
              <Text style={[styles.menuTitle, { color: colors.text }]} numberOfLines={1}>
                Документ
              </Text>
              <Pressable
                hitSlop={12}
                style={styles.menuCornerBtn}
                onPress={() => {
                  setDocMenuOpen(false);
                  setExtrasMenuOpen(true);
                }}
                accessibilityLabel="Дополнительно"
              >
                <Ionicons name="ellipsis-vertical" size={22} color={colors.muted} />
              </Pressable>
            </View>
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border }]}
              onPress={() => {
                setDocMenuOpen(false);
                void shareFile();
              }}
            >
              <Ionicons name="share-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.text }]}>Поделиться</Text>
            </Pressable>
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border }]}
              onPress={() => {
                setDocMenuOpen(false);
                void openExternally();
              }}
            >
              <Ionicons name="open-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.text }]}>Открыть снаружи</Text>
            </Pressable>
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border }]}
              onPress={() => {
                setDocMenuOpen(false);
                setFormatSheetOpen(true);
              }}
            >
              <Ionicons name="color-palette-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.text }]}>Оформление текста</Text>
            </Pressable>
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border }]}
              onPress={() => {
                setDocMenuOpen(false);
                setTableHover({ r: -1, c: -1 });
                setTableSheetOpen(true);
              }}
            >
              <Ionicons name="grid-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.text }]}>Таблица</Text>
            </Pressable>
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border }]}
              onPress={() => {
                setDocMenuOpen(false);
                setStatsModalOpen(true);
                requestDocStats();
              }}
            >
              <Ionicons name="stats-chart-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.text }]}>Статистика</Text>
            </Pressable>
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border }]}
              onPress={() => {
                setDocMenuOpen(false);
                setSpellModalOpen(true);
                requestPlainTextForSpell();
              }}
            >
              <Ionicons name="text-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.text }]}>Орфография (рус.)</Text>
            </Pressable>
            <Pressable style={styles.menuDismissWrap} onPress={() => setDocMenuOpen(false)}>
              <Text style={{ color: colors.muted, fontWeight: '600' }}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={extrasMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setExtrasMenuOpen(false)}
      >
        <Pressable
          style={[styles.menuBackdrop, { backgroundColor: modalBackdrop }]}
          onPress={() => setExtrasMenuOpen(false)}
        >
          <Pressable style={[styles.menuSheet, headerCardStyle]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.menuHeader}>
              <Text style={[styles.menuTitle, { color: colors.text }]} numberOfLines={1}>
                Ещё
              </Text>
              <Pressable
                hitSlop={12}
                style={styles.menuCornerBtn}
                onPress={() => setExtrasMenuOpen(false)}
                accessibilityLabel="Закрыть"
              >
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border }]}
              onPress={() => {
                setExtrasMenuOpen(false);
                void shareFile();
              }}
            >
              <Ionicons name="share-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.text }]}>Поделиться</Text>
            </Pressable>
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border }]}
              onPress={() => {
                setExtrasMenuOpen(false);
                void openExternally();
              }}
            >
              <Ionicons name="open-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.text }]}>Открыть во внешнем приложении</Text>
            </Pressable>
            <Pressable style={styles.menuDismissWrap} onPress={() => setExtrasMenuOpen(false)}>
              <Text style={{ color: colors.muted, fontWeight: '600' }}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={renameOpen} transparent animationType="fade" onRequestClose={() => setRenameOpen(false)}>
        <Pressable
          style={[styles.menuBackdrop, { backgroundColor: modalBackdrop }]}
          onPress={() => setRenameOpen(false)}
        >
          <Pressable style={[styles.menuSheet, headerCardStyle]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.menuHeader}>
              <Text style={[styles.menuTitle, { color: colors.text }]} numberOfLines={2}>
                Переименовать
              </Text>
              <Pressable
                hitSlop={12}
                style={styles.menuCornerBtn}
                onPress={() => setRenameOpen(false)}
                accessibilityLabel="Закрыть"
              >
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={[styles.renameHint, { color: colors.muted }]}>
              Расширение .doc будет добавлено автоматически.
            </Text>
            <TextInput
              value={renameDraft}
              onChangeText={setRenameDraft}
              placeholder="Имя файла"
              placeholderTextColor={colors.muted}
              autoFocus
              selectTextOnFocus
              style={[
                styles.renameInput,
                {
                  color: colors.text,
                  borderColor: colors.border,
                  backgroundColor: isDark ? colors.surfaceMuted : colors.surfaceElevated,
                },
              ]}
            />
            <View style={styles.renameActions}>
              <Pressable
                style={[styles.renameBtn, chipStyle, { flex: 1, alignItems: 'center' }]}
                onPress={() => setRenameOpen(false)}
              >
                <Text style={{ color: colors.text, fontWeight: '700' }}>Отмена</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.renameBtn,
                  chipStyle,
                  {
                    flex: 1,
                    alignItems: 'center',
                    backgroundColor: `${colors.blue}22`,
                    borderColor: colors.blue,
                  },
                ]}
                onPress={() => void confirmRenameDocument()}
              >
                <Text style={{ color: colors.blue, fontWeight: '800' }}>Сохранить имя</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={statsModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setStatsModalOpen(false)}
      >
        <Pressable
          style={[styles.menuBackdrop, { backgroundColor: modalBackdrop }]}
          onPress={() => setStatsModalOpen(false)}
        >
          <Pressable
            style={[styles.menuSheet, headerCardStyle]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.menuHeader}>
              <Text style={[styles.menuTitle, { color: colors.text }]} numberOfLines={2}>
                Статистика
              </Text>
              <Pressable
                hitSlop={12}
                style={styles.menuCornerBtn}
                onPress={() => setStatsModalOpen(false)}
                accessibilityLabel="Закрыть"
              >
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={[styles.statsHint, { color: colors.muted }]}>
              Как в Word: страницы — приблизительно (~1800 знаков без пробелов на страницу).
            </Text>
            {docStats ? (
              <View style={styles.statsTable}>
                <StatRow label="Страниц (оценка)" value={String(docStats.approxPages)} colors={colors} />
                <StatRow label="Слов" value={String(docStats.words)} colors={colors} />
                <StatRow label="Знаков (с пробелами)" value={String(docStats.charsWithSpaces)} colors={colors} />
                <StatRow label="Знаков (без пробелов)" value={String(docStats.charsNoSpaces)} colors={colors} />
                <StatRow label="Абзацев" value={String(docStats.paragraphs)} colors={colors} />
                <StatRow label="Строк" value={String(docStats.lines)} colors={colors} />
                <StatRow label="Таблиц" value={String(docStats.tables)} colors={colors} />
              </View>
            ) : (
              <Text style={{ color: colors.muted, paddingVertical: 12 }}>Загрузка…</Text>
            )}
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border, justifyContent: 'center' }]}
              onPress={() => {
                requestDocStats();
              }}
            >
              <Ionicons name="refresh-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.blue }]}>Обновить</Text>
            </Pressable>
            <Pressable style={styles.menuDismissWrap} onPress={() => setStatsModalOpen(false)}>
              <Text style={{ color: colors.muted, fontWeight: '600' }}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={spellModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setSpellModalOpen(false)}
      >
        <Pressable
          style={[styles.menuBackdrop, { backgroundColor: modalBackdrop }]}
          onPress={() => setSpellModalOpen(false)}
        >
          <Pressable
            style={[styles.menuSheet, styles.spellSheetMax, headerCardStyle]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.menuHeader}>
              <Text style={[styles.menuTitle, { color: colors.text }]} numberOfLines={2}>
                Орфография (русский)
              </Text>
              <Pressable
                hitSlop={12}
                style={styles.menuCornerBtn}
                onPress={() => setSpellModalOpen(false)}
                accessibilityLabel="Закрыть"
              >
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={[styles.statsHint, { color: colors.muted }]}>
              В тексте включена проверка языка «ru» — система может подчёркивать ошибки. Ниже — подсказки Яндекс.Спеллера
              (нужен интернет, до {SPELL_CHUNK} символов на фрагмент).
            </Text>
            {spellLoading ? (
              <ActivityIndicator color={colors.blue} style={{ marginVertical: 20 }} />
            ) : null}
            {spellError ? <Text style={[styles.spellErrText, { color: colors.blue }]}>{spellError}</Text> : null}
            {!spellLoading && spellItems && spellItems.length === 0 && !spellError ? (
              <Text style={{ color: colors.muted, paddingVertical: 12 }}>Ошибок не найдено.</Text>
            ) : null}
            <ScrollView style={styles.spellScroll} keyboardShouldPersistTaps="handled">
              {(spellItems ?? []).map((it, idx) => (
                <View
                  key={`${it.pos}-${it.len}-${idx}`}
                  style={[styles.spellItem, { borderColor: colors.border, backgroundColor: colors.surfaceMuted }]}
                >
                  <Text style={[styles.spellWord, { color: colors.text }]}>{it.word}</Text>
                  {it.s?.length ? (
                    <Text style={[styles.spellSuggest, { color: colors.muted }]}>
                      Варианты: {it.s.join(', ')}
                    </Text>
                  ) : null}
                </View>
              ))}
            </ScrollView>
            <Pressable
              style={[styles.menuRow, { borderColor: colors.border, justifyContent: 'center' }]}
              onPress={() => requestPlainTextForSpell()}
            >
              <Ionicons name="refresh-outline" size={22} color={colors.blue} />
              <Text style={[styles.menuRowText, { color: colors.blue }]}>Проверить снова</Text>
            </Pressable>
            <Pressable style={styles.menuDismissWrap} onPress={() => setSpellModalOpen(false)}>
              <Text style={{ color: colors.muted, fontWeight: '600' }}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={tableSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setTableSheetOpen(false);
          setTableHover({ r: -1, c: -1 });
        }}
      >
        <Pressable
          style={[styles.menuBackdrop, { backgroundColor: modalBackdrop }]}
          onPress={() => {
            setTableSheetOpen(false);
            setTableHover({ r: -1, c: -1 });
          }}
        >
          <Pressable style={[styles.menuSheet, headerCardStyle]} onPress={(e) => e.stopPropagation()}>
            <View style={styles.menuHeader}>
              <Text style={[styles.menuTitle, { color: colors.text }]} numberOfLines={2}>
                Вставить таблицу
              </Text>
              <Pressable
                hitSlop={12}
                style={styles.menuCornerBtn}
                onPress={() => {
                  setTableSheetOpen(false);
                  setTableHover({ r: -1, c: -1 });
                }}
                accessibilityLabel="Закрыть"
              >
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={[styles.statsHint, { color: colors.muted }]}>
              Выберите размер сетки:{' '}
              {tableHover.r >= 0 ? `${tableHover.r + 1} × ${tableHover.c + 1}` : '…'}. Удерживайте таблицу в тексте:
              слева — вверх/вниз, справа — удалить; снизу — строки и столбцы.
            </Text>
            <View style={styles.tablePickGrid}>
              {Array.from({ length: TABLE_PICK_MAX }, (_, ri) => (
                <View key={`tpr-${ri}`} style={styles.tablePickRow}>
                  {Array.from({ length: TABLE_PICK_MAX }, (_, ci) => {
                    const inSel = tableHover.r >= 0 && ri <= tableHover.r && ci <= tableHover.c;
                    return (
                      <Pressable
                        key={`tpc-${ri}-${ci}`}
                        onPressIn={() => setTableHover({ r: ri, c: ci })}
                        onPress={() => {
                          insertTable(ri + 1, ci + 1);
                          setTableSheetOpen(false);
                          setTableHover({ r: -1, c: -1 });
                        }}
                        style={[
                          styles.tablePickCell,
                          { borderColor: colors.border },
                          inSel
                            ? { backgroundColor: `${colors.blue}44` }
                            : { backgroundColor: colors.surfaceMuted },
                        ]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
            <Pressable
              style={styles.menuDismissWrap}
              onPress={() => {
                setTableSheetOpen(false);
                setTableHover({ r: -1, c: -1 });
              }}
            >
              <Text style={{ color: colors.muted, fontWeight: '600' }}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={formatSheetOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFormatSheetOpen(false)}
      >
        <Pressable
          style={[styles.menuBackdrop, { backgroundColor: modalBackdrop }]}
          onPress={() => setFormatSheetOpen(false)}
        >
          <Pressable
            style={[styles.menuSheet, styles.formatSheetMax, headerCardStyle]}
            onPress={(e) => e.stopPropagation()}
          >
            <View style={styles.menuHeader}>
              <Text style={[styles.menuTitle, { color: colors.text }]} numberOfLines={2}>
                Оформление текста
              </Text>
              <Pressable
                hitSlop={12}
                style={styles.menuCornerBtn}
                onPress={() => setFormatSheetOpen(false)}
                accessibilityLabel="Закрыть"
              >
                <Ionicons name="close" size={24} color={colors.muted} />
              </Pressable>
            </View>
            <Text style={[styles.statsHint, { color: colors.muted }]}>
              К выделению или к следующему набору текста. Кнопки снизу дублируют панель.
            </Text>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.formatScroll}
            >
              <Text style={[styles.formatSectionTitle, { color: colors.text }]}>Шрифт</Text>
              {DOC_FONT_OPTIONS.map((opt) => (
                <Pressable
                  key={opt.label}
                  onPress={() => exec('fontName', opt.value)}
                  style={[
                    styles.formatFontRow,
                    { borderColor: colors.border, backgroundColor: colors.surfaceMuted },
                  ]}
                >
                  <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>{opt.label}</Text>
                </Pressable>
              ))}
              <Text style={[styles.formatSectionTitle, { color: colors.text, marginTop: 14 }]}>
                Цвет текста
              </Text>
              <View style={styles.formatColorRow}>
                {PRESET_TEXT_COLORS.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => exec('foreColor', c)}
                    style={[
                      styles.formatColorDot,
                      { backgroundColor: c },
                      c === '#ffffff' ? { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border } : null,
                    ]}
                    accessibilityLabel={`Цвет ${c}`}
                  />
                ))}
              </View>
              <Text style={[styles.formatSectionTitle, { color: colors.text, marginTop: 14 }]}>Маркер</Text>
              <View style={styles.formatColorRow}>
                {PRESET_HILITE_COLORS.map((c) => (
                  <Pressable
                    key={c}
                    onPress={() => execHilite(c)}
                    style={[styles.formatColorDot, { backgroundColor: c }]}
                    accessibilityLabel={`Маркер ${c}`}
                  />
                ))}
              </View>
              <Pressable
                style={[
                  styles.formatFontRow,
                  { borderColor: colors.border, marginTop: 12 },
                  ribActiveStyle(formatState.strikeThrough),
                ]}
                onPress={() => exec('strikeThrough')}
              >
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>Зачёркнутый</Text>
              </Pressable>
              <Pressable
                style={[
                  styles.formatFontRow,
                  { borderColor: colors.border, marginTop: 8 },
                  ribActiveStyle(formatState.justifyFull),
                ]}
                onPress={() => exec('justifyFull')}
              >
                <Text style={{ fontSize: 16, fontWeight: '700', color: colors.text }}>По ширине</Text>
              </Pressable>
            </ScrollView>
            <Pressable style={styles.menuDismissWrap} onPress={() => setFormatSheetOpen(false)}>
              <Text style={{ color: colors.muted, fontWeight: '600' }}>Закрыть</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
}

function StatRow({
  label,
  value,
  colors,
}: {
  label: string;
  value: string;
  colors: { text: string; muted: string; border: string };
}) {
  return (
    <View style={[statRowStyles.row, { borderBottomColor: colors.border }]}>
      <Text style={[statRowStyles.label, { color: colors.muted }]}>{label}</Text>
      <Text style={[statRowStyles.value, { color: colors.text }]}>{value}</Text>
    </View>
  );
}

const statRowStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  label: { flex: 1, fontSize: 14, fontWeight: '600' },
  value: { fontSize: 16, fontWeight: '800' },
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  toolBtn: { padding: 8 },
  title: { flex: 1, minWidth: 0, fontSize: 16, fontWeight: '700' },
  bottomRibbonWrap: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: 8,
  },
  centerFill: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  ribbon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  ribBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  ribSep: { width: 1, height: 26, marginHorizontal: 4 },
  web: { flex: 1, backgroundColor: 'transparent' },
  unsupWrap: { padding: 24, paddingTop: 40 },
  unsupText: { fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: 20 },
  ctaWide: { marginTop: 24, paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  ctaText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  menuBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    padding: 16,
  },
  menuSheet: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  menuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  menuTitle: { fontSize: 17, fontWeight: '800', flex: 1, paddingRight: 8 },
  menuCornerBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  menuRowText: { fontSize: 16, fontWeight: '600' },
  menuDismissWrap: { alignItems: 'center', paddingVertical: 14 },
  ribbonWordCount: { fontSize: 13, fontWeight: '700', marginLeft: 4, minWidth: 56 },
  statsHint: { fontSize: 12, fontWeight: '600', marginBottom: 10, lineHeight: 17 },
  statsTable: { marginBottom: 8 },
  spellSheetMax: { maxHeight: '78%' },
  formatSheetMax: { maxHeight: '88%' },
  formatScroll: { maxHeight: 400, marginBottom: 8 },
  formatSectionTitle: { fontSize: 13, fontWeight: '800', marginBottom: 8 },
  formatFontRow: {
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    marginBottom: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
  formatColorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 4 },
  formatColorDot: { width: 38, height: 38, borderRadius: 12 },
  tablePickGrid: { alignSelf: 'center', marginTop: 8 },
  tablePickRow: { flexDirection: 'row', gap: 4, marginBottom: 4 },
  tablePickCell: { width: 22, height: 22, borderRadius: 4, borderWidth: StyleSheet.hairlineWidth },
  spellScroll: { maxHeight: 280, marginVertical: 8 },
  spellItem: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 8,
  },
  spellWord: { fontSize: 16, fontWeight: '800' },
  spellSuggest: { fontSize: 13, fontWeight: '600', marginTop: 6 },
  spellErrText: { fontSize: 14, fontWeight: '600', marginVertical: 8 },
  renameHint: { fontSize: 12, fontWeight: '600', marginBottom: 8, lineHeight: 17 },
  renameInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    fontWeight: '600',
    marginTop: 4,
  },
  renameActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  renameBtn: { paddingVertical: 12, paddingHorizontal: 12, borderRadius: 12 },
});
