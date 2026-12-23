import {useEffect, useRef} from 'react'
import {Slider, type SliderProps} from 'tdesign-react'

// Both TDesign controls listen for native drag events. Let the thumb receive
// the gesture, then stop it before it reaches the draggable dialog card.
export function ParameterSlider(props: SliderProps<number>){
  const root=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const slider=root.current
    if(!slider)return
    const stop=(event:Event)=>event.stopPropagation()
    slider.addEventListener('mousedown',stop)
    slider.addEventListener('touchstart',stop)
    return ()=>{
      slider.removeEventListener('mousedown',stop)
      slider.removeEventListener('touchstart',stop)
    }
  },[])
  return <Slider {...props} ref={root}/>
}
