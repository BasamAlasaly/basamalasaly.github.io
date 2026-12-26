(() => {
'use strict';
// ZIP method 0 keeps the original files intact. Only one slice at a time
// needs to enter the JS heap while calculating each file's checksum.
const table=new Uint32Array(256);
for(let i=0;i<table.length;i++){
  let n=i;
  for(let bit=0;bit<8;bit++)n=(n>>>1)^((n&1)?0xedb88320:0);
  table[i]=n;
}
async function crc32(blob){
  const chunk=1024*1024;
  let crc=0xffffffff;
  for(let i=0;i<blob.size;i+=chunk){
    const bytes=new Uint8Array(await blob.slice(i,i+chunk).arrayBuffer());
    for(let j=0;j<bytes.length;j++)crc=(crc>>>8)^table[(crc^bytes[j])&255];
  }
  return (crc^0xffffffff)>>>0;
}

function checkPath(name,files,dirs){
  const parts=typeof name==='string'?name.split('/'):[];
  // The OOXML workbook package requires this one fixed root part name.
  if(!parts.length||name.length>65535||parts.some(part=>!part||(name!=='[Content_Types].xml'&&/[^a-zA-Z0-9_. -]/.test(part))||
    /^ |[. ]$/.test(part)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part))){
    throw Error('Invalid file name in the receipt export.');
  }
  const key=name.toLowerCase();
  if(files.has(key)||dirs.has(key))throw Error('Duplicate file name in the receipt export.');
  for(let i=key.indexOf('/');i!==-1;i=key.indexOf('/',i+1)){
    const folder=key.slice(0,i);
    if(files.has(folder))throw Error('Conflicting file names in the receipt export.');
    dirs.add(folder);
  }
  files.add(key);
}

// The central directory repeats the local metadata after its creator version.
function header(entry,central){
  const {name,size,crc,offset}=entry;
  const length=central?46:30;
  const bytes=new Uint8Array(length+name.length),view=new DataView(bytes.buffer);
  view.setUint32(0,central?0x02014b50:0x04034b50,true);
  if(central){
    view.setUint16(4,20,true);
    view.setUint32(42,offset,true);
  }
  const base=central?6:4;
  view.setUint16(base,20,true);
  // ASCII paths, stored files, midnight Jan 1 1980 (no private timestamps).
  view.setUint16(base+8,0x21,true);
  view.setUint32(base+10,crc,true);
  view.setUint32(base+14,size,true);
  view.setUint32(base+18,size,true);
  view.setUint16(base+22,name.length,true);
  bytes.set(name,length);
  return bytes;
}

async function pack(entries){
  if(!Array.isArray(entries))throw Error('The receipt list is invalid.');
  if(entries.length>=0xffff)throw Error('Too many files for a single ZIP. Download receipts separately.');
  const files=new Set(),dirs=new Set(),encoder=new TextEncoder(),rows=[];
  let offset=0,directorySize=0;
  // Preflight all ZIP32 limits before reading any files. Never silently wrap
  // a length field or return a partial package when a receipt is missing.
  for(const {name,blob} of entries){
    checkPath(name,files,dirs);
    if(!(blob instanceof Blob)||!Number.isSafeInteger(blob.size)||blob.size<0)
      throw Error('A file is missing from the receipt export.');
    const size=blob.size;
    rows.push({name:encoder.encode(name),blob,size,offset});
    offset+=30+name.length+size;
    directorySize+=46+name.length;
    if(offset+directorySize+22>=0xffffffff)
      throw Error('This ZIP would exceed 4 GB. Download receipts separately.');
  }
  const parts=[],directory=[];
  for(const row of rows){
    row.crc=await crc32(row.blob);
    parts.push(header(row,false),row.blob);
    directory.push(header(row,true));
  }
  const end=new DataView(new ArrayBuffer(22));
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,rows.length,true);
  end.setUint16(10,rows.length,true);
  end.setUint32(12,directorySize,true);
  end.setUint32(16,offset,true);
  return new Blob([...parts,...directory,end.buffer],{type:'application/zip'});
}
window.TripReceiptZip={pack};
})();
