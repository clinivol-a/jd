import {MOUSE} from 'three'
export const cadMouseHint='左键单击选择／取点 · 右键拖动旋转 · 中键拖动平移 · 滚轮缩放'
export const cadMouseButtons=()=>({LEFT:undefined,MIDDLE:MOUSE.PAN,RIGHT:MOUSE.ROTATE})
export function isCadPointerClick(from:[number,number],to:[number,number]){return Math.hypot(to[0]-from[0],to[1]-from[1])<=5}
/** A drag that returns to its origin remains a drag; no accidental context menu. */
export class CadPointerGesture{
 private start?:{id:number;button:number;point:[number,number];dragged:boolean}
 down(event:Pick<PointerEvent,'pointerId'|'button'|'clientX'|'clientY'>){this.start={id:event.pointerId,button:event.button,point:[event.clientX,event.clientY],dragged:false}}
 move(event:Pick<PointerEvent,'pointerId'|'clientX'|'clientY'>){if(this.start?.id===event.pointerId)this.start.dragged||=!isCadPointerClick(this.start.point,[event.clientX,event.clientY])}
 click(event:Pick<PointerEvent,'pointerId'|'button'|'clientX'|'clientY'>){const start=this.start;this.start=undefined;return !!start&&start.id===event.pointerId&&start.button===event.button&&!start.dragged&&isCadPointerClick(start.point,[event.clientX,event.clientY])}
 cancel(){this.start=undefined}
}
