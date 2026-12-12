import workspace from 'virtual:atlas-live-workspace';
import {createPagesWorker} from './worker.mjs';

export default createPagesWorker(workspace.config, {catalogSnapshot:workspace.catalogSnapshot});
