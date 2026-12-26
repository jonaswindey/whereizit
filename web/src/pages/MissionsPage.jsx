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

// Who does which room. Each room shows how many of its cupboards are done; "Start" opens a sweep
// at the first cupboard that isn't.
export default function MissionsPage () {
  const data = useData()
  const user = useAuthUser()
  const navigate = useNavigate()
  const [members, setMembers] = useState([])
  const [mine, setMine] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    pb.collection('users').getFullList({ sort: 'name' }).then(setMembers).catch(err => setError(err.message))
  }, [])

  const all = data.progress(null)
  const tree = missionTree(data, data.missionRooms.filter(r => !mine || r.assignee === user?.id))

  const assign = async (room, assignee) => {
    setError(null)
    try {
      await pb.collection('places').update(room.id, { assignee })
      await data.reload()
    } catch (err) {
      setError(err.message)
    }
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

      <MissionGroup
        node={tree} data={data} card={room => (
          <MissionCard key={room.id} room={room} data={data} members={members} assign={assign} start={start} />
        )}
      />
    </div>
  )
}

// Group the mission rooms under the places they sit in (house › floor › room), so the list mirrors
// the place tree. Top levels that hold a single group and no rooms of their own are skipped.
function missionTree (data, rooms) {
  const root = { place: null, groups: new Map(), rooms: [] }
  for (const room of rooms) {
    let node = root
    for (const p of data.path(room.id).slice(0, -1)) {
      if (!node.groups.has(p.id)) node.groups.set(p.id, { place: p, groups: new Map(), rooms: [] })
      node = node.groups.get(p.id)
    }
    node.rooms.push(room)
  }
  let top = root
  while (!top.rooms.length && top.groups.size === 1) top = [...top.groups.values()][0]
  return { ...top, place: null }
}

const byName = (a, b) => a.name.localeCompare(b.name)

// One level of the tree: its own rooms (unfinished first), then its sub-groups, each collapsible.
// Finished groups start collapsed.
function MissionGroup ({ node, data, card }) {
  const done = room => data.progress(room.id).pct === 100
  const rooms = [...node.rooms].sort((a, b) => done(a) - done(b) || byName(a, b))
  const groups = [...node.groups.values()].sort((a, b) => byName(a.place, b.place))
  const body = (
    <>
      {rooms.length > 0 && <ul className='mission-list'>{rooms.map(card)}</ul>}
      {groups.map(g => <MissionGroup key={g.place.id} node={g} data={data} card={card} />)}
    </>
  )
  if (!node.place) return <div className='mission-tree'>{body}</div>
  const prog = data.progress(node.place.id)
  return (
    <details className='mission-group' open={prog.pct < 100}>
      <summary>
        <Icon name='chevron' size={18} />
        <span className='row-text'>
          <strong>{node.place.name}</strong>
          <small className='muted'>{[node.place.kind && t(`kind.${node.place.kind}`), t('progress.label', prog)].filter(Boolean).join(' · ')}</small>
        </span>
        <ProgressRing pct={prog.pct} color={placeColor(data, node.place)} label={t('progress.label', prog)} size={30} />
      </summary>
      <div className='mission-group-body'>{body}</div>
    </details>
  )
}

function MissionCard ({ room, data, members, assign, start }) {
  const prog = data.progress(room.id)
  return (
    <li className={`mission ${prog.pct === 100 ? 'complete' : ''}`} style={{ '--room': placeColor(data, room) }}>
      <Link to={`/p/${room.id}`} className='mission-main'>
        <RoomBadge place={room} size={46} />
        <span className='row-text'>
          <strong>{room.name}</strong>
          <small>{t('progress.label', prog)}</small>
        </span>
        <ProgressRing pct={prog.pct} color={placeColor(data, room)} label={t('progress.label', prog)} size={40} />
      </Link>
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
