// Deterministic, de-identified CT format fixture. Never a patient acquisition or a clinical result.
// DICOM PS3.10 file meta and PS3.5 Explicit VR Little Endian; no compressed pixel data.
const ascii=value=>new TextEncoder().encode(String(value));
const join=parts=>{const b=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let at=0;for(const p of parts){b.set(p,at);at+=p.length;}return b;};
function element(group,tag,vr,value){
 let bytes=value instanceof Uint8Array?value:vr==='US'?new Uint8Array([value&255,value>>8]):vr==='UL'?new Uint8Array([value&255,value>>8&255,value>>16&255,value>>24&255]):ascii(value);
 if(bytes.length%2)bytes=join([bytes,new Uint8Array([vr==='UI'||['OB','OW'].includes(vr)?0:32])]);
 const wide=['OB','OW','SQ','UN','UT'].includes(vr),head=new Uint8Array(wide?12:8),view=new DataView(head.buffer);view.setUint16(0,group,true);view.setUint16(2,tag,true);head.set(ascii(vr),4);if(wide)view.setUint32(8,bytes.length,true);else view.setUint16(6,bytes.length,true);return join([head,bytes]);
}
export function dicomCTFixture(){
 const sop='1.2.840.10008.5.1.4.1.1.2',instance='2.25.229109689104765832364049863258276651001',study='2.25.229109689104765832364049863258276651002',series='2.25.229109689104765832364049863258276651003';
 const meta=join([element(2,1,'OB',new Uint8Array([0,1])),element(2,2,'UI',sop),element(2,3,'UI',instance),element(2,16,'UI','1.2.840.10008.1.2.1'),element(2,18,'UI','2.25.229109689104765832364049863258276651004'),element(2,19,'SH','CLINIVOL_CT_1')]);
 const pixels=new Uint8Array(128*128*2),v=new DataView(pixels.buffer);
 for(let y=0;y<128;y++)for(let x=0;x<128;x++){const r=Math.hypot((x-63.5)/51,(y-63.5)/57);const value=r>1?-1000:r>.88?850:25+Math.round(20*Math.sin(x/13)*Math.cos(y/11));v.setInt16((y*128+x)*2,value,true);}
 const fields=[
 [8,8,'CS','DERIVED\\SECONDARY\\AXIAL'],[8,22,'UI',sop],[8,24,'UI',instance],[8,32,'DA','20261130'],[8,33,'DA','20261130'],[8,34,'DA','20261130'],[8,35,'DA','20261130'],[8,48,'TM','090000'],[8,49,'TM','090000'],[8,50,'TM','090000'],[8,51,'TM','090000'],[8,80,'SH',''],[8,96,'CS','CT'],[8,112,'LO','CliniVol'],[8,144,'PN',''],[8,4158,'LO','Synthetic CT format fixture'],
 [16,16,'PN','SYNTHETIC^CT'],[16,32,'LO','SYNTHETIC-CT'],[16,48,'DA',''],[16,64,'CS',''],[18,98,'CS','YES'],[18,99,'LO','Synthetic phantom; no patient data'],
 [24,80,'DS','1'],[24,96,'DS','120'],[24,4096,'LO','SYNTHETIC'],[24,20736,'CS','HFS'],
 [32,13,'UI',study],[32,14,'UI',series],[32,16,'SH','1'],[32,17,'IS','1'],[32,19,'IS','1'],[32,50,'DS','-63.5\\-63.5\\0'],[32,55,'DS','1\\0\\0\\0\\1\\0'],[32,82,'UI','2.25.229109689104765832364049863258276651005'],[32,4160,'LO',''],[32,16384,'LT','Synthetic fixture; not a patient CT'],
 [40,2,'US',1],[40,4,'CS','MONOCHROME2'],[40,16,'US',128],[40,17,'US',128],[40,48,'DS','1\\1'],[40,256,'US',16],[40,257,'US',16],[40,258,'US',15],[40,259,'US',1],[40,769,'CS','NO'],[40,4176,'DS','300'],[40,4177,'DS','1800'],[40,4178,'DS','0'],[40,4179,'DS','1'],[40,4180,'LO','HU'],[32736,16,'OW',pixels]
 ];
 const preamble=new Uint8Array(132);preamble.set(ascii('DICM'),128);return join([preamble,element(2,0,'UL',meta.length),meta,...fields.map(f=>element(...f))]);
}
