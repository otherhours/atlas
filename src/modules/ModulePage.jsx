import React, {useEffect, useState} from 'react';
import { Button } from '../client/primer/button.tsx';
import { Input } from '../client/primer/input.tsx';
import { Select } from '../client/primer/select.tsx';
import './modules.css';

function RelationLinks({links, select, tables, incomplete = false}) {
  if (!links.length) return <span className="atlas-module-none">{incomplete ? 'Unknown' : 'None'}</span>;
  return <>{links.map(({table, key, from, to}) => <div key={key} className="atlas-module-edge">
    {tables.some(item => item.name === table) ?
      <Button variant="outline" size="small" title={`Inspect ${table}`} onClick={() => select(table)}>{table}</Button> : <strong>{table}</strong>}
    <small>{from.join(', ')} → {to.join(', ')}</small>
  </div>)}{incomplete && <small>Some references are unknown.</small>}</>;
}

function Catalog({data}) {
  const [search, setSearch] = useState('');
  const [chosen, choose] = useState('');
  const filter = search.trim().toLowerCase();
  const tables = data.tables.filter(table => [table.name, ...table.columns].some(value => value.toLowerCase().includes(filter)));
  const selected = tables.find(table => table.name === chosen) || tables[0];
  function select(table) {
    choose(table);
    setSearch('');
  }
  const incoming = selected ? data.tables.flatMap(table => (table.relationships ?? []).filter(link => link.target === selected.name).map(link => ({
    table:table.name, key:table.name + '/' + link.name, from:link.columns, to:link.targetColumns
  }))) : [];
  const outgoing = selected?.relationships?.map(link => ({
    table:link.target, key:link.name, from:link.columns, to:link.targetColumns
  })) || [];
  return <>
    {data.source === 'snapshot' && <p className="atlas-module-snapshot">Schema snapshot · Captured <time dateTime={data.capturedAt}>{new Date(data.capturedAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'long',timeZone:'UTC'})}</time>. Showing configured relations and columns.</p>}
    <div className="atlas-module-bar primer-toolbar"><label className="atlas-module-search primer-field">Find a relation or column
      <Input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search the schema" />
    </label>
    <label className="atlas-module-search primer-field">Inspect relation
      <Select value={selected?.name || ''} disabled={!tables.length} onChange={event => choose(event.target.value)}>
        {!tables.length && <option value="">None</option>}
        {tables.map(table => <option key={table.name}>{table.name}</option>)}
      </Select>
    </label></div>
    {data.truncated && <p role="status">Showing the first 250 relations in this schema.</p>}
    {selected ? <article className="atlas-module-card" aria-label={`Structure of ${selected.name}`}>
      <div className="atlas-module-section"><h2>{data.schema}.<wbr />{selected.name}</h2><span>{selected.kind || 'Relation kind unknown'} · Row-level security {selected.rls === null ? 'unknown' : selected.rls ? 'enabled' : 'off'}</span></div>
      <div className="atlas-module-relations">
        <section aria-label="Incoming references"><h3>Referenced by</h3><RelationLinks tables={data.tables} links={incoming} incomplete={data.tables.some(table=>table.relationships === null)} select={select}/></section>
        <span className="atlas-module-arrow" aria-hidden="true">→</span>
        <strong className="atlas-module-node">{selected.name}</strong>
        <span className="atlas-module-arrow" aria-hidden="true">→</span>
        <section aria-label="Outgoing references"><h3>References</h3><RelationLinks tables={data.tables} links={outgoing} incomplete={selected.relationships === null} select={select}/></section>
      </div>
      {selected.primary === null && <p>Primary key metadata is unknown.</p>}
      <table className="primer-data-table"><caption>Columns</caption><thead><tr><th>Name</th><th>Type</th><th>Key</th></tr></thead>
        <tbody>{selected.columns.map((column,i) => <tr key={column}><td>{column}</td><td><code>{selected.types[i] || 'Unknown'}</code></td>
          <td>{[selected.primary?.includes(column) && 'Primary',selected.relationships?.some(link => link.columns.includes(column)) && 'Foreign'].filter(Boolean).join(', ') || '—'}</td></tr>)}</tbody></table>
    </article> : <p>{data.tables.length ? 'No matching relations.' : 'This schema has no visible relations.'}</p>}
  </>;
}

function CI({data}) {
  return <div className="atlas-module-stack">{data.projects.map(project =>
    <article key={project.id} className="atlas-module-card">
      <div className="atlas-module-section"><h2>{project.title}</h2>{project.branch && <span>{project.branch}</span>}</div>
      {project.unavailable ? <p>Project unavailable. Check the configured project ID and access token.</p> : <>
        {project.issues.length > 0 && <p role="status">{project.issues.join(' · ')}</p>}
        <h3>{project.pipeline ? `Pipeline #${project.pipeline.id} · ${project.pipeline.status}` : 'No pipeline to show'}</h3>
        {project.jobs.length > 0 && <table className="primer-data-table"><caption>Latest jobs</caption><thead><tr><th>Job</th><th>Stage</th><th>Status</th></tr></thead>
          <tbody>{project.jobs.map(job => <tr key={job.id}><td>{job.name}</td><td>{job.stage}</td><td>{job.status}</td></tr>)}</tbody></table>}
        {project.deployments.length > 0 ? <table className="primer-data-table"><caption>Recent deployments</caption><thead><tr><th>Environment</th><th>Ref</th><th>Status</th></tr></thead>
          <tbody>{project.deployments.map(deploy => <tr key={deploy.id}><td>{deploy.environment}</td><td>{deploy.ref}</td><td>{deploy.status}</td></tr>)}</tbody></table> :
          <p>No deployment data to show.</p>}
      </>}
    </article>
  )}</div>;
}

export default function ModulePage({id, api}) {
  const [state, setState] = useState(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState(null);
    api('/api/modules/' + encodeURIComponent(id), {signal:controller.signal}).then(
      data => { if (!controller.signal.aborted) setState({id,data}); },
      error => { if (!controller.signal.aborted) setState({id,error:error.message || 'Module unavailable.'}); }
    );
    return () => controller.abort();
  }, [id, api, attempt]);
  return <section className="atlas-module" aria-label={id === 'database-map' ? 'Database Map' : 'CI/CD'}>
    {state?.id !== id ? <p role="status">Loading module…</p> :
      state.error ? <div role="alert"><p>{state.error}</p><Button variant="outline" onClick={() => retry(n => n + 1)}>Try again</Button></div> :
      id === 'database-map' ? <Catalog data={state.data}/> : <CI data={state.data}/>}
  </section>;
}
