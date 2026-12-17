import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import Icon from '../components/Icon.jsx'
import Avatar from '../components/Avatar.jsx'
import { ProgressBar, ProgressRing, RoomBadge } from '../components/Room.jsx'
import { useData } from '../lib/data.jsx'
import { pb } from '../lib/pb.js'
import { displayName, useAuthUser } from '../lib/auth.js'
import { placeColor } from '../lib/rooms.js'
import { t } from '../lib/i18n.jsx'
import { showToast } from '../lib/toast.js'
import { DragMoveProvider, Grip, useDropTarget } from '../components/DragMove.jsx'
import Sheet from '../components/Sheet.jsx'
import PlaceForm from '../components/PlaceForm.jsx'

// Who does which room. Each room shows how many of its cupboards are done; "Start" opens a sweep
// at the first cupboard that isn't.
export default function MissionsPage () {
  const data = useData()
  const user = useAuthUser()
  const navigate = useNavigate()
  const [members, setMembers] = useState([])
  const [mine, setMine] = useState(false)
  const [error, setError] = useState(null)
  const [addTo, setAddTo] = useState(null) // the place a new sub-place goes into

  useEffect(() => {
    pb.collection('users').getFullList({ sort: 'name' }).then(setMembers).catch(err => setError(err.message))
  }, [])

  const all = data.progress(null)
  // Rooms without spots yet show too, so spots can be added to them from here.
  const emptyRooms = mine ? [] : data.places.filter(p => p.kind === 'room' && !data.progress(p.id).total)
  const tree = missionTree(data, [...data.missionRooms.filter(r => !mine || r.assignee === user?.id), ...emptyRooms])

  const assign = async (room, assignee) => {
    setError(null)
    try {
      await pb.collection('places').update(room.id, { assignee })
      await data.reload()
    } catch (err) {
      setError(err.message)
    }
  }

  // Dropped somewhere else in the tree: becomes a child of the place it was dropped on.
  const move = async (place, parent) => {
    setError(null)
    try {
      await pb.collection('places').update(place.id, { parent })
      await data.reload()
      showToast(t('drag.moved', { name: place.name, to: parent ? data.placeById.get(parent)?.name ?? '' : t('drag.top') }))
    } catch (err) {
      setError(err.message)
    }
  }

  const addPlace = async values => {
    await pb.collection('places').create({ ...values, parent: addTo.id })
    await data.reload()
    showToast(t('missions.added', { name: values.name, to: addTo.name }))
    setAddTo(null)
  }

  const start = room => {
    const spot = data.spotsIn(room.id).find(c => !c.done)
    navigate(spot ? `/sweep/${spot.id}` : `/p/${room.id}`)
  }

  const perPerson = members.map(m => {
    const theirs = data.missionRooms.filter(r => r.assignee === m.id)
    const done = theirs.filter(r => data.progress(r.id).pct === 100).length
    return { m, count: theirs.length, done }
  }).filter(x => x.count)

  return (
    <div className='page missions'>
      <h1 className='page-title'>{t('missions.title')}</h1>
      <div className='panel household-progress'>
        <div className='hp-top'>
          <strong className='display'>{t('missions.house', { pct: all.pct })}</strong>
          <span className='muted small'>{t('progress.label', all)}</span>
        </div>
        <ProgressBar pct={all.pct} />
        {perPerson.length > 0 && (
          <div className='people'>
            {perPerson.map(({ m, count, done }) => (
              <span key={m.id} className='person'>
                <Avatar user={m} size={26} />
                {displayName(m, '?')} <small className='muted'>{t('missions.personDone', { done, count })}</small>
              </span>
            ))}
          </div>
        )}
      </div>

      {!data.missionRooms.length && (
        <div className='empty'>
          <p>{t('missions.none')}</p>
          <Link className='btn primary' to='/setup'><Icon name='house' size={18} />{t('setup.start')}</Link>
        </div>
      )}
      {data.missionRooms.some(r => r.assignee === user?.id) && (
        <div className='segmented left'>
          <button className={!mine ? 'on' : ''} onClick={() => setMine(false)}>{t('missions.all')}</button>
          <button className={mine ? 'on' : ''} onClick={() => setMine(true)}>{t('missions.mine')}</button>
        </div>
      )}
      {error && <p className='error'>{error}</p>}

      {data.missionRooms.length > 0 && <p className='muted small'>{t('drag.hint')}</p>}
      <DragMoveProvider data={data} onMove={move}>
        <MissionGroup
          node={tree} data={data} onAdd={setAddTo} card={(room, loose) => (
            <MissionCard key={room.id} room={room} loose={loose} data={data} members={members} assign={assign} start={start} onAdd={setAddTo} />
          )}
        />
      </DragMoveProvider>
      {addTo && (
        <Sheet title={t('place.addInside', { name: addTo.name })} onClose={() => setAddTo(null)}>
          <PlaceForm initial={{ kind: CHILD_KIND[data.kindOf(addTo)] ?? '' }} submitLabel={t('place.add')} onSubmit={addPlace} onCancel={() => setAddTo(null)} />
        </Sheet>
      )}
    </div>
  )
}

// Group the mission rooms under the places they sit in (house › floor › room), so the list mirrors
// the place tree, so every level is there to drag things onto.
function missionTree (data, rooms) {
  const root = { place: null, groups: new Map(), rooms: [] }
  for (const room of rooms) {
    const loose = data.kindOf(room) !== 'room'
    let node = root
    for (const p of data.path(room.id).slice(0, loose ? undefined : -1)) {
      if (!node.groups.has(p.id)) node.groups.set(p.id, { place: p, groups: new Map(), rooms: [] })
      node = node.groups.get(p.id)
    }
    if (loose) node.self = room
    else node.rooms.push(room)
  }
  return root
}

const byName = (a, b) => a.name.localeCompare(b.name)
// What a new place inside one of these usually is.
const CHILD_KIND = { area: 'floor', floor: 'room', room: 'spot' }

// One level of the tree: its own rooms (unfinished first), then its sub-groups, each collapsible.
// Finished groups start collapsed.
function MissionGroup ({ node, data, card, onAdd }) {
  const drop = useDropTarget(node.place?.id ?? 'none')
  const done = room => data.progress(room.id).pct === 100
  const rooms = [...node.rooms].sort((a, b) => done(a) - done(b) || byName(a, b))
  const groups = [...node.groups.values()].sort((a, b) => byName(a.place, b.place))
  const body = (
    <>
      {(node.self || rooms.length > 0) && <ul className='mission-list'>{node.self && card(node.self, true)}{rooms.map(r => card(r, false))}</ul>}
      {groups.map(g => <MissionGroup key={g.place.id} node={g} data={data} card={card} onAdd={onAdd} />)}
    </>
  )
  if (!node.place) return <div className='mission-tree'>{body}</div>
  const prog = data.progress(node.place.id)
  return (
    <details className='mission-group' open={prog.pct < 100} {...drop}>
      <summary>
        <Icon name='chevron' size={18} />
        <Grip place={node.place} />
        <span className='row-text'>
          <strong>{node.place.name}</strong>
          <small className='muted'>{[node.place.kind && t(`kind.${node.place.kind}`), t('progress.label', prog)].filter(Boolean).join(' · ')}</small>
        </span>
        <button type='button' className='icon-btn add-sub' aria-label={t('place.addInside', { name: node.place.name })} onClick={e => { e.preventDefault(); onAdd(node.place) }}><Icon name='plus' size={18} /></button>
        <ProgressRing pct={prog.pct} color={placeColor(data, node.place)} label={t('progress.label', prog)} size={30} />
      </summary>
      <div className='mission-group-body'>{body}</div>
    </details>
  )
}

function MissionCard ({ room, loose, data, members, assign, start, onAdd }) {
  const prog = data.progress(room.id)
  const drop = useDropTarget(room.id)
  const inside = [...data.childrenOf(room.id)].filter(c => !loose || data.isSpot(c)).sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || byName(a, b))
  return (
    <li className={`mission ${prog.pct === 100 ? 'complete' : ''}`} style={{ '--room': placeColor(data, room) }} {...drop}>
      <Link to={`/p/${room.id}`} className='mission-main'>
        {!loose && <Grip place={room} />}
        <RoomBadge place={room} size={46} />
        <span className='row-text'>
          <strong>{loose ? t('missions.loose') : room.name}</strong>
          <small>{t('progress.label', prog)}</small>
        </span>
        <ProgressRing pct={prog.pct} color={placeColor(data, room)} label={t('progress.label', prog)} size={40} />
      </Link>
      {inside.length > 0 && (
        <div className='mission-spots'>
          {inside.map(p => <SpotChip key={p.id} place={p} />)}
          <button type='button' className='spot-chip add-chip' onClick={() => onAdd(room)}><Icon name='plus' size={14} />{t('missions.addSpot')}</button>
        </div>
      )}
      {inside.length === 0 && (
        <div className='mission-spots'>
          <button type='button' className='spot-chip add-chip' onClick={() => onAdd(room)}><Icon name='plus' size={14} />{t('missions.addSpot')}</button>
        </div>
      )}
      <div className='mission-foot'>
        <select value={room.assignee || ''} onChange={e => assign(room, e.target.value)} aria-label={t('missions.who')}>
          <option value=''>{t('missions.nobody')}</option>
          {members.map(m => <option key={m.id} value={m.id}>{displayName(m, '?')}</option>)}
        </select>
        {prog.pct < 100
          ? <button className='btn primary' onClick={() => start(room)}><Icon name='camera' size={18} />{t('missions.start')}</button>
          : <span className='done-label'><Icon name='trophy' size={18} />{t('missions.complete')}</span>}
      </div>
    </li>
  )
}

function SpotChip ({ place }) {
  const drop = useDropTarget(place.id)
  return (
    <span className={`spot-chip ${place.done ? 'done' : ''}`} {...drop}>
      <Grip place={place} />
      <Link to={`/p/${place.id}`}>{place.name}</Link>
    </span>
  )
}
