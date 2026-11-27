const crypto = require('crypto');
const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, PutCommand, QueryCommand } = require('@aws-sdk/lib-dynamodb');

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true }
});
const TABLE = process.env.APPROVAL_EVENTS_TABLE || 'TsApprovalEvents';

async function record(event) {
  event.createdAt = new Date().toISOString();
  event.eventKey = event.createdAt + '#' + crypto.randomUUID();
  await ddb.send(new PutCommand({ TableName: TABLE, Item: event }));
  return event;
}

async function listForTimesheet(timesheetId) {
  const out = await ddb.send(new QueryCommand({
    TableName: TABLE,
    KeyConditionExpression: 'timesheetId = :id',
    ExpressionAttributeValues: { ':id': timesheetId }
  }));
  return out.Items;
}

module.exports = { record, listForTimesheet };
