const FLOCI_API = 'http://YOUR-API-ID.execute-api.localhost.floci.io:4566';

const { port } = window.location;
let API_ROOT;
if (port === '4566') {
  API_ROOT = FLOCI_API;
} else {
  API_ROOT = 'http://localhost:3000';
}
