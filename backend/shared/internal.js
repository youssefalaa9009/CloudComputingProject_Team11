const { LambdaClient, InvokeCommand } = require('@aws-sdk/client-lambda');
const { ApiError } = require('./errors');

const lambdaNames = {
  timesheet: process.env.TIMESHEET_FUNCTION_NAME,
  approval: process.env.APPROVAL_FUNCTION_NAME,
  reporting: process.env.REPORTING_FUNCTION_NAME
};

const lambda = new LambdaClient({});

function buildQueryString(query) {
  const params = new URLSearchParams();
  for (const key in query) {
    if (query[key] !== undefined) {
      params.append(key, query[key]);
    }
  }
  return params.toString();
}

async function callLocal(method, path, queryString, body) {
  const port = process.env.PORT || 3000;
  let url = 'http://localhost:' + port + path;
  if (queryString) {
    url += '?' + queryString;
  }
  const response = await fetch(url, {
    method: method,
    headers: { 'content-type': 'application/json', 'x-internal-key': process.env.INTERNAL_API_KEY },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  return { status: response.status, body: data };
}

async function callLambda(service, method, path, queryString, body) {
  const event = {
    version: '2.0',
    rawPath: path,
    rawQueryString: queryString,
    headers: { 'content-type': 'application/json', 'x-internal-key': process.env.INTERNAL_API_KEY },
    requestContext: { http: { method: method, path: path } },
    body: body ? JSON.stringify(body) : undefined
  };
  const output = await lambda.send(new InvokeCommand({
    FunctionName: lambdaNames[service],
    Payload: JSON.stringify(event)
  }));
  const result = JSON.parse(Buffer.from(output.Payload).toString());
  return { status: result.statusCode, body: JSON.parse(result.body) };
}

async function callService(service, method, path, options = {}) {
  const queryString = options.query ? buildQueryString(options.query) : '';
  let result;
  try {
    if (process.env.AWS_LAMBDA_FUNCTION_NAME) {
      result = await callLambda(service, method, path, queryString, options.body);
    } else {
      result = await callLocal(method, path, queryString, options.body);
    }
  } catch (error) {
    console.error('could not reach the ' + service + ' service', error);
    throw new ApiError(502, 'SERVICE_UNAVAILABLE', 'The ' + service + ' service could not be reached. Try again.');
  }

  if (result.status >= 400) {
    throw new ApiError(result.status, result.body.error.code, result.body.error.message);
  }
  return result.body;
}

function requireInternalKey(req, res, next) {
  const key = req.get('x-internal-key');
  if (!process.env.INTERNAL_API_KEY || key !== process.env.INTERNAL_API_KEY) {
    return res.status(403).json({ error: { code: 'INTERNAL_ONLY', message: 'This route is only for other services.' } });
  }
  next();
}

module.exports = { callService, requireInternalKey };
