const name = value => typeof value === 'string' ? value.slice(0, 255) : '';
const positive = value => Number.isSafeInteger(value) && value > 0 ? value : null;
const status = value => ['running','pending','created','success','failed','canceled','skipped','manual','scheduled','blocked','waiting_for_resource','preparing','canceling'].includes(value) ? value : 'unknown';

export function ciReader(env, request) {
  const ids = (env.ATLAS_CI_PROJECT_IDS || '').split(',').map(value => value.trim());
  const base = new URL(env.ATLAS_CI_ORIGIN || 'https://gitlab.com');
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash ||
      base.pathname !== '/' || !env.ATLAS_CI_ACCESS_TOKEN || ids.length > 8 ||
      ids.some(id => !/^[1-9][0-9]{0,14}$/.test(id)) || new Set(ids).size !== ids.length) {
    throw Object.assign(new Error('Configure an HTTPS GitLab origin, read token and up to eight unique numeric project IDs.'), {status: 503});
  }
  const options = {headers:{'PRIVATE-TOKEN':env.ATLAS_CI_ACCESS_TOKEN}};
  async function projectSnapshot(id) {
    const get = route => request(`${base.origin}/api/v4/projects/${id}${route}`, options);
    const project = await get('');
    const title = name(project.path_with_namespace) || `Project ${id}`;
    const branch = name(project.default_branch);
    if (!branch) return {id, title, branch, pipeline:null, jobs:[], deployments:[], issues:[]};
    const query = new URLSearchParams({ref:branch, per_page:'1', order_by:'id', sort:'desc'});
    const [pipelines, deployments] = await Promise.allSettled([get('/pipelines?' + query), get('/deployments?per_page=5&order_by=id&sort=desc')]);
    const issues = [];
    let pipeline = null;
    let jobs = [];
    if (pipelines.status === 'fulfilled' && Array.isArray(pipelines.value)) {
      const item = pipelines.value[0];
      if (positive(item?.id)) {
        pipeline = {id:item.id, status:status(item.status)};
        try {
          const objects = await get(`/pipelines/${item.id}/jobs?per_page=20`);
          jobs = objects.map(job => ({id:positive(job.id), name:name(job.name), stage:name(job.stage), status:status(job.status)}));
        } catch { issues.push('Jobs unavailable'); }
      }
    } else issues.push('Pipeline unavailable');
    let releases = [];
    if (deployments.status === 'fulfilled' && Array.isArray(deployments.value)) {
      releases = deployments.value.map(item => ({id:positive(item.id), environment:name(item.environment?.name), ref:name(item.ref), status:status(item.status)}));
    } else issues.push('Deployments unavailable');
    return {id, title, branch, pipeline, jobs, deployments:releases, issues};
  }
  return async () => {
    const projects = [];
    // Bound concurrency while keeping independent projects usable.
    for (let start = 0; start < ids.length; start += 2) {
      const batch = ids.slice(start, start + 2);
      const result = await Promise.allSettled(batch.map(projectSnapshot));
      for (const [index, item] of result.entries()) {
        projects.push(item.status === 'fulfilled' ? item.value : {
          id:batch[index], title:`Project ${batch[index]}`, unavailable:true
        });
      }
    }
    return {projects};
  };
}
