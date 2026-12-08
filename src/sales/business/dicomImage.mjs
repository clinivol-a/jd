// Bounded read-only preview for uncompressed CT; unsupported transfer syntaxes fail explicitly.
export function readDicomCT(buffer){
 if(buffer.byteLength<132||new TextDecoder().decode(new Uint8Array(buffer,128,4))!=='DICM')throw Error('DICOM文件头不完整或格式不受支持。');
 const view=new DataView(buffer),fields=new Map();let at=132,pixel;
 while(at+8<=buffer.byteLength){
  const group=view.getUint16(at,true),tag=view.getUint16(at+2,true),vr=String.fromCharCode(view.getUint8(at+4),view.getUint8(at+5)),wide=['OB','OD','OF','OL','OV','OW','SQ','UC','UR','UT','UN'].includes(vr),head=wide?12:8;
  if(at+head>buffer.byteLength)throw Error('DICOM字段头不完整。');
  const length=wide?view.getUint32(at+8,true):view.getUint16(at+6,true),start=at+head;
  if(length===0xffffffff)throw Error('当前仅支持未压缩的DICOM CT单文件；压缩序列需授权影像服务。');
  if(start+length>buffer.byteLength)throw Error('DICOM字段内容不完整。');
  const key=group*65536+tag;
  if(group===0x7fe0&&tag===0x0010){pixel={start,length};break;}
  fields.set(key,{start,length,vr});
  if(key===0x00020010){const syntax=new TextDecoder().decode(new Uint8Array(buffer,start,length)).replace(/[\0 ]+$/g,'');if(syntax!=='1.2.840.10008.1.2.1')throw Error('当前仅支持Explicit VR Little Endian的未压缩DICOM CT；其他编码需授权影像服务。');}
  at=start+length;
 }
 const text=key=>{const f=fields.get(key);return f?new TextDecoder().decode(new Uint8Array(buffer,f.start,f.length)).replace(/[\0 ]+$/g,''):'';},number=key=>{const f=fields.get(key);return f?.length>=2?view.getUint16(f.start,true):0;};
 const x=number(0x00280011),y=number(0x00280010),bits=number(0x00280100),signed=number(0x00280103),stored=number(0x00280101),high=number(0x00280102),frames=Number(text(0x00280008)||1),samples=number(0x00280002),photo=text(0x00280004),slope=Number(text(0x00281053)||1),intercept=Number(text(0x00281052)||0);
 if(text(0x00080060)!=='CT'||!pixel||samples!==1||!['MONOCHROME1','MONOCHROME2'].includes(photo)||![8,16].includes(bits)||![0,1].includes(signed)||stored<1||stored>bits||high!==stored-1||x<1||y<1||!Number.isInteger(frames)||frames<1||x*y*frames>8e6||pixel.length<x*y*frames*bits/8||![slope,intercept].every(Number.isFinite))throw Error('当前DICOM CT像素尺寸或编码不受支持。');
 const values=Array.from({length:x*y*frames},(_,i)=>{const offset=pixel.start+i*bits/8;let raw=(bits===8?view.getUint8(offset):view.getUint16(offset,true))&(2**stored-1);if(signed&&raw>=2**(stored-1))raw-=2**stored;return raw*slope+intercept;});
 return {x,y,z:frames,values,invert:photo==='MONOCHROME1',format:'DICOM CT'};
}
