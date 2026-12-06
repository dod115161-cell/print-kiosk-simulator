// Create the simulation worker. "?worker&inline" bundles worker.js into a
// blob URL, so it also works when index.html is opened straight from disk.
import SimWorker from './worker.js?worker&inline';

export const makeSimWorker = () => new SimWorker();
