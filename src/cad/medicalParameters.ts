import type {MedicalParameter} from './medicalCatalog'
const n=(id:string,name:string,positive=false,unit='mm'):MedicalParameter=>({id,name,kind:'number',positive,unit})
const t=(id:string,name:string,input?:MedicalParameter['input']):MedicalParameter=>({id,name,kind:'text',input})
const c=(id:string,name:string,options:string[]):MedicalParameter=>({id,name,kind:'choice',options})
const name=t('name','名称'),position=t('position','表面位置','points'),axis=t('axis','轴向向量','vector'),region=t('region','区域中心','points'),radius=n('radius','作用半径',true),thickness=n('thickness','厚度',true),offset=n('offset','法向偏移'),path=t('path','表面路径','curve'),boundary=t('boundary','边界点','curve'),hole=t('hole','目标孔','hole')
const local=(amount:MedicalParameter)=>[region,radius,amount]
const slot=[position,axis,n('width','开口宽度',true),n('length','开口长度',true),n('depth','贯穿深度',true)]
export const medicalParameters:Record<string,MedicalParameter[]>={
 'fit-body':[name,thickness,offset],'repair-body':[name,thickness],'insole':[name,thickness,offset],
 offset:[offset],thickness:[thickness],'bone-fit':[offset],
 'adjust-contour':[boundary],'foot-outline':[name],
 hollow:[t('pattern','图案轮廓','pattern'),...slot,n('rotation','旋转',false,'°')],opening:slot,strap:slot,
 label:[name,t('pattern','图案轮廓','pattern'),position,axis,n('length','长度',true),n('width','宽度',true),n('rotation','旋转',false,'°'),n('height','浮雕高度',true),c('relief','浮雕方向',['凸起','凹陷'])],
 trim:[n('radius','边缘修整量',true)],
 'fit-check':[n('tolerance','允许偏差',true)],'outline-check':[n('tolerance','允许偏差',true)],'wall-check':[n('minimum','最小壁厚',true)],
 marker:[name,position,n('radius','标记半径',true)],attachment:[name,position,n('radius','附件区域半径',true)],'guide-fixation':[name,position,axis,n('width','连接宽度',true),n('length','连接长度',true),n('height','结构厚度',true),n('diameter','固定孔径',true)],
 direction:[t('origin','起点','points'),t('direction','方向向量','vector'),n('length','参考长度',true)],'guide-axis':[t('origin','起点','points'),t('direction','方向向量','vector'),n('length','轴线长度',true)],
 'guide-hole':[position,axis,n('diameter','孔径',true),n('depth','孔深',true)],'fixation-hole':[position,axis,n('diameter','孔径',true),n('depth','孔深',true)],
 'guide-sleeve':[position,axis,n('outer','外径',true),n('inner','内径',true),n('height','高度',true)],
 'hole-edit':[hole,position],'hole-axis':[hole,axis],'hole-check':[],'hole-spacing':[n('minimum','最小中心距',true)],interference:[n('clearance','间隙搜索范围',true)],
 'defect-boundary':[boundary],'dental-edge':[boundary],'plate-path':[path],
 'mirror-reference':[t('plane','镜像面法向','vector'),n('offset','镜像面距原点')],
 'surface-repair':[boundary],'plate-body':[name,path,n('width','板宽',true),thickness],
 'shape-adjust':local(n('offset','法向调整量')),'local-adjust':local(n('offset','法向调整量')),avoidance:local(n('offset','避让量')),
 arch:local(n('height','调整高度')),heel:local(n('height','支撑高度')),raise:local(n('height','抬高量',true)),thin:local(n('amount','减薄量',true)),
 zone:[name,c('kind','分区类型',['压力区','避让区','其他'])],'trunk-zone':[name],'dental-zone':[name],quality:[],'structure-check':[],'edge-check':[],'surface-quality':[],
}
