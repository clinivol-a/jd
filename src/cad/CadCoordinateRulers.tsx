import type {CoordinateRulers,RulerAxis} from './cadRulerGeometry'
function Axis({axis,vertical=false}:{axis:RulerAxis;vertical?:boolean}){
 return <svg className={'cad-coordinate-axis '+(vertical?'cad-coordinate-vertical':'cad-coordinate-horizontal')} width={vertical?20:axis.length} height={vertical?axis.length:20} aria-label={`${axis.name}坐标标尺（mm）`} data-axis={axis.name} data-start={axis.start} data-units-per-pixel={axis.unitsPerPixel}>
  {axis.ticks.filter(t=>t.pixel>=20).map(t=><g key={t.pixel} data-coordinate={t.value} data-pixel={t.pixel}>{vertical?<><path d={`M20 ${t.pixel}h-${t.major?8:4}`}/>{t.major&&<text transform={`translate(12 ${t.pixel-4}) rotate(-90)`}>{t.label}</text>}</>:<><path d={`M${t.pixel} 20v-${t.major?8:4}`}/>{t.major&&<text x={t.pixel+4} y={12}>{t.label}</text>}</>}</g>)}
  {vertical?<g className="cad-ruler-axis-label"><rect x={0} y={axis.length-58} width={19} height={58}/><text transform={`translate(12 ${axis.length-4}) rotate(-90)`}>{axis.name} / mm</text></g>:<g className="cad-ruler-axis-label"><rect x={axis.length-58} y={0} width={58} height={19}/><text x={axis.length-4} y={12} textAnchor="end">{axis.name} / mm</text></g>}
 </svg>
}
export default function CadCoordinateRulers({value}:{value:CoordinateRulers}){
 return <div className="cad-coordinate-rulers" data-plane={value.plane} data-origin={value.origin.join(',')}><Axis axis={value.horizontal}/><Axis axis={value.vertical} vertical/><span className="cad-coordinate-unit" title={`${value.horizontal.name} / ${value.vertical.name} · mm`}>mm</span></div>
}
