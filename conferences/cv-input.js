(() => {
'use strict';

// Only the caller's explicit request creates a payload. No file names,
// paths or File objects are kept in the profile or sent as identifiers.
const maxBytes = 16 * 1024 * 1024, maxText = 150000, maxXML = 8 * 1024 * 1024;
const utf8 = new TextDecoder('utf-8', {fatal:true});
const tooLarge = 'Choose up to 16 MB of files in total, or paste your publication titles instead.';
const wordHelp = 'Could not read this Word document. Export it as a PDF or paste your résumé text.';

// Read just the main document part. Ignore images, comments, relationships,
// metadata and embedded objects. Never create files or follow links.
async function documentXML(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const u16 = p => view.getUint16(p,true), u32 = p => view.getUint32(p,true);
  const first = Math.max(0, bytes.length - 22 - 65535);
  let end = bytes.length - 22;
  for (; end >= first; end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
  }
  if (end < first || u32(end+4) !== 0) throw Error();
  const count = u16(end+10), directory = u32(end+16);
  if (count > 4096 || count !== u16(end+8) || directory + u32(end+12) !== end) throw Error();

  const name = 'word/document.xml';
  const main = (pos,n) => n === name.length && utf8.decode(bytes.subarray(pos,pos+n)) === name;
  let entry, p = directory;
  for (let i=0; i<count; i++) {
    if (p+46 > end || u32(p) !== 0x02014b50) throw Error();
    const n = u16(p+28);
    if (main(p+46,n)) {
      if (entry || (u16(p+8)&1)) throw Error();
      entry = {method:u16(p+10), size:u32(p+20), length:u32(p+24), local:u32(p+42)};
    }
    p += 46 + n + u16(p+30) + u16(p+32);
  }
  if (p !== end || !entry) throw Error();
  const {method,size,length,local} = entry;
  if (!length || length > maxXML || local+30 > directory || u32(local) !== 0x04034b50 ||
      (u16(local+6)&1) || u16(local+8) !== method || !main(local+30,u16(local+26))) throw Error();
  const from = local+30+u16(local+26)+u16(local+28);
  if (from+size > directory) throw Error();
  const part = bytes.subarray(from,from+size);
  if (method === 0 && size === length) return utf8.decode(part);
  if (method !== 8) throw Error();

  // Enforce the bound on actual decompressed bytes, not just the ZIP header.
  const reader = new Blob([part]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const xml = new Uint8Array(length);
  let used = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      if (used + value.length > length) throw Error();
      xml.set(value,used);
      used += value.length;
    }
  } finally { await reader.cancel().catch(()=>{}); }
  if (used !== length) throw Error();
  return utf8.decode(xml);
}

function wordText(xml) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error();
  const root = new DOMParser().parseFromString(xml,'application/xml').documentElement;
  const word = root.namespaceURI;
  if (root.localName !== 'document' || ![
    'http://schemas.openxmlformats.org/wordprocessingml/2006/main',
    'http://purl.oclc.org/ooxml/wordprocessingml/main'
  ].includes(word)) throw Error();
  const pieces = [];
  function visit(node,depth) {
    if (depth > 128) throw Error();
    const kind = node.localName;
    if (node.namespaceURI === word) {
      if (kind === 'del' || kind === 'moveFrom' || kind === 'r' && node.getElementsByTagNameNS(word,'vanish').length) return;
      if (kind === 't') { pieces.push(node.textContent); return; }
      if (kind === 'tab') pieces.push(' ');
      if (kind === 'br' || kind === 'cr') pieces.push('\n');
    } else if (kind === 'Fallback') return;
    for (const child of node.children) visit(child,depth+1);
    if (node.namespaceURI === word && kind === 'p') pieces.push('\n');
  }
  visit(root.getElementsByTagNameNS(word,'body')[0],0);
  // Omit obvious email addresses and standalone phone lines without
  // treating publication years, identifiers or page ranges as phone numbers.
  return pieces.join('').split(/\r?\n/).map(line => line.trim()
    .replace(/(?:\be-?mail\s*:\s*)?[^\s<>@|]{1,128}@[a-z0-9.-]{1,253}\.[a-z]{2,63}\b/gi,'')
    .replace(/^(?:(?:phone|tel|cell|mobile|fax)\s*:?\s*)?\+?[\d(). -]{10,25}(?:\s*(?:ext\.?|x)\s*\d+)?$/i,'')
    .trim()).filter(Boolean).join('\n');
}

function dataURL(bytes,type) {
  // Chunk on a multiple of three bytes so only the last chunk has padding.
  const out = ['data:'+type+';base64,'], step = 24576;
  for (let p=0; p<bytes.length; p+=step) out.push(btoa(String.fromCharCode(...bytes.subarray(p,p+step))));
  return out.join('');
}

async function encode(files) {
  const selected = Array.from(files || []);
  if (selected.length > 5) throw Error('Choose up to 5 files at a time.');
  let size = 0, textLength = 0;
  const formats = selected.map(file => {
    const ext = /\.(pdf|docx|txt|md|csv|bib)$/i.exec(file?.name || '')?.[1].toLowerCase();
    if (!ext) throw Error('Use PDF, DOCX, TXT, Markdown, CSV or BibTeX. Export older Word files as PDF.');
    if (!Number.isSafeInteger(file.size) || file.size < 1) throw Error('Choose files that are not empty.');
    size += file.size;
    if (size > maxBytes) throw Error(tooLarge);
    return ext;
  });
  const encoded = [];
  let payloadSize = 0;
  for (const [i,file] of selected.entries()) {
    let bytes, ext = formats[i];
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length !== file.size) throw Error();
    } catch { throw Error('Could not open a selected file. Choose it again or paste the text.'); }
    if (ext === 'pdf') {
      if (String.fromCharCode(...bytes.subarray(0,5)) !== '%PDF-') throw Error('Choose a readable PDF or export another copy.');
    } else {
      let text;
      if (ext === 'docx') {
        try { text = wordText(await documentXML(bytes)); }
        catch { throw Error(wordHelp); }
        if (!text) throw Error(wordHelp);
        ext = 'txt';
      } else {
        try { text = utf8.decode(bytes); }
        catch { throw Error('Save text files as UTF-8 or export a PDF.'); }
        if (!text.trim() || text.includes('\0')) throw Error('Choose a nonempty UTF-8 text file or export a PDF.');
      }
      textLength += text.length;
      if (textLength > maxText) throw Error('Use up to 150,000 characters across text and Word files. Try a shorter publication list.');
      bytes = new TextEncoder().encode(text);
    }
    payloadSize += bytes.length;
    if (payloadSize > maxBytes) throw Error(tooLarge);
    encoded.push({name:'document-'+(i+1)+'.'+ext,data:dataURL(bytes,ext === 'pdf'?'application/pdf':'text/plain')});
  }
  return encoded;
}
window.PlannerCV = Object.freeze({encode});
})();
