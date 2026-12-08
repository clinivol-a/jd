import {orderTimeFields} from '../../src/business/orderTimes.mjs';
import {openXmlZip} from '../business/xlsx.mjs';
import {assetStages,assetProgressText} from '../../src/admin/assetRules.mjs';
const esc=value=>String(value??'-').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships',pkg='http://schemas.openxmlformats.org/package/2006/relationships';
const column=index=>{let s='';for(let n=index+1;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
function dateValue(value,timeZone){
 const epoch=Date.parse(value);if(!Number.isFinite(epoch))return null;
 const parts=new Intl.DateTimeFormat('en-US',{timeZone,timeZoneName:'longOffset'}).formatToParts(new Date(epoch));
 const zone=parts.find(p=>p.type==='timeZoneName').value,match=zone.match(/GMT([+-])(\d{2}):(\d{2})/),minutes=match?(match[1]==='-'?-1:1)*(Number(match[2])*60+Number(match[3])):0;
 return epoch/86400000+25569+minutes/1440;
}
function dateOnlyValue(value){
 // A business calendar day has no timezone or time-of-day component.
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const epoch=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(epoch)&&new Date(epoch).toISOString().slice(0,10)===value?epoch/86400000+25569:null;
}
function worksheet({title,headers,rows,widths,dateColumns=[],dateOnlyColumns=[]},scope,timeZone){
 const cell=(value,row,col,style=0)=>{const ref=column(col)+row;if(style===3||style===4){const n=style===4?dateOnlyValue(value):dateValue(value,timeZone);if(n!==null)return `<c r="${ref}" s="${style}"><v>${n}</v></c>`}return `<c r="${ref}" s="${style===3||style===4?0:style}" t="inlineStr"><is><t xml:space="preserve">${esc(value===null||value===undefined||value===''?'-':value)}</t></is></c>`};
 const last=column(headers.length-1);
 return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="${ns}"><dimension ref="A1:${last}${rows.length+3}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('')}</cols><sheetData><row r="1" ht="30" customHeight="1">${cell(title,1,0,1)}</row><row r="2" ht="42" customHeight="1">${cell(scope,2,0,2)}</row><row r="3" ht="28" customHeight="1">${headers.map((h,i)=>cell(h,3,i,1)).join('')}</row>${rows.map((values,i)=>`<row r="${i+4}" ht="32" customHeight="1">${values.map((v,c)=>cell(v,i+4,c,dateOnlyColumns.includes(c)?4:dateColumns.includes(c)?3:0)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A3:${last}${Math.max(3,rows.length+3)}"/><mergeCells count="2"><mergeCell ref="A1:${last}1"/><mergeCell ref="A2:${last}2"/></mergeCells></worksheet>`;
}
export function assetWorkbook({orders,assets},data,{scope,timeZone='Asia/Shanghai'}){
 // Native Excel date cells use the requesting user's IANA timezone; all text is inlineStr, never formula.
 new Intl.DateTimeFormat('en',{timeZone}).format();
 const order=id=>data.orders.find(o=>o.id===id),hospital=o=>data.hospitals.find(h=>h.id===o?.hospitalId)?.name||'-';
 const sheets=[{title:'订单成果汇总',headers:['订单编号','项目名称','医院','设计阶段','成果进度','创建时间','期望完成时间','订单预计交付时间'],widths:[23,34,38,42,23,24,20,24],dateColumns:[5],rows:orders.map(r=>[r.order.businessNo||'-',r.order.name,hospital(r.order),r.stages.map(s=>assetStages[s]).join('、')||'-',assetProgressText(r),...orderTimeFields(r.order).map(([,value])=>value)])},{title:'专业成果明细',headers:['订单编号','项目名称','医院','设计阶段','成果名称','成果版本','审核状态','审核人','审核时间','提交人','提交时间'],widths:[23,34,38,18,26,14,16,16,24,16,24],dateColumns:[8,10],rows:assets.map(a=>{const o=order(a.orderId);return [o?.businessNo||'-',o?.name||'-',hospital(o),assetStages[a.stage]||'-',a.name,a.version,a.reviewStatus,a.reviewerName||'-',a.reviewedAt,a.submittedByName||'-',a.submittedAt]})}];
 return tableWorkbook(sheets,{scope,timeZone});
}
export function tableWorkbook(sheets,{scope,timeZone='Asia/Shanghai'}={}){
 const styles=`<styleSheet xmlns="${ns}"><numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd hh:mm"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><name val="Microsoft YaHei"/><color rgb="FFFFFFFF"/></font><font><sz val="10"/><name val="Microsoft YaHei"/><color rgb="FF666666"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0D7A5D"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment vertical="center"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"><alignment vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
 return openXmlZip([
  ['[Content_Types].xml',`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
  ['_rels/.rels',`<Relationships xmlns="${pkg}"><Relationship Id="workbook" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
  ['xl/workbook.xml',`<workbook xmlns="${ns}" xmlns:r="${rel}"><sheets>${sheets.map((s,i)=>`<sheet name="${s.title}" sheetId="${i+1}" r:id="sheet${i+1}"/>`).join('')}</sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels',`<Relationships xmlns="${pkg}">${sheets.map((_,i)=>`<Relationship Id="sheet${i+1}" Type="${rel}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="styles" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
  ['xl/styles.xml',styles],...sheets.map((s,i)=>[`xl/worksheets/sheet${i+1}.xml`,worksheet(s,scope,timeZone)])
 ]);
}
