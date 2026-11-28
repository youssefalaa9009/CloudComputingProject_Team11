const crypto = require('crypto');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand, ScanCommand } = require('@aws-sdk/lib-dynamodb');

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true }
});
const TABLE = process.env.REPORT_RUNS_TABLE || 'TsReportRuns';

async function record(run) {
  run.runId = crypto.randomUUID();
  run.generatedAt = new Date().toISOString();
  await ddb.send(new PutCommand({ TableName: TABLE, Item: run }));
  return run;
}

async function listRecent(generatedBy) {
  const out = await ddb.send(new ScanCommand({ TableName: TABLE }));
  let items = out.Items;
  if (generatedBy) items = items.filter((r) => r.generatedBy === generatedBy);
  items.sort((a, b) => b.generatedAt.localeCompare(a.generatedAt));
  return items.slice(0, 20);
}

module.exports = { record, listRecent };
