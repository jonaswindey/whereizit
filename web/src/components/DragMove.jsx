import { createContext, useContext, useEffect, useRef, useState } from 'react'
import Icon from './Icon.jsx'
import { t } from '../lib/i18n.jsx'

// Drag a place onto another place to move it there. Pointer events instead of HTML5 drag and drop,
// so it works the same with a mouse and on a phone. Drop targets are elements with
// data-drop="<place id>" (or "root" for the top level); the innermost one under the finger wins.
const DragCtx = createContext(null)
export const useDragMove = () => useContext(DragCtx)

export function DragMoveProvider ({ data, onMove, children }) {
  const [drag, setDrag] = useState(null) // { place, x, y, over, moving }
  const dragRef = useRef(null)
  dragRef.current = drag

  const canDrop = (place, target) => {
    if (!place || !target) return false
    if (target === 'root') return !!place.parent
    if (target === place.id || target === place.parent) return false
    return !data.descendants(place.id).has(target)
  }

  useEffect(() => {
    if (!drag?.place) return
    let scroll = 0
    const tick = setInterval(() => { if (scroll) window.scrollBy(0, scroll) }, 16)
    const move = e => {
      e.preventDefault()
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-drop]')
      const target = el?.dataset.drop
      scroll = e.clientY < 90 ? -8 : e.clientY > window.innerHeight - 110 ? 8 : 0
      setDrag(d => d && { ...d, x: e.clientX, y: e.clientY, moving: d.moving || Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 6, over: canDrop(d.place, target) ? target : null })
    }
    const up = () => {
      const d = dragRef.current
      setDrag(null)
      if (d?.moving && d.over) onMove(d.place, d.over === 'root' ? '' : d.over)
    }
    const cancel = e => { if (e.key === 'Escape') setDrag(null) }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    window.addEventListener('keydown', cancel)
    return () => {
      clearInterval(tick)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('keydown', cancel)
    }
  }, [drag?.place]) // eslint-disable-line react-hooks/exhaustive-deps

  const begin = (place, e) => {
    if (e.button > 0) return
    e.preventDefault()
    e.stopPropagation()
    setDrag({ place, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, over: null, moving: false })
  }

  const active = drag?.moving ? drag : null
  return (
    <DragCtx.Provider value={{ begin, drag: active }}>
      <div className={active ? 'dragging' : ''}>
        {children}
        {active && active.place.parent && (
          <div data-drop='root' className={`drop-root ${active.over === 'root' ? 'drop-over' : ''}`}>{t('drag.toTop')}</div>
        )}
      </div>
      {active && (
        <div className='drag-ghost' style={{ left: active.x, top: active.y }}>
          <Icon name='move' size={16} />{active.place.name}
        </div>
      )}
    </DragCtx.Provider>
  )
}

// The handle to pick a place up with.
export function Grip ({ place }) {
  const { begin } = useDragMove()
  return (
    <span className='grip' role='button' aria-label={t('drag.handle', { name: place.name })} onPointerDown={e => begin(place, e)} onClick={e => { e.preventDefault(); e.stopPropagation() }}>
      <Icon name='grip' size={18} />
    </span>
  )
}

// Props for an element that accepts drops: highlighted while something hovers over it.
export function useDropTarget (id) {
  const { drag } = useDragMove()
  return { 'data-drop': id, ...(drag?.over === id && { 'data-over': '' }) }
}
