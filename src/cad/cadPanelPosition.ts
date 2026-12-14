export type PanelPoint={x:number;y:number}
export type PanelRect=PanelPoint&{width:number;height:number}
export function clampCadPanel(point:PanelPoint,panel:{width:number;height:number},viewport:{width:number;height:number},inset=8,obstacle?:PanelRect):PanelPoint{
 const maxX=Math.max(inset,viewport.width-panel.width-8),maxY=Math.max(inset,viewport.height-panel.height-8)
 const clamp=(p:PanelPoint)=>({x:Math.min(maxX,Math.max(inset,p.x)),y:Math.min(maxY,Math.max(inset,p.y))})
 const result=clamp(point)
 if(!obstacle)return result
 const intersects=(p:PanelPoint)=>p.x<obstacle.x+obstacle.width+8&&p.x+panel.width>obstacle.x-8&&p.y<obstacle.y+obstacle.height+8&&p.y+panel.height>obstacle.y-8
 if(!intersects(result))return result
 const candidates=[{x:obstacle.x-panel.width-8,y:result.y},{x:result.x,y:obstacle.y+obstacle.height+8},{x:result.x,y:obstacle.y-panel.height-8}].map(clamp).filter(p=>!intersects(p))
 return candidates.sort((a,b)=>Math.hypot(a.x-point.x,a.y-point.y)-Math.hypot(b.x-point.x,b.y-point.y))[0]||result
}
