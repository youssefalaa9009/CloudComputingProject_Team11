const { SSMClient, GetParametersCommand } = require('@aws-sdk/client-ssm');
const { ApiError } = require('../../shared/errors');

const ssm = new SSMClient({});

async function getPaySettings() {
  const out = await ssm.send(new GetParametersCommand({
    Names: ['/timesheet-app/hourly-rate', '/timesheet-app/overtime-multiplier', '/timesheet-app/currency']
  }));
  const value = (name) => {
    const p = out.Parameters.find((x) => x.Name === `/timesheet-app/${name}`);
    return p ? p.Value : undefined;
  };
  const settings = {
    hourlyRate: Number(value('hourly-rate')),
    overtimeMultiplier: Number(value('overtime-multiplier')),
    currency: value('currency')
  };
  if (!(settings.hourlyRate >= 0) || !(settings.overtimeMultiplier >= 1) || !settings.currency) {
    throw new ApiError(500, 'SETTINGS_INVALID', 'Pay settings are missing or invalid in Parameter Store.');
  }
  return settings;
}

function overtimeCost(overtimeHours, settings) {
  const cost = overtimeHours * settings.hourlyRate * settings.overtimeMultiplier;
  return Math.round(cost * 100) / 100;
}

module.exports = { getPaySettings, overtimeCost };
