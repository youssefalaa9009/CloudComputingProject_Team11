const { DynamoDBClient } = require('@aws-sdk/client-dynamodb');
const { DynamoDBDocumentClient, GetCommand, PutCommand } = require('@aws-sdk/lib-dynamodb');
const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const secrets = new SecretsManagerClient({});
const TABLE = process.env.HOLIDAY_CACHE_TABLE || 'TsHolidayCache';

let apiKey = null;

async function getApiKey() {
  if (apiKey) return apiKey;
  if (process.env.CALENDARIFIC_SECRET_ID) {
    const out = await secrets.send(new GetSecretValueCommand({ SecretId: process.env.CALENDARIFIC_SECRET_ID }));
    apiKey = out.SecretString;
  } else {
    apiKey = process.env.CALENDARIFIC_API_KEY;
  }
  return apiKey;
}

async function fetchFromApi(year) {
  const key = await getApiKey();
  const url = `https://calendarific.com/api/v2/holidays?api_key=${key}&country=EG&year=${year}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`calendarific answered ${response.status}`);
  const data = await response.json();
  return data.response.holidays
    .filter((h) => h.type.includes('National holiday'))
    .map((h) => ({ date: h.date.iso.slice(0, 10), name: h.name }));
}

async function getHolidays(year) {
  const cached = await ddb.send(new GetCommand({ TableName: TABLE, Key: { cacheKey: `EG#${year}` } }));
  if (cached.Item) return cached.Item.holidays;

  try {
    const holidays = await fetchFromApi(year);
    await ddb.send(new PutCommand({ TableName: TABLE, Item: { cacheKey: `EG#${year}`, holidays } }));
    return holidays;
  } catch (error) {
    console.error('holiday api failed', error.message);
    return [];
  }
}

async function findHoliday(date) {
  const holidays = await getHolidays(date.slice(0, 4));
  return holidays.find((h) => h.date === date) || null;
}

module.exports = { getHolidays, findHoliday };
