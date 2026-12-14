import {medicalParameters} from './medicalParameters'
/** One medical workspace, stable catalogue IDs, one implementation per tool. */
export type MedicalCapability = 'connected' | 'prototype' | 'pending' | 'out-of-scope'
export type MedicalParameter = {id:string;name:string;kind:'number'|'text'|'choice';unit?:string;options?:string[];positive?:boolean;input?:'points'|'vector'|'curve'|'hole'|'pattern'}
export type MedicalTool = {id:string;name:string;icon:string;target:'source'|'design'|'region'|'any';capability:MedicalCapability;command:string;parameters:MedicalParameter[];description:string}
export type MedicalGroup = {name:string;tools:string[]}
export type MedicalProjectMenu = {id:string;name:string;designName:string;groups:MedicalGroup[]}
export type MedicalSchemeEntry={id:string;label:string}
const number=(id:string,name:string,unit='mm',positive=false):MedicalParameter=>({id,name,kind:'number',unit,positive})
const text=(id:string,name:string):MedicalParameter=>({id,name,kind:'text'})
const choice=(id:string,name:string,options:string[]):MedicalParameter=>({id,name,kind:'choice',options})
const tool=(id:string,name:string,icon:string,target:MedicalTool['target'],parameters:MedicalParameter[]=[],capability:MedicalCapability='connected',command='medical:'+id,description=id==='clear-region'?'清空当前未保存选区，已保存选区保留。':id in medicalParameters?'基于当前网格计算，预览确认后保存。':'在源模型表面选择区域。'):MedicalTool=>({id,name,icon,target,parameters:medicalParameters[id]||parameters,capability,command,description})
export const medicalTools:MedicalTool[]=[
 tool('view','视图','立方体','any',[],'connected','视图显示设置','模型显示与相机控制，不修改几何。'),
 tool('distance','两点距离','距离','any',[],'connected','两点距离','在实际网格表面取两点，测量空间距离。'),
 tool('angle','三点角度','角度','any',[],'connected','三点角度','在实际网格表面依次取三点，中间点为角度顶点。'),
 tool('measure','基础测量','测量','any',[],'connected','测量','读取实际网格包围盒、面积与体积，不作医疗精度认证。'),
 tool('mesh-info','网格检查','网格信息','any',[],'connected','分析','显示实际网格几何信息；不等于制造质量验收。'),
 tool('brush','涂选','涂选','source',[number('diameter','笔刷直径')],'prototype'),
 tool('lasso','套索','套索','source',[],'prototype'),
 tool('contour','闭合轮廓','闭合轮廓','source',[],'prototype'),
 tool('clear-region','清空选区','清空选区','region',[],'prototype'),
 tool('fit-body','生成贴合体','贴合体','region',[text('name','名称'),number('offset','偏移'),number('thickness','厚度','mm',true)]),
 tool('offset','偏移','偏移曲面','design',[number('offset','偏移')]),
 tool('thickness','厚度','加厚','design',[number('thickness','厚度','mm',true)]),
 tool('adjust-contour','轮廓调整','闭合轮廓','region',[text('boundary','目标轮廓')]),
 tool('hollow','透气孔','镂空','design',[text('pattern','图案资产'),number('length','长度','mm',true),number('width','宽度','mm',true),number('rotation','旋转','°')]),
 tool('label','图案标签','图案标签','design',[text('name','名称'),text('pattern','图案资产'),number('length','长度','mm',true),number('width','宽度','mm',true),number('rotation','旋转','°'),number('height','浮雕高度','mm',true),choice('relief','浮雕方向',['凸起','凹陷'])]),
 tool('strap','固定带槽','固定带','design',[text('position','位置与设计要求'),number('width','固定带宽度','mm',true)]),
 tool('trim','边缘修整','边缘修整','design',[text('boundary','目标边界'),number('radius','修整半径','mm',true)]),
 tool('fit-check','贴合检查','贴合检查','design',[number('tolerance','设计要求中的允许偏差','mm',true)]),
 tool('wall-check','壁厚检查','壁厚检查','design',[number('minimum','设计要求中的最小壁厚','mm',true)]),
 tool('marker','定位标记','定位标记','source',[text('name','标记名称'),text('position','表面位置')]),
 tool('direction','方向参考','轴','source',[text('direction','方向依据')]),
 tool('guide-axis','导向轴线','导向轴线','source',[text('origin','轴线起点'),text('direction','轴线方向')]),
 tool('guide-hole','导向孔','导向孔','design',[number('diameter','孔径','mm',true),number('depth','深度','mm',true),text('axis','导向轴线')]),
 tool('guide-sleeve','导向套','导向套','design',[number('outer','外径','mm',true),number('inner','内径','mm',true),number('height','高度','mm',true),text('axis','导向轴线')]),
 tool('fixation-hole','固定孔','固定孔','design',[number('diameter','孔径','mm',true),text('position','固定孔位置'),text('axis','孔轴方向')]),
 tool('hole-check','孔位检查','孔位检查','design',[text('reference','定位依据')]),
 tool('interference','干涉检查','干涉检查','design',[text('reference','对照对象'),number('clearance','设计要求中的间隙')]),
 tool('defect-boundary','缺损边界','缺损边界','source',[text('boundary','缺损边界')]),
 tool('mirror-reference','镜像参考','镜像','source',[text('plane','经确认的对称参考面')]),
 tool('surface-repair','曲面补全','曲面补全','source',[text('boundary','缺损边界'),text('reference','形态参考')]),
 tool('shape-adjust','形态调整','形态调整','design',[text('region','调整区域'),text('requirements','形态要求')]),
 tool('repair-body','生成修补体','贴合体','design',[text('name','名称'),number('thickness','厚度','mm',true),text('reference','补全曲面')]),
 tool('outline-check','轮廓吻合','贴合检查','design',[text('boundary','对照轮廓'),number('tolerance','设计要求中的允许偏差','mm',true)]),
 tool('plate-path','板体路径','板体路径','source',[text('path','骨面路径')]),
 tool('plate-body','生成板体','板体成型','source',[text('name','名称'),number('width','板宽','mm',true),number('thickness','厚度','mm',true),text('path','板体路径')]),
 tool('bone-fit','骨面贴合','贴合检查','design',[text('reference','骨骼参考对象'),number('offset','贴合偏移')]),
 tool('local-adjust','局部调整','形态调整','design',[text('region','调整区域'),number('offset','调整量')]),
 tool('hole-edit','孔位编辑','固定孔','design',[text('hole','目标孔'),text('position','目标位置')]),
 tool('hole-axis','孔轴方向','导向轴线','design',[text('hole','目标孔'),text('axis','孔轴方向')]),
 tool('hole-spacing','孔距检查','孔位检查','design',[number('minimum','设计要求中的最小孔距','mm',true)]),
 tool('quality','几何质量','网格信息','design',[text('requirements','几何质量要求')]),
 tool('zone','分区标记','定位标记','region',[text('name','分区名称'),choice('kind','设计要求表达',['压力区','避让区','其他'])]),
 tool('avoidance','避让区域','缺损边界','design',[text('region','避让区域'),number('offset','避让量')]),
 tool('opening','开口','开口','design',[text('boundary','开口边界'),number('width','开口宽度','mm',true)]),
 tool('structure-check','结构检查','网格信息','design',[text('requirements','结构要求')]),
 tool('dental-edge','边缘线','闭合轮廓','source',[text('boundary','牙套边缘线')]),
 tool('attachment','附件位置','图案标签','design',[text('name','附件名称'),text('position','附件位置'),text('requirements','附件设计要求')]),
 tool('edge-check','边缘检查','边缘修整','design',[text('requirements','边缘要求')]),
 tool('insole','生成鞋垫','鞋垫成型','region',[text('name','名称'),number('thickness','厚度','mm',true),number('offset','贴合偏移')]),
 tool('arch','足弓区域','足弓','design',[text('region','足弓区域'),number('height','设计要求中的调整高度')]),
 tool('heel','后跟支撑','后跟','design',[text('region','后跟区域'),number('height','设计要求中的支撑高度')]),
 tool('raise','局部抬高','加厚','design',[text('region','局部区域'),number('height','抬高量','mm',true)]),
 tool('thin','局部减薄','壁厚检查','design',[text('region','局部区域'),number('amount','减薄量','mm',true)]),
 tool('surface-quality','表面质量','网格信息','design',[text('requirements','表面要求')]),
 tool('guide-fixation','固定结构','固定带','design',[text('structure','固位孔、固定点或连接结构'),text('position','固定位置')]),
 tool('trunk-zone','躯干分区','躯干分区','region',[text('name','分区名称'),text('region','躯干区域')]),
 tool('dental-zone','牙列分区','牙列分区','region',[text('name','分区名称'),text('region','牙列区域')]),
 tool('foot-outline','足底轮廓','足底轮廓','region',[text('name','轮廓名称'),text('reference','足底选区')]),
]
export const medicalToolById=new Map(medicalTools.map(t=>[t.id,t]))
const group=(name:string,...tools:string[]):MedicalGroup=>({name,tools})
export const medicalProjectMenus:MedicalProjectMenu[]=[
 {id:'PN-external-brace',name:'体外支具',designName:'支具壳体',groups:[group('支具成型','fit-body','offset','thickness','adjust-contour'),group('结构编辑','hollow','label','strap','trim'),group('局部调整','local-adjust'),group('专项检查','fit-check','wall-check')]},
 {id:'PN-surgical-guide',name:'手术导板',designName:'导板主体',groups:[group('导板基体','fit-body','trim'),group('导向定位','marker','direction','guide-axis'),group('导向结构','guide-hole','guide-sleeve','fixation-hole','guide-fixation','hole-edit'),group('专项检查','fit-check','hole-check','interference')]},
 {id:'PN-craniofacial-repair',name:'颅颌面修补',designName:'修补体',groups:[group('缺损界定','defect-boundary','adjust-contour'),group('形态重建','mirror-reference','surface-repair','shape-adjust'),group('修补结构','repair-body','thickness','trim','fixation-hole'),group('专项检查','outline-check','interference','wall-check')]},
 {id:'PN-bone-plate',name:'接骨板设计',designName:'接骨板',groups:[group('骨面定位','plate-path','adjust-contour'),group('板体成型','plate-body','bone-fit','thickness','local-adjust'),group('孔位布局','fixation-hole','hole-edit','hole-axis'),group('专项检查','hole-spacing','interference','quality')]},
 {id:'PN-scoliosis-correction',name:'脊椎侧弯矫形',designName:'矫形壳体',groups:[group('躯干分区','trunk-zone','zone','adjust-contour'),group('矫形壳体','fit-body','thickness','avoidance'),group('结构编辑','opening','hollow','strap','trim'),group('专项检查','fit-check','wall-check','structure-check')]},
 {id:'PN-orthodontics',name:'牙科正畸',designName:'矫治器',groups:[group('牙列分区','dental-zone','dental-edge'),group('矫治器成型','fit-body','thickness','trim'),group('附件编辑','attachment','local-adjust','avoidance'),group('专项检查','fit-check','edge-check','interference')]},
 {id:'PN-orthotic-insole',name:'鞋垫矫形',designName:'鞋垫主体',groups:[group('足底轮廓','foot-outline'),group('鞋垫成型','insole','thickness','offset'),group('局部调整','arch','heel','raise','thin','local-adjust'),group('专项检查','wall-check','surface-quality','edge-check')]},
]
const main=(...entries:[string,string][]):MedicalSchemeEntry[]=>entries.map(([id,label])=>({id,label}))
export const medicalSchemePrimary:Record<string,MedicalSchemeEntry[]>={
 'PN-external-brace':main(['fit-body','支具成型'],['thickness','厚度调整'],['trim','边缘修整'],['hollow','透气镂空'],['strap','固定结构']),
 'PN-surgical-guide':main(['fit-body','导板基体'],['marker','定位标记'],['guide-axis','导向轴线'],['guide-hole','导向孔'],['guide-fixation','固定结构']),
 'PN-craniofacial-repair':main(['defect-boundary','缺损界定'],['mirror-reference','镜像参考'],['surface-repair','曲面补全'],['repair-body','修补体生成'],['fixation-hole','固定孔']),
 'PN-bone-plate':main(['plate-path','板体路径'],['plate-body','板体生成'],['bone-fit','骨面贴合'],['fixation-hole','螺钉孔'],['hole-axis','孔轴调整']),
 'PN-scoliosis-correction':main(['trunk-zone','躯干分区'],['zone','矫形区域'],['fit-body','矫形壳体'],['opening','开口镂空'],['strap','固定结构']),
 'PN-orthodontics':main(['dental-zone','牙列分区'],['dental-edge','边缘线'],['fit-body','矫治器成型'],['trim','边缘修整'],['attachment','附件区域']),
 'PN-orthotic-insole':main(['foot-outline','足底轮廓'],['insole','鞋垫成型'],['arch','足弓支撑'],['heel','后跟杯'],['local-adjust','局部调整']),
}
export const medicalCommonIds=['view','measure','mesh-info','brush','lasso','contour','clear-region','distance','angle']
// No fallback by title, patient, filename or catalogue status: old orders retain their ID.
export function medicalMenu(projectNameId?:string){return medicalProjectMenus.find(p=>p.id===projectNameId)}
export const medicalCommonGroup=group('固定通用工具',...medicalCommonIds)
export function medicalGroups(id?:string):MedicalGroup[]{return medicalMenu(id)?.groups||[]}
export type MedicalToolContext={ready:boolean;readOnly:boolean;source:boolean;design:boolean;region:boolean;draft:boolean;patch?:boolean;holes?:number}
export function medicalToolContext(ready:boolean,readOnly:boolean,selected:{kind:string;visible:boolean;locked:boolean;medical?:{patch?:unknown;holes?:unknown[]}}|undefined,selection:{faces:number[];points:unknown[];closed:boolean;error:string}):MedicalToolContext{
 return {ready,readOnly,patch:!!selected?.medical?.patch,holes:selected?.medical?.holes?.length||0,source:!!selected&&selected.kind==='reference'&&selected.visible,design:!!selected&&['plate','screws','guide','extrusion','generated'].includes(selected.kind)&&selected.visible&&!selected.locked,region:selection.faces.length>0&&!selection.error&&(!selection.points.length||selection.closed),draft:!!(selection.faces.length||selection.points.length)}
}
export function medicalToolReason(t:MedicalTool,{ready,readOnly,source,design,region,draft,patch,holes}:MedicalToolContext){
 if(!ready)return '源模型未就绪，请先检查模型来源。'
 if(readOnly&&!['view','measure','mesh-info','distance','angle'].includes(t.id))return '当前成果已锁定。'
 if(t.id==='clear-region')return draft?'':'当前没有选区或轮廓。'
 if(t.target==='source'&&!source)return '请先选择可见的上游参考模型。'
 if(t.target==='region'&&(!source||!region)&&!(t.id==='fit-body'&&source&&!draft))return '请先在上游参考模型上建立有效面选区或闭合轮廓。'
 if(t.target==='design'&&!design)return '请选择可见且未锁定的设计实体；上游参考模型不可编辑。'
 if(['thickness','bone-fit'].includes(t.id)&&!patch)return '请选择由壳体或板体生成、保留生成曲面的设计实体。'
 if(['hole-edit','hole-axis','hole-check'].includes(t.id)&&!holes)return '请先在设计实体上创建孔。'
 if(t.id==='hole-spacing'&&(holes||0)<2)return '请先创建至少两个孔。'
 return ''
}

/** Menu preference only: legacy/missing business IDs must never erase the seven CAD schemes. */
export function defaultMedicalScheme(task:{projectNameId?:string;projectNameSnapshot?:string;title?:string}){
 if(medicalMenu(task.projectNameId))return task.projectNameId!
 const name=(task.projectNameSnapshot||task.title||'').normalize('NFKC').trim()
 const exact=medicalProjectMenus.find(menu=>menu.name===name)
 if(exact)return exact.id
 if(name==='下颌骨修复手术项目 B')return 'PN-craniofacial-repair'
 return medicalProjectMenus[0].id
}
