import { useState } from 'react'
import { CATEGORY_LABELS } from '../../domain/config'
import type { City } from '../../domain/model'
import { PanelHeading } from '../overview/analytics-ui'

export default function SourceTransparency({ city }: { city: City }) {
  const calendars = city.residentialCalendars ?? []
  const [calendarId, selectCalendar] = useState(calendars[0]?.id ?? '')
  const calendar = calendars.find(({ id }) => id === calendarId)
  const data = city.metadata
  if (!data) return null
  return <section className="analytics-panel analytics-panel-content source-transparency" aria-label="Dataset transparency">
    <PanelHeading title="Toronto data and methodology" description={`${data.regionName} · Snapshot ${data.importedAt} · Dataset v${data.version}`} />
    <dl className="settings-calculations">
      <div><dt>Receptacle locations</dt><dd>{city.bins.length} modeled targets · {data.coverage.documentedBins} municipal records · {data.coverage.estimatedBins} estimated locations</dd></div>
      <div><dt>Collection service</dt><dd>Public litter receptacles. {data.coverage.matchedFrequencies} targets have published days serviced per week. Weekdays and dispatch time are modeled.</dd></div>
      <div><dt>Modeled depot</dt><dd>{data.facility.name}, {data.facility.address}. Documented waste facility used as an assumed simulation start/end point.</dd></div>
      <div><dt>Simulated operations</dt><dd>Bin fill, capacity, demand, truck routes, and modeled environmental outcomes. Building heights are LiDAR-derived or labeled estimates.</dd></div>
    </dl>
    <p className="analytics-small">Independent hackathon prototype with no City of Toronto affiliation.</p>
    <details>
      <summary>Source manifest and licence</summary>
      <p>Contains information licensed under the <a href={data.sources[0]?.licenceUrl} target="_blank" rel="noreferrer">Open Government Licence – Toronto</a>.</p>
      <p className="analytics-small">Dataset SHA-256 <code>{data.datasetChecksum}</code></p>
      <ul className="dataset-source-list">
        {data.sources.map((source) => <li key={source.id}>
          <a href={source.sourceUrl} target="_blank" rel="noreferrer">{source.title}</a>
          <span>{source.publisher} · retrieved {source.retrievedAt}{source.updatedAt ? ` · updated ${source.updatedAt.slice(0, 10)}` : ''}</span>
          <span>{source.limitations}</span>
        </li>)}
      </ul>
    </details>
    {calendar && <details>
      <summary>Published residential dates (context)</summary>
      <p>2026 daytime curbside calendar. Public litter routing uses its own service profile.</p>
      <label className="analytics-label">Residential calendar<select className="analytics-select" value={calendar.id}
        onChange={(event) => selectCalendar(event.currentTarget.value)}>
        {calendars.map(({ id }) => <option key={id}>{id}</option>)}
      </select></label>
      <div className="dataset-calendar" tabIndex={0} aria-label="Published collection dates">
        <table className="analytics-table"><thead><tr><th scope="col">Toronto date</th><th scope="col">Published streams</th></tr></thead>
          <tbody>{calendar.events.map((event) => <tr key={event.date}>
            <th scope="row">{event.date}</th><td>{event.categories.map((category) => CATEGORY_LABELS[category]).join(', ')}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>}
  </section>
}
